import { randomUUID } from "node:crypto";
import { PRODUCTS } from "@/lib/portal/products";
import { signPermit, verifyPermit, type JsonValue, type PermitBinding, type PermitKey, type PermitPayload } from "./permit";
export { verifyPermit } from "./permit";

export interface EntitlementRecord {
  id: string;
  organizationId: string;
  productKey: string;
  featureKey: string;
  source: "contract" | "comp";
  sourceRef: string | null;
  startsAt: number;
  endsAt: number | null;
  status: string;
  limits: Record<string, JsonValue>;
}
export interface CanStore {
  findActiveEntitlement(input: { organizationId: string; productKey: string; featureKey: string; now: number }): Promise<EntitlementRecord | null>;
  getCreditBalance(organizationId: string): Promise<number>;
}
export interface CanDependencies {
  store: CanStore;
  key: { kid: string; privateKey: PermitKey };
  now?: () => number;
  creditPolicy?: (productKey: string, featureKey: string) => Promise<{ minimumCharge: number; singleLimit: number } | null>;
}
export type CanResult = { allowed: true; payload: PermitPayload; permit: string } | { allowed: false; reason: string };

/** The one active, current row of (account, product, feature) the store returns, re-checked here: the store is a
 *  dependency, so a row for another account, product or feature, or outside its dates, counts as none. */
async function liveRow(store: CanStore, organizationId: string, productKey: string, featureKey: string, now: number): Promise<EntitlementRecord | null> {
  const found = await store.findActiveEntitlement({ organizationId, productKey, featureKey, now });
  return found && isLiveRow(found, { organizationId, productKey, featureKey, now }) ? found : null;
}

/** Whether a store row is the active, current row of exactly this (account, product, feature). */
export function isLiveRow(found: EntitlementRecord, at: { organizationId: string; productKey: string; featureKey: string; now: number }): boolean {
  return found.status === "active" && found.organizationId === at.organizationId && found.productKey === at.productKey && found.featureKey === at.featureKey
    && Number.isFinite(found.startsAt) && found.startsAt <= at.now && (found.endsAt === null || (Number.isFinite(found.endsAt) && Math.floor(found.endsAt) > at.now));
}

/** Who pays for a use the row allows (the permit's `source`, U5): its contract or comp covers it, or `pay: "credits"`
 *  spends the wallet. null = a pay marker can() refuses (invalid_pay_marker). Says nothing about the wallet's balance. */
export function rowSource(row: Pick<EntitlementRecord, "source" | "limits">, feature: { billing: "contract" | "credits" }): PermitPayload["source"] | null {
  // `pay` is a marker only plan data writes: any value other than "credits", or "credits" on a comp row or on a
  // contract-billed feature, is a plan mistake -- refused, never read as free use (critic 2026-10-25 M/L).
  if (row.limits.pay === undefined) return row.source;
  return row.limits.pay === "credits" && row.source === "contract" && feature.billing === "credits" ? "credits" : null;
}

/** Low-level signer (was `can` before ADR 017 step 3; callers use `can` below, which adds mode, subject and report). Store, policy and actor/tenant authorization are trusted server dependencies.
 * Callers resolve authenticated actor and billing tenant first; never expose this signer as a public HTTP endpoint.
 */
export async function issuePermit(request: PermitBinding, deps: CanDependencies): Promise<CanResult> {
  const deny = (reason: string): CanResult => ({ allowed: false, reason });
  const feature = PRODUCTS.find((p) => p.key === request.product_key)?.features.find((f) => f.feature_key === request.feature_key);
  if (!feature) return deny("unknown_feature");
  if (!request.tenant || !request.actor || request.on_behalf_of !== request.tenant) return deny("invalid_subject");
  const now = deps.now?.() ?? Math.floor(Date.now() / 1000);
  let details: Pick<PermitPayload, "source" | "source_ref" | "entitlement_id" | "limits" | "max_spend">;
  let expiresAt = now + 600;
  // The right to use a feature always comes from one active row (ADR 017 product decision #11, operator 2026-10-25):
  // a wallet alone opens nothing, the same rule as the door (lib/portal/door-access.ts). The row also says who pays:
  // by default its comp or contract covers the use (never debits); a row whose limits say `pay: "credits"` (the
  // add-on plan a credit pack grants, e.g. 0145 studio_credits, or a base plan marking it) spends the wallet per use, only on a feature the registry bills in credits.
  // Opt-in on the row, not "every contract row on a credits feature": all-features contracts (0118, managed clients)
  // cover their use and must not start debiting when enforce is switched on.
  const row = await liveRow(deps.store, request.tenant, request.product_key, request.feature_key, now);
  if (!row) return deny("no_active_entitlement");
  // Do not let a cached permit extend an entitlement's own deadline.
  expiresAt = Math.min(expiresAt, row.endsAt === null ? expiresAt : Math.floor(row.endsAt));
  const source = rowSource(row, feature);
  if (source === null) return deny("invalid_pay_marker");
  if (source === "credits") {
    const policy = await deps.creditPolicy?.(request.product_key, request.feature_key);
    if (!policy || !Number.isFinite(policy.minimumCharge) || policy.minimumCharge <= 0 || !Number.isFinite(policy.singleLimit) || policy.singleLimit < policy.minimumCharge) return deny("missing_credit_policy");
    const balance = await deps.store.getCreditBalance(request.tenant);
    if (!Number.isFinite(balance) || balance < policy.minimumCharge) return deny("insufficient_credits");
    // Permit format: a credits grant names no entitlement_id (permit.ts); the row's contract travels in source_ref.
    details = { source: "credits", source_ref: row.sourceRef, entitlement_id: null, limits: row.limits, max_spend: Math.min(balance, policy.singleLimit) };
  } else {
    details = { source: row.source, source_ref: row.sourceRef, entitlement_id: row.id, limits: row.limits, max_spend: null };
  }
  const payload: PermitPayload = { ...request, ...details, format_version: 1, issued_at: now, expires_at: expiresAt, kid: deps.key.kid };
  return { allowed: true, payload, permit: signPermit(payload, deps.key.privateKey) };
}

// ---- ADR 017 step 3: the one judgment every paid call asks ------------------------------------------------------

export type EntitlementMode = "shadow" | "enforce";
/** Only the exact string "enforce" enforces; unset or any typo stays shadow. Flipping it is High (ADR 017 §4). */
export function entitlementMode(env: Record<string, string | undefined> = process.env): EntitlementMode {
  return env.ENTITLEMENT_MODE === "enforce" ? "enforce" : "shadow";
}

/** Shadow mode covers AwareWave staff during rollout. A customer acting for itself (requestActor `client:<org>...`, or a
 *  product service's usage by a client member, service-usage.ts billingActor) always gets the real verdict, the debit and fail-closed errors: shadow would otherwise hand it unbought paid features. */
export function modeFor(d: Pick<GateDependencies, "mode">, actor: string): EntitlementMode {
  return actor.startsWith("client:") ? "enforce" : d.mode();
}

/** Billing account (root of the org tree). `unresolved` only appears on infrastructure-error grants. */
export interface Subject { orgId: string; kind: "internal" | "customer" | "unresolved" }
export interface Usage { units?: number; idempotencyKey?: string; meta?: Record<string, JsonValue> }
export interface GateEvent { event: string; subject: Subject; featureKey: string; actor: string; payload: Record<string, JsonValue> }

export interface GateDependencies {
  permit: () => Promise<CanDependencies>;
  publicKeys: () => Record<string, PermitKey>;
  mode: () => EntitlementMode;
  audit: (event: GateEvent) => Promise<void>;
  /** balance = the wallet after this debit; on a refusal, the wallet as it is (0066 media_credit_reserve). */
  debit: (input: { orgId: string; units: number; idempotencyKey: string; featureKey: string }) => Promise<{ ok: boolean; balance: number }>;
  /** Grant.hold's debit: the same as `debit` plus a hold row (0148), so a hold the app loses is given back by the sweep. */
  hold: (input: { orgId: string; units: number; idempotencyKey: string; featureKey: string }) => Promise<{ ok: boolean; balance: number }>;
  /** Keeps `kept` of a hold and gives the rest back; idempotent. Returns the units given back (all of them when the
   *  daily sweep closed the hold first). */
  settleHold: (input: { idempotencyKey: string; kept: number }) => Promise<number>;
}

/** Credits a priced call took before it started (Grant.hold). settle() once, with what the delivered work costs (0 = nothing
 *  delivered): the difference is given back or charged. `id` is the call's ai_call_logs row id. */
export interface Hold {
  readonly id: string;
  readonly units: number;
  settle(owedUnits: number, meta?: Record<string, JsonValue>): Promise<{ charged: number; shortfall: number }>;
}

/** Staff tooling billed to the internal account; there is no product row to seed a comp entitlement on. */
export const BACK_OFFICE_FEATURES: ReadonlySet<string> = new Set(["ops.inbox-ai", "ops.onboarding-spec", "ops.command-plane", "ops.cheap-json", "ops.staging-image"]);
/** A seller's licence to take payments for a product on its own cash register (ADR 017 decision #12, D3). Not a product
 *  feature, so it is not in products.ts: a door menu lists every feature there (app/ProductDoorShell.tsx) and an
 *  all-features account (0118, lib/entitlements/tables.ts registeredFeatures) is granted every one, which would make a
 *  managed client a reseller. A customer account holds one only through a row staff write; internal sells everything.
 *  Answered by sellerMaySell, never by can(): a licence decides whether money is taken, so it must not pass in shadow
 *  mode nor need the permit signing key (Codex 2026-10-25 partialreview-3da704b3); can() refuses one in every mode
 *  (seller_licence_not_a_feature). The payment function checks the same row itself (migration 0133). */
export const sellerLicenceKey = (productKey: string): string => `${productKey}.resell`;
export const SELLER_LICENCES: ReadonlyMap<string, string> = new Map(PRODUCTS.map((p) => [sellerLicenceKey(p.key), p.key]));
export async function sellerMaySell(store: CanStore, seller: Subject, productKey: string, now = Math.floor(Date.now() / 1000)): Promise<boolean> {
  if (!SELLER_LICENCES.has(sellerLicenceKey(productKey))) return false;
  if (seller.kind === "internal") return true;
  if (seller.kind !== "customer") return false;
  return (await liveRow(store, seller.orgId, productKey, sellerLicenceKey(productKey), now)) !== null;
}

export class EntitlementRequired extends Error {
  readonly status = 403;
  constructor(readonly code: string) { super(`entitlement_required:${code}`); this.name = "EntitlementRequired"; }
}

const MINT = Symbol("grant");
const USED = new WeakSet<object>();
/** Grants whose wallet ran dry on a charge: every seam refuses them from then on (assertGrant reads `allowed`). */
const EXHAUSTED = new WeakSet<object>();
/** Only `can` mints one (the symbol is not exported), so a gateway parameter of this type cannot be faked in code. */
export class Grant {
  constructor(mint: typeof MINT, readonly info: {
    allowed: boolean; shadow: boolean; reason: string | null; featureKey: string; subject: Subject; actor: string;
    limits: Record<string, JsonValue>; maxSpend: number | null; source: PermitPayload["source"] | null; entitlementId: string | null;
  }, private readonly deps: GateDependencies) {
    if (mint !== MINT) throw new EntitlementRequired("forged_grant");
    // readonly/private vanish at runtime: freeze so `(grant as any).info.allowed = true` cannot pass assertGrant.
    // subject is copied: freezing the caller's object would freeze it for them too, and a shared one could be retargeted.
    (info as { subject: Subject }).subject = Object.freeze({ ...info.subject });
    Object.freeze(info.limits); Object.freeze(info); Object.freeze(this);
  }
  get allowed() { return this.info.allowed && !EXHAUSTED.has(this); }
  get shadow() { return this.info.shadow; }
  get reason() { return EXHAUSTED.has(this) ? "no_credits" : this.info.reason; }
  get featureKey() { return this.info.featureKey; }
  get subject() { return this.info.subject; }
  get actor() { return this.info.actor; }
  get limits() { return this.info.limits; }
  get maxSpend() { return this.info.maxSpend; }
  /** Usage metering (ADR 017 §4): every paid seam calls this when the grant reaches paid work; only the first call per
   *  grant records (one entitlement.usage row), so a request's libraries and a job's polls sharing a grant count once.
   *  Never debits and never rejects: the price is charged by the cost logger once the call delivered (report).
   *  `use: true` marks this row as THE use (the charge rows of report / settlePaid carry none): the launcher's 最近使用
   *  counts one use per call from it (app/portal/launcher/RecentSection.tsx). */
  async recordUse(meta: Record<string, JsonValue> = {}): Promise<void> {
    if (USED.has(this)) return;
    USED.add(this);
    await this.report({ meta: { ...meta, use: true } });
  }
  /** `units` = what work already delivered costs (lib/ai/log-ai-call.ts). Credits are debited from the billing account
   *  (on_behalf_of); the audit row always names the actor. A debit needs the caller's idempotencyKey: a retry with a fresh
   *  random key would charge twice. The charge is capped by the permit's max_spend; a wallet short of it is drained to 0
   *  (the result is already out, and can() refuses the next call below minimumCharge) and the rest comes back as
   *  shortfall, and the grant is spent: a request reuses one grant for all its calls, so without that the calls after it
   *  would run free. Never retry with the same key (a top-up between tries would charge want + rest). Only the debit may
   *  throw; once it succeeded an audit failure is logged, never thrown. */
  async report(usage: Usage = {}): Promise<{ charged: number; shortfall: number }> {
    const owed = usage.units ?? 0;
    let charged = 0;
    let shortfall = 0;
    try {
      // Shadow never debits, including an allowed verdict (ADR 017 §4): only enforce moves money.
      if (this.info.source === "credits" && modeFor(this.deps, this.actor) === "enforce" && owed > 0) {
        if (!usage.idempotencyKey) throw new EntitlementRequired("idempotency_key_required");
        charged = await takeCredits(this, this.deps, Math.min(owed, this.info.maxSpend ?? owed), usage.idempotencyKey);
        shortfall = owed - charged;
        if (shortfall > 0) EXHAUSTED.add(this);
      }
    } catch (e) {
      // Shadow never breaks the caller; enforce surfaces a failed debit.
      if (modeFor(this.deps, this.actor) === "enforce") throw e;
      console.warn(`[entitlement] report failed (shadow): ${String(e)}`);
    }
    await safeAudit(this.deps, { event: "entitlement.usage", subject: this.subject, featureKey: this.featureKey, actor: this.actor,
      payload: { units: charged, ...(owed > 0 ? { owed } : {}), source: this.info.source, shadow: this.shadow, ...(usage.meta ?? {}) } });
    return { charged, shortfall };
  }
  /** A call whose price is known before it runs (an image, a video scene) holds its credits first (ADR 017 4b-12): calls
   *  side by side on one wallet (a video's scenes, two tabs) each take theirs up front, so a wallet that runs dry stops
   *  the next call instead of leaving calls already running unpaid. null = the wallet cannot cover the whole price, or
   *  the price is above this permit's max_spend: do not start the call. The hold is a row (0148), so one the app loses
   *  is given back by the daily sweep. A grant that does not pay in credits (or shadow) holds nothing; its settle() is
   *  report(). A failed hold throws. */
  async hold(units: number, id: string = randomUUID()): Promise<Hold | null> {
    const paying = this.info.source === "credits" && modeFor(this.deps, this.actor) === "enforce";
    const want = paying ? Math.max(0, Math.ceil(units)) : 0;
    if (paying && want > 0) {
      if (!this.allowed || want > (this.info.maxSpend ?? Infinity)) return null;
      const taken = await this.deps.hold({ orgId: this.subject.orgId, units: want, idempotencyKey: `ai-call:${id}`, featureKey: this.featureKey });
      if (!taken.ok) return null;
    }
    let settled = false;
    return {
      id, units: want,
      settle: async (owedUnits, meta = {}) => {
        if (settled) throw new Error("hold_already_settled");
        settled = true;
        const owed = Math.max(0, Math.ceil(owedUnits));
        if (!paying) return this.report({ units: owed, idempotencyKey: `ai-call:${id}`, meta });
        return settlePaid(this, this.deps, want, id, owed, meta);
      },
    };
  }
}

// The charge rule both report() and Hold.settle() follow: at most max_spend per call; a wallet short of it is drained to 0
// and the rest is shortfall. Never retry with the same key (a top-up between tries would charge want + rest).
async function takeCredits(grant: Grant, deps: GateDependencies, units: number, key: string): Promise<number> {
  if (units <= 0) return 0;
  const take = (n: number, k: string) => deps.debit({ orgId: grant.subject.orgId, units: n, idempotencyKey: k, featureKey: grant.featureKey });
  const first = await take(units, key);
  if (first.ok) return units;
  if (first.balance <= 0) return 0;
  const rest = Math.min(units, first.balance);
  return (await take(rest, `${key}:rest`)).ok ? rest : 0;
}

/** Hold.settle for a paying grant: keep what was owed, give back the rest of the hold, charge what the hold did not cover. */
async function settlePaid(grant: Grant, deps: GateDependencies, held: number, id: string, owed: number, meta: Record<string, JsonValue>): Promise<{ charged: number; shortfall: number }> {
  const due = Math.min(owed, grant.maxSpend ?? owed);   // held never exceeds max_spend
  const asked = Math.min(due, held);
  // What the ledger really kept: a hold the sweep already gave back whole keeps nothing.
  const kept = held > 0 ? held - await deps.settleHold({ idempotencyKey: `ai-call:${id}`, kept: asked }) : 0;
  const charged = kept + await takeCredits(grant, deps, due - kept, `ai-call:${id}:extra`);
  const shortfall = owed - charged;
  if (shortfall > 0) EXHAUSTED.add(grant);
  await safeAudit(deps, { event: "entitlement.usage", subject: grant.subject, featureKey: grant.featureKey, actor: grant.actor,
    payload: { units: charged, ...(owed > 0 ? { owed } : {}), held, source: "credits", shadow: grant.shadow, ...meta } });
  return { charged, shortfall };
}

const REASONS: Record<string, string> = { no_active_entitlement: "no_entitlement", insufficient_credits: "no_credits" };

type Verdict = { ok: true; limits: Record<string, JsonValue>; maxSpend: number | null; source: PermitPayload["source"]; entitlementId: string | null } | { ok: false; reason: string };

async function decide(subject: Subject, featureKey: string, actor: string, d: GateDependencies): Promise<Verdict> {
  if (BACK_OFFICE_FEATURES.has(featureKey)) {
    return subject.kind === "internal" ? { ok: true, limits: {}, maxSpend: null, source: "comp", entitlementId: null } : { ok: false, reason: "back_office_only" };
  }
  if (subject.kind === "unresolved") return { ok: false, reason: "invalid_subject" };
  const product = PRODUCTS.find((p) => p.features.some((f) => f.feature_key === featureKey));
  if (!product) return { ok: false, reason: "unknown_feature" };
  const binding: PermitBinding = { tenant: subject.orgId, product_key: product.key, feature_key: featureKey, actor, on_behalf_of: subject.orgId };
  const issued = await issuePermit(binding, await d.permit());
  if (issued.allowed === false) return { ok: false, reason: REASONS[issued.reason] ?? issued.reason };
  const payload = verifyPermit(issued.permit, d.publicKeys(), binding);
  return { ok: true, limits: payload.limits, maxSpend: payload.max_spend, source: payload.source, entitlementId: payload.entitlement_id };
}

/** The verdict alone: no audit row, no grant (the usable-features list asks it for many features at once). `source` =
 *  who pays, from the verified permit (contract / comp / credits); null on a refusal. */
export async function verdictOf(subject: Subject, featureKey: string, actor: string, d: GateDependencies): Promise<{ allowed: boolean; reason: string | null; source: PermitPayload["source"] | null }> {
  try {
    const v = await decide(subject, featureKey, actor, d);
    return v.ok === true ? { allowed: true, reason: null, source: v.source } : { allowed: false, reason: v.reason, source: null };
  } catch {
    return { allowed: false, reason: "infrastructure_error", source: null };
  }
}

const safeAudit = async (d: GateDependencies, event: GateEvent) => {
  console.warn(`[entitlement] ${event.event} ${JSON.stringify({ feature_key: event.featureKey, subject: event.subject, actor: event.actor, ...event.payload })}`);
  try { await d.audit(event); } catch (e) { console.warn(`[entitlement] audit failed: ${String(e)}`); }
};

function mint(d: GateDependencies, subject: Subject, featureKey: string, actor: string, v: Verdict | { ok: "shadow"; reason: string }): Grant {
  const base = { featureKey, subject, actor, limits: {}, maxSpend: null, source: null, entitlementId: null };
  if (v.ok === true) return new Grant(MINT, { ...base, allowed: true, shadow: false, reason: null, limits: v.limits, maxSpend: v.maxSpend, source: v.source, entitlementId: v.entitlementId }, d);
  if (v.ok === "shadow") return new Grant(MINT, { ...base, allowed: true, shadow: true, reason: v.reason }, d);
  return new Grant(MINT, { ...base, allowed: false, shadow: false, reason: v.reason }, d);
}

/** A refusal decided before `can()` could run (e.g. naming an org without AuthorizedOrg): same shadow/enforce rule. */
export async function refuseBeforeVerdict(featureKey: string, actor: string, reason: string, d: GateDependencies, subject: Subject = { orgId: "unresolved", kind: "unresolved" }): Promise<Grant> {
  if (modeFor(d, actor) === "enforce") return mint(d, subject, featureKey, actor, { ok: false, reason });
  await safeAudit(d, { event: "entitlement.would_deny", subject, featureKey, actor, payload: { reason } });
  return mint(d, subject, featureKey, actor, { ok: "shadow", reason });
}

/** Infrastructure failure before a verdict existed (subject lookup, DB, keys): shadow logs and allows, enforce refuses. */
export async function gateFailure(featureKey: string, actor: string, error: unknown, d: GateDependencies, subject: Subject = { orgId: "unresolved", kind: "unresolved" }): Promise<Grant> {
  const reason = "infrastructure_error";
  if (modeFor(d, actor) === "enforce") return mint(d, subject, featureKey, actor, { ok: false, reason });
  await safeAudit(d, { event: "entitlement.infra_error", subject, featureKey, actor, payload: { reason, error: String(error).slice(0, 200) } });
  return mint(d, subject, featureKey, actor, { ok: "shadow", reason });
}

export async function can(subject: Subject, featureKey: string, actor: string, deps?: GateDependencies): Promise<Grant> {
  const d = deps ?? (await import("./runtime")).runtimeGateDependencies();
  // A seller licence is never a usage grant: refused in every mode, so shadow cannot wave a payment through (sellerMaySell).
  if (SELLER_LICENCES.has(featureKey)) return mint(d, subject, featureKey, actor, { ok: false, reason: "seller_licence_not_a_feature" });
  let verdict: Verdict;
  try {
    verdict = await decide(subject, featureKey, actor, d);
  } catch (error) {
    return gateFailure(featureKey, actor, error, d, subject);
  }
  if (verdict.ok === true || modeFor(d, actor) === "enforce") return mint(d, subject, featureKey, actor, verdict);
  await safeAudit(d, { event: "entitlement.would_deny", subject, featureKey, actor, payload: { reason: verdict.reason } });
  return mint(d, subject, featureKey, actor, { ok: "shadow", reason: verdict.reason });
}

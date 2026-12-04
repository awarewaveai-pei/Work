// Member tags into aware-wave.com (M4, ADR 021 D3; ADR 017 §0b crm: fluentcrm). One way, app -> WordPress:
//   1. the store plugin's signed POST /wp-json/aware-wave-store/v1/member-sync gives a TEST unit's members the TEST role
//      (aware-wave-store includes/MemberSync.php) and answers each member's WordPress email;
//   2. each member's FluentCRM contact gets the member tags (member-tags.ts) through the bridge, with the managed prefix:
//      every tag starting with MANAGED_TAG_PREFIX is this system's and is REPLACED by the computed set; tags outside the
//      prefix (typed by hand in FluentCRM) are never touched (wp-bridge ContactUpserter, >= 0.24.0).
// Tags come from data only. A read that fails or is cut short stops the whole run before any write: with replacement, a
// missing input would detach correct tags. Never creates a sequence or sends mail; an unsubscribed contact stays so; a
// contact this sync creates is transactional, never subscribed (an existing contact's status is not changed).
import { createHash, createHmac, randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { AWARE_WAVE_KEY_ID, findSiteByKeyId } from "@/lib/payments/sites";
import { listBridgeClientsWithRegistered, wpSiteKey, type BridgeClient } from "@/lib/payments/woo";
import { upsertContact } from "@/lib/crm/fluentcrm";
import { checkProductionChangeAllowed } from "@/lib/system-modes/production-change-gate";
import { BLOCKED_CHANGE_CODE } from "@/lib/system-modes/blocked-change";
import { PRODUCTS } from "@/lib/portal/products";
import { billingLedger, type BillingLedger } from "./tables";
import { lowCredits, LOW_CREDITS_LABEL, memberTags, WAY_LABELS, type MemberTags } from "./member-tags";
import { readExtras, type Extras } from "./member-tags-reads";

/** The one prefix that marks a FluentCRM tag as this system's (C D3: computed, never typed). */
export const MANAGED_TAG_PREFIX = "AW·";
/** The status of a FluentCRM contact this sync creates: never subscribed (syncing tags is not marketing consent). */
export const MEMBER_CONTACT_STATUS = "transactional" as const;

/** The FluentCRM tags of one member: role, each 「產品／方式」 pair, each way, and 點數快用完 when `low`. Sorted, so the same
 *  data = the same list. Only a missing tag is attached, so FluentCRM's 點數快用完 automation mails once per drop. */
export function crmTags(t: MemberTags, low = false): string[] {
  const titles = new Set<string>([t.role, ...t.pairs.map((p) => p.label), ...t.ways.map((w) => WAY_LABELS[w]), ...(low ? [LOW_CREDITS_LABEL] : [])].map((x) => `${MANAGED_TAG_PREFIX}${x}`));
  return [...titles].sort();
}

export function memberSyncSignature(secret: string, ts: number, body: string): string {
  return createHmac("sha256", secret).update(`awarewave-member-sync-v1\n${ts}\n${createHash("sha256").update(body).digest("hex")}`).digest("base64");
}

type LedgerRow = BillingLedger["rows"][number];
type Env = Record<string, string | undefined>;
const LEDGER_PAGE = 200;
const LEDGER_MAX_PAGES = 50;
const IDENTITIES_MAX = 500;   // = the store route's MAX_MEMBERS

export interface MemberCrmDeps {
  db: SupabaseClient;
  env?: Env;
  fetchImpl?: typeof fetch;
  upsert?: typeof upsertContact;
  bridgeClients?: (db: SupabaseClient) => Promise<BridgeClient[]>;
  ledger?: (db: SupabaseClient) => Promise<{ rows: LedgerRow[]; partial: boolean }>;
  extras?: (db: SupabaseClient) => Promise<{ extras: Extras; failed: boolean }>;
  gate?: typeof checkProductionChangeAllowed;
  now?: () => number;
  nonce?: () => string;
  /** Called once per member right after its writes (the route records the audit row here). */
  onMember?: (m: MemberCrmRow) => Promise<void>;
}
export interface MemberCrmRow { organizationId: string; wpUserId: number; test: boolean; roleChanged: boolean; tags: string[]; tagsAttached?: number; tagsDetached?: number; error?: string }
export type MemberCrmResult =
  | { ok: true; members: MemberCrmRow[]; missing: number[]; skipped: Array<{ organizationId: string; reason: string }> }
  | { ok: false; error: string; blockedMode?: string };

async function allLedger(db: SupabaseClient): Promise<{ rows: LedgerRow[]; partial: boolean }> {
  const rows: LedgerRow[] = [];
  for (let page = 0; page < LEDGER_MAX_PAGES; page++) {
    const got = await billingLedger({ filter: "all", query: "", limit: LEDGER_PAGE, offset: page * LEDGER_PAGE }, db);
    rows.push(...got.rows);
    if (got.rows.length < LEDGER_PAGE || rows.length >= got.matching) return { rows, partial: false };
  }
  return { rows, partial: true };
}

const productName = (key: string) => PRODUCTS.find((p) => p.key === key)?.name ?? key;

/** Sync every aware-wave.com member (or one unit's) into FluentCRM tags and the TEST role. Staff button
 *  (/api/ops/member-crm-sync) and the hourly host schedule (/api/internal/crm/member-sync). */
export async function syncMemberCrm(opts: { organizationId?: string }, deps: MemberCrmDeps): Promise<MemberCrmResult> {
  const { db } = deps;
  const env = deps.env ?? process.env;
  const site = await findSiteByKeyId(db, AWARE_WAVE_KEY_ID);
  if (!site || site.status !== "active") return { ok: false, error: "site_not_active" };
  if (site.verifyAlg !== "hmac-env" || !site.envVar || !env[site.envVar]) return { ok: false, error: "site_secret_unset" };
  const base = `https://${site.host}`;
  const bridge = (await (deps.bridgeClients ?? ((d) => listBridgeClientsWithRegistered(d)))(db)).find((c) => wpSiteKey(c.baseUrl) === wpSiteKey(base));
  if (!bridge) return { ok: false, error: "no_bridge" };
  // A write into aware-wave.com: the system-mode gate of the site's own account first (the store call is not a bridge call)
  const gate = deps.gate ? await deps.gate(db, site.sellerOrganizationId) : await checkProductionChangeAllowed(db, site.sellerOrganizationId);
  if (!gate.allowed) return { ok: false, error: BLOCKED_CHANGE_CODE, blockedMode: String(gate.mode) };

  let q = db.from("customer_identities").select("organization_id,external_id").eq("site_id", site.id).eq("provider", "awarewave-wp");
  if (opts.organizationId) q = q.eq("organization_id", opts.organizationId);
  const ids = await q.limit(IDENTITIES_MAX + 1);
  if (ids.error) return { ok: false, error: "identities_read_failed" };
  const identities = (ids.data ?? []) as Array<{ organization_id: string; external_id: string }>;
  if (identities.length > IDENTITIES_MAX) return { ok: false, error: "too_many_members" };
  if (identities.length === 0) return { ok: true, members: [], missing: [], skipped: [] };

  const [ledger, ex] = await Promise.all([(deps.ledger ?? allLedger)(db), (deps.extras ?? readExtras)(db)]);
  if (ledger.partial || ex.failed || ex.extras.partial) return { ok: false, error: "tags_incomplete" };
  const accounts = new Map(ledger.rows.map((r) => [r.organization_id, r]));

  const planned: MemberCrmRow[] = [];
  const skipped: Array<{ organizationId: string; reason: string }> = [];
  for (const i of identities) {
    const wpUserId = Number(i.external_id);
    const r = accounts.get(i.organization_id);
    if (!Number.isInteger(wpUserId) || wpUserId < 1) { skipped.push({ organizationId: i.organization_id, reason: "bad_external_id" }); continue; }
    if (!r || r.kind === "internal") { skipped.push({ organizationId: i.organization_id, reason: r ? "internal_account" : "no_billing_account" }); continue; }
    const t = memberTags({
      kind: r.kind, contracts: r.contracts, balance: r.balance,
      operations: ex.extras.operations.get(r.organization_id) ?? [],
      buyouts: ex.extras.buyouts.get(r.organization_id) ?? [],
      entitlements: [...(ex.extras.held.get(r.organization_id) ?? []), ...(ex.extras.resell.get(r.organization_id) ?? [])],
    }, productName);
    planned.push({ organizationId: i.organization_id, wpUserId, test: t.role === "TEST", roleChanged: false, tags: crmTags(t, lowCredits({ role: t.role, balance: r.balance, spent30d: r.spent_30d })) });
  }
  if (planned.length === 0) return { ok: true, members: [], missing: [], skipped };

  // One member at a time: its store call (TEST role + its email), then its contact, then onMember (the route's audit
  // row) -- a run killed half way leaves no written member without its audit.
  const secret = env[site.envVar]!;
  const bridgeId = bridge.id;
  const upsert = deps.upsert ?? upsertContact;
  const missing: number[] = [];
  for (const m of planned) {
    await syncOne(m);
    if (deps.onMember) await deps.onMember(m);
  }
  return { ok: true, members: planned, missing, skipped };

  async function syncOne(m: MemberCrmRow): Promise<void> {
    // 1. TEST role and the member's email on that site. The nonce makes every request's signature new (the store
    //    accepts a signature once), so a second run within the same second is not refused as a replay.
    const body = JSON.stringify({ members: [{ wp_user_id: m.wpUserId, test: m.test }], nonce: (deps.nonce ?? randomUUID)() });
    const ts = Math.floor((deps.now ?? Date.now)() / 1000);
    let answer: { ok?: boolean; users?: Array<{ wp_user_id?: unknown; email?: unknown; changed?: unknown }>; missing?: unknown[]; skipped?: unknown[] };
    try {
      const res = await (deps.fetchImpl ?? fetch)(`${base}/wp-json/aware-wave-store/v1/member-sync`, {
        method: "POST", body, cache: "no-store", signal: AbortSignal.timeout(20_000),
        headers: { "content-type": "application/json", "X-AwareWave-Member-Sync-Timestamp": String(ts), "X-AwareWave-Member-Sync-Signature": memberSyncSignature(secret, ts, body) },
      });
      if (!res.ok) { m.error = `member_sync_http_${res.status}`; return; }
      answer = await res.json();
    } catch { m.error = "member_sync_unreachable"; return; }
    if (answer.ok !== true || !Array.isArray(answer.users)) { m.error = "member_sync_bad_body"; return; }
    const listed = (xs: unknown) => Array.isArray(xs) && xs.map(Number).includes(m.wpUserId);
    if (listed(answer.skipped)) { m.error = "not_customer_role"; return; }   // an admin (or admin + customer): the store left it alone
    if (listed(answer.missing)) { m.error = "no_wp_user"; missing.push(m.wpUserId); return; }
    const u = answer.users.find((x) => Number(x.wp_user_id) === m.wpUserId);
    if (!u || typeof u.email !== "string" || !u.email.includes("@")) { m.error = "member_sync_bad_body"; return; }
    m.roleChanged = u.changed === true;

    // 2. FluentCRM tags, the managed set replaced. A member-tag sync holds no marketing consent: a contact it creates is
    //    transactional (campaigns never select it).
    const r = await upsert({ email: u.email, tags: m.tags, managed_tag_prefix: MANAGED_TAG_PREFIX, new_contact_status: MEMBER_CONTACT_STATUS }, { clientId: bridgeId });
    if (r.ok === false) { m.error = r.error; return; }
    if (r.value.status !== "committed") { m.error = r.value.reason ?? r.value.status; return; }
    // an older bridge ignores the prefix and only adds: say so instead of reporting a replacement that did not happen
    if (typeof r.value.tags_attached !== "number") { m.error = "bridge_ignores_managed_prefix"; return; }
    m.tagsAttached = r.value.tags_attached; m.tagsDetached = r.value.tags_detached ?? 0;
  }
}

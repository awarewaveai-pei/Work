import { PRODUCTS } from "@/lib/portal/products";
import { getSupabaseWriteClient } from "@/lib/supabase-server";
import { creditsForCost } from "./ledger";
import { EntitlementRequired, type GateDependencies, type Grant } from "./can";
import { runForOrg } from "./grant";
import { resolveSubject, type SubjectStore } from "./subject";

// Usage a separate product service delivered (ADR 017 §4; the issuer.ts counterpart): the service asked for a permit
// before the work, and reports here once it succeeded. The charge goes through the same Grant.report every next-admin
// seam uses (one entitlement.usage row; credits debited from the billing account in enforce, never in shadow).
// Idempotent per job: the debit key is `<product>-job:<jobId>`, so a retried report never charges twice.
// Enforce or shadow follows the person (billingActor), not the service's actor prefix.
// `ask` = the product's own table of literal grantFor calls (registry-code.test.ts reads literal keys); null = not paid.

type Answer = { status: number; body: { ok: true; charged: number; shortfall: number } | { ok: false; reason: string } };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const JOB = /^[A-Za-z0-9._:-]{1,128}$/;

/** The auth account's server-set kind (app_metadata, as middleware.ts resolveTenantFromMeta); null = no such account. */
export type AccountKind = { userKind: string; orgId: string } | null;
export type AccountLookup = (userId: string) => Promise<AccountKind>;
const authAccountKind: AccountLookup = async (userId) => {
  const db = getSupabaseWriteClient();
  if (!db) throw new Error("auth_db_unavailable");
  const { data, error } = await db.auth.admin.getUserById(userId);
  if (error) { if (error.status === 404) return null; throw error; }
  const meta = (data.user?.app_metadata ?? {}) as Record<string, unknown>;
  return data.user ? { userKind: String(meta.user_kind ?? "").toLowerCase(), orgId: typeof meta.org_id === "string" ? meta.org_id.trim() : "" } : null;
};

/** The actor the charge runs as. A client member of this billing account becomes `client:<org>:<user>` (requestActor's
 *  form), so modeFor gives it the real verdict and debit as when it uses the app itself; anyone else keeps the service
 *  actor (staff: ENTITLEMENT_MODE). Decided from the auth account the app looks up, never from what the service says. */
async function billingActor(productKey: string, actor: string, org: string, lookup: AccountLookup, subjects?: SubjectStore): Promise<string | "outside_org"> {
  const userId = actor.slice(productKey.length + 1);
  if (!UUID.test(userId)) return actor;
  const account = await lookup(userId);
  if (account?.userKind !== "client") return actor;
  // A client bills only its own account (the VW session binds it there); another account's member is refused, not shadowed.
  if (!account.orgId || (await resolveSubject({ orgId: account.orgId }, subjects)).orgId !== org) return "outside_org";
  return `client:${account.orgId}:${userId}`;
}

export async function reportForService(productKey: string, input: unknown, ask: (featureKey: string) => (() => Promise<Grant>) | null,
  opts: { deps?: GateDependencies; subjects?: SubjectStore; accounts?: AccountLookup } = {}): Promise<Answer> {
  const refuse = (status: number, reason: string): Answer => ({ status, body: { ok: false, reason } });
  const body = (input ?? {}) as Record<string, unknown>;
  const { organization_id: org, feature_key: featureKey, actor, job_id: jobId, cost_usd: cost } = body;
  if (typeof org !== "string" || !UUID.test(org) || typeof featureKey !== "string" || typeof actor !== "string" || typeof jobId !== "string" || !JOB.test(jobId))
    return refuse(400, "invalid_request");
  if (typeof cost !== "number" || !Number.isFinite(cost) || cost < 0 || cost > 10_000) return refuse(400, "invalid_cost");
  if (!actor.startsWith(`${productKey}:`) || actor.length <= productKey.length + 1) return refuse(400, "actor_outside_product");
  if (!PRODUCTS.find((p) => p.key === productKey)?.features.some((f) => f.feature_key === featureKey)) return refuse(400, "feature_outside_product");
  const asker = ask(featureKey);
  if (!asker) return refuse(400, "feature_not_metered");
  try {
    const payer = await billingActor(productKey, actor, org, opts.accounts ?? authAccountKind, opts.subjects);
    if (payer === "outside_org") return refuse(403, "actor_outside_org");
    const result = await runForOrg(org, payer, async () => {
      const grant = await asker();   // inside runForOrg: bills `org` as `payer`
      const meta = { job_id: jobId, cost_usd: cost, ...(payer !== actor ? { service_actor: actor } : {}) };
      await grant.recordUse(meta);
      return grant.report({ units: creditsForCost(cost), idempotencyKey: `${productKey}-job:${jobId}`, meta });
    }, opts);
    return { status: 200, body: { ok: true, ...result } };
  } catch (error) {
    // Refused at report time (enforce): the wallet ran dry after the permit; the delivered work stays uncharged.
    if (error instanceof EntitlementRequired) return refuse(403, error.code);
    console.warn(`[entitlement] service usage failed: ${String(error).slice(0, 200)}`);
    return refuse(503, "infrastructure_error");
  }
}

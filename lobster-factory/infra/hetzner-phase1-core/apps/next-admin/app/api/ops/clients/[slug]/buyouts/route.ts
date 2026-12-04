import { NextResponse } from "next/server";
import { canWriteTenantConfig, resolveOpsRole } from "@/lib/ops-role";
import { staffOnly } from "@/lib/tenant-guard";
import { staffGrantOf, staffMayUseTool, staffUnrestricted } from "@/lib/staff-access";
import { recordOpsAudit } from "@/lib/ops-audit";
import { isCustomerKind, requestActor, resolveSubject } from "@/lib/entitlements/subject";
import { liveBuyouts, retireBuyout, setBuyout } from "@/lib/entitlements/buyouts";
import { HUB_TAB_TOOL } from "@/app/(shell)/ops/clients/[slug]/hub-tab-tools";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ slug: string }> };
const fail = (status: number, error: string) => NextResponse.json({ ok: false, error }, { status });

async function authorize(request: Request, context: Ctx, write: boolean) {
  const denied = staffOnly(request);
  if (denied) return { denied };
  const who = resolveOpsRole(request);
  const grant = staffGrantOf(request.headers);
  if ((write && !canWriteTenantConfig(who.role)) || (!staffUnrestricted(grant) && !staffMayUseTool(grant!, HUB_TAB_TOOL["帳務"])))
    return { denied: fail(403, "forbidden_role") };
  const { slug } = await context.params;
  const account = await resolveSubject({ slug }).catch(() => null);
  if (!account) return { denied: fail(404, "client_not_found") };
  if (!isCustomerKind(account.kind)) return { denied: fail(409, "internal_account") };
  return { account, who, slug };
}

export async function GET(request: Request, context: Ctx) {
  const auth = await authorize(request, context, false);
  if (auth.denied) return auth.denied;
  try { return NextResponse.json({ ok: true, buyouts: await liveBuyouts(auth.account!.orgId) }); }
  catch { return fail(503, "db_error"); }
}

export async function PUT(request: Request, context: Ctx) {
  const auth = await authorize(request, context, true);
  if (auth.denied) return auth.denied;
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (typeof body?.product !== "string" || typeof body.domain !== "string" || typeof body.installedOn !== "string" ||
      !(body.updatesUntil == null || typeof body.updatesUntil === "string")) return fail(400, "invalid_body");
  try {
    const result = await setBuyout({ accountId: auth.account!.orgId, productKey: body.product, domain: body.domain,
      installedOn: body.installedOn, updatesUntil: typeof body.updatesUntil === "string" ? body.updatesUntil : null, actor: requestActor(request) });
    if (result !== "set") return fail(result === "unknown_product" || result.startsWith("invalid_") ? 400 : 409, result);
    await recordOpsAudit(auth.account!.orgId, auth.who!.role, auth.who!.source, "client_buyout_set", {
      slug: auth.slug, product: body.product, actor_user_id: request.headers.get("x-ops-user-id")?.trim() || null,
    });
    return NextResponse.json({ ok: true });
  } catch { return fail(503, "db_error"); }
}

export async function DELETE(request: Request, context: Ctx) {
  const auth = await authorize(request, context, true);
  if (auth.denied) return auth.denied;
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (typeof body?.product !== "string") return fail(400, "invalid_body");
  try {
    const result = await retireBuyout({ accountId: auth.account!.orgId, productKey: body.product, actor: requestActor(request) });
    if (result !== "retired") return fail(result === "not_found" ? 404 : 400, result);
    await recordOpsAudit(auth.account!.orgId, auth.who!.role, auth.who!.source, "client_buyout_retired", {
      slug: auth.slug, product: body.product, actor_user_id: request.headers.get("x-ops-user-id")?.trim() || null,
    });
    return NextResponse.json({ ok: true });
  } catch { return fail(503, "db_error"); }
}

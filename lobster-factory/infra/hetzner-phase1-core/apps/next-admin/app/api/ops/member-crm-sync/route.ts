// POST /api/ops/member-crm-sync {organizationId?} -- owner/admin staff push the member tags into aware-wave.com's FluentCRM
// and the TEST role into its WordPress (M4; lib/entitlements/member-crm-sync.ts). No body / no organizationId = every
// member. Also run every hour by the host schedule (app/api/internal/crm/member-sync). Each member gets its audit row as soon as its writes are done; the answer
// carries no email.
import { NextResponse } from "next/server";
import { getSupabaseWriteClient } from "@/lib/supabase-server";
import { staffAdmin } from "@/lib/accounts/client-route-guards";
import { recordOpsAudit } from "@/lib/ops-audit";
import { syncMemberCrm } from "@/lib/entitlements/member-crm-sync";
import { blockedChangeResponse } from "@/lib/system-modes/blocked-change";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: Request): Promise<Response> {
  const staff = staffAdmin(request);
  if (staff instanceof Response) return staff;
  let body: Record<string, unknown> = {};
  const text = await request.text();
  if (text.trim()) {
    try { body = JSON.parse(text) as Record<string, unknown>; } catch { return NextResponse.json({ ok: false, error: "invalid_json" }, { status: 400 }); }
  }
  const organizationId = typeof body.organizationId === "string" ? body.organizationId.trim() : "";
  if (organizationId && !UUID.test(organizationId)) return NextResponse.json({ ok: false, error: "organizationId must be a uuid" }, { status: 400 });
  const db = getSupabaseWriteClient();
  if (!db) return NextResponse.json({ ok: false, error: "supabase_not_configured" }, { status: 503 });

  // the audit row is written as each member finishes, not after the batch: a run killed half way keeps every write audited
  const result = await syncMemberCrm(organizationId ? { organizationId } : {}, {
    db,
    onMember: (m) => recordOpsAudit(m.organizationId, staff.role, staff.source, "member_crm_synced", {
      actor_user_id: staff.actorUserId, wp_user_id: m.wpUserId, test: m.test, role_changed: m.roleChanged,
      tags: m.tags, tags_attached: m.tagsAttached ?? null, tags_detached: m.tagsDetached ?? null, error: m.error ?? null,
    }),
  });
  if (result.ok === false) return result.blockedMode ? blockedChangeResponse(result.blockedMode) : NextResponse.json(result, { status: 502 });
  return NextResponse.json(result, { status: result.members.some((m) => m.error) ? 207 : 200 });
}

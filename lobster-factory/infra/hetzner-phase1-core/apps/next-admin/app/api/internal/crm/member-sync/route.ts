// POST /api/internal/crm/member-sync -- the hourly host schedule (scripts/cron.d/awarewave-schedules, crm_member_sync) runs
// the same member sync as the staff button (/api/ops/member-crm-sync): FluentCRM member tags, among them AW·點數快用完,
// follow the wallets within the hour. An audit row only for a member whose tags changed or that failed, so the hourly
// run does not bury the audit log.
import { NextResponse } from "next/server";
import { timingSafeEqual } from "@/lib/security/timingSafeEqual";
import { getSupabaseWriteClient } from "@/lib/supabase-server";
import { recordOpsAudit } from "@/lib/ops-audit";
import { syncMemberCrm } from "@/lib/entitlements/member-crm-sync";
import { blockedChangeResponse } from "@/lib/system-modes/blocked-change";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  const expected = process.env.SCHEDULE_INGEST_TOKEN;
  const bearer = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!expected || !bearer || !timingSafeEqual(bearer, expected)) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }
  const db = getSupabaseWriteClient();
  if (!db) return NextResponse.json({ ok: false, error: "supabase_not_configured" }, { status: 503 });
  const result = await syncMemberCrm({}, {
    db,
    onMember: async (m) => {
      if (!m.error && !m.roleChanged && !m.tagsAttached && !m.tagsDetached) return;
      await recordOpsAudit(m.organizationId, "system", "schedule", "member_crm_synced", {
        wp_user_id: m.wpUserId, test: m.test, role_changed: m.roleChanged, tags: m.tags,
        tags_attached: m.tagsAttached ?? null, tags_detached: m.tagsDetached ?? null, error: m.error ?? null,
      });
    },
  });
  if (result.ok === false) return result.blockedMode ? blockedChangeResponse(result.blockedMode) : NextResponse.json(result, { status: 502 });
  // a member with no WordPress user (deleted there) is not a failure of the schedule; any other member error is
  const failed = result.members.filter((m) => m.error && m.error !== "no_wp_user").length;
  return NextResponse.json({ ok: failed === 0, members: result.members.length, failed, skipped: result.skipped.length }, { status: failed === 0 ? 200 : 207 });
}

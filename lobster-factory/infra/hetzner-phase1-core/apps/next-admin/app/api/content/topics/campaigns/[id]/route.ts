// PATCH /api/content/topics/campaigns/[id]  { action: "pause"|"resume"|"end" } -- a person stops, restarts or ends a content
// campaign (lib/content/topics/campaigns.ts). A paused or ended campaign is not applied to the months the schedule plans
// next; topics already proposed stay. Only the status the page showed moves (409 when it changed meanwhile).
import { NextResponse } from "next/server";
import { resolveOpsRole, canCreateAiImageJob } from "@/lib/ops-role";
import { canAccessOrg } from "@/lib/tenant-guard";
import { getSupabaseWriteClient } from "@/lib/supabase-server";
import { campaignById, canMoveCampaign, setCampaignStatus, type CampaignStatus } from "@/lib/content/topics/campaigns";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TARGET: Record<string, CampaignStatus> = { pause: "paused", resume: "active", end: "done" };

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const { role } = resolveOpsRole(req);
  if (!canCreateAiImageJob(role)) return new NextResponse("forbidden", { status: 403 });
  const { id } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return NextResponse.json({ ok: false, error: "campaign not found" }, { status: 404 });
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return new NextResponse("invalid json", { status: 400 }); }
  const to = typeof b.action === "string" ? TARGET[b.action] : undefined;
  if (!to) return NextResponse.json({ ok: false, error: "action must be pause, resume or end" }, { status: 400 });
  const sb = getSupabaseWriteClient();
  if (!sb) return NextResponse.json({ ok: false, error: "Supabase not configured" }, { status: 503 });
  try {
    const c = await campaignById(sb, id);
    if (!c || !canAccessOrg(req, c.organization_id)) return NextResponse.json({ ok: false, error: "campaign not found" }, { status: 404 });
    if (!canMoveCampaign(c.status, to)) return NextResponse.json({ ok: false, error: `campaign is ${c.status}` }, { status: 409 });
    const moved = await setCampaignStatus(sb, c, to);
    if (!moved) return NextResponse.json({ ok: false, error: "有人剛改過，請重新整理。" }, { status: 409 });
    return NextResponse.json({ ok: true, campaign: moved });
  } catch (e) {
    console.error("[content/topics/campaigns/[id]] failed:", e);
    return NextResponse.json({ ok: false, error: "campaign could not be changed" }, { status: 500 });
  }
}

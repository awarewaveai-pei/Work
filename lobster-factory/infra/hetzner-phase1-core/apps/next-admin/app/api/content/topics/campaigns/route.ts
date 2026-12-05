// GET  /api/content/topics/campaigns?siteId=   a site's content campaigns and each month's progress (lib/content/topics/campaigns.ts)
// POST /api/content/topics/campaigns  { siteId, period: "month"|"quarter"|"year", startMonth: "YYYY-MM", theme?, topicsPerMonth? }
//   sets a campaign up (DESIGN.md §5 D5). Months are still proposed one at a time by the schedule (plan-due.ts B9); a
//   campaign starting this (Taipei) month is proposed now through the manual path (proposeMonth, one paid call, content.plan)
//   unless the month already has a proposal (plan-due B1), which keeps its topics.
//   A campaign overlapping one of the site's active or paused campaigns is refused (409): one month, one campaign.
//   A campaign covering a month that already has a proposal (plan-due B1: schedule or 「AI 提案本月題目」) is refused (409,
//   the months named): that month's topics were planned without the campaign and some may be reviewed already; the
//   campaign never rewrites them, and the schedule would skip the month, so the campaign starts after it instead.
import { NextResponse } from "next/server";
import { resolveOpsRole, canCreateAiImageJob } from "@/lib/ops-role";
import { canAccessOrg } from "@/lib/tenant-guard";
import { getSupabaseWriteClient } from "@/lib/supabase-server";
import { withFeature } from "@/lib/entitlements/grant";
import type { Grant } from "@/lib/entitlements/can";
import { requestActor } from "@/lib/entitlements/subject";
import { loadSiteBrand } from "@/lib/content/brand-voice-store";
import { planAsker, proposeMonth } from "@/lib/content/topics/plan";
import { planDueDeps } from "@/lib/content/topics/plan-due";
import { monthKey, taipeiParts } from "@/lib/content/topics/store";
import { campaignMonths, campaignProgress, insertCampaign, listCampaigns, parseCampaignInput, planOf, proposedMonthsOf } from "@/lib/content/topics/campaigns";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// as topics/plan: one Opus call when the campaign starts this month; under Cloudflare's 100s cut
export const maxDuration = 90;

const taipeiMonth = () => monthKey(taipeiParts(new Date().toISOString()).month);

export async function GET(req: Request): Promise<Response> {
  const { role } = resolveOpsRole(req);
  if (!canCreateAiImageJob(role)) return new NextResponse("forbidden", { status: 403 });
  const siteId = new URL(req.url).searchParams.get("siteId")?.trim() ?? "";
  if (!siteId) return NextResponse.json({ ok: false, error: "siteId required" }, { status: 400 });
  const sb = getSupabaseWriteClient();
  if (!sb) return NextResponse.json({ ok: false, error: "Supabase not configured" }, { status: 503 });
  try {
    const site = await loadSiteBrand(sb, siteId);
    if (!site?.organizationId || !canAccessOrg(req, site.organizationId)) return NextResponse.json({ ok: false, error: "site not found" }, { status: 404 });
    const campaigns = (await listCampaigns(sb, siteId)).filter((c) => c.organization_id === site.organizationId);
    const proposed = await proposedMonthsOf(sb, campaigns.map((c) => c.id));
    const now = taipeiMonth();
    return NextResponse.json({ ok: true, month: now, campaigns: campaigns.map((c) => ({ ...c, progress: campaignProgress(c, proposed[c.id] ?? [], now) })) });
  } catch (e) {
    console.error("[content/topics/campaigns] list failed:", e);
    return NextResponse.json({ ok: false, error: "campaigns could not be read" }, { status: 500 });
  }
}

export const POST = withFeature("content.plan", handlePost);
async function handlePost(req: Request, grant: Grant): Promise<Response> {
  const { role } = resolveOpsRole(req);
  if (!canCreateAiImageJob(role)) return new NextResponse("forbidden", { status: 403 });
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return new NextResponse("invalid json", { status: 400 }); }
  const siteId = typeof b.siteId === "string" ? b.siteId.trim() : "";
  const now = taipeiMonth();
  const input = parseCampaignInput(b, now);
  if ("error" in input) return NextResponse.json({ ok: false, error: input.error }, { status: 400 });
  if (!siteId) return NextResponse.json({ ok: false, error: "siteId required" }, { status: 400 });
  const sb = getSupabaseWriteClient();
  if (!sb) return NextResponse.json({ ok: false, error: "Supabase not configured" }, { status: 503 });
  const { startMonth, period, theme, topicsPerMonth } = input.value;
  try {
    const site = await loadSiteBrand(sb, siteId);
    if (!site?.organizationId || !canAccessOrg(req, site.organizationId)) return NextResponse.json({ ok: false, error: "site not found" }, { status: 404 });
    const months = new Set(campaignMonths({ start_month: startMonth, period }));
    const clash = (await listCampaigns(sb, siteId)).find((c) => c.status !== "done" && campaignMonths(c).some((m) => months.has(m)));
    if (clash) return NextResponse.json({ ok: false, error: `這段期間已有內容活動（${clash.start_month.slice(0, 7)} 起），先結束它再建立。` }, { status: 409 });
    const actor = requestActor(req);
    const due = planDueDeps(sb, site.organizationId, actor);
    const planned: string[] = [];
    for (const m of months) if (await due.hasProposal(siteId, m)) planned.push(m.slice(0, 7));
    if (planned.length) {
      return NextResponse.json({ ok: false, error: `${planned.join("、")} 已經提案過，活動不會改動那些題目；請從其後的月份開始。`, plannedMonths: planned }, { status: 409 });
    }
    const campaign = await insertCampaign(sb, { organization_id: site.organizationId, site_id: siteId, start_month: startMonth, period, theme,
      topics_per_month: topicsPerMonth, created_by: actor });
    if (startMonth !== now) return NextResponse.json({ ok: true, campaign, added: 0 });
    // proposed between the check above and here (the schedule's firing): not proposed again, no second paid call
    if (await due.hasProposal(siteId, startMonth)) {
      return NextResponse.json({ ok: true, campaign, added: 0, planError: "活動已建立；本月已經提案過，不再重提，下個月起照活動設定提案。" });
    }
    // this month is proposed now (the manual path); a failure leaves the campaign, and the schedule's next try plans the month
    try {
      const topics = await proposeMonth(sb, { organizationId: site.organizationId, siteId, month: startMonth, actor, campaign: planOf(campaign) },
        planAsker(grant, "/api/content/topics/campaigns", role));
      return NextResponse.json({ ok: true, campaign, added: topics.length });
    } catch (e) {
      console.error("[content/topics/campaigns] first month plan failed:", e);
      return NextResponse.json({ ok: true, campaign, added: 0, planError: "活動已建立，但本月提案失敗；排程會再試，也可以在五步驟頁按「AI 提案本月題目」。" });
    }
  } catch (e) {
    console.error("[content/topics/campaigns] create failed:", e);
    return NextResponse.json({ ok: false, error: "campaign could not be created" }, { status: 500 });
  }
}

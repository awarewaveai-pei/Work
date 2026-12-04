// /api/content/topics -- a site's topic queue (migration 0121; lib/content/topics/store.ts).
//   GET  ?siteId&month=YYYY-MM[&folders=1][&channels=1]  the site's organization's topics of that month (+ its knowledge-base
//        folders, offered as topic sources on the page; + channels: the writer keys of its connected channels an article with
//        social posts writes for, the 交付外部稿件 form's text boxes, W2)
//   POST { siteId, month, title, keyword, angle?, day?, hour?, formats?, source?: "manual"|"kb", sourceRef? }  one proposed
//        topic; day and hour are Taipei time (hour default 9)
//   POST { siteId, month, keywords: string[], fromDay?, hour?, formats? }  one manual topic per line (max MAX_BULK_TOPICS),
//        dates spread from fromDay to month end; answers { added, skipped: keywords already planned that month }
//   GET also answers dailyCap: how many topics the brand may start a day (its content_pipeline limit on /ops/schedules),
//       and youtubePrivacy: { topicId: "public"|"unlisted"|"mixed"|null } for reviewed topics with a YouTube draft to send
//       (the draft's own privacy, which 發布's confirmation names; youtube-draft-privacy.ts)
// The site decides the organization; the caller must be allowed on it (canAccessOrg), or the answer is 404.
import { NextResponse } from "next/server";
import { resolveOpsRole, canCreateAiImageJob } from "@/lib/ops-role";
import { canAccessOrg } from "@/lib/tenant-guard";
import { getSupabaseWriteClient } from "@/lib/supabase-server";
import { requestActor } from "@/lib/entitlements/subject";
import { loadSiteBrand } from "@/lib/content/brand-voice-store";
import { listFolders } from "@/lib/kb/folders";
import { daysIn, fromTaipei, isMonth, listTopics, MAX_BULK_TOPICS, monthKey, normalizeFormats, proposeTopics, spreadDays } from "@/lib/content/topics/store";
import { DAILY_START_CAP } from "@/lib/content/topics/tick";
import { topicTargets } from "@/lib/content/topics/lanes";
import { listAccounts } from "@/lib/social/store";
import { writerKeysFor } from "@/lib/social/write-posts";
import { storedDailyLimit } from "@/lib/schedules/store";
import { youtubeDraftPrivacies } from "@/lib/content/topics/youtube-draft-privacy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The site's organization when the caller may act on it; otherwise the response to return. */
async function siteOrg(req: Request, siteId: string) {
  const sb = getSupabaseWriteClient();
  if (!sb) return { res: NextResponse.json({ ok: false, error: "Supabase not configured" }, { status: 503 }) } as const;
  const site = siteId ? await loadSiteBrand(sb, siteId) : null;
  if (!site?.organizationId || !canAccessOrg(req, site.organizationId)) {
    return { res: NextResponse.json({ ok: false, error: "site not found" }, { status: 404 }) } as const;
  }
  return { sb, org: site.organizationId } as const;
}

export async function GET(req: Request): Promise<Response> {
  const { role } = resolveOpsRole(req);
  if (!canCreateAiImageJob(role)) return new NextResponse("forbidden", { status: 403 });
  const q = new URL(req.url).searchParams;
  const month = q.get("month") ?? "";
  if (!isMonth(month)) return NextResponse.json({ ok: false, error: "month must be YYYY-MM" }, { status: 400 });
  try {
    const s = await siteOrg(req, (q.get("siteId") ?? "").trim());
    if ("res" in s) return s.res;
    const [topics, folders, cap] = await Promise.all([listTopics(s.sb, s.org, month), q.get("folders") === "1" ? listFolders(s.org) : Promise.resolve([]),
      storedDailyLimit(s.org, "content_pipeline")]);
    const youtubePrivacy = await youtubeDraftPrivacies(s.org, topics);
    const channels = q.get("channels") === "1" ? writerKeysFor((await listAccounts(s.org, { hydrateProfile: false }))
      .filter((a) => a.status === "connected" && topicTargets(["article", "social"], a.platform)).map((a) => a.platform)) : undefined;
    return NextResponse.json({ ok: true, topics, folders: folders.map((f) => ({ id: f.id, name: f.name })), dailyCap: cap ?? DAILY_START_CAP, youtubePrivacy,
      ...(channels ? { channels } : {}) });
  } catch (e) {
    console.error("[content/topics] list failed:", e);
    return NextResponse.json({ ok: false, error: "topics could not be read" }, { status: 500 });
  }
}

export async function POST(req: Request): Promise<Response> {
  const { role } = resolveOpsRole(req);
  if (!canCreateAiImageJob(role)) return new NextResponse("forbidden", { status: 403 });
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return new NextResponse("invalid json", { status: 400 }); }
  const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  const month = str(b.month, 7);
  const hour = b.hour === undefined ? 9 : Math.min(23, Math.max(0, Math.round(Number(b.hour) || 0)));
  const formats = normalizeFormats(b.formats);   // an old page's "youtube" is stored as "video" (K30)
  if (Array.isArray(b.keywords)) {
    if (!isMonth(month)) return NextResponse.json({ ok: false, error: "month (YYYY-MM) required" }, { status: 400 });
    const keywords = [...new Set(b.keywords.map((k) => str(k, 200)).filter(Boolean))];
    if (!keywords.length || keywords.length > MAX_BULK_TOPICS) {
      return NextResponse.json({ ok: false, error: `1 to ${MAX_BULK_TOPICS} keywords required` }, { status: 400 });
    }
    const fromDay = Math.min(daysIn(month), Math.max(1, Math.round(Number(b.fromDay) || 1)));
    const days = spreadDays(month, keywords.length, fromDay);
    try {
      const s = await siteOrg(req, str(b.siteId, 64));
      if ("res" in s) return s.res;
      const added = await proposeTopics(s.sb, keywords.map((k, i) => ({
        organization_id: s.org, site_id: str(b.siteId, 64), title: k, keyword: k, angle: null, source: "manual" as const, source_ref: {},
        month: monthKey(month), scheduled_for: fromTaipei(month, days[i], hour),
        formats: formats.length ? formats : ["article", "social"], created_by: requestActor(req),
      })));
      const made = new Set(added.map((t) => t.keyword));
      return NextResponse.json({ ok: true, added: added.length, skipped: keywords.filter((k) => !made.has(k)) });
    } catch (e) {
      console.error("[content/topics] bulk add failed:", e);
      return NextResponse.json({ ok: false, error: "topics could not be saved" }, { status: 500 });
    }
  }
  const title = str(b.title, 300);
  const keyword = str(b.keyword, 200);
  if (!isMonth(month) || !title || !keyword) return NextResponse.json({ ok: false, error: "month (YYYY-MM), title and keyword required" }, { status: 400 });
  const day = Math.min(daysIn(month), Math.max(1, Math.round(Number(b.day) || 1)));
  const source = b.source === "kb" ? "kb" : "manual";
  const sourceRef = b.sourceRef && typeof b.sourceRef === "object" && !Array.isArray(b.sourceRef) ? b.sourceRef as Record<string, unknown> : {};
  try {
    const s = await siteOrg(req, str(b.siteId, 64));
    if ("res" in s) return s.res;
    const added = await proposeTopics(s.sb, [{
      organization_id: s.org, site_id: str(b.siteId, 64), title, keyword, angle: str(b.angle, 1000) || null,
      source, source_ref: sourceRef, month: monthKey(month), scheduled_for: fromTaipei(month, day, hour),
      formats: formats.length ? formats : ["article", "social"], created_by: requestActor(req),
    }]);
    if (!added.length) return NextResponse.json({ ok: false, error: "this keyword is already planned for that month" }, { status: 409 });
    return NextResponse.json({ ok: true, topic: added[0] });
  } catch (e) {
    console.error("[content/topics] add failed:", e);
    return NextResponse.json({ ok: false, error: "topic could not be saved" }, { status: 500 });
  }
}

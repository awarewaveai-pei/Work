// S7: one day's hand-ins per listed site (aw-image-probe get_daily_report, GPT reports it to the operator after the day's
// submissions). Read only, by the internal route /api/internal/content/intake-report. Same site scope as get_sites
// (intake-sites.ts listedSites); the day is the organization's (tick.ts brandDay, the day the daily cap counts); the
// count is store.ts mcpHandInsOn (GPT's only, the web form takes none of it); "製作中" is the topics page's IN_PROGRESS.
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseWriteClient } from "@/lib/supabase-server";
import { externalDailyCount } from "@/lib/content/brand-voice";
import { IN_PROGRESS } from "./overview";
import { draftUrl } from "./lanes";
import type { ReviewCheck } from "./review";
import { listedSites, supabasePorts, type IntakePorts } from "./intake-sites";
import { brandDay } from "./tick";
import { handInDay, mcpHandInsOn, orgTimeZone, type Topic, type TopicStatus } from "./store";

/** An external topic as the report reads it. */
export interface HandInRow extends Pick<Topic, "id" | "title" | "status" | "last_error" | "artifacts" | "review" | "created_at"> {
  submitted_via: string | null;
}

export interface ReportPorts extends Pick<IntakePorts, "sites" | "subscriptionAllowed"> {
  timeZone(orgId: string): Promise<string | null>;
  /** The site's external topics made in [fromIso, toIso), oldest first. */
  handIns(siteId: string, fromIso: string, toIso: string): Promise<HandInRow[]>;
}

export type ReportState = "queued" | "making" | "reviewed" | "scheduled" | "published" | "failed" | "rejected";
const STATE_TEXT: Record<ReportState, string> = {
  queued: "排隊中", making: "製作中", reviewed: "已審核，等你按發布", scheduled: "已排程", published: "已發布", failed: "失敗", rejected: "已退回",
};
export function reportState(s: TopicStatus): ReportState {
  if (s === "proposed" || s === "approved") return "queued";
  if (IN_PROGRESS.has(s)) return "making";
  return s as Exclude<TopicStatus, "proposed" | "approved" | "generating" | "drafted" | "waiting_video" | "embedded" | "publishing">;
}

export interface ReportArticle {
  topic_id: string; title: string; via: "mcp" | "web" | "unknown"; state: ReportState; state_text: string;
  error: string | null; wp_edit_url: string | null;
  /** The checks that did not pass, one line; null = none failed (or none ran yet). */
  failed_checks: string | null;
}
export interface ReportSite {
  site_id: string; name: string; date: string;
  daily: { allowed: number; submitted_today: number; remaining: number };
  counts: Record<ReportState, number>;
  articles: ReportArticle[];
}

export const isDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;

const checksOf = (r: HandInRow): ReviewCheck[] =>
  ((r.review as { checks?: ReviewCheck[] } | null)?.checks ?? (r.artifacts as { article?: { checks?: ReviewCheck[] } } | null)?.article?.checks ?? []);

/** Every listed site's hand-ins on `day` ("YYYY-MM-DD"); no day = each organization's own today. */
export async function intakeReport(day: string | null, ports: ReportPorts = dbPorts(), now = new Date()): Promise<ReportSite[]> {
  const out: ReportSite[] = [];
  for (const { probeSiteId, row } of await listedSites(ports)) {
    const tz = await ports.timeZone(row.organization_id);
    const date = day ?? brandDay(now, tz);
    // a day of any zone (UTC-12..+14) lies inside the UTC day before it to the one after it
    const t0 = Date.parse(`${date}T00:00:00Z`);
    const rows = (await ports.handIns(row.id, new Date(t0 - 86_400_000).toISOString(), new Date(t0 + 2 * 86_400_000).toISOString()))
      .filter((r) => handInDay(r, tz) === date);
    const allowed = externalDailyCount(row.content_defaults ?? undefined);
    const submitted = mcpHandInsOn(rows, tz, date);
    const counts = Object.fromEntries(Object.keys(STATE_TEXT).map((k) => [k, 0])) as Record<ReportState, number>;
    const articles = rows.map((r): ReportArticle => {
      const state = reportState(r.status);
      counts[state] += 1;
      const failed = checksOf(r).filter((c) => !c.pass).map((c) => c.detail || c.name);
      return {
        topic_id: r.id, title: r.title, via: r.submitted_via === "mcp" || r.submitted_via === "web" ? r.submitted_via : "unknown",
        state, state_text: STATE_TEXT[state], error: state === "failed" ? r.last_error : null, wp_edit_url: draftUrl(r),
        failed_checks: failed.length ? failed.join("；") : null,
      };
    });
    out.push({ site_id: probeSiteId, name: row.name || probeSiteId, date, daily: { allowed, submitted_today: submitted, remaining: Math.max(0, allowed - submitted) }, counts, articles });
  }
  return out;
}

function dbPorts(): ReportPorts {
  const sb = getSupabaseWriteClient();
  if (!sb) throw new Error("Supabase not configured");
  return reportPorts(sb);
}

function reportPorts(sb: SupabaseClient): ReportPorts {
  const base = supabasePorts(sb);
  return {
    sites: base.sites, subscriptionAllowed: base.subscriptionAllowed,
    timeZone: (orgId) => orgTimeZone(sb, orgId),
    handIns: async (siteId, fromIso, toIso) => {
      const { data, error } = await sb.from("content_topics")
        .select("id, title, status, last_error, artifacts, review, created_at, submitted_via:source_ref->>submitted_via")
        .eq("site_id", siteId).eq("source_ref->>via", "external").gte("created_at", fromIso).lt("created_at", toIso).order("created_at");
      if (error) throw new Error(`content_intake:report:${error.message}`);
      return (data ?? []) as HandInRow[];
    },
  };
}

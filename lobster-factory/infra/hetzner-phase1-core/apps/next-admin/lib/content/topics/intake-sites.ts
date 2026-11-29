// S1+S2: the one list of sites GPT may hand articles to, and each site's writing brief. Read by the internal routes
// /api/internal/content/intake-sites and /intake-brief, which aw-image-probe calls over lobster-net (get_sites,
// submit_article's site check, get_brief). wp_sites is the only site list: the probe holds no site keys for these.
// A site is listed only when all three hold: content_defaults.externalIntake === true, its organization may use the
// owner's subscription (text-road-guard), and CONTENT_INTAKE_SITE_MAP names it. Nothing returned carries a key.
import type { SupabaseClient } from "@supabase/supabase-js";
import { timingSafeEqual } from "@/lib/security/timingSafeEqual";
import { getSupabaseWriteClient } from "@/lib/supabase-server";
import { forbiddenTerms, requiredBlocks, siteLanguage, type SiteContentDefaults } from "@/lib/content/brand-voice";
import { subscriptionOrgAllowed } from "@/lib/content/text-road-guard";
import { articleBodyImages } from "@/lib/content/image/article-image";
import { listAccounts } from "@/lib/social/store";
import { writerKeysFor, writerLimit, type WriterKey } from "@/lib/social/write-posts";
import { topicTargets } from "./lanes";
import { listTopics, orgTimeZone, recentTopics, taipeiParts, type Topic } from "./store";
import { brandDay } from "./tick";

/** content_defaults.externalIntake: only the exact stored true lets GPT hand in for the site (S3 sets it). */
export function externalIntakeOn(d: SiteContentDefaults | undefined): boolean {
  return (d as Record<string, unknown> | undefined)?.externalIntake === true;
}

/** content_defaults.externalDailyCount: articles GPT may hand in per day, an integer 1-10; anything else = 1. */
export function externalDailyCount(d: SiteContentDefaults | undefined): number {
  const n = (d as Record<string, unknown> | undefined)?.externalDailyCount;
  return typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= 10 ? n : 1;
}

/** Bearer CONTENT_INTAKE_SECRET, the only guard of the internal content routes. An unset secret matches nobody (fail closed). */
export function intakeAuthorized(req: Request): boolean {
  const secret = process.env.CONTENT_INTAKE_SECRET?.trim();
  const token = (req.headers.get("authorization") ?? "").match(/^Bearer\s+(.+)$/i)?.[1].trim();
  return !!secret && !!token && timingSafeEqual(token, secret);
}

/** CONTENT_INTAKE_SITE_MAP (JSON { "<probe site_id>": "<wp_sites.id>" }) as pairs; unset or unreadable = none. */
export function intakeSiteMap(): Array<[probeSiteId: string, siteId: string]> {
  try {
    const map = JSON.parse(process.env.CONTENT_INTAKE_SITE_MAP || "{}") as unknown;
    if (!map || typeof map !== "object" || Array.isArray(map)) return [];
    return Object.entries(map as Record<string, unknown>).filter((e): e is [string, string] => typeof e[1] === "string" && !!e[1]);
  } catch (e) {
    console.error("[content/intake] CONTENT_INTAKE_SITE_MAP is not JSON:", e);
    return [];
  }
}

/** Our wp_sites.id for the probe's site_id; null = not in the map. */
export function ourSiteId(probeSiteId: unknown): string | null {
  return typeof probeSiteId === "string" ? intakeSiteMap().find(([p]) => p === probeSiteId)?.[1] ?? null : null;
}

export interface IntakeSiteRow { id: string; name: string | null; url: string | null; organization_id: string | null; content_defaults: SiteContentDefaults | null }
type MonthTopic = Pick<Topic, "title" | "keyword" | "status" | "scheduled_for" | "site_id" | "started_on">;

export interface IntakePorts {
  /** The active wp_sites rows among these ids. */
  sites(ids: string[]): Promise<IntakeSiteRow[]>;
  subscriptionAllowed(orgId: string): Promise<boolean>;
  /** Writer keys of the organization's connected channels an external topic (article + social) writes for. */
  connectedKeys(orgId: string): Promise<WriterKey[]>;
  /** Title and keyword of the site's topics in the last 90 days (store.ts recentTopics). */
  recent(orgId: string, siteId: string): Promise<Array<Pick<Topic, "title" | "keyword">>>;
  /** The organization's topics of this Taipei month (store.ts listTopics). */
  month(orgId: string): Promise<MonthTopic[]>;
  /** External topics of the site made today, on the organization's own day (tick.ts brandDay). */
  externalToday(orgId: string, siteId: string): Promise<number>;
}

export interface IntakeSite { site_id: string; name: string; url: string; channels: WriterKey[]; daily_count: number }

/** Every listed site, in map order. A site whose organization lookup fails is left out (the guard fails closed). */
export async function intakeSites(ports: IntakePorts = dbPorts()): Promise<IntakeSite[]> {
  const pairs = intakeSiteMap();
  if (!pairs.length) return [];
  const rows = new Map((await ports.sites([...new Set(pairs.map(([, id]) => id))])).map((r) => [r.id, r]));
  const out: IntakeSite[] = [];
  for (const [probeSiteId, siteId] of pairs) {
    const r = rows.get(siteId);
    if (!r?.organization_id || !externalIntakeOn(r.content_defaults ?? undefined) || !(await ports.subscriptionAllowed(r.organization_id))) continue;
    out.push({ site_id: probeSiteId, name: r.name || probeSiteId, url: r.url ?? "", channels: await ports.connectedKeys(r.organization_id),
      daily_count: externalDailyCount(r.content_defaults ?? undefined) });
  }
  return out;
}

/** What GPT must hand in: the shape acceptExternalSubmission checks (external-submission.ts) and make.ts cuts. */
export const SUBMISSION_FORMAT = {
  meta_block: {
    start: "<!-- CONTENT_META_START -->", end: "<!-- CONTENT_META_END -->",
    fields: ["SEO_TITLE", "META_DESC", "FOCUS_KEYWORD", "COVER_TITLE", "COVER_SUBTITLE"],
    note: "每行一個「欄位: 值」。FOCUS_KEYWORD 同一個月不能重複；COVER_TITLE／COVER_SUBTITLE 由程式套在封面上。",
  },
  body_images: {
    count: [articleBodyImages("short"), articleBodyImages()], ratio: "3:2",
    placeholder: "![替代文字](IMAGE_PLACEHOLDER_N)，N 從 1 起，每張內文圖一個，數量等於 body_images 張數",
  },
  cover_image: { ratio: "16:9", text_on_image: false, note: "只是底圖，圖上不要有字；程式套成 1200×900 的統一封面（上圖、下字）" },
  square_image: { ratio: "1:1", optional: true, note: "社群方形封面；沒給就從封面裁" },
  social: "物件：writer key → 該頻道的貼文文字，只寫 channels 裡的頻道，不超過各自的字數上限",
} as const;

export interface IntakeBrief {
  site_id: string;
  name: string;
  url: string;
  strategy: {
    language: string; target_country: string; tone: string; article_type: string; readability: string; point_of_view: string;
    brand_voice: string; marketing: SiteContentDefaults["marketing"] | null; audience: SiteContentDefaults["audienceProfile"] | null;
    required_blocks: string[]; forbidden_terms: string[]; image_style: string;
  };
  channels: Array<{ key: WriterKey; limit: ReturnType<typeof writerLimit> }>;
  recent_topics: Array<{ title: string; keyword: string }>;
  pending_topics: Array<{ title: string; keyword: string; status: string; scheduled_for: string | null }>;
  daily: { allowed: number; submitted_today: number; remaining: number };
  format: typeof SUBMISSION_FORMAT;
}

/** The writing brief of one listed site; null = not listed (same three conditions as intakeSites). */
export async function intakeBrief(probeSiteId: string, ports: IntakePorts = dbPorts()): Promise<IntakeBrief | null> {
  const siteId = ourSiteId(probeSiteId);
  if (!siteId) return null;
  const r = (await ports.sites([siteId]))[0];
  const d = r?.content_defaults ?? undefined;
  if (!r?.organization_id || !externalIntakeOn(d) || !(await ports.subscriptionAllowed(r.organization_id))) return null;
  const org = r.organization_id;
  const [keys, recent, month, today] = await Promise.all([ports.connectedKeys(org), ports.recent(org, siteId), ports.month(org), ports.externalToday(org, siteId)]);
  const t = (v: string | undefined) => (v ?? "").trim();
  const allowed = externalDailyCount(d);
  return {
    site_id: probeSiteId, name: r.name || probeSiteId, url: r.url ?? "",
    strategy: {
      language: siteLanguage(d), target_country: t(d?.targetCountry), tone: t(d?.tone), article_type: t(d?.articleType),
      readability: t(d?.readability), point_of_view: t(d?.pointOfView), brand_voice: t(d?.brandVoiceInstructions),
      marketing: d?.marketing ?? null, audience: d?.audienceProfile ?? null, required_blocks: requiredBlocks(d),
      forbidden_terms: forbiddenTerms(d), image_style: t(d?.imageStyle),
    },
    channels: keys.map((key) => ({ key, limit: writerLimit(key) })),
    recent_topics: recent.map((x) => ({ title: x.title, keyword: x.keyword })),
    // still proposed, or approved and not started: GPT writes these first
    pending_topics: month.filter((x) => (x.site_id === siteId || x.site_id === null) && !x.started_on && (x.status === "approved" || x.status === "proposed"))
      .map((x) => ({ title: x.title, keyword: x.keyword, status: x.status, scheduled_for: x.scheduled_for })),
    daily: { allowed, submitted_today: today, remaining: Math.max(0, allowed - today) },
    format: SUBMISSION_FORMAT,
  };
}

function dbPorts(): IntakePorts {
  const sb = getSupabaseWriteClient();
  if (!sb) throw new Error("Supabase not configured");
  return supabasePorts(sb);
}

/** External topics of a site created within this window are read, then counted on the organization's day. */
const TODAY_WINDOW_MS = 48 * 60 * 60 * 1000;

function supabasePorts(sb: SupabaseClient): IntakePorts {
  return {
    sites: async (ids) => {
      const { data, error } = await sb.from("wp_sites").select("id, name, url, organization_id, content_defaults").in("id", ids).eq("active", true);
      if (error) throw new Error(`content_intake:sites:${error.message}`);
      return (data ?? []) as IntakeSiteRow[];
    },
    subscriptionAllowed: (orgId) => subscriptionOrgAllowed(orgId),
    connectedKeys: async (orgId) => writerKeysFor((await listAccounts(orgId, { hydrateProfile: false }))
      .filter((a) => a.status === "connected" && topicTargets(["article", "social"], a.platform)).map((a) => a.platform)),
    recent: (orgId, siteId) => recentTopics(sb, orgId, siteId),
    month: (orgId) => listTopics(sb, orgId, taipeiParts(new Date().toISOString()).month),
    externalToday: async (orgId, siteId) => {
      const now = new Date();
      const tz = await orgTimeZone(sb, orgId);
      const { data, error } = await sb.from("content_topics").select("created_at").eq("organization_id", orgId).eq("site_id", siteId)
        .eq("source_ref->>via", "external").gte("created_at", new Date(now.getTime() - TODAY_WINDOW_MS).toISOString());
      if (error) throw new Error(`content_intake:today:${error.message}`);
      const day = brandDay(now, tz);
      return ((data ?? []) as Array<{ created_at: string }>).filter((x) => brandDay(new Date(x.created_at), tz) === day).length;
    },
  };
}

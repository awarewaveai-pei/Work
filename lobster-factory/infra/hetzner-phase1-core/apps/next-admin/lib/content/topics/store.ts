// content_topics (migration 0121): one row = one piece of content a brand will make. Every status change goes through
// move(): the allowed-transition table below, and an UPDATE guarded by the status and version the caller read, so two
// sweeps (or a sweep and a button) never move the same row twice. DB errors throw: for a queue, "no rows" must never
// stand in for "could not read" (same rule as lib/schedules/store.ts).
import type { SupabaseClient } from "@supabase/supabase-js";
import { isTimeZone } from "@/lib/social/time";
import { brandDay, isExternal } from "./tick";

export const TOPIC_STATUSES = ["proposed", "approved", "rejected", "generating", "drafted", "waiting_video", "embedded",
  "reviewed", "scheduled", "publishing", "published", "failed"] as const;
export type TopicStatus = (typeof TOPIC_STATUSES)[number];
export const TOPIC_FORMATS = ["article", "social", "video"] as const;
export type TopicFormat = (typeof TOPIC_FORMATS)[number];
/** K30: "youtube" was its own format until 2026-11-26; a video now always goes to YouTube. Rows written before keep it
 *  (not rewritten) and read as "video"; a write sending it stores "video". */
const LEGACY_YOUTUBE = "youtube";
/** The formats as the pipeline sees them: known ones only, "youtube" = "video", each once. Every read and write passes here. */
export function normalizeFormats(raw: unknown): TopicFormat[] {
  if (!Array.isArray(raw)) return [];
  const out = raw.map((f) => (f === LEGACY_YOUTUBE ? "video" : f)).filter((f): f is TopicFormat => (TOPIC_FORMATS as readonly unknown[]).includes(f));
  return [...new Set(out)];
}
const asTopic = (r: unknown): Topic => ({ ...(r as Topic), formats: normalizeFormats((r as Topic).formats) });
const asTopics = (data: unknown[] | null): Topic[] => (data ?? []).map(asTopic);
export type TopicSource = "trending" | "kb" | "plan" | "manual";

/** Where a topic may go from each status (AUTO_CONTENT_EXECUTION_PLAN.md §3.2). Anything else is refused before the DB. */
export const NEXT: Readonly<Record<TopicStatus, readonly TopicStatus[]>> = {
  proposed: ["approved", "rejected"],
  rejected: ["proposed"],
  approved: ["proposed", "generating"],
  generating: ["drafted", "failed"],
  drafted: ["waiting_video", "reviewed", "failed"],
  waiting_video: ["embedded", "failed"],
  embedded: ["reviewed", "failed"],
  reviewed: ["approved", "scheduled", "publishing", "failed"],   // approved = a person sends it back to be made again (redo.ts)
  scheduled: ["publishing", "failed"],
  // auto publish in steps (publish-steps.ts, N5a): YouTube, then the article, then the other posts; each step is claimed
  publishing: ["published", "failed"],
  published: [],
  failed: ["approved"],
};

export interface Topic {
  id: string;
  organization_id: string;
  site_id: string | null;
  title: string;
  keyword: string;
  angle: string | null;
  source: TopicSource;
  source_ref: Record<string, unknown>;
  month: string;
  scheduled_for: string | null;
  formats: TopicFormat[];
  status: TopicStatus;
  artifacts: Record<string, unknown>;
  review: Record<string, unknown> | null;
  version: number;
  last_error: string | null;
  started_on: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
  campaign_id?: string | null;   // 0190: the content campaign that proposed it (campaigns.ts); null = outside any campaign
}

export interface NewTopic {
  organization_id: string;
  site_id: string | null;
  title: string;
  keyword: string;
  angle?: string | null;
  source: TopicSource;
  source_ref?: Record<string, unknown>;
  month: string;              // YYYY-MM-01
  scheduled_for?: string | null;
  formats?: TopicFormat[];
  created_by: string;
  campaign_id?: string | null;
}

const fail = (what: string, e: { message: string }): never => { throw new Error(`content_topics:${what}:${e.message}`); };

/** "YYYY-MM" naming a real month (01-12): what the topic routes accept. */
export const isMonth = (s: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(s);

/** "2026-11" or any date in the month -> "2026-11-01". */
export function monthKey(d: string | Date): string {
  const s = typeof d === "string" ? d : d.toISOString();
  if (!isMonth(s.slice(0, 7))) throw new Error(`content_topics:bad_month:${s}`);
  return `${s.slice(0, 7)}-01`;
}

/** Taipei is UTC+8 all year (no DST): a topic's time is chosen and shown in Taipei time, stored as UTC. */
const TAIPEI_MS = 8 * 60 * 60 * 1000;
export const daysIn = (month: string) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
/** A stored time as the Taipei month ("YYYY-MM"), day and hour it was picked as. */
export function taipeiParts(iso: string): { month: string; day: number; hour: number } {
  const d = new Date(Date.parse(iso) + TAIPEI_MS);
  return { month: d.toISOString().slice(0, 7), day: d.getUTCDate(), hour: d.getUTCHours() };
}
/** A Taipei month / day / hour as the UTC time stored in scheduled_for. */
export function fromTaipei(month: string, day: number, hour: number): string {
  return new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, day, hour) - TAIPEI_MS).toISOString();
}

/** Most keywords one "add many" call takes (POST /api/content/topics { keywords }). */
export const MAX_BULK_TOPICS = 30;
/** `n` days spread evenly from `fromDay` to the month's end; more topics than remaining days share a day. */
export function spreadDays(month: string, n: number, fromDay: number): number[] {
  const span = daysIn(month) - fromDay + 1;
  return Array.from({ length: n }, (_, i) => fromDay + Math.floor((i * span) / n));
}

export async function listTopics(sb: SupabaseClient, organizationId: string, month: string): Promise<Topic[]> {
  const { data, error } = await sb.from("content_topics").select("*")
    .eq("organization_id", organizationId).eq("month", monthKey(month)).order("scheduled_for", { ascending: true, nullsFirst: false });
  if (error) fail("list", error);
  return asTopics(data);
}

/** Days a title or keyword stays "already covered": a topic proposed or scheduled in the last 90 days (any status, rejected
 *  and published included) is not proposed again. */
export const RECENT_TOPIC_DAYS = 90;
/** Rows per read of recentTopics: PostgREST cuts one read at 1000 by itself, so the window is read in pages of this size. */
const RECENT_TOPIC_PAGE = 1000;
/** Pages read at most (10 000 rows = ~100x what one site plans in 90 days); past it something is wrong and we throw, because
 *  a silently cut list would let a covered topic through. */
const RECENT_TOPIC_MAX_PAGES = 10;

/** Title and keyword of the site's topics from the last RECENT_TOPIC_DAYS, plus its organization's topics with no site.
 *  "Last" = the later of created_at and scheduled_for is inside the window (a topic proposed in October for a late
 *  November date counts until late February; one created long ago for a date far ahead counts too). Reads every page. */
export async function recentTopics(sb: SupabaseClient, organizationId: string, siteId: string, now = new Date()): Promise<Array<Pick<Topic, "title" | "keyword">>> {
  const since = new Date(now.getTime() - RECENT_TOPIC_DAYS * 86_400_000).toISOString();
  const out: Array<Pick<Topic, "title" | "keyword">> = [];
  for (let page = 0; page < RECENT_TOPIC_MAX_PAGES; page++) {
    const { data, error } = await sb.from("content_topics").select("title,keyword")
      .eq("organization_id", organizationId)
      .or(`site_id.eq.${siteId},site_id.is.null`)
      .or(`created_at.gte.${since},scheduled_for.gte.${since}`)
      .order("created_at", { ascending: false }).order("id", { ascending: true })
      .range(page * RECENT_TOPIC_PAGE, (page + 1) * RECENT_TOPIC_PAGE - 1);
    if (error) fail("recent", error);
    const rows = (data ?? []) as Array<Pick<Topic, "title" | "keyword">>;
    out.push(...rows);
    if (rows.length < RECENT_TOPIC_PAGE) return out;
  }
  throw new Error(`content_topics:recent:more_than_${RECENT_TOPIC_MAX_PAGES * RECENT_TOPIC_PAGE}_rows`);
}

/** One topic by id, any organization: the caller checks access on topic.organization_id before using it. */
export async function topicById(sb: SupabaseClient, id: string): Promise<Topic | null> {
  const { data, error } = await sb.from("content_topics").select("*").eq("id", id).maybeSingle();
  if (error) fail("get", error);
  return data ? asTopic(data) : null;
}

/** The topic a WordPress post was made from, keyed `siteId:postId`. The calendar uses it to route a made article's date change
 *  through the topic (B12: its date lives in scheduled_for, not in WordPress). */
export async function topicsByWpPost(sb: SupabaseClient, orgId: string, siteIds: string[], postIds: number[]): Promise<Map<string, Topic>> {
  const out = new Map<string, Topic>();
  if (!siteIds.length || !postIds.length) return out;
  const { data, error } = await sb.from("content_topics").select("*").eq("organization_id", orgId).in("site_id", siteIds)
    .in("artifacts->article->>wp_post_id", postIds.map(String));
  if (error) fail("by_wp_post", error);
  for (const t of asTopics(data)) {
    const id = (t.artifacts as { article?: { wp_post_id?: number | null } }).article?.wp_post_id;
    if (t.site_id && id) out.set(`${t.site_id}:${id}`, t);
  }
  return out;
}

/** G3: the external topic a site's submission `requestId` made (source_ref.via = "external"), any organization: the caller
 *  checks it is the site's. */
export async function externalTopicByRequest(sb: SupabaseClient, siteId: string, requestId: string): Promise<Topic | null> {
  const { data, error } = await sb.from("content_topics").select("*").eq("site_id", siteId)
    .eq("source_ref->>via", "external").eq("source_ref->>request_id", requestId).limit(1);
  if (error) fail("by_request", error);
  return asTopics(data)[0] ?? null;
}

/** An external topic as the daily count reads it: when it was made and which door handed it in. */
export interface ExternalHandIn { created_at: string; submitted_via: string | null }

/** The one rule of a site's 每天幾篇 (S3 externalDailyCount): only GPT's hand-ins (submitted_via = "mcp"; the web form is a
 *  person's and takes none of it), counted on the organization's own day (tick.ts brandDay, the day its daily start cap
 *  counts; no zone = the UTC day). */
export function mcpHandInsToday(rows: readonly ExternalHandIn[], tz: string | null, now: Date): number {
  return mcpHandInsOn(rows, tz, brandDay(now, tz));
}
/** The same count for one day of the organization ("YYYY-MM-DD"; the daily report, S7). */
export function mcpHandInsOn(rows: readonly ExternalHandIn[], tz: string | null, day: string): number {
  return rows.filter((r) => r.submitted_via === "mcp" && handInDay(r, tz) === day).length;
}
/** The organization's day a hand-in was made on. */
export const handInDay = (r: Pick<ExternalHandIn, "created_at">, tz: string | null) => brandDay(new Date(r.created_at), tz);

/** Wider than any organization's day, whatever its zone: the rows read before mcpHandInsToday picks today's. */
const HAND_IN_WINDOW_MS = 48 * 60 * 60 * 1000;

/** How many articles GPT handed in for the site today (mcpHandInsToday): get_brief's remaining and the MCP door's cap both
 *  read this. */
export async function mcpHandInsForSite(sb: SupabaseClient, organizationId: string, siteId: string, now = new Date()): Promise<number> {
  const tz = await orgTimeZone(sb, organizationId);
  const { data, error } = await sb.from("content_topics").select("created_at, submitted_via:source_ref->>submitted_via").eq("site_id", siteId)
    .eq("source_ref->>via", "external").gte("created_at", new Date(now.getTime() - HAND_IN_WINDOW_MS).toISOString());
  if (error) fail("mcp_hand_ins", error);
  return mcpHandInsToday((data ?? []) as ExternalHandIn[], tz, now);
}

/** Inserts new topics; a keyword the brand already has that month is skipped, not an error. Returns what was added. */
export async function proposeTopics(sb: SupabaseClient, rows: NewTopic[]): Promise<Topic[]> {
  if (!rows.length) return [];
  const clean = rows.map((r) => ({ ...r, month: monthKey(r.month), keyword: r.keyword.trim(), title: r.title.trim(), ...(r.formats ? { formats: normalizeFormats(r.formats) } : {}) }));
  const { data, error } = await sb.from("content_topics")
    .upsert(clean, { onConflict: "organization_id,month,keyword", ignoreDuplicates: true }).select("*");
  if (error) fail("propose", error);
  return asTopics(data);
}

export class TopicMoveRefused extends Error {}

/**
 * Moves one topic from the status and version the caller read to `to`, with optional field changes. Returns the
 * updated row, or null when someone else moved it first (the caller re-reads; nothing is retried here).
 */
export async function move(sb: SupabaseClient, t: Pick<Topic, "id" | "organization_id" | "status" | "version">, to: TopicStatus,
  patch: Partial<Pick<Topic, "artifacts" | "review" | "last_error" | "scheduled_for" | "formats">> = {}): Promise<Topic | null> {
  if (!NEXT[t.status].includes(to)) throw new TopicMoveRefused(`${t.status} -> ${to} is not a topic move`);
  if (to === "generating") throw new TopicMoveRefused("approved -> generating goes through startTopic (daily cap)");
  // an error longer than the column's 500 would fail the very write that records it and leave the row stuck
  const fields = { ...patch, ...(typeof patch.last_error === "string" ? { last_error: patch.last_error.slice(0, 500) } : {}) };
  const { data, error } = await sb.from("content_topics")
    .update({ ...fields, status: to, version: t.version + 1, updated_at: new Date().toISOString() })
    .eq("id", t.id).eq("organization_id", t.organization_id).eq("status", t.status).eq("version", t.version)
    .select("*");
  if (error) fail("move", error);
  return asTopics(data)[0] ?? null;
}

/** Takes a row for a step that writes outside the database (auto publish): bumps the version it was read at, status
 *  unchanged. null = another caller took it first; only the winner goes on to the outside write. */
export async function claimTopic(sb: SupabaseClient, t: Pick<Topic, "id" | "organization_id" | "status" | "version">,
  patch: Partial<Pick<Topic, "artifacts">> = {}): Promise<Topic | null> {
  const { data, error } = await sb.from("content_topics")
    .update({ ...patch, version: t.version + 1, updated_at: new Date().toISOString() })
    .eq("id", t.id).eq("organization_id", t.organization_id).eq("status", t.status).eq("version", t.version)
    .select("*");
  if (error) fail("claim", error);
  return asTopics(data)[0] ?? null;
}

/** Changes what will be made, only while nothing is made yet (proposed / approved); same status and version guard as move. */
export async function setFormats(sb: SupabaseClient, t: Pick<Topic, "id" | "organization_id" | "status" | "version">, formats: TopicFormat[]): Promise<Topic | null> {
  if (!["proposed", "approved"].includes(t.status)) throw new TopicMoveRefused(`formats are fixed once a topic is ${t.status}`);
  const clean = normalizeFormats(formats);
  if (!clean.length) throw new TopicMoveRefused("a topic needs at least one format");
  const { data, error } = await sb.from("content_topics")
    .update({ formats: clean, version: t.version + 1, updated_at: new Date().toISOString() })
    .eq("id", t.id).eq("organization_id", t.organization_id).eq("status", t.status).eq("version", t.version)
    .select("*");
  if (error) fail("formats", error);
  return asTopics(data)[0] ?? null;
}

/** Whether a person may move the topic's time now. Never a row the publisher may be holding: it claims a 'scheduled' row
 *  (version bump, status unchanged) once its time has passed, writes to WordPress and the social tool, then moves it by
 *  that version -- a change in between would leave it published but recorded as waiting, and publish it again later.
 *  'reviewed' is claimed in passing inside one tick, so it is not movable at all; a manual site's reviewed draft does
 *  not publish by itself, so its time means nothing. While a topic is being made (generating .. embedded) its maker
 *  moves it by the version it read, so a change then would strand the making; published is done. */
export function canReschedule(t: Pick<Topic, "status" | "scheduled_for">, now: Date): boolean {
  if (t.status === "scheduled") return !!t.scheduled_for && Date.parse(t.scheduled_for) > now.getTime();
  return (["proposed", "approved", "rejected", "failed"] as TopicStatus[]).includes(t.status);
}

/** Moves a topic to another time (and the month it falls in, Taipei); same status and version guard as move. A topic
 *  waiting to publish ('scheduled') goes out at the new time; one moved into the past goes out at the next check. */
export async function reschedule(sb: SupabaseClient, t: Pick<Topic, "id" | "organization_id" | "status" | "version" | "scheduled_for">, scheduledFor: string): Promise<Topic | null> {
  const now = new Date();
  if (!canReschedule(t, now)) throw new TopicMoveRefused(t.status === "scheduled" ? "已經到排定時間，正在發布，不能改" : `the time is fixed while a topic is ${t.status}`);
  let q = sb.from("content_topics")
    .update({ scheduled_for: scheduledFor, month: monthKey(taipeiParts(scheduledFor).month), version: t.version + 1, updated_at: now.toISOString() })
    .eq("id", t.id).eq("organization_id", t.organization_id).eq("status", t.status).eq("version", t.version);
  // checked again in the write: its time may pass between the read and here
  if (t.status === "scheduled") q = q.gt("scheduled_for", now.toISOString());
  const { data, error } = await q.select("*");
  // (organization_id, month, keyword) is unique: that month already has this keyword
  if (error?.code === "23505") throw new TopicMoveRefused("那個月已經有同一個關鍵字的題目");
  if (error) fail("reschedule", error);
  return asTopics(data)[0] ?? null;
}

/** Postgres int's largest: the cap an external topic's start passes (S5). */
const NO_DAILY_CAP = 2_147_483_647;

/**
 * approved -> generating within the brand's daily cap (plan I8): one database call that locks the organization,
 * counts the day's starts and moves the row only if still under the cap and still at the version read (0121
 * content_topics_start). null = cap reached or someone else moved it.
 * S5: an external topic neither checks nor uses the cap (`cap` is ignored; its own limit is the site's 每天幾篇, at the
 * door). The database counts every row started that day, so another topic's cap is raised by the external ones started
 * that day, read before the call: one started in between only makes the call stricter, never lets it pass the cap.
 */
export async function startTopic(sb: SupabaseClient, t: Pick<Topic, "id" | "organization_id" | "version" | "source_ref">, day: string, cap: number): Promise<Topic | null> {
  const limit = isExternal(t) ? NO_DAILY_CAP : cap + await externalStartedOn(sb, t.organization_id, day);
  const { data, error } = await sb.rpc("content_topics_start", { p_org: t.organization_id, p_id: t.id, p_version: t.version, p_day: day, p_cap: limit });
  if (error) fail("start", error);
  return asTopics(data)[0] ?? null;
}

async function externalStartedOn(sb: SupabaseClient, organizationId: string, day: string): Promise<number> {
  const { count, error } = await sb.from("content_topics").select("id", { count: "exact", head: true })
    .eq("organization_id", organizationId).eq("started_on", day).eq("source_ref->>via", "external");
  if (error) fail("external_started_on", error);
  return count ?? 0;
}

/** How many topics of a brand left 'approved' on this day of the brand (tick.ts brandDay; the daily cap, plan I8). */
export async function startedOn(sb: SupabaseClient, organizationId: string, day: string): Promise<number> {
  const { count, error } = await sb.from("content_topics").select("id", { count: "exact", head: true })
    .eq("organization_id", organizationId).eq("started_on", day);
  if (error) fail("started_on", error);
  return count ?? 0;
}

/** S4: external topics are made one at a time across the host. A queued one is 'approved' (approved = 核准、未開始; a retry
 *  or 重做 of one queues it again), oldest hand-in first (advance-started.ts runs the queue). */
const externals = (sb: SupabaseClient, status: TopicStatus, columns: "*" | "id") =>
  sb.from("content_topics").select(columns, columns === "id" ? { count: "exact", head: true } : undefined)
    .eq("status", status).eq("source_ref->>via", "external");

/** Whether an external topic is being made now, any organization (a lost one is failed by the 5-minute advance,
 *  STALE_GENERATING_MS, which frees the queue). */
export async function externalMaking(sb: SupabaseClient): Promise<boolean> {
  const { count, error } = await externals(sb, "generating", "id");
  if (error) fail("external_making", error);
  return (count ?? 0) > 0;
}

/** The queue's first topic, any organization; null = none waits. */
export async function nextQueuedExternal(sb: SupabaseClient): Promise<Topic | null> {
  const { data, error } = await externals(sb, "approved", "*").order("created_at", { ascending: true }).order("id", { ascending: true }).limit(1);
  if (error) fail("external_next", error);
  return asTopics(data)[0] ?? null;
}

/** The topic's place in the queue (1 = made next), what the door answers. */
export async function externalQueuePlace(sb: SupabaseClient, t: Pick<Topic, "created_at">): Promise<number> {
  const { count, error } = await externals(sb, "approved", "id").lte("created_at", t.created_at);
  if (error) fail("external_place", error);
  return Math.max(1, count ?? 0);
}

/** The brand's zone its daily cap counts days in (organizations.default_timezone). None, or one this runtime does not
 *  know = null: the cap counts the UTC day, and the log says so. A read error throws (no start on a guessed day). */
export async function orgTimeZone(sb: SupabaseClient, organizationId: string): Promise<string | null> {
  const { data, error } = await sb.from("organizations").select("default_timezone").eq("id", organizationId).maybeSingle();
  if (error) fail("org_timezone", error);
  const tz = (data as { default_timezone?: string | null } | null)?.default_timezone ?? "";
  if (tz && isTimeZone(tz)) return tz;
  console.warn(`[content/topics] organization ${organizationId} has no usable time zone (${JSON.stringify(tz)}): its daily cap counts the UTC day`);
  return null;
}

/** What a sweep may start now: approved, not external, its day reached or none set, making one of `formats`, earliest first. The format
 *  filter is in the query, before the limit: topics nobody can make yet must not fill the page and hide the rest. */
export async function dueApproved(sb: SupabaseClient, organizationId: string, now: Date, formats: TopicFormat[], limit = 10): Promise<Topic[]> {
  // a row stored with only the old "youtube" is a video topic too (K30)
  const stored = formats.includes("video") ? [...formats, LEGACY_YOUTUBE] : formats;
  const { data, error } = await sb.from("content_topics").select("*")
    .eq("organization_id", organizationId).eq("status", "approved").overlaps("formats", stored)
    // S4: an external topic is started only by its queue (one at a time across the host); source_ref is never null
    .not("source_ref", "cs", JSON.stringify({ via: "external" }))
    .or(`scheduled_for.is.null,scheduled_for.lte.${now.toISOString()}`)
    .order("scheduled_for", { ascending: true, nullsFirst: true }).limit(limit);
  if (error) fail("due", error);
  return asTopics(data);
}

/** A brand's topics in these statuses (the sweep's in-progress rows). */
export async function inStatus(sb: SupabaseClient, organizationId: string, statuses: TopicStatus[]): Promise<Topic[]> {
  const { data, error } = await sb.from("content_topics").select("*").eq("organization_id", organizationId).in("status", statuses);
  if (error) fail("in_status", error);
  return asTopics(data);
}

// Content campaigns (0190; soulful-content-program DESIGN.md §5 D5): a site's month / quarter / year of content set once.
// A campaign proposes nothing by itself: the schedule still plans one month at a time from that month's trends
// (plan-due.ts), and a month inside an active campaign takes its topic count and theme, its topics carrying campaign_id.
// Outside every campaign the month plan is unchanged (PLAN_TOPICS, no theme). Browser-safe except the store functions.
import type { SupabaseClient } from "@supabase/supabase-js";
import { monthKey } from "./store";

export const CAMPAIGN_PERIODS = ["month", "quarter", "year"] as const;
export type CampaignPeriod = (typeof CAMPAIGN_PERIODS)[number];
export const PERIOD_MONTHS: Readonly<Record<CampaignPeriod, number>> = { month: 1, quarter: 3, year: 12 };
export type CampaignStatus = "active" | "paused" | "done";
/** A month's topics when no campaign covers it, and a new campaign's default (0190's column default is the same 28). */
export const PLAN_TOPICS = 28;
export const MIN_TOPICS_PER_MONTH = 1;
export const MAX_TOPICS_PER_MONTH = 60;
export const MAX_THEME_LENGTH = 500;

export interface Campaign {
  id: string;
  organization_id: string;
  site_id: string;
  start_month: string;          // YYYY-MM-01
  period: CampaignPeriod;
  theme: string | null;
  topics_per_month: number;
  status: CampaignStatus;
  created_by: string;
  created_at: string;
  updated_at: string;
}

/** The plan settings a month takes from its campaign (proposeMonth's input). */
export interface CampaignPlan { campaignId: string; count: number; theme: string | null }

/** Every month a campaign covers, YYYY-MM-01, in order. */
export function campaignMonths(c: Pick<Campaign, "start_month" | "period">): string[] {
  const start = monthKey(c.start_month);
  const y = Number(start.slice(0, 4)), m = Number(start.slice(5, 7)) - 1;
  return Array.from({ length: PERIOD_MONTHS[c.period] }, (_, i) => new Date(Date.UTC(y, m + i, 1)).toISOString().slice(0, 10));
}

export const covers = (c: Pick<Campaign, "start_month" | "period">, month: string) => campaignMonths(c).includes(monthKey(month));

/** The active campaign of this site covering this month, or null. Paused and done campaigns never apply; if two active
 *  ones overlap (the create route refuses that, this is the fallback) the newest wins. */
export function campaignForMonth(campaigns: readonly Campaign[], siteId: string, month: string): Campaign | null {
  const hits = campaigns.filter((c) => c.site_id === siteId && c.status === "active" && covers(c, month));
  return hits.sort((a, b) => b.created_at.localeCompare(a.created_at))[0] ?? null;
}

export const planOf = (c: Campaign): CampaignPlan => ({ campaignId: c.id, count: c.topics_per_month, theme: c.theme });

/** One month's line on the page: 已提案 (its topics exist), 待提案 (this month, the schedule has not reached it yet),
 *  未到 (later), 沒有提案 (past and none: the campaign was paused, or planning failed all month). */
export type MonthProgress = "proposed" | "pending" | "upcoming" | "missed";
export function campaignProgress(c: Pick<Campaign, "start_month" | "period">, proposedMonths: readonly string[], currentMonth: string): Array<{ month: string; state: MonthProgress }> {
  const done = new Set(proposedMonths.map(monthKey));
  const now = monthKey(currentMonth);
  return campaignMonths(c).map((month) => ({
    month, state: done.has(month) ? "proposed" : month === now ? "pending" : month > now ? "upcoming" : "missed",
  }));
}

/** The checked input of a new campaign, or the reason it is refused. startMonth is YYYY-MM, not before `currentMonth`. */
export function parseCampaignInput(b: Record<string, unknown>, currentMonth: string):
  { ok: true; value: { startMonth: string; period: CampaignPeriod; theme: string | null; topicsPerMonth: number } } | { ok: false; error: string } {
  const period = b.period as CampaignPeriod;
  if (!CAMPAIGN_PERIODS.includes(period)) return { ok: false, error: "period must be month, quarter or year" };
  const sm = typeof b.startMonth === "string" ? b.startMonth.trim() : "";
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(sm)) return { ok: false, error: "startMonth (YYYY-MM) required" };
  const startMonth = monthKey(sm);
  if (startMonth < monthKey(currentMonth)) return { ok: false, error: "startMonth is in the past" };
  const n = b.topicsPerMonth === undefined ? PLAN_TOPICS : Number(b.topicsPerMonth);
  if (!Number.isInteger(n) || n < MIN_TOPICS_PER_MONTH || n > MAX_TOPICS_PER_MONTH) return { ok: false, error: `topicsPerMonth must be ${MIN_TOPICS_PER_MONTH}-${MAX_TOPICS_PER_MONTH}` };
  const theme = typeof b.theme === "string" ? b.theme.trim() : "";
  if (theme.length > MAX_THEME_LENGTH) return { ok: false, error: `theme is longer than ${MAX_THEME_LENGTH}` };
  return { ok: true, value: { startMonth, period, theme: theme || null, topicsPerMonth: n } };
}

const fail = (what: string, e: { message: string }): never => { throw new Error(`content_campaigns:${what}:${e.message}`); };

/** A site's campaigns, newest first. */
export async function listCampaigns(sb: SupabaseClient, siteId: string): Promise<Campaign[]> {
  const { data, error } = await sb.from("content_campaigns").select("*").eq("site_id", siteId).order("created_at", { ascending: false });
  if (error) fail("list", error);
  return (data ?? []) as Campaign[];
}

export async function campaignById(sb: SupabaseClient, id: string): Promise<Campaign | null> {
  const { data, error } = await sb.from("content_campaigns").select("*").eq("id", id).maybeSingle();
  if (error) fail("get", error);
  return (data as Campaign | null) ?? null;
}

/** The months of each campaign that already have topics (the page's progress). */
export async function proposedMonthsOf(sb: SupabaseClient, campaignIds: string[]): Promise<Record<string, string[]>> {
  const out: Record<string, string[]> = Object.fromEntries(campaignIds.map((id) => [id, [] as string[]]));
  if (!campaignIds.length) return out;
  const { data, error } = await sb.from("content_topics").select("campaign_id, month").in("campaign_id", campaignIds);
  if (error) fail("progress", error);
  for (const r of (data ?? []) as Array<{ campaign_id: string; month: string }>) {
    const list = out[r.campaign_id];
    if (list && !list.includes(r.month)) list.push(r.month);
  }
  return out;
}

export async function insertCampaign(sb: SupabaseClient, row: Pick<Campaign, "organization_id" | "site_id" | "start_month" | "period" | "theme" | "topics_per_month" | "created_by">): Promise<Campaign> {
  const { data, error } = await sb.from("content_campaigns").insert(row).select("*").single();
  if (error) fail("insert", error);
  return data as Campaign;
}

/** active <-> paused, and -> done. Only from the status the caller read; returns null when the row moved meanwhile. */
const MOVES: Readonly<Record<CampaignStatus, readonly CampaignStatus[]>> = { active: ["paused", "done"], paused: ["active", "done"], done: [] };
export const canMoveCampaign = (from: CampaignStatus, to: CampaignStatus) => MOVES[from].includes(to);
export async function setCampaignStatus(sb: SupabaseClient, c: Pick<Campaign, "id" | "organization_id" | "status">, to: CampaignStatus): Promise<Campaign | null> {
  if (!canMoveCampaign(c.status, to)) return null;
  const { data, error } = await sb.from("content_campaigns").update({ status: to, updated_at: new Date().toISOString() })
    .eq("id", c.id).eq("organization_id", c.organization_id).eq("status", c.status).select("*");
  if (error) fail("status", error);
  return ((data ?? []) as Campaign[])[0] ?? null;
}

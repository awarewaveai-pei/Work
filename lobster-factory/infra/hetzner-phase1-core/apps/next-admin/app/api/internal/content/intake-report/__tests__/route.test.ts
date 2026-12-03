// S7: the daily report route over the real intakeReport, with in-memory ports behind it: no secret = 401, a site with
// externalIntake off is not listed, the numbers read as the topics page and the daily cap do (buildOverview inProgress,
// mcpHandInsToday), and the web form's hand-ins are listed but not counted.
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { HandInRow, ReportPorts } from "@/lib/content/topics/intake-report";
import type { IntakeSiteRow } from "@/lib/content/topics/intake-sites";
import { buildOverview } from "@/lib/content/topics/overview";
import { mcpHandInsToday } from "@/lib/content/topics/store";

const world = vi.hoisted(() => ({ ports: undefined as unknown, now: new Date("2026-11-30T04:00:00Z") }));
vi.mock("@/lib/content/topics/intake-report", async (load) => {
  const real = await load<typeof import("@/lib/content/topics/intake-report")>();
  return { ...real, intakeReport: (day: string | null) => real.intakeReport(day, world.ports as ReportPorts, world.now) };
});

import { GET } from "../route";

const site = (id: string, d: Record<string, unknown>): IntakeSiteRow =>
  ({ id, name: `Site ${id}`, url: `https://${id}.test`, organization_id: "org-own", content_defaults: d as IntakeSiteRow["content_defaults"] });
const sites = [site("wp-aw", { externalIntake: true, externalDailyCount: 3 }), site("wp-off", { externalIntake: false, externalDailyCount: 3 })];
const ok = (detail: string) => ({ name: "seo", pass: true, detail });
const hand = (id: string, at: string, via: string, status: HandInRow["status"], more: Partial<HandInRow> = {}): HandInRow =>
  ({ id, title: `題目 ${id}`, status, last_error: null, artifacts: {}, review: null, created_at: at, submitted_via: via, ...more });
// Taipei (UTC+8): 2026-11-30 is 2026-11-29T16:00Z .. 2026-11-30T16:00Z
const rows: Record<string, HandInRow[]> = {
  "wp-aw": [
    hand("yesterday", "2026-11-29T15:59:00Z", "mcp", "reviewed"),
    hand("t1", "2026-11-29T16:30:00Z", "mcp", "reviewed", {
      artifacts: { article: { wp_edit_url: "https://wp-aw.test/wp-admin/post.php?post=7&action=edit" } },
      review: { pass: false, checks: [ok("SEO 82"), { name: "forbidden", pass: false, detail: "出現禁用詞：保證治癒" }, { name: "cover", pass: false, detail: "封面套版失敗" }], at: "" } }),
    hand("t2", "2026-11-30T01:00:00Z", "mcp", "embedded"),
    hand("t3", "2026-11-30T02:00:00Z", "mcp", "failed", { last_error: "WordPress 草稿失敗（publish）：timeout" }),
    hand("t4", "2026-11-30T03:00:00Z", "mcp", "approved"),
    hand("w1", "2026-11-30T03:30:00Z", "web", "generating"),
  ],
  "wp-off": [hand("off1", "2026-11-30T01:00:00Z", "mcp", "reviewed")],
};
world.ports = {
  sites: async (ids) => sites.filter((s) => ids.includes(s.id)),
  subscriptionAllowed: async () => true,
  timeZone: async () => "Asia/Taipei",
  handIns: async (siteId, from, to) => (rows[siteId] ?? []).filter((r) => r.created_at >= from && r.created_at < to),
} satisfies ReportPorts;

const get = (q = "", secret: string | null = "s3cret") =>
  GET(new Request(`http://next-admin:3000/api/internal/content/intake-report${q}`, { headers: secret ? { authorization: `Bearer ${secret}` } : {} }));

const saved = { secret: process.env.CONTENT_INTAKE_SECRET, map: process.env.CONTENT_INTAKE_SITE_MAP };
beforeEach(() => {
  process.env.CONTENT_INTAKE_SECRET = "s3cret";
  process.env.CONTENT_INTAKE_SITE_MAP = JSON.stringify({ "aware-wave": "wp-aw", off: "wp-off" });
});
afterAll(() => {
  for (const [k, v] of [["CONTENT_INTAKE_SECRET", saved.secret], ["CONTENT_INTAKE_SITE_MAP", saved.map]] as const) {
    if (v === undefined) delete process.env[k]; else process.env[k] = v;
  }
});

describe("GET /api/internal/content/intake-report (S7)", () => {
  it("401 without the secret or with a wrong one", async () => {
    expect((await get("", null)).status).toBe(401);
    expect((await get("", "wrong")).status).toBe(401);
  });

  it("a site with externalIntake off is not listed", async () => {
    const { sites: out } = await (await get()).json();
    expect(out.map((s: { site_id: string }) => s.site_id)).toEqual(["aware-wave"]);
  });

  it("no date = the organization's today; numbers read as the topics page and the daily cap; web hand-ins listed, not counted", async () => {
    const res = await get();
    expect(res.status).toBe(200);
    const [aw] = (await res.json()).sites;
    expect(aw.date).toBe("2026-11-30");
    const today = rows["wp-aw"].slice(1);
    // the same count get_brief and the MCP door's cap read (the web form's w1 is not in it)
    expect(aw.daily).toEqual({ allowed: 3, submitted_today: mcpHandInsToday(today, "Asia/Taipei", world.now), remaining: 0 });
    expect(aw.daily.submitted_today).toBe(4);
    // 製作中 = the topics page's inProgress for the same topics
    const [ov] = buildOverview({ sites: [{ id: "wp-aw", name: "x", organizationId: "org-own", orgName: "x", defaults: null, attemptedAt: null }], schedules: [],
      topics: today.map((t) => ({ siteId: "wp-aw", status: t.status, source: "manual" as const })), canPlan: {}, spendUsd: {} });
    expect(aw.counts.making).toBe(ov.inProgress);
    expect(aw.counts.failed).toBe(ov.failed);
    expect(aw.counts).toMatchObject({ queued: 1, making: 2, reviewed: 1, failed: 1, published: 0 });
    expect(aw.articles.map((a: { topic_id: string; via: string }) => [a.topic_id, a.via])).toEqual([["t1", "mcp"], ["t2", "mcp"], ["t3", "mcp"], ["t4", "mcp"], ["w1", "web"]]);
    const [t1, , t3] = aw.articles;
    expect(t1).toMatchObject({ state: "reviewed", state_text: "已審核，等你按發布", wp_edit_url: "https://wp-aw.test/wp-admin/post.php?post=7&action=edit",
      failed_checks: "出現禁用詞：保證治癒；封面套版失敗", error: null });
    expect(t3).toMatchObject({ state: "failed", error: "WordPress 草稿失敗（publish）：timeout", wp_edit_url: null, failed_checks: null });
  });

  it("?date= reads that day of the organization; a bad date is 400", async () => {
    const [aw] = (await (await get("?date=2026-11-29")).json()).sites;
    expect(aw.articles.map((a: { topic_id: string }) => a.topic_id)).toEqual(["yesterday"]);
    expect(aw.daily).toEqual({ allowed: 3, submitted_today: 1, remaining: 2 });
    expect((await get("?date=2026-02-30")).status).toBe(400);
  });
});

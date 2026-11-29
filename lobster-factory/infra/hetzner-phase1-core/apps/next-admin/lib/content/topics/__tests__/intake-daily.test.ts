// S-merge: one rule for a site's 每天幾篇 (store.ts mcpHandInsToday). Web-form articles take none of it, "today" is the
// organization's own day, and get_brief's remaining and the MCP door's refusal read the same count.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { acceptExternalSubmission, type AcceptPorts, type ExternalInput } from "../external-submission";
import { intakeBrief, type IntakePorts } from "../intake-sites";
import { mcpHandInsToday, type ExternalHandIn, type NewTopic, type Topic } from "../store";
import type { TickDeps } from "../tick";

const BASE = "https://pub-a88b06f569bd41a3b9e27e29644d520e.r2.dev";
const key = (n: number) => `${BASE}/designs/2026-11/0000000${n}-0000-4000-8000-000000000000.webp`;
const markdown = (keyword: string) => [
  "<!-- CONTENT_META_START -->", "SEO_TITLE: 正念呼吸 7 個方法", "META_DESC: 描述", `FOCUS_KEYWORD: ${keyword}`,
  "COVER_TITLE: 正念呼吸入門", "COVER_SUBTITLE: 五分鐘找回平靜", "<!-- CONTENT_META_END -->", "# 正念呼吸",
  ...[1, 2, 3, 4].map((n) => `段落 ${n}\n\n![圖${n}](IMAGE_PLACEHOLDER_${n} "Scene ${n}")`),
].join("\n\n");
const input = (n: number): ExternalInput => ({
  siteId: "wp-aw", requestId: `req-000${n}`, markdown: markdown(`k${n}`), bodyImages: [1, 2, 3, 4].map(key), coverBase: key(5),
  social: { facebook: "臉書文字" }, formats: ["article", "social"],
});
const web = { actor: "user:1", via: "web" as const };
const mcp = { actor: "mcp:gpt", via: "mcp" as const };

/** One topic table behind both doors and get_brief; both count through the real mcpHandInsToday. */
function world(dailyCount: number) {
  const rows: Topic[] = [];
  const defaults = { externalIntake: true, externalDailyCount: dailyCount };
  const mcpToday = async () =>
    mcpHandInsToday(rows.map((r) => ({ created_at: r.created_at, submitted_via: String(r.source_ref.submitted_via) })), "Asia/Taipei", new Date());
  const deps = { blocker: async () => null, start: async (t: Topic) => ({ ...t, status: "generating" as const }) } as unknown as TickDeps;
  const accept: AcceptPorts = {
    site: async () => ({ organizationId: "org-own", defaults }),
    mcpToday,
    subscriptionAllowed: async () => true,
    connectedKeys: async () => ["facebook"],
    byRequest: async (siteId, requestId) => rows.find((r) => r.site_id === siteId && r.source_ref.request_id === requestId) ?? null,
    insert: async (n: NewTopic) => {
      const t = { ...n, id: `t${rows.length + 1}`, status: "proposed", version: 1, artifacts: {}, review: null, last_error: null, started_on: null,
        created_at: new Date().toISOString(), updated_at: "", angle: null, scheduled_for: null, source_ref: n.source_ref ?? {}, formats: n.formats ?? [] } as Topic;
      rows.push(t);
      return t;
    },
    pipeline: async () => ({ deps, cap: 99 }),
    approve: async (t) => ({ ...t, status: "approved" as const }),
    later: () => {},
  };
  const brief: IntakePorts = {
    sites: async () => [{ id: "wp-aw", name: "AW", url: "https://wp-aw.test", organization_id: "org-own", content_defaults: defaults }],
    subscriptionAllowed: async () => true, connectedKeys: async () => ["facebook"], recent: async () => [], month: async () => [], mcpToday,
  };
  return { accept, remaining: async () => (await intakeBrief("aware-wave", brief))!.daily.remaining };
}

const savedMap = process.env.CONTENT_INTAKE_SITE_MAP;
beforeAll(() => { process.env.CONTENT_INTAKE_SITE_MAP = JSON.stringify({ "aware-wave": "wp-aw" }); });
afterAll(() => { if (savedMap === undefined) delete process.env.CONTENT_INTAKE_SITE_MAP; else process.env.CONTENT_INTAKE_SITE_MAP = savedMap; });

describe("a site's 每天幾篇 (S-merge)", () => {
  it("web-form articles take none of it: GPT can still hand in, and get_brief's remaining says so", async () => {
    const w = world(1);
    for (const n of [1, 2, 3]) expect(await acceptExternalSubmission(input(n), web, w.accept)).toMatchObject({ ok: true, created: true });
    expect(await w.remaining()).toBe(1);
    expect(await acceptExternalSubmission(input(4), mcp, w.accept)).toMatchObject({ ok: true, created: true });
    expect(await w.remaining()).toBe(0);
  });

  it("get_brief's remaining reaches 0 exactly when the MCP door starts refusing", async () => {
    const w = world(2);
    for (const n of [1, 2]) {
      expect(await w.remaining()).toBeGreaterThan(0);
      expect(await acceptExternalSubmission(input(n), mcp, w.accept)).toMatchObject({ ok: true, created: true });
    }
    expect(await w.remaining()).toBe(0);
    expect(await acceptExternalSubmission(input(3), mcp, w.accept)).toEqual({ ok: false, code: "blocked", error: "今天的外部交稿已達上限 2 篇" });
  });

  it("today is the organization's day: past Taipei midnight, still the day before in Los Angeles", () => {
    const now = new Date("2026-11-30T17:00:00Z");   // Taipei 12-01 01:00, Los Angeles 11-30 09:00
    const rows: ExternalHandIn[] = [
      { created_at: "2026-11-30T09:00:00Z", submitted_via: "mcp" },   // LA 11-30 01:00: today
      { created_at: "2026-11-30T15:30:00Z", submitted_via: "mcp" },   // LA 11-30 07:30 (Taipei 11-30 23:30): today
      { created_at: "2026-11-30T07:00:00Z", submitted_via: "mcp" },   // LA 11-29 23:00: yesterday
      { created_at: "2026-11-30T10:00:00Z", submitted_via: "web" },   // a person's: never counted
    ];
    expect(mcpHandInsToday(rows, "America/Los_Angeles", now)).toBe(2);
    expect(mcpHandInsToday(rows, "Asia/Taipei", now)).toBe(0);
  });
});

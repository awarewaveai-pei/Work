// G3: acceptExternalSubmission against an in-memory topic table that keeps the database's unique (organization, month,
// keyword): a good submission becomes one started external topic, the same request again returns it, and every refusal
// writes nothing.
import { describe, expect, it } from "vitest";
import { acceptExternalSubmission, MAX_MARKDOWN_CHARS, type AcceptPorts, type ExternalInput } from "../external-submission";
import type { NewTopic, Topic } from "../store";
import type { TickDeps } from "../tick";

const BASE = "https://pub-a88b06f569bd41a3b9e27e29644d520e.r2.dev";
const key = (n: number) => `${BASE}/designs/2026-11/0000000${n}-0000-4000-8000-000000000000.webp`;
const markdown = (keyword = "正念") => [
  "<!-- CONTENT_META_START -->", "SEO_TITLE: 正念呼吸 7 個方法", "META_DESC: 描述", `FOCUS_KEYWORD: ${keyword}`,
  "COVER_TITLE: 正念呼吸入門", "COVER_SUBTITLE: 五分鐘找回平靜", "<!-- CONTENT_META_END -->", "# 正念呼吸",
  ...[1, 2, 3, 4].map((n) => `段落 ${n}\n\n![圖${n}](IMAGE_PLACEHOLDER_${n} "Scene ${n}")`),
].join("\n\n");
const input = (over: Partial<ExternalInput> = {}): ExternalInput => ({
  siteId: "site1", requestId: "req-0001", markdown: markdown(), bodyImages: [1, 2, 3, 4].map(key), coverBase: key(5),
  social: { facebook: "臉書文字" }, formats: ["article", "social"], ...over,
});

function world(opts: { allowed?: boolean; intake?: boolean; today?: number } = {}) {
  const rows: Topic[] = [];
  const runs: Array<() => Promise<unknown>> = [];
  const deps = {
    blocker: async () => null,
    start: async (t: Topic) => { const r = { ...t, status: "generating" as const, version: t.version + 1 }; rows[rows.findIndex((x) => x.id === t.id)] = r; return r; },
  } as unknown as TickDeps;
  const ports: AcceptPorts = {
    site: async (id) => (id === "site1" ? { organizationId: "org1", defaults: { externalIntake: opts.intake ?? true, externalDailyCount: 2 } } : null),
    externalSince: async () => opts.today ?? rows.length,
    subscriptionAllowed: async () => opts.allowed ?? true,
    connectedKeys: async () => ["facebook", "threads"],
    byRequest: async (siteId, requestId) => rows.find((r) => r.site_id === siteId && r.source_ref.request_id === requestId) ?? null,
    insert: async (n: NewTopic) => {
      if (rows.some((r) => r.organization_id === n.organization_id && r.month === n.month && r.keyword === n.keyword)) return null;
      const t = { ...n, id: `t${rows.length + 1}`, status: "proposed", version: 1, artifacts: {}, review: null, last_error: null, started_on: null,
        created_at: "", updated_at: "", angle: null, scheduled_for: null, source_ref: n.source_ref ?? {}, formats: n.formats ?? [] } as Topic;
      rows.push(t);
      return t;
    },
    pipeline: async () => ({ deps, cap: 2 }),
    approve: async (t) => { const r = { ...t, status: "approved" as const, version: t.version + 1 }; rows[rows.findIndex((x) => x.id === t.id)] = r; return r; },
    later: (run) => { runs.push(run); },
  };
  return { rows, runs, ports };
}
const mcp = { actor: "mcp:gpt", via: "mcp" as const };

describe("acceptExternalSubmission (G3)", () => {
  it("a good submission: one external topic, started, its making after the answer", async () => {
    const w = world();
    const r = await acceptExternalSubmission(input(), mcp, w.ports);
    expect(r).toEqual({ ok: true, topicId: "t1", status: "generating", created: true, missingSocial: ["threads"] });
    expect(w.rows).toHaveLength(1);
    expect(w.rows[0]).toMatchObject({ source: "manual", organization_id: "org1", site_id: "site1", keyword: "正念", formats: ["article", "social"],
      created_by: "mcp:gpt", source_ref: { via: "external", submitted_via: "mcp", request_id: "req-0001", cover_base: key(5), body_images: [1, 2, 3, 4].map(key) } });
    expect(w.runs).toHaveLength(1);
  });

  it("S3: the site's switch off and its day full answer with their own words", async () => {
    expect(await acceptExternalSubmission(input(), mcp, world({ intake: false }).ports))
      .toEqual({ ok: false, code: "forbidden", error: "這個網站沒有開啟 GPT 交稿" });
    expect(await acceptExternalSubmission(input(), mcp, world({ today: 2 }).ports))
      .toEqual({ ok: false, code: "blocked", error: "今天的外部交稿已達上限 2 篇" });
  });

  it("the same requestId again: the same topic, still one row, nothing started again", async () => {
    const w = world();
    await acceptExternalSubmission(input(), mcp, w.ports);
    const again = await acceptExternalSubmission(input(), mcp, w.ports);
    expect(again).toMatchObject({ ok: true, topicId: "t1", created: false });
    expect(w.rows).toHaveLength(1);
    expect(w.runs).toHaveLength(1);
  });

  it("refusals write nothing: placeholder count off, a picture not ours, the keyword taken this month, a customer's site over MCP", async () => {
    const cases: Array<[Partial<ExternalInput>, string, { allowed?: boolean; intake?: boolean; today?: number }?]> = [
      [{ bodyImages: [1, 2, 3].map(key) }, "invalid"],
      [{ coverBase: "https://evil.example/designs/2026-11/00000005-0000-4000-8000-000000000000.webp" }, "invalid"],
      [{ bodyImages: [key(1), key(2), key(3), `${BASE}/private/a.webp`] }, "invalid"],
      [{}, "forbidden", { allowed: false }],
      [{}, "forbidden", { intake: false }],
      [{}, "blocked", { today: 2 }],
      [{ markdown: markdown() + "字".repeat(MAX_MARKDOWN_CHARS) }, "invalid"],
    ];
    for (const [over, code, opts] of cases) {
      const w = world(opts);
      expect(await acceptExternalSubmission(input(over), mcp, w.ports)).toMatchObject({ ok: false, code });
      expect(w.rows).toEqual([]);
    }
    // the web door does not ask the subscription: the route checks the person
    expect(await acceptExternalSubmission(input(), { actor: "staff:x", via: "web" }, world({ allowed: false }).ports)).toMatchObject({ ok: true });
    expect(await acceptExternalSubmission(input(), { actor: "staff:x", via: "web" }, world({ intake: false, today: 9 }).ports)).toMatchObject({ ok: true });

    const w = world();
    await acceptExternalSubmission(input(), mcp, w.ports);
    const dup = await acceptExternalSubmission(input({ requestId: "req-0002" }), mcp, w.ports);
    expect(dup).toEqual({ ok: false, code: "duplicate_keyword", error: "這個月已經有關鍵字「正念」的題目，換一個 FOCUS_KEYWORD 再交" });
    expect(w.rows).toHaveLength(1);
  });
});

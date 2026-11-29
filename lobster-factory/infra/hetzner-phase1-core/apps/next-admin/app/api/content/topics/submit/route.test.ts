// W1: the web door for an external article. A customer of another organization gets 404 for the site; without
// content.article the route refuses; a good submission is 202 with its topic; the same requestId returns the same topic
// without uploading again.
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  holds: true,
  asked: [] as Array<{ key: string; org: string | null }>,
  topics: new Map<string, { id: string; organization_id: string; status: string }>(),
  puts: 0, deleted: [] as string[],
  inputs: [] as Array<Record<string, unknown>>,
}));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("@/lib/supabase-server", () => ({ getSupabaseWriteClient: () => ({}) }));
vi.mock("@/lib/entitlements/grant", () => ({
  thenRun: {},
  withFeature: (key: string, _h: unknown, opts: { org: () => string }) => async (_r: Request, run: () => Promise<Response>) => {
    m.asked.push({ key, org: opts.org() });
    return m.holds ? run() : Response.json({ ok: false, code: "not_entitled" }, { status: 403 });
  },
}));
vi.mock("@/lib/content/brand-voice-store", () => ({ loadSiteBrand: async (_sb: unknown, id: string) => (id === "site-a" ? { siteId: id, organizationId: "org-a", defaults: {} } : null) }));
vi.mock("@/lib/content/topics/store", () => ({
  externalTopicByRequest: async (_sb: unknown, _s: string, req: string) => m.topics.get(req) ?? null,
}));
vi.mock("@/lib/content/topics/external-submission", () => ({
  acceptExternalSubmission: async (input: Record<string, unknown>) => {
    m.inputs.push(input);
    const t = { id: `t${m.topics.size + 1}`, organization_id: "org-a", status: "generating" };
    m.topics.set(String(input.requestId), t);
    return { ok: true, topicId: t.id, status: t.status, created: true, missingSocial: [] };
  },
}));
vi.mock("@/lib/studio/wp-web-image", () => ({ toWebUnder150KB: async (b: Buffer) => b }));
vi.mock("@/lib/storage/r2", () => ({
  buildWebImageKey: () => `web/2026-11/0000000${m.puts}-0000-4000-8000-000000000000.webp`,
  putDesignObject: async (key: string) => { m.puts++; return { ok: true, publicUrl: `https://cdn/${key}` }; },
  deleteDesignObject: async (key: string) => { m.deleted.push(key); return { ok: true }; },
}));

const { POST } = await import("./route");
const png = (name: string) => new File([new Uint8Array([1, 2, 3])], name, { type: "image/png" });
function submit(opts: { siteId?: string; requestId?: string; client?: string } = {}) {
  const f = new FormData();
  f.set("siteId", opts.siteId ?? "site-a");
  f.set("requestId", opts.requestId ?? "web-req-0001");
  f.set("markdown", "# x");
  f.set("social", JSON.stringify({ facebook: "文字" }));
  for (const n of [1, 2, 3, 4]) f.append("body_images", png(`b${n}.png`));
  f.set("cover_image", png("cover.png"));
  const headers: Record<string, string> = opts.client
    ? { "x-ops-claims-role": "operator", "x-ops-user-kind": "client", "x-ops-org-id": opts.client }
    : { "x-ops-claims-role": "operator", "x-ops-user-kind": "staff" };
  return POST(new Request("http://localhost/api/content/topics/submit", { method: "POST", headers, body: f }));
}

beforeEach(() => { Object.assign(m, { holds: true, asked: [], puts: 0, deleted: [], inputs: [] }); m.topics.clear(); });

describe("POST /api/content/topics/submit (W1)", () => {
  it("a site of another organization: 404, nothing uploaded or asked", async () => {
    const res = await submit({ client: "org-b" });
    expect(res.status).toBe(404);
    expect([m.puts, m.asked.length, m.inputs.length]).toEqual([0, 0, 0]);
    expect((await submit({ siteId: "nope" })).status).toBe(404);
  });

  it("without content.article: refused, nothing uploaded; it was asked for the site's organization", async () => {
    m.holds = false;
    const res = await submit({ client: "org-a" });
    expect(res.status).toBe(403);
    expect(m.asked).toEqual([{ key: "content.article", org: "org-a" }]);
    expect(m.puts).toBe(0);
  });

  it("a good submission: 202 with its topic; pictures uploaded in order and handed over as the person, via web", async () => {
    const res = await submit({ client: "org-a" });
    expect(res.status).toBe(202);
    expect(await res.json()).toMatchObject({ ok: true, topicId: "t1", created: true });
    expect(m.inputs[0]).toMatchObject({ siteId: "site-a", requestId: "web-req-0001", formats: ["article", "social"], social: { facebook: "文字" },
      bodyImages: [0, 1, 2, 3].map((n) => `https://cdn/web/2026-11/0000000${n}-0000-4000-8000-000000000000.webp`),
      coverBase: "https://cdn/web/2026-11/00000004-0000-4000-8000-000000000000.webp", squareBase: null });
  });

  it("the same requestId again: the same topic, nothing uploaded a second time", async () => {
    await submit();
    const puts = m.puts;
    const res = await submit();
    expect(res.status).toBe(202);
    expect(await res.json()).toMatchObject({ topicId: "t1", created: false });
    expect(m.puts).toBe(puts);
    expect(m.inputs).toHaveLength(1);
  });
});

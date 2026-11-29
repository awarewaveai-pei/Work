// G2: an article handed in from outside (source_ref.via = "external") is made from its own markdown, pictures and social
// texts: no article model, no paid image, no social writer call; the cover is laid on its 16:9 picture, the body
// pictures land in their paragraphs, and the social drafts carry the handed-in texts. A channel without a text fails
// the social check; a picture outside our bucket's minted keys refuses the whole topic.
import { beforeEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";

const BASE = "https://pub-a88b06f569bd41a3b9e27e29644d520e.r2.dev";
const m = vi.hoisted(() => ({
  paid: 0, articleStage: 0, writer: 0,
  pictures: new Map<string, Buffer>(),
  published: [] as Array<Record<string, unknown>>,
  rendered: [] as Array<{ bg: string; size: { width: number; height: number } }>,
  saved: [] as Array<{ targets: Array<{ account_id: string; custom_body: string | null }> }>,
  stored: 0,
  puts: [] as Buffer[],
}));
vi.mock("@/lib/entitlements/grant", () => ({ runForOrg: (_o: string, _a: string, fn: () => unknown) => fn(), grantFor: async () => ({ actor: "staff:x" }) }));
vi.mock("@/lib/content/brand-voice-store", () => ({ loadSiteBrand: async () => ({ organizationId: "org1", defaults: {} }) }));
vi.mock("@/lib/storage/r2", async (orig) => ({
  ...(await orig<typeof import("@/lib/storage/r2")>()),
  isR2Configured: () => true,
  getDesignObjectByUrl: async (u: string) => (m.pictures.has(u) ? { ok: true, body: m.pictures.get(u)!, contentType: "image/png" } : { ok: false, error: "missing" }),
  buildDesignKey: () => "designs/2026-11/cover.webp",
  putDesignObject: async (_k: string, body: Buffer) => { m.puts.push(body); return { ok: true, publicUrl: `https://cdn/cover-${++m.stored}.webp` }; },
}));
vi.mock("@/lib/content/cover/render", () => ({
  renderCover: async (bg: Buffer, _t: unknown, _s: unknown, size: { width: number; height: number }) => {
    m.rendered.push({ bg: [...m.pictures].find(([, b]) => b.equals(bg))?.[0] ?? "?", size });
    return { buffer: Buffer.from("cover"), mime: "image/webp" };
  },
}));
vi.mock("@/lib/content/image/make-image", () => ({ makeContentImage: async () => { m.paid++; return { ok: false, error: "must not be called" }; } }));
vi.mock("@/lib/social/write-posts-claude", () => ({ claudeWriter: async () => { m.writer++; throw new Error("must not be called"); } }));
vi.mock("@/lib/content/pipeline", () => ({
  runContentPipeline: async (input: Record<string, unknown>, opts: { stages: string[] }) => {
    if (opts.stages.includes("article")) { m.articleStage++; return { ok: false, error: "must not be called" }; }
    m.published.push(input);
    return { ok: true, publish: { post_id: 9, edit_url: "e" }, qualityReport: { score: 80 } };
  },
}));
vi.mock("@/lib/social/store", async (orig) => ({
  ...(await orig<typeof import("@/lib/social/store")>()),
  listAccounts: async () => ["facebook", "threads"].map((p) => ({ id: p, platform: p, status: "connected" })),
  accountPlatforms: async (_o: string, ids: string[]) => new Map(ids.map((id) => [id, id])),
  getPost: async (_o: string, id: string) => ({ id, state: "draft", version: 1, media: [], targets: [] }),
  addImage: async () => ({ id: "media1" }),
  savePost: async (_o: string, id: string | null, _v: unknown, _f: unknown, targets: Array<{ account_id: string; custom_body: string | null }> | null) => {
    if (!id) m.saved.push({ targets: targets ?? [] });
    return { id: id ?? `p${m.saved.length}`, version: 2 };
  },
}));

const { topicDeps } = await import("../make");
const { MakeError } = await import("../tick");
import type { Topic } from "../store";

const key = (n: number) => `${BASE}/designs/2026-11/0000000${n}-0000-4000-8000-000000000000.png`;
const png = (w: number, h: number) => sharp({ create: { width: w, height: h, channels: 3, background: "#888" } }).png().toBuffer();
const MARKDOWN = [
  "<!-- CONTENT_META_START -->", "SEO_TITLE: 正念呼吸 7 個方法", "META_DESC: 描述", "FOCUS_KEYWORD: 正念",
  "COVER_TITLE: 正念呼吸入門", "COVER_SUBTITLE: 五分鐘找回平靜", "<!-- CONTENT_META_END -->", "# 正念呼吸",
  "第一段", "![一](IMAGE_PLACEHOLDER_1 \"Scene 1\")", "第二段", "![二](IMAGE_PLACEHOLDER_2 \"Scene 2\")",
].join("\n\n");
const SOCIAL = { facebook: "今天練習正念呼吸，五分鐘就能讓心安靜下來。", threads: "你今天有好好呼吸嗎？試試這個五分鐘練習。" };
// ai_call_logs as a table keyed by id: upsert with ignoreDuplicates keeps the existing row (G5)
const ledger = new Map<string, Record<string, unknown>>();
const sb = { from: () => ({
  select: () => { const q = { eq: () => q, gte: () => q, order: () => q, range: async () => ({ data: [], error: null }) }; return q; },
  upsert: async (row: Record<string, unknown>, o: { onConflict: string; ignoreDuplicates: boolean }) => {
    if (o.onConflict === "id" && o.ignoreDuplicates && ledger.has(String(row.id))) return { error: null };
    ledger.set(String(row.id), row);
    return { error: null };
  },
}) };
const topic = (ref: Record<string, unknown> = {}): Topic => ({
  id: "11111111-1111-4111-8111-111111111111", organization_id: "org1", site_id: "s1", title: "正念", keyword: "正念", angle: null,
  source: "manual", month: "2026-11-01", scheduled_for: null, formats: ["article", "social"], status: "generating",
  source_ref: { via: "external", request_id: "r1", markdown: MARKDOWN, body_images: [key(1), key(2)], cover_base: key(3), social: SOCIAL, ...ref },
  artifacts: {}, review: null, version: 1, last_error: null, started_on: null, created_by: "x", created_at: "", updated_at: "",
});
const make = (t: Topic) => topicDeps(sb as never, "org1", "staff:x", { capTwd: 100 }).make(t);
type Check = { name: string; pass: boolean; detail: string };

beforeEach(async () => {
  Object.assign(m, { paid: 0, articleStage: 0, writer: 0, published: [], rendered: [], saved: [], stored: 0, puts: [] });
  ledger.clear();
  m.pictures = new Map([[key(1), await png(300, 200)], [key(2), await png(300, 200)], [key(3), await png(320, 180)]]);
  vi.stubEnv("SERPER_API_KEY", "");
});

describe("G2: an external topic", () => {
  it("no model, no paid image: the cover laid on its 16:9 picture, body pictures in their paragraphs, the handed-in social texts", async () => {
    const made = await make(topic());
    expect([m.paid, m.articleStage, m.writer]).toEqual([0, 0, 0]);
    expect(m.rendered[0]).toEqual({ bg: key(3), size: { width: 1200, height: 900 } });
    expect(m.published[0].featuredImageUrl).toBe("https://cdn/cover-1.webp");
    expect(String(m.published[0].markdown)).toContain(`第一段\n\n![一](${key(1)})\n\n第二段\n\n![二](${key(2)})`);
    const bodies = Object.fromEntries(m.saved.flatMap((p) => p.targets).map((x) => [x.account_id, x.custom_body]));
    expect(bodies).toEqual(SOCIAL);
    const social = (made.artifacts.social as { checks: Check[] }).checks.find((c) => c.name === "social");
    expect(social?.pass).toBe(true);
  });

  it("a 1:1 body picture is centre-cut to 3:2, stored, and that cut goes into its paragraph", async () => {
    m.pictures.set(key(2), await png(300, 300));
    const made = await make(topic());
    expect(m.paid).toBe(0);
    expect(await sharp(m.puts[0]).metadata()).toMatchObject({ width: 300, height: 200, format: "webp" });
    expect(String(m.published[0].markdown)).toContain(["第二段", "![二](https://cdn/cover-1.webp)"].join("\n\n"));
    expect((made.artifacts.article as { checks: Check[] }).checks).toContainEqual({ name: "image", pass: true, detail: "第 2 張內文圖是 300×300，已置中裁成 3:2" });
  });

  it("a channel without a text: the social check fails and names it", async () => {
    const made = await make(topic({ social: { facebook: SOCIAL.facebook } }));
    expect(m.writer).toBe(0);
    const social = (made.artifacts.social as { checks: Check[] }).checks.find((c) => c.name === "social");
    expect(social).toMatchObject({ pass: false, detail: "threads 沒有交文字" });
    expect(made.review.pass).toBe(false);
  });

  it("a picture not of our bucket, or under a key we never mint: refused, nothing made", async () => {
    for (const bad of ["https://evil.example/designs/2026-11/00000001-0000-4000-8000-000000000000.png", `${BASE}/private/secret.png`]) {
      m.published = [];
      const err = await make(topic({ body_images: [key(1), bad] })).catch((e) => e);
      expect(err).toBeInstanceOf(MakeError);
      expect(String(err.message)).toContain("不是自家 R2 存的圖");
      expect(String(err.message)).toContain(bad);
      expect(m.published).toEqual([]);
    }
    expect(m.paid).toBe(0);
  });
});

describe("G5: the ledger row of an external topic", () => {
  it("made: one row, 訂閱, cost 0, the topic id, the door it came through; made again: still that one row", async () => {
    const t = topic({ submitted_via: "mcp" });
    await make(t);
    const rows = [...ledger.values()];
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ job_id: t.id, organization_id: "org1", route: "content/article-generate", model: "chatgpt-subscription",
      vendor: "訂閱", cost_usd: 0, metadata: { external: true, submitted_via: "mcp", request_id: "r1" } });
    await make(t);
    await make({ ...t, artifacts: {} });
    expect([...ledger.values()]).toHaveLength(1);
  });
});

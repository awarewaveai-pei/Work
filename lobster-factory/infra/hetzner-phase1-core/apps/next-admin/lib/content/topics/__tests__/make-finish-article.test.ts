// G1: finishArticle (the unpaid half of makeArticle) with an injected ImageSource -- an article handed in from outside.
// No model is called (no article stage, no makeContentImage), yet the body images, the cover layout (website and social
// sizes) and the WordPress draft are made exactly as for a drawn article.
import { describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  paid: 0,
  stages: [] as string[][],
  published: [] as Array<Record<string, unknown>>,
  covers: [] as Array<{ bg: string; size?: { width: number; height: number } }>,
  stored: 0,
}));
vi.mock("@/lib/entitlements/grant", () => ({ runForOrg: (_o: string, _a: string, fn: () => unknown) => fn(), grantFor: async () => ({ actor: "staff:x" }) }));
vi.mock("@/lib/storage/r2", () => ({
  isR2Configured: () => true,
  isDesignsAsset: (u: unknown) => typeof u === "string" && u.startsWith("https://cdn/"),
  getDesignObjectByUrl: async (u: string) => ({ ok: true, body: Buffer.from(u), contentType: "image/webp" }),
  parseImageDataUrl: () => null,
  buildDesignKey: () => "designs/2026-11/cover.webp",
  putDesignObject: async () => ({ ok: true, publicUrl: `https://cdn/cover-${++m.stored}.webp` }),
}));
vi.mock("@/lib/content/cover/render", () => ({
  renderCover: async (bg: Buffer, _text: unknown, _settings: unknown, size?: { width: number; height: number }) => {
    m.covers.push({ bg: bg.toString(), size });
    return { buffer: Buffer.from("cover"), mime: "image/webp" };
  },
}));
vi.mock("@/lib/content/image/make-image", () => ({ makeContentImage: async () => { m.paid++; return { ok: false, error: "must not be called" }; } }));
vi.mock("@/lib/content/pipeline", () => ({
  runContentPipeline: async (input: Record<string, unknown>, opts: { stages: string[] }) => {
    m.stages.push(opts.stages);
    m.published.push(input);
    return { ok: true, publish: { post_id: 7, edit_url: "e" }, qualityReport: { score: 80 } };
  },
}));

import { finishArticle, type ImageSource } from "../make";
import type { Topic } from "../store";
import type { SiteBrand } from "@/lib/content/brand-voice-store";

const topic: Topic = {
  id: "11111111-1111-4111-8111-111111111111", organization_id: "org1", site_id: "s1", title: "正念", keyword: "正念", angle: null,
  source: "manual", source_ref: {}, month: "2026-11-01", scheduled_for: null, formats: ["article", "social"], status: "generating",
  artifacts: {}, review: null, version: 1, last_error: null, started_on: null, created_by: "x", created_at: "", updated_at: "",
};
const site = { organizationId: "org1", defaults: {} } as unknown as SiteBrand;
const ARTICLE = [
  "<!-- CONTENT_META_START -->", "SEO_TITLE: 正念呼吸 7 個方法", "META_DESC: 描述", "FOCUS_KEYWORD: 正念",
  "COVER_SCENE: lake", "COVER_TITLE: 正念呼吸入門", "COVER_SUBTITLE: 五分鐘找回平靜", "<!-- CONTENT_META_END -->", "# 正念呼吸",
  "![一](IMAGE_PLACEHOLDER_1 \"Scene 1: a\")", "![二](IMAGE_PLACEHOLDER_2 \"Scene 2: b\")",
].join("\n\n");

describe("finishArticle with handed-in images (G1)", () => {
  it("calls no model, takes the images from the source, lays the covers and saves the WordPress draft", async () => {
    const asked: string[] = [];
    const images: ImageSource = {
      body: async (i) => { asked.push(`body ${i}`); return `https://cdn/given-${i}.webp`; },
      coverBase: async (ratio) => { asked.push(`cover ${ratio}`); return `https://cdn/base-${ratio.replace(":", "x")}.webp`; },
    };
    const a = await finishArticle(topic, site, ARTICLE, images, { bodyMax: 4, cover: true, socialSizes: [{ width: 1080, height: 1350 }] });
    expect(m.paid).toBe(0);
    expect(m.stages).toEqual([["quality", "publish"]]);   // no "article" stage
    expect(asked).toEqual(["body 0", "body 1", "cover 16:9", "cover 1:1"]);
    expect(String(m.published[0].markdown)).toContain("![一](https://cdn/given-0.webp)");
    expect(m.published[0].featuredImageUrl).toBe("https://cdn/cover-1.webp");
    expect(m.covers.map((c) => c.bg)).toEqual(["https://cdn/base-16x9.webp", "https://cdn/base-1x1.webp"]);
    expect(a.wp_post_id).toBe(7);
    expect(a.cover).toMatchObject({ title: "正念呼吸入門", image_url: "https://cdn/cover-1.webp", base_url: "https://cdn/base-16x9.webp",
      sizes: { "1080x1350": { image_url: "https://cdn/cover-2.webp", base_url: "https://cdn/base-1x1.webp" } } });
  });
});

// Card C9 (named tests): with 多尺寸 ticked every chosen size gets its own layout override; without, nothing changes --
// no layouts, and the server's design prompt is the single-size one.
import { describe, expect, it } from "vitest";
import { forgePrompt } from "@/lib/script-forge/modules";
import { aiFormatError, aiRefusal, askJsonWithRetry, designPlan, parseAiJson, sanitizeCopyVariants, type SizeSpec } from "./banner-design";
import type { PresetKey } from "./banner-state";
import { COMPOSITION } from "./composition";

const ctx = { lang: "繁體中文", sceneCount: 6, customScenes: 3, brand: null };
const size = (key: PresetKey, w: number, h: number): SizeSpec => ({ key, ratio: key, use: "x", w, h });
const MAIN = size("r191x1", 1200, 630), TALL = size("r9x16", 1080, 1920), SQUARE = size("r1x1", 1080, 1080), WIDE = size("r16x9", 1920, 1080);

describe("AI 一鍵設計 across sizes", () => {
  it("every chosen size gets its own override (from the answer, else by shape)", () => {
    const raw = { headline: "x", layouts: {
      r191x1: { textAlignH: "left", productPos: "right" },
      // an old-style answer: pixel sizes and coordinates are dropped, only the intent stays
      r9x16: { textPos: "top", badgePos: "tr", logoPos: "nowhere", headlineSize: 140, positions: { product: { x: 0.5, y: 0.7 } } },
      r1x1: { nonsense: 1 },
    } };
    const plan = designPlan(raw, MAIN, [MAIN, TALL, SQUARE, WIDE]);
    expect(Object.keys(plan.overrides).sort()).toEqual(["r16x9", "r1x1", "r9x16"]);
    for (const o of Object.values(plan.overrides)) expect(Object.keys(o).length).toBeGreaterThan(0);
    expect(plan.overrides.r9x16).toEqual({ textPos: 0, badgePos: "tr" });
    expect(plan.overrides.r1x1.textAlignH).toBe("center");   // left out / unusable -> square = centred
    expect(plan.overrides.r16x9.productPos).toBe("right");   // wide = words left, product right
    expect(plan.main).toEqual({ textAlignH: "left", productPos: "right" });
  });

  // Codex on R4-A (F3): the answer left the MAIN size out -> its group's default too, not the old places
  it("the main size missing from the answer gets its composition group's layout", () => {
    const plan = designPlan({ headline: "x", layouts: { r9x16: { textPos: "top" } } }, MAIN, [MAIN, TALL]);
    expect(plan.main).toEqual(COMPOSITION.card.layout);
    expect(designPlan({ headline: "x", layouts: { r191x1: { nonsense: 1 } } }, MAIN, [MAIN, TALL]).main).toEqual(COMPOSITION.card.layout);
  });

  it("nothing ticked = no layouts: the answer's top-level intent, and the same single-size prompt", () => {
    expect(designPlan({ headline: "x", layouts: { r191x1: { textPos: "top" } } }, MAIN, [])).toEqual({ main: {}, overrides: {} });
    expect(designPlan({ textPos: "bottom", logoPos: "br", headlineSize: 90 }, MAIN, [])).toEqual({ main: { textPos: 1, logoPos: "br" }, overrides: {} });
    const fields = { brief: "咖啡", label: "1.91:1", w: 1200, h: 630 };
    const single = forgePrompt("banner", "design", fields, ctx)!.prompt;
    expect(single).not.toContain("layouts");
    expect(forgePrompt("banner", "design", { ...fields, sizes: [] }, ctx)!.prompt).toBe(single);
    const multi = forgePrompt("banner", "design", { ...fields, sizes: [MAIN, TALL] }, ctx)!.prompt;
    expect(multi.startsWith(single)).toBe(true);
    expect(multi).toContain("r9x16");
  });
});

// R2-C (named): the design's word sets -- usable sets only, each field a trimmed string within its length, at most 5.
describe("AI 一鍵設計 word sets", () => {
  it("keeps sets with a headline, trims, caps lengths, drops duplicates and anything past 5", () => {
    const raw = [
      { headline: "  夏日**限定**  ", subtext: "冷壓初榨", ctaText: "立即選購", badgeText: "" },
      { headline: "夏日**限定**", subtext: "same headline again" },
      { subtext: "no headline" }, "text", null, { headline: 42 },
      { headline: "A".repeat(80), subtext: 7, ctaText: "買" },
      { headline: "三" }, { headline: "四" }, { headline: "五" }, { headline: "六" },
    ];
    const got = sanitizeCopyVariants(raw);
    expect(got.map((c) => c.headline)).toEqual(["夏日**限定**", "A".repeat(60), "三", "四", "五"]);
    expect(got[0]).toEqual({ headline: "夏日**限定**", subtext: "冷壓初榨", ctaText: "立即選購", badgeText: "" });
    expect(got[1]).toEqual({ headline: "A".repeat(60), subtext: "", ctaText: "買" });   // no badgeText key: picking it keeps the badge
    expect(sanitizeCopyVariants(undefined)).toEqual([]);
    expect(sanitizeCopyVariants({ headline: "x" })).toEqual([]);
  });
  it("the design prompt asks for 5 sets and says what is on the banner", () => {
    const fields = { brief: "咖啡", label: "4:5", w: 1080, h: 1350, hasProduct: true, productPos: "left", hasLogo: true };
    const p = forgePrompt("banner", "design", fields, ctx)!.prompt;
    expect(p).toContain('"copyVariants"');
    expect(p).toContain("剛好 5 組");
    expect(p).toContain("放在左側");
    expect(p).toContain('"logoPos":"bl|br|tl|tr"');
  });
});

// C10 (named): an answer holding one complete object is usable; a broken one is asked once more.
describe("reading the AI's JSON answer", () => {
  const want = { headline: "夏日**限定**", layouts: { r9x16: { textPos: "top" } } };
  const body = JSON.stringify(want);
  it.each([
    ["words around it", `好的，以下是設計：
${body}
希望你喜歡！`],
    ["a code fence", "```json\n" + body + "\n```"],
    ["trailing commas", '{"headline":"夏日**限定**","layouts":{"r9x16":{"textPos":"top",},},}'],
    ["a [SF_BUDGET] receipt at the end", `${body}
[SF_BUDGET]{"spentTwd":1.51,"estimated":false}`],
  ])("parses with %s", (_name, text) => {
    expect(parseAiJson(text)).toEqual({ ok: true, value: want });
  });
  it("first answer broken, second good -> applied after 2 calls", async () => {
    const answers = ['{"headline": "壞掉', body];
    let calls = 0, retried = 0;
    const got = await askJsonWithRetry(async () => answers[calls++], () => { retried++; });
    expect(got).toEqual({ ok: true, value: want, calls: 2 });
    expect(calls).toBe(2);
    expect(retried).toBe(1);
  });
});

describe("AI 服務拒絕（正式站 2026-11-30：Claude 餘額不足被說成格式錯誤、已計費）", () => {
  const refusal = "\n[ERROR] 400 Your credit balance is too low to access the Anthropic API.";
  it("只有 [ERROR]、沒有回答：不重問，說出原因、未計費", async () => {
    let calls = 0, retried = 0;
    const got = await askJsonWithRetry(async () => { calls++; return refusal; }, () => { retried++; });
    expect(calls).toBe(1);
    expect(retried).toBe(0);
    if (!("raw" in got)) throw new Error("expected a failure");
    expect(got.refused).toBe(true);
    const msg = aiFormatError(got, 2);
    expect(msg).toMatch(/^Claude API 帳戶餘額不足/);
    expect(msg).not.toMatch(/已計費|格式錯誤/);
  });
  it("有回答但壞掉：照舊重問一次、標已計費", async () => {
    let calls = 0;
    const got = await askJsonWithRetry(async () => { calls++; return '{"headline": "壞掉'; });
    expect(calls).toBe(2);
    if (!("raw" in got)) throw new Error("expected a failure");
    expect(aiFormatError(got, 2)).toMatch(/格式錯誤.*已計費/);
  });
});

it("訂閱被跳過再走 API 失敗：先說訂閱的原因", () => {
  expect(aiRefusal("GPT 訂閱 GPT-6.2 sol：筆電離線 || 400 Your credit balance is too low"))
    .toBe("訂閱沒走成（GPT 訂閱 GPT-6.2 sol：筆電離線），改走 API 也不行：Claude API 帳戶餘額不足（要到 Anthropic 儲值），這次未計費。可改用上面的訂閱走法。");
});

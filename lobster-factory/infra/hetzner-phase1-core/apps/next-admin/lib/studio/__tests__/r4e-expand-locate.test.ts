// R4-E critic M2 / M3 (named tests).
import { describe, expect, it } from "vitest";
import { BRIA_EXPAND_MAX_SIDE, expandToFrame } from "../generative-fill";
import { LOCATE_CALL, LOCATE_GENERATION_CONFIG, locateNtd } from "../locate-product";
import { textCallCostUsd, usdToNtd } from "@/lib/ai/cost-calculator";

describe("R4-E critic M3 擴圖縮到 5000 px 時原圖不超出畫布", () => {
  it("the critic's canvas (2752 x 1536 on 5032 x 2831 at 1140,1295): after the shrink the picture stays inside", () => {
    const f = { W: 5032, H: 2831, x: 1140, y: 1295 }, w0 = 2752, h0 = 1536;
    const k = BRIA_EXPAND_MAX_SIDE / Math.max(f.W, f.H);
    const w = Math.max(1, Math.floor(w0 * k)), h = Math.max(1, Math.floor(h0 * k)); // as expandBria shrinks it
    const g = expandToFrame(f, w, h, w0, h0);
    expect(Math.round(g.x) + w).toBeLessThanOrEqual(Math.round(g.W));
    expect(Math.round(g.y) + h).toBeLessThanOrEqual(Math.round(g.H));
    expect(Math.max(Math.round(g.W), Math.round(g.H))).toBeLessThanOrEqual(BRIA_EXPAND_MAX_SIDE);
  });
});

describe("R4-E critic M2 量商品不思考、標價是上限", () => {
  it("thinking is off and the output cap the price uses is the one sent", () => {
    expect(LOCATE_GENERATION_CONFIG.thinkingConfig.thinkingBudget).toBe(0);
    expect(LOCATE_GENERATION_CONFIG.maxOutputTokens).toBe(LOCATE_CALL.maxOutputTokens);
    const worst = usdToNtd(textCallCostUsd({ model: "gemini-flash-latest", inputTokens: 2 * 1600 + 200, outputTokens: LOCATE_CALL.maxOutputTokens }));
    expect(locateNtd()).toBeGreaterThanOrEqual(worst);
  });
});

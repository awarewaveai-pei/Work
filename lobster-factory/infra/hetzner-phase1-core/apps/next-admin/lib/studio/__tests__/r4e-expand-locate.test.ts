// R4-E critic M2 (named test). R4-H: the banner no longer outpaints (M3 went with expandTo).
import { describe, expect, it } from "vitest";
import { LOCATE_CALL, LOCATE_GENERATION_CONFIG, locateNtd } from "../locate-product";
import { textCallCostUsd, usdToNtd } from "@/lib/ai/cost-calculator";

describe("R4-E critic M2 量商品不思考、標價是上限", () => {
  it("thinking is off and the output cap the price uses is the one sent", () => {
    expect(LOCATE_GENERATION_CONFIG.thinkingConfig.thinkingBudget).toBe(0);
    expect(LOCATE_GENERATION_CONFIG.maxOutputTokens).toBe(LOCATE_CALL.maxOutputTokens);
    const worst = usdToNtd(textCallCostUsd({ model: "gemini-flash-latest", inputTokens: 2 * 1600 + 200, outputTokens: LOCATE_CALL.maxOutputTokens }));
    expect(locateNtd()).toBeGreaterThanOrEqual(worst);
  });
});

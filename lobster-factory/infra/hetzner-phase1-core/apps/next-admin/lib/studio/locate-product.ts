// R4-E: the one definition of the product-locating call -- the route sends exactly this and the banner's button
// prices its ceiling from the same numbers (two product / scene pictures at the vendor's largest per-image size, the
// instruction, the whole output cap). Thinking is off: flash-latest is a thinking model and its reasoning would eat the
// output cap and truncate the box (lib/outreach/ai-gemini.ts:56-59), billed for nothing.
import { textCallCostUsd, usdToNtd } from "@/lib/ai/cost-calculator";

export const LOCATE_MODEL = "gemini-flash-latest";
export const LOCATE_CALL = { images: 2, tokensPerImage: 1600, textTokens: 200, maxOutputTokens: 256 } as const;
export const LOCATE_GENERATION_CONFIG = {
  responseMimeType: "application/json", maxOutputTokens: LOCATE_CALL.maxOutputTokens, thinkingConfig: { thinkingBudget: 0 },
} as const;
/** NT$ ceiling of one locate call. */
export const locateNtd = (): number => usdToNtd(textCallCostUsd({
  model: LOCATE_MODEL, inputTokens: LOCATE_CALL.images * LOCATE_CALL.tokensPerImage + LOCATE_CALL.textTokens, outputTokens: LOCATE_CALL.maxOutputTokens,
}));

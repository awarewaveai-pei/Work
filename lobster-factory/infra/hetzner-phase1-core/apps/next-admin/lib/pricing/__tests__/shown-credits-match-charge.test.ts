// A customer's price on a button must be the credits the call is charged (credit-price.ts creditsForCost on the real
// USD cost). Screens show credits worked out from an NT$ figure that was rounded for staff (costNt = nt(usd), two
// decimals; usdToNtd): rounding first can land on the other side of a whole credit. This walks every fixed-price row a
// button shows and fails on the first one where the shown credits differ from the charge.
import { describe, expect, it } from "vitest";
import * as shared from "../../../public/editor-shared/image-models.js";
import { toolCostUsd, usdToNtd } from "@/lib/ai/cost-calculator";
import { TOOL_RATES } from "@/lib/ai/cost-model";
import { ARTICLE_IMAGE_SOURCES } from "@/lib/content/image/article-image";
import { creditsForCost, creditsForTwd } from "@/lib/entitlements/credit-price";

type Row = { value: string; usd: number };
const rows = (list: unknown): Row[] => (list as Row[]).filter((r) => typeof r.usd === "number");

describe("credits shown from a rounded NT$ figure equal the credits charged", () => {
  it("every image model and edit tool (costNt = nt(usd))", () => {
    const all = [...rows(shared.IMAGE_MODELS), ...rows(shared.EDIT_TOOLS)];
    expect(all.length).toBeGreaterThan(10);
    const off = all.filter((r) => creditsForTwd(shared.nt(r.usd)) !== creditsForCost(r.usd)).map((r) => r.value);
    expect(off).toEqual([]);
  });

  it("every article image source and per-run tool (usdToNtd)", () => {
    const usds = [...rows(ARTICLE_IMAGE_SOURCES).map((r) => [r.value, r.usd] as const),
      ...Object.keys(TOOL_RATES).map((k) => [k, toolCostUsd(k as keyof typeof TOOL_RATES)] as const)];
    const off = usds.filter(([, usd]) => Number.isFinite(usd) && creditsForTwd(usdToNtd(usd)) !== creditsForCost(usd)).map(([k]) => k);
    expect(off).toEqual([]);
  });
});

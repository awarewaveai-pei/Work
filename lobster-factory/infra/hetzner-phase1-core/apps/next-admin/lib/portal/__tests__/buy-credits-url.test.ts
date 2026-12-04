// 購買點數 opens the credit-pack category on the shop domain, not the shop front page (W7 step 3, operator 2026-12-04).
import { describe, expect, it } from "vitest";
import { buyCreditsUrl } from "../hosts";

describe("buyCreditsUrl", () => {
  it("defaults to the credits category on the base domain", () => {
    expect(buyCreditsUrl({})).toBe("https://aware-wave.com/product-category/credits/");
    expect(buyCreditsUrl({ PUBLIC_BASE_DOMAIN: "example.test" })).toBe("https://example.test/product-category/credits/");
  });
  it("BUY_CREDITS_URL overrides", () => {
    expect(buyCreditsUrl({ BUY_CREDITS_URL: " https://shop.example.test/points/ " })).toBe("https://shop.example.test/points/");
  });
});

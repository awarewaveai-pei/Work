import { describe, expect, it } from "vitest";
import { creditsForCost, creditsForTwd } from "@/lib/entitlements/credit-price";
import { TWD_RATE } from "@/lib/ai/cost-model";
import { capFromInput, capShown, viewerBatch, viewerCalls, viewerText, viewerTwd } from "../viewer-money";

describe("viewer money", () => {
  it("staff read the cost as written", () => {
    expect(viewerTwd("staff", 1.3)).toBe("NT$1.3");
    expect(viewerText("staff", "合成（3 張，約 NT$4）")).toBe("合成（3 張，約 NT$4）");
  });
  it("a customer reads the credits the ledger takes, never the cost", () => {
    expect(viewerTwd("client", 1.3)).toBe("4 點");
    expect(viewerTwd("client", 0)).toBe("0 點");
    expect(viewerText("client", "合成（3 張，約 NT$4）")).toBe("合成（3 張，約 12 點）");
    expect(viewerText("client", "翻成英文（不到 NT$0.01），整副共用")).toBe("翻成英文（1 點），整副共用");
    expect(viewerText("client", "每個付費查詢約 US$0.003–0.01")).toBe("每個付費查詢約 1–1 點");
    expect(viewerText("client", "約 NT$2，最多 NT$5.5")).toBe("約 6 點，最多 17 點");
    expect(viewerText("client", "上限 NT$10")).not.toMatch(/NT\$|US\$/);
  });
  it("the same rule as the charge: NT$ figure and USD cost give the same credits", () => {
    for (const usd of [0.0046, 0.25, 0.002, 0.04]) expect(creditsForTwd(usd * TWD_RATE)).toBe(creditsForCost(usd));
  });
  it("a batch is charged call by call: 3 pictures at US$0.057 are 18 credits, not 17", () => {
    const per = 0.057 * TWD_RATE;
    expect(viewerBatch("client", per, 3, (3 * per).toFixed(1))).toBe("18 點");
    expect(viewerBatch("staff", per, 3, (3 * per).toFixed(1))).toBe("NT$5.5");
  });
  it("calls of different prices behind one button: credits call by call, never from the rounded label", () => {
    // 3 pictures at NT$0.096: the label rounds the total to 約 NT$0.3 (1 credit); each picture is charged 1 credit
    expect(viewerCalls("client", "約 NT$0.3", [0.096, 0.096, 0.096])).toBe("3 點");
    expect(viewerCalls("client", "約 NT$1.4", [1.2, 0.2])).toBe("5 點"); // a picture + measuring it: 4 + 1
    expect(viewerCalls("staff", "約 NT$0.3", [0.096, 0.096, 0.096])).toBe("約 NT$0.3");
    expect(viewerCalls("client", "筆電，0 元", [0])).toBe("筆電，0 元"); // nothing paid: the words stay
  });
  it("a cap typed in credits is stored as cost", () => {
    expect(capShown("client", 10)).toBe(30);
    expect(capFromInput("client", 30)).toBe(10);
    expect(capShown("staff", 10)).toBe(10);
    expect(capFromInput("staff", 10)).toBe(10);
  });
});

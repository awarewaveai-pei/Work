import { describe, expect, it } from "vitest";
import { forgePrompt } from "../modules";

const ctx = { lang: "繁體中文", sceneCount: 6, customScenes: 3, brand: null } as never;
const bg = { mode: "color", colors: ["#1a1a2e"], meanLum: 0.1, zones: { top: { lum: 0.1, busy: 0 }, center: { lum: 0.1, busy: 0 }, bottom: { lum: 0.1, busy: 0 } } };

describe("banner design: the scene follows the topic, not the placeholder colour (operator 2026-12-03)", () => {
  it("scenes drawn: the page colour is a placeholder -- no bgMode asked, no colour part from it; aiBgSubject asks topic props", () => {
    const p = forgePrompt("banner", "design", { brief: "精油芳療與藝術治療", bg, scenes: true } as never, ctx)!.prompt;
    expect(p).toContain("不要照它設計場景或配色");
    expect(p).not.toContain('"bgMode":"color|gradient"');
    expect(p).not.toContain("主要顏色 #1a1a2e");
    expect(p).toContain("2-4 個跟主題直接相關的道具");
    expect(p).toContain("不要空白牆面或純色背景");
  });
  it("no scenes (the user's picture or a plain colour stays): the measured background still steers colours", () => {
    const p = forgePrompt("banner", "design", { brief: "x", bg } as never, ctx)!.prompt;
    expect(p).toContain("主要顏色 #1a1a2e");
    expect(p).toContain('"bgMode":"color|gradient"');
  });
});

// Card R4-D (named tests): a candidate click spends nothing; the other-sizes button's price; the other sizes extend the
// picked picture into each size's product area; both entries run the one scene flow. R4-H: every candidate ONE 16:9
// picture (generate + locate, never outpainted), a click puts it on every size through its own crop.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { INIT, IN_FLIGHT, PRESETS, designSig, enterSize, pushHistory, restoreSnapshot, sceneTextOf, toggleSizePick, variantOf, withSizeBackgrounds, type PresetKey, type State } from "./banner-state";
import { PRODUCT_COMPOSITE_MODELS } from "@/lib/studio/model-options";
import { EMPTY_VIEW, bannerModels, candidatesLabel, compositeModel, crop169, cropToRatio, generateBgPicture, plainError, ratioOf, refineSource, imageNtd, modelLabel, modelPrice, otherSizesPrice, sceneSourceOf, otherSizesLabel, otherSizesNtd, sceneFlow, type FlowView, type OkCell, type PictureOps, type SceneSource } from "./scene-flow";
import { areaOnCanvas, layoutBanner, REF_PX } from "./banner-layout";
import { applyBannerCanvasReturn } from "./banner-canvas-return";
import { MASTER_TARGET } from "./master-crop";
import * as btns from "./TextRouteButtons";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const PRODUCT = "data:image/png;base64,PPPP", SCENE = "data:image/png;base64,SSSS", DRAWN = "data:image/png;base64,DRAWN";
const GUIDE = "data:image/jpeg;base64,GUIDE";
const areaOf: Record<string, { x0: number; y0: number; x1: number; y1: number }> = {
  r4x5: { x0: 0.3, y0: 0.5, x1: 0.7, y1: 0.95 }, r1x1: { x0: 0.3, y0: 0.4, x1: 0.7, y1: 0.95 }, r9x16: { x0: 0.25, y0: 0.6, x1: 0.75, y1: 0.95 }, r16x9: { x0: 0.6, y0: 0.2, x1: 0.95, y1: 0.9 },
};
const areas = vi.fn(async (_v: State, k: PresetKey) => ({
  text: { x0: 0.05, y0: 0.05, x1: 0.55, y1: 0.4 }, product: areaOf[k] ?? areaOf.r16x9, aspect: PRESETS_ASPECT[k] ?? "16:9", visible: { x0: 0, y0: 0, x1: 1, y1: 1 },
}));
const PRESETS_ASPECT: Record<string, "4:5" | "9:16" | "16:9" | "1:1"> = { r1x1: "1:1", r4x5: "4:5", r9x16: "9:16", r16x9: "16:9" };
const src: SceneSource = { scene: "spa counter", product: PRODUCT, model: "nano-banana-2", styleRefs: [] };
// R4-E run 2: the AI drew the product 84% tall on a 2752 x 1536 picture
const BIG = { x0: 1800 / 2752, y0: 225 / 1536, x1: 2160 / 2752, y1: 1505 / 1536 };
// a product wider than any crop of its master: every size is left to its own drawing
const WIDE = { x0: 0.05, y0: 0.4, x1: 0.95, y1: 0.6 };
// R4-H: a product 45% of the picture tall (what the halved ask aims for), centre x 75% / y 57%
const MID = { x0: 0.75 - 120 / 2752, y0: 0.57 - 0.225, x1: 0.75 + 120 / 2752, y1: 0.57 + 0.225 };
/** Picture work without a browser: sizes by name. */
function fakePictures(box = BIG) {
  const sizes = new Map<string, { w: number; h: number }>([[SCENE, { w: 2752, h: 1536 }], ["data:image/png;base64,OTHER", { w: 2752, h: 1536 }]]);
  const pics = {
    size: vi.fn(async (s: string) => { const got = sizes.get(s); if (!got) throw new Error("unknown picture"); return got; }),
    locate: vi.fn(async () => box),
    to169: vi.fn(async (s: string) => s),
    layoutGuide: vi.fn(async () => GUIDE),
  } satisfies PictureOps;
  return { pics, sizes };
}

function harness(start: State, box = BIG) {
  let st = start, view: FlowView = EMPTY_VIEW;
  const generate = vi.fn(async () => SCENE);
  const { pics, sizes } = fakePictures(box);
  const flow = sceneFlow({
    current: () => st, apply: (fn) => { st = fn(st); }, view: (fn) => { view = fn(view); },
    check: async () => ({ patch: {}, unmet: [] } as never), generate, areas, pictures: pics,
  });
  return { flow, generate, pics, sizes, state: () => st, view: () => view };
}
/** One candidate drawn (paid) and clicked (free); returns its cell. */
async function drawAndPick(h: { flow: ReturnType<typeof sceneFlow>; state(): State; view(): FlowView }): Promise<OkCell> {
  await h.flow.draw(h.state(), 1, src);
  const c = h.view().cells[0] as OkCell;
  expect(c.state).toBe("ok");
  expect(await h.flow.pick(0, c)).toBe(true);
  return c;
}
const design: State = { ...INIT, preset: "r4x5", multiSizes: ["r9x16", "r16x9"], productImage: PRODUCT, aiBgCompositeProduct: true };
const tick = () => new Promise((r) => setTimeout(r, 0));

describe("R4-D 點縮圖＝免費預覽", () => {
  it("picking a candidate applies it to every size and calls nothing paid", async () => {
    const h = harness(design);
    await h.flow.draw(h.state(), 1, src);
    const c = h.view().cells[0] as OkCell;
    vi.clearAllMocks();
    expect(await h.flow.pick(0, c)).toBe(true);
    expect(h.generate).not.toHaveBeenCalled();
    expect(h.pics.locate).not.toHaveBeenCalled();
    expect(h.state()).toMatchObject({ bgImage: c.image, bgImageHasProduct: true, bgProductArea: c.area });
    expect(variantOf(h.state(), "r9x16").bgImage).toBe(c.image);
    expect(h.view().picked).toBe(0);
  });
});

describe("R4-D 生成其他尺寸的價錢", () => {
  it("the button's price = other sizes × the price of one picture on the model that draws them", () => {
    expect(otherSizesNtd(2, "nano-banana-2", "extend")).toBeCloseTo(2 * imageNtd("nano-banana-2"));
    expect(otherSizesNtd(3, "openai-medium", "extend")).toBeCloseTo(3 * imageNtd("openai-medium"));
    // FLUX Kontext takes one reference: extending (picture + product) runs on Nano Banana 2 and is priced so
    expect(otherSizesNtd(2, "flux-kontext-pro", "extend")).toBeCloseTo(2 * imageNtd("nano-banana-2"));
    expect(otherSizesLabel(2, "nano-banana-2", "extend")).toMatch(/^生成其他 2 個尺寸（約 NT\$/);
  });
});

describe("R4-D 其他尺寸＝延伸選中的圖", () => {
  it("each size no crop holds is one call: the picked master then the product as references, that size's ratio and product area", async () => {
    const h = harness(design, WIDE);
    const c = await drawAndPick(h);
    expect(h.flow.leftOf(h.state(), c)).toEqual(["r9x16", "r4x5", "r16x9"]);
    h.generate.mockClear();
    h.generate.mockResolvedValue(DRAWN);
    expect(await h.flow.drawOthers(c, src, "extend")).toBe(true);
    expect(h.generate).toHaveBeenCalledTimes(3);
    for (const k of ["r9x16", "r16x9"] as const) {
      const call = (h.generate.mock.calls as unknown as [{ refs: string[]; aspect: string; prompt: string }][]).find(([o]) => o.aspect === PRESETS_ASPECT[k])![0];
      expect(call.refs).toEqual([c.image, PRODUCT]);
      expect(call.prompt).toContain("Redraw that SAME scene at this picture's aspect ratio");
      const a = areaOf[k], pc = (v: number) => `${Math.round(v * 100)}%`;
      expect(call.prompt).toContain(`x ${pc(a.x0)}-${pc(a.x1)}`);
      expect(variantOf(h.state(), k)).toMatchObject({ bgImageHasProduct: true, bgProductArea: a });
    }
    expect(h.flow.leftOf(h.state(), c)).toEqual([]); // drawn: not offered again
  });
});

describe("R4-D 付費生成中點縮圖不作廢已付費的圖", () => {
  it("a pick while the other sizes are drawing is refused; the paid pictures still land", async () => {
    const h = harness(design, WIDE);
    const c = await drawAndPick(h);
    const waiting: (() => void)[] = [];
    h.generate.mockImplementation(() => new Promise<string>((r) => { waiting.push(() => r(SCENE)); }));
    const release = () => waiting.splice(0).forEach((f) => f());
    const run = h.flow.drawOthers(c, src, "extend");
    await tick();
    expect(h.state().generating).toBe(true);
    expect(await h.flow.pick(1, { ...c, image: "data:image/png;base64,OTHER" })).toBe(false);
    release(); await tick(); release();
    await run;
    expect(h.state()).toMatchObject({ bgImage: SCENE, generating: false });
    expect(variantOf(h.state(), "r9x16").bgProductArea).toEqual(areaOf.r9x16);
  });
});

describe("R4-D Codex F1 換商品後不付費畫舊商品", () => {
  it("after 換圖 the picked cell offers no other sizes and the button spends nothing", async () => {
    const h = harness(design, WIDE);
    const c = await drawAndPick(h);
    expect(h.flow.leftOf(h.state(), c).length).toBeGreaterThan(0);
    Object.assign(h.state(), { productImage: "data:image/png;base64,NEWPRODUCT" });
    expect(h.flow.leftOf(h.state(), c)).toEqual([]);
    h.generate.mockClear();
    expect(await h.flow.drawOthers(c, src, "extend")).toBe(false);
    expect(h.generate).not.toHaveBeenCalled();
  });
});

describe("R4-D Codex F2 付費中取消的尺寸不寫入", () => {
  it("a size dropped while the other sizes draw gets no picture and is named as billed, not applied", async () => {
    const h = harness(design, WIDE);
    const c = await drawAndPick(h);
    const waiting: (() => void)[] = [];
    h.generate.mockImplementation(() => new Promise<string>((r) => { waiting.push(() => r(DRAWN)); }));
    const release = () => waiting.splice(0).forEach((f) => f());
    const run = h.flow.drawOthers(c, src, "extend");
    await tick();
    // StepSize disables the size buttons while generating; the flow must still hold if the picked sizes change
    Object.assign(h.state(), toggleSizePick(h.state(), "r9x16"));
    release(); await tick(); release();
    await run;
    expect(h.state().multiSizes).toEqual(["r16x9"]);
    expect(h.state().sizeOverrides.r9x16?.bgImage).not.toBe(DRAWN);
    expect(h.view().sizeJobs.r9x16).toMatch(/^這個尺寸已取消，這張沒有套用（已計費/);
    expect(variantOf(h.state(), "r16x9").bgProductArea).toEqual(areaOf.r16x9);
  });
});

/** A flow whose first contrast check (the pick) passes and later ones wait for `release`. */
function slowCheckRig() {
  let st: State = design, view: FlowView = EMPTY_VIEW, checking: (() => void) | null = null, checks = 0;
  const generate = vi.fn(async () => SCENE);
  const flow = sceneFlow({
    current: () => st, apply: (fn) => { st = fn(st); }, view: (fn) => { view = fn(view); }, generate, areas, pictures: fakePictures(WIDE).pics,
    check: () => { checks++; return checks === 1 ? Promise.resolve({ patch: {}, unmet: [] } as never)
      : new Promise((r) => { checking = () => r({ patch: {}, unmet: [] } as never); }); },
  });
  return { flow, generate, state: () => st, view: () => view, release: () => checking?.(), checking: () => checking };
}

describe("R4-D Codex 複審 付費進行中不能再付費", () => {
  it("while the paid pictures are still being contrast-checked, a second paid click and a new candidate draw are refused", async () => {
    const h = slowCheckRig();
    const c = await drawAndPick(h);
    h.generate.mockClear();
    const run = h.flow.drawOthers(c, src, "extend");
    for (let i = 0; i < 20 && !h.checking(); i++) await tick();
    expect(h.checking()).not.toBeNull();              // pictures drawn, contrast check pending
    expect(h.generate).toHaveBeenCalledTimes(3);
    expect(h.state().generating).toBe(true);
    expect(await h.flow.drawOthers(c, src, "extend")).toBe(false);
    expect(await h.flow.draw(h.state(), 2, src)).toBe(false);
    expect(h.generate).toHaveBeenCalledTimes(3);      // nothing paid twice
    h.release(); expect(await run).toBe(true);
    expect(h.state().generating).toBe(false);
    expect(variantOf(h.state(), "r9x16").bgProductArea).toEqual(areaOf.r9x16);
    expect(h.view().sizeJobs).toEqual({});
  });
});

describe("R4-D Codex 第三、四輪 AI 一鍵設計與付費場景互斥", () => {
  it("AI 一鍵設計 pressed while paid other sizes are being checked is refused; the paid sizes still land", async () => {
    const h = slowCheckRig();
    const c = await drawAndPick(h);
    const run = h.flow.drawOthers(c, src, "extend");
    for (let i = 0; i < 20 && !h.checking(); i++) await tick();
    const job = vi.fn(async () => {});
    expect(await h.flow.hold(job)).toBe(false);
    expect(job).not.toHaveBeenCalled();             // the design call is never sent
    h.release(); expect(await run).toBe(true);
    expect(variantOf(h.state(), "r9x16").bgProductArea).toEqual(areaOf.r9x16);
    expect(h.view().picked).toBe(0);
  });
  it("while AI 一鍵設計's design call runs, 合成進場景 is refused; the design's own scenes are drawn", async () => {
    const h = slowCheckRig();
    let answer: (() => void) | null = null;
    const design1 = h.flow.hold(async (drawHere) => {
      await new Promise<void>((r) => { answer = r; });   // the paid design call
      await drawHere(h.state(), 2, src);
    });
    await tick();
    expect(h.state().generating).toBe(true);
    expect(await h.flow.draw(h.state(), 3, src)).toBe(false);
    answer!(); expect(await design1).toBe(true);
    expect(h.generate).toHaveBeenCalledTimes(2);
    expect(h.view().cells.map((c) => c.state)).toEqual(["ok", "ok"]);
    expect(h.state().generating).toBe(false);
    const ai = readFileSync(join(__dirname, "steps/StepAi.tsx"), "utf8");
    expect(ai).toContain("await flow.hold(async (drawHere) => {");
    expect(ai).toContain("await drawHere(applied, scenesWanted, sceneSourceOf(applied))");
    expect(ai).not.toMatch(/flow\.(draw|reset)\(/);
  });
});

describe("R4-F1 候選量商品中拒絕第二筆", () => {
  it("while a candidate's product is being measured, a pick, a candidate draw, other sizes and AI 一鍵設計 are refused", async () => {
    const h = harness(design);
    let answer: (() => void) | null = null;
    h.pics.locate.mockImplementationOnce(() => new Promise((r) => { answer = () => r(BIG); }));
    const run = h.flow.draw(h.state(), 1, src);
    for (let i = 0; i < 20 && !answer; i++) await tick();
    expect(h.state().generating).toBe(true);
    const other: OkCell = { state: "ok", image: "data:image/png;base64,OTHER", product: PRODUCT, area: BIG };
    expect(await h.flow.pick(0, other)).toBe(false);
    expect(await h.flow.draw(h.state(), 2, src)).toBe(false);
    expect(await h.flow.drawOthers(other, src, "extend")).toBe(false);
    const job = vi.fn(async () => {});
    expect(await h.flow.hold(job)).toBe(false);
    expect(job).not.toHaveBeenCalled();
    answer!(); expect(await run).toBe(true);
    expect(h.generate).toHaveBeenCalledTimes(1);
    expect(h.pics.locate).toHaveBeenCalledTimes(1);
    expect(h.state().generating).toBe(false);
  });
});

describe("R4-D 兩個入口共用一套流程", () => {
  it("AI 一鍵設計 and 畫面「AI 合成進場景」 get the ONE flow instance the page holds; no own scene drawing is left", () => {
    const read = (f: string) => readFileSync(join(__dirname, f), "utf8");
    const page = read("BannerStudio.tsx");
    expect(page.match(/useSceneFlow\(/g)).toHaveLength(1);
    expect(page).toMatch(/<StepAi [^>]*flow=\{sceneFlow\}/);
    expect(page).toMatch(/<StepCanvas [^>]*flow=\{sceneFlow\}/);
    for (const f of ["steps/StepAi.tsx", "steps/StepCanvas.tsx"]) {
      const src = read(f);
      expect(src).toContain("flow: SceneFlowHandle");
      expect(src).toContain("<ScenePicker ");
      expect(src).not.toMatch(/useSceneFlow\(|compositeSizes|compositePrompt|drawnAreas/);
    }
  });
});

describe("R4-D Codex 第五輪 復原不解開付費鎖", () => {
  it("undo / redo bring the design back but keep what is in flight now (generating stays on during a paid run)", () => {
    const before: State = { ...design, headline: "舊標題", generating: false, designing: false };
    const now: State = { ...design, headline: "新標題", generating: true, designing: true, saving: true };
    const back = restoreSnapshot(before, now);
    expect(back.headline).toBe("舊標題");
    for (const k of IN_FLIGHT) expect(back[k]).toEqual(now[k]);
    const page = readFileSync(join(__dirname, "BannerStudio.tsx"), "utf8");
    expect(page.match(/setS\(\(prev\) => restoreSnapshot\(snap, prev\)\)/g)).toHaveLength(2);
    expect(page).not.toMatch(/setS\(historyRef\.current\[/);
  });
});

describe("R4-D Codex 第六輪 等長的新圖也進復原紀錄", () => {
  it("a one-character difference anywhere (an SVG colour) is its own signature", () => {
    const svg = (c: string) => "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg'><!--" + "x".repeat(4000) + `--><rect fill='#${c}'/></svg>`;
    for (const [x, y] of [["ff0000", "0000ff"], ["ff0000", "ff0001"]]) {
      expect(svg(x).length).toBe(svg(y).length);
      expect(designSig({ ...design, bgImage: svg(x) })).not.toBe(designSig({ ...design, bgImage: svg(y) }));
    }
  });
  it("two different pictures of the same length are two history steps; the signature still never holds the data", () => {
    const a = "data:image/png;base64," + "A".repeat(4000) + "xyz", b = "data:image/png;base64," + "A".repeat(2000) + "Q".repeat(16) + "A".repeat(1984) + "xyz"; // real pictures differ throughout
    expect(a.length).toBe(b.length);
    const onA: State = { ...design, bgImage: a }, onB: State = { ...design, bgImage: b };
    expect(designSig(onA)).not.toBe(designSig(onB));
    expect(pushHistory([onA], 0, onB).idx).toBe(1);
    expect(designSig(onA)).not.toContain("AAAAAA");
  });
});

// ── R4-F1 (named tests): every candidate a finished 16:9 master; a click puts it on every size, preview = result ──
const ALL_SIZES = Object.keys(PRESETS) as PresetKey[];
/** Where the renderer draws picture-share `a` on a `size` canvas, NOT clipped (banner-layers.ts 背景). */
const drawn = (a: { x0: number; y0: number; x1: number; y1: number }, pic: { w: number; h: number }, v: State, size: { w: number; h: number }) => {
  const sc = Math.max(size.w / pic.w, size.h / pic.h) * v.bgImgScale, sw = pic.w * sc, sh = pic.h * sc;
  const left = (size.w - sw) / 2 + v.bgImgX * size.w, top = (size.h - sh) / 2 + v.bgImgY * size.h;
  return { x: left + a.x0 * sw, y: top + a.y0 * sh, w: (a.x1 - a.x0) * sw, h: (a.y1 - a.y0) * sh };
};

describe("R4-H 候選＝一張 16:9 圖，不擴圖", () => {
  it("a product candidate asks aspect 16:9, calls generate once and locate once, never genfill; the product asked MASTER_TARGET.h / 2.2 tall", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const h = harness(design);
    expect(await h.flow.draw(h.state(), 1, src)).toBe(true);
    expect(h.generate).toHaveBeenCalledTimes(1);
    expect(h.pics.locate).toHaveBeenCalledTimes(1);
    expect(fetchSpy.mock.calls.some(([u]) => String(u).includes("genfill"))).toBe(false);
    fetchSpy.mockRestore();
    const [o] = (h.generate.mock.calls as unknown as [{ prompt: string; aspect: string }][])[0];
    expect(o.aspect).toBe("16:9");
    expect(o.prompt).toContain("about 15% of the picture height tall");
    expect((h.view().cells[0] as OkCell).image).toBe(SCENE); // the generated picture itself, never a reworked copy
  });
  it("a plain-scene candidate: generate only", async () => {
    const h = harness({ ...design, productImage: null });
    await h.flow.draw(h.state(), 2, { ...src, product: null });
    expect((h.generate.mock.calls as unknown as [{ aspect: string }][]).map(([o]) => o.aspect)).toEqual(["16:9", "16:9"]);
    expect(h.pics.locate).not.toHaveBeenCalled();
    expect(h.pics.size).not.toHaveBeenCalled();
  });
  it("3 candidates -> 3 distinct prompts sharing the scene text, which carries the design topic", async () => {
    const st: State = { ...design, aiBgSubject: "spa counter", copyBrief: "精油芳療+藝術治療" };
    const h = harness(st);
    await h.flow.draw(h.state(), 3, { ...src, scene: sceneTextOf(st) });
    const prompts = (h.generate.mock.calls as unknown as [{ prompt: string }][]).map(([o]) => o.prompt);
    expect(new Set(prompts).size).toBe(3);
    const shared = prompts.map((p) => p.slice(0, p.indexOf(" Composition of this version:")));
    expect(new Set(shared).size).toBe(1);
    expect(shared[0]).toContain("spa counter");
    expect(shared[0]).toContain("精油芳療+藝術治療");
  });
  it("both entries' scene text is sceneTextOf (typed scene + copyBrief); StepAi keeps no private sceneOf", () => {
    expect(sceneTextOf({ ...INIT, copyBrief: "精油芳療+藝術治療" })).toContain("精油芳療+藝術治療");
    expect(sceneTextOf({ ...INIT, aiBgPromptTouched: true, aiBgPromptOvr: "a quiet studio", copyBrief: "芳療" })).toMatch(/a quiet studio.*芳療/);
    const read = (f: string) => readFileSync(join(__dirname, f), "utf8");
    expect(read("steps/StepAi.tsx")).not.toMatch(/sceneOf\b(?!.*TextOf)/);
    expect(read("steps/StepCanvas.tsx")).toMatch(/sceneSourceOf\(s\)/);
    expect(read("steps/StepAi.tsx")).toMatch(/drawHere\(applied, scenesWanted, sceneSourceOf\(applied\)\)/);
  });
  it("429: the card says the plain sentence with what was billed; the provider code only in `code` (tooltip)", async () => {
    const h = harness(design);
    h.generate.mockRejectedValueOnce(new Error("replicate_429"));
    await h.flow.draw(h.state(), 1, src);
    const c = h.view().cells[0];
    if (c.state !== "err") throw new Error("not err");
    expect(c.error).toMatch(/^服務忙線，請稍後再試（最多已計費.*NT\$/);
    expect(c.error).not.toContain("replicate_429");
    expect(c.code).toBe("replicate_429");
  });
  it("locate fails: that candidate is an err cell in plain words naming what was billed", async () => {
    const h = harness(design);
    h.pics.locate.mockRejectedValueOnce(new Error("product_not_found"));
    await h.flow.draw(h.state(), 1, src);
    const c = h.view().cells[0];
    if (c.state !== "err") throw new Error("not err");
    expect(c.error).toMatch(/^量不到商品（圖上找不到商品）；已計費最多圖片.*＋量商品/);
    expect(c.code).toBe("product_not_found");
  });
});

describe("R4-F1 點一張＝每個尺寸的商品框完整在畫面內", () => {
  it("Codex F1: a size picked after the click gets its own placement (free) and keeps the other sizes' drags", async () => {
    const h = harness({ ...design, multiSizes: ["r16x9"] });
    const c = await drawAndPick(h);
    Object.assign(h.state(), { sizeOverrides: { ...h.state().sizeOverrides, r16x9: { ...h.state().sizeOverrides.r16x9, bgImgX: 0.01 } } });
    Object.assign(h.state(), toggleSizePick(h.state(), "r9x16"));
    expect(h.flow.addedOf(h.state(), c)).toEqual(["r9x16"]);
    vi.clearAllMocks();
    expect(await h.flow.placeAdded(c)).toBe(true);
    expect(h.generate).not.toHaveBeenCalled();
    expect(h.flow.addedOf(h.state(), c)).toEqual([]);
    const st = h.state(), pic = h.sizes.get(c.image)!, v = variantOf(st, "r9x16"), size = PRESETS.r9x16;
    const b = drawn(v.bgProductArea!, pic, v, size);
    expect(b.x).toBeGreaterThanOrEqual(-0.5); expect(b.x + b.w).toBeLessThanOrEqual(size.w + 0.5);
    expect(variantOf(st, "r16x9").bgImgX).toBe(0.01);
    expect(await h.flow.pick(0, c)).toBe(true);           // Codex round 2: clicking it again keeps the drag
    expect(variantOf(h.state(), "r16x9").bgImgX).toBe(0.01);
  });
  it("all 12 sizes hold the whole measured product or are listed for their own drawing (run-2 84% product; a 45% one)", async () => {
    for (const [box, mostHeld] of [[BIG, false], [MID, true]] as const) {
      const h = harness({ ...design, multiSizes: ALL_SIZES.filter((k) => k !== "r4x5") }, box);
      const c = await drawAndPick(h);
      expect(h.generate).toHaveBeenCalledTimes(1); // the click spent nothing
      const st = h.state(), pic = h.sizes.get(c.image)!, left = h.flow.leftOf(st, c);
      for (const k of ALL_SIZES) {
        const v = variantOf(st, k), size = PRESETS[k];
        expect(v).toMatchObject({ bgImage: c.image, bgImageHasProduct: true });
        if (left.includes(k)) continue; // shown centred, offered its own priced drawing
        const b = drawn(v.bgProductArea!, pic, v, size);
        expect(b.x, k).toBeGreaterThanOrEqual(-0.5); expect(b.y, k).toBeGreaterThanOrEqual(-0.5);
        expect(b.x + b.w, k).toBeLessThanOrEqual(size.w + 0.5); expect(b.y + b.h, k).toBeLessThanOrEqual(size.h + 0.5);
      }
      if (mostHeld) expect(left.length).toBeLessThanOrEqual(2); // a 45% product: only the thinnest strips can miss it
    }
  });
  it("phone sizes with a 45%-tall product and a full word stack: no text box over the product, everything inside", async () => {
    const full: State = { ...design, multiSizes: ["r9x16", "r2x3", "r3x4", "r1x1"],
      headline: "不會畫畫也能被療癒的週末午後", subtext: "週末兩小時，跟著老師畫出第一幅作品", showPrice: true, priceNow: "NT$1,280", priceWas: "NT$1,600",
      ctaText: "立即報名", trustType: "stars", trustStars: 5, trustText: "4.9 分" };
    const h = harness(full, MID);
    const c = await drawAndPick(h);
    const pic = h.sizes.get(c.image)!;
    const measure = { text: (font: string, t: string) => { const px = Number(/(\d+)px/.exec(font)?.[1] ?? REF_PX); return Array.from(t).reduce((n, ch) => n + (/[　-鿿]/.test(ch) ? px : px * 0.55), 0); },
      image: (s: string) => (s === c.image ? pic : s === PRODUCT ? { w: 800, h: 1000 } : null) };
    const hit = (a: { x: number; y: number; w: number; h: number }, b: typeof a) => a.x < b.x + b.w - 1 && b.x < a.x + a.w - 1 && a.y < b.y + b.h - 1 && b.y < a.y + a.h - 1;
    for (const k of ["r9x16", "r2x3", "r3x4", "r4x5", "r1x1"] as PresetKey[]) {
      const size = PRESETS[k], L = layoutBanner(variantOf(h.state(), k), size, measure);
      const prod = L.product!.box, words = (["headline", "subtext", "price", "cta", "trust"] as const).flatMap((e) => (L.boxes[e] ? [L.boxes[e]!] : []));
      expect(words.length, k).toBe(5);
      for (const b of [prod, ...words]) {
        expect(b.x, k).toBeGreaterThanOrEqual(-1); expect(b.y, k).toBeGreaterThanOrEqual(-1);
        expect(b.x + b.w, k).toBeLessThanOrEqual(size.w + 1); expect(b.y + b.h, k).toBeLessThanOrEqual(size.h + 1);
      }
      for (const b of words) expect(hit(b, prod), `${k} word over the product`).toBe(false);
    }
  });
});

describe("R4-E 舊設計載入不變", () => {
  it("a design saved before R4-E (each size its own picture, placement 1/0/0) draws exactly as it did", () => {
    const A = "data:image/png;base64,MAIN45", B = "data:image/png;base64,OWN916";
    const area45 = { x0: 0.3, y0: 0.5, x1: 0.7, y1: 0.95 }, area916 = { x0: 0.25, y0: 0.6, x1: 0.75, y1: 0.95 };
    const old: State = { ...design, bgMode: "ai", bgImage: A, bgImageHasProduct: true, bgProductArea: area45,
      sizeOverrides: { r9x16: { bgImage: B, bgImageHasProduct: true, bgProductArea: area916, bgCanvasEdited: false } } };
    expect(variantOf(old, "r9x16")).toMatchObject({ bgImage: B, bgProductArea: area916, bgImgScale: 1, bgImgX: 0, bgImgY: 0 });
    expect(variantOf(old, "r16x9")).toMatchObject({ bgImage: A, bgProductArea: area45, bgImgScale: 1, bgImgX: 0, bgImgY: 0 });
    const pics: Record<string, { w: number; h: number }> = { [A]: { w: 1080, h: 1350 }, [B]: { w: 1080, h: 1920 }, [PRODUCT]: { w: 800, h: 1000 } };
    const measure = { text: (font: string, t: string) => Number(/(\d+)px/.exec(font)?.[1] ?? REF_PX) * t.length, image: (s: string) => pics[s] ?? null };
    for (const [k, pic, area] of [["r9x16", pics[B], area916], ["r16x9", pics[A], area45]] as const) {
      const size = PRESETS[k];
      expect(layoutBanner(variantOf(old, k), size, measure).product?.box).toEqual(areaOnCanvas(area, pic, { bgImgScale: 1, bgImgX: 0, bgImgY: 0 }, size.w, size.h));
    }
  });
});

describe("R4-F Codex 第二輪 權限擋下不清候選／再點同一張", () => {
  it("a refused draw (no studio.fill) keeps the candidates on the page, pays nothing and says why", async () => {
    let st: State = design, view: FlowView = EMPTY_VIEW, refuse = false;
    const generate = vi.fn(async () => SCENE);
    const flow = sceneFlow({
      current: () => st, apply: (fn) => { st = fn(st); }, view: (fn) => { view = fn(view); },
      check: async () => ({ patch: {}, unmet: [] } as never), generate, areas, pictures: fakePictures().pics,
      blocked: () => (refuse ? "需要 studio.fill" : null),
    });
    await flow.draw(st, 1, src);
    const before = view.cells;
    refuse = true;
    await flow.draw(st, 2, src);
    expect(view.cells).toBe(before);
    expect(generate).toHaveBeenCalledTimes(1);
    expect(st.error).toMatch(/^需要 studio\.fill.*未生成、未計費$/);
  });
  it("clicking the picked candidate again re-applies it when one size shows another picture", async () => {
    const h = harness(design);
    const c = await drawAndPick(h);
    const other = "data:image/png;base64,ELSE";
    const st = h.state();
    Object.assign(h.state(), { sizeOverrides: { ...st.sizeOverrides, r16x9: { ...st.sizeOverrides.r16x9, bgImage: other } } });
    expect(variantOf(h.state(), "r16x9").bgImage).toBe(other);
    expect(await h.flow.pick(0, c)).toBe(true);
    expect(variantOf(h.state(), "r16x9").bgImage).toBe(c.image);
  });
});

// ── R4-G (named tests): a background write aimed at one size never changes what another size shows ──
const BG_FIELDS = ["bgImage", "bgImageHasProduct", "bgProductArea", "bgCanvasEdited", "bgImgScale", "bgImgX", "bgImgY"] as const;
const bgOf = (st: State, k: PresetKey) => Object.fromEntries(BG_FIELDS.map((f) => [f, variantOf(st, k)[f]]));
const MAIN_DRAWN = { image: DRAWN, area: areaOf.r4x5 };
/** The candidate clicked (wide sizes show its master through their own placement), then the main size drawn on its own
 *  (the write drawOthers makes for a main size no crop holds). */
async function mainDrawnOnItsOwn() {
  const h = harness(design);
  const c = await drawAndPick(h);
  const before = { r9x16: bgOf(h.state(), "r9x16"), r16x9: bgOf(h.state(), "r16x9") };
  expect(before.r16x9.bgImage).toBe(c.image);
  Object.assign(h.state(), withSizeBackgrounds(h.state(), { r4x5: MAIN_DRAWN }, ["r4x5"]));
  return { h, c, before };
}

describe("R4-G F-a 主尺寸單獨生成不改其他尺寸", () => {
  it("every other size's background fields are unchanged after the main size is drawn on its own", async () => {
    const { h, before } = await mainDrawnOnItsOwn();
    expect(h.state()).toMatchObject({ bgImage: DRAWN, bgProductArea: areaOf.r4x5 });
    expect(bgOf(h.state(), "r9x16")).toEqual(before.r9x16);
    expect(bgOf(h.state(), "r16x9")).toEqual(before.r16x9);
  });
  it("critic M1: after tweaking a pinned size, dragging the main size's picture does not move it", async () => {
    const { h } = await mainDrawnOnItsOwn();
    // a size the master shows centred (no crop holds it): its pinned placement equals the main size's 1 / 0 / 0
    const st = h.state(), r16 = { ...st.sizeOverrides.r16x9, bgImgScale: 1, bgImgX: 0, bgImgY: 0 };
    Object.assign(h.state(), { sizeOverrides: { ...st.sizeOverrides, r16x9: r16 } });
    const before = bgOf(h.state(), "r16x9");
    const back = enterSize(enterSize(h.state(), "r16x9"), "r4x5"); // into the size and out: leaveSize stores what differs
    const dragged = { ...back, bgImgX: 0.2, bgImgY: -0.1, bgImgScale: 1.4 };
    expect(bgOf(dragged, "r16x9")).toEqual(before);
  });
});

describe("R4-G Codex F2 尺寸自己的位置等於主尺寸也保留", () => {
  it("a size holding its own placement equal to the main size's keeps it after a tweak; the main size's drag does not move it", () => {
    const A = "data:image/png;base64,MAIN45";
    const st: State = { ...design, bgMode: "ai", bgImage: A, bgImageHasProduct: true, bgProductArea: areaOf.r4x5,
      sizeOverrides: { r16x9: { bgImgScale: 1, bgImgX: 0, bgImgY: 0 } } };
    const before = bgOf(st, "r16x9");
    const back = enterSize(enterSize(st, "r16x9"), "r4x5");
    expect(back.sizeOverrides.r16x9).toMatchObject({ bgImgScale: 1, bgImgX: 0, bgImgY: 0 });
    expect(bgOf({ ...back, bgImgX: 0.2, bgImgScale: 1.3 }, "r16x9")).toEqual(before);
  });
});

describe("R4-G F-b 有自己圖的尺寸升為主尺寸不改其他尺寸", () => {
  it("dropping the main size promotes a size with its own drawing; the size inheriting the old main picture keeps it", () => {
    const A = "data:image/png;base64,MAIN45", B = "data:image/png;base64,OWN916";
    const st: State = { ...design, bgMode: "ai", bgImage: A, bgImageHasProduct: true, bgProductArea: areaOf.r4x5,
      sizeOverrides: { r9x16: { bgImage: B, bgImageHasProduct: true, bgProductArea: areaOf.r9x16, bgCanvasEdited: false }, r16x9: { bgImgX: 0.02 } } };
    const before = bgOf(st, "r16x9");
    const next = toggleSizePick(enterSize(st, "r9x16"), "r4x5");
    expect(next.editingSize).toBeNull();
    expect(next).toMatchObject({ preset: "r9x16", bgImage: B, multiSizes: ["r16x9"] });
    expect(bgOf(next, "r16x9")).toEqual(before);
  });
});

describe("R4-G F-c 主尺寸單獨生成後新加的尺寸仍免費套候選", () => {
  it("a size picked after the main size was drawn on its own gets the candidate master + its own placement, no paid call", async () => {
    const { h, c, before } = await mainDrawnOnItsOwn();
    Object.assign(h.state(), { bgImgX: 0.2 }); // Codex R4-G F1: the main size's drag survives placing the new size
    Object.assign(h.state(), toggleSizePick(h.state(), "r1x1"));
    expect(variantOf(h.state(), "r1x1").bgImage).toBe(DRAWN); // inherits the main size's drawing until placed
    expect(h.flow.addedOf(h.state(), c)).toEqual(["r1x1"]);
    vi.clearAllMocks();
    expect(await h.flow.placeAdded(c)).toBe(true);
    expect(h.generate).not.toHaveBeenCalled();
    expect(h.pics.locate).not.toHaveBeenCalled();
    const st = h.state(), v = variantOf(st, "r1x1"), pic = h.sizes.get(c.image)!, size = PRESETS.r1x1;
    expect(st.sizeOverrides.r1x1).toMatchObject({ bgImage: c.image, bgProductArea: c.area });
    expect(st.sizeOverrides.r1x1?.bgImgScale).toBeDefined();
    const b = drawn(v.bgProductArea!, pic, v, size);
    expect(b.x).toBeGreaterThanOrEqual(-0.5); expect(b.x + b.w).toBeLessThanOrEqual(size.w + 0.5);
    expect(b.y).toBeGreaterThanOrEqual(-0.5); expect(b.y + b.h).toBeLessThanOrEqual(size.h + 0.5);
    expect(st).toMatchObject({ bgImage: DRAWN, bgImgX: 0.2 });
    expect(bgOf(st, "r16x9")).toEqual(before.r16x9);
    expect(h.flow.addedOf(st, c)).toEqual([]);
  });
});

describe("R4-G Codex 第二輪 切成純色後候選不在畫面上", () => {
  it("after switching to a plain colour, no size is offered its own paid drawing or the free placement, and both buttons do nothing", async () => {
    const h = harness(design, WIDE);
    const c = await drawAndPick(h);
    expect(h.flow.leftOf(h.state(), c).length).toBeGreaterThan(0);
    Object.assign(h.state(), { bgMode: "color" });
    Object.assign(h.state(), toggleSizePick(h.state(), "r1x1"));
    expect(h.flow.leftOf(h.state(), c)).toEqual([]);
    expect(h.flow.addedOf(h.state(), c)).toEqual([]);
    vi.clearAllMocks();
    expect(await h.flow.drawOthers(c, src, "extend")).toBe(false);
    expect(await h.flow.placeAdded(c)).toBe(false);
    expect(h.generate).not.toHaveBeenCalled();
    expect(h.state().bgMode).toBe("color");
  });
});

describe("R4-G Codex 第三輪 主尺寸從畫布編輯器傳回背景不改其他尺寸", () => {
  it("after a canvas return to the main size every other picked size's background fields are unchanged; a tweaked size keeps its edit", async () => {
    const h = harness(design);
    const c = await drawAndPick(h);
    const st = h.state(), EDITED = "data:image/png;base64,EDITED";
    const before = { r9x16: bgOf(st, "r9x16"), r16x9: bgOf(st, "r16x9") };
    const back = applyBannerCanvasReturn(st, "bg", EDITED)!;
    expect(back).toMatchObject({ bgImage: EDITED, bgCanvasEdited: true });
    expect(bgOf(back, "r9x16")).toEqual(before.r9x16);
    expect(bgOf(back, "r16x9")).toEqual(before.r16x9);
    // a size being tweaked: the edit is its own, the main size and the other size keep theirs
    const tweaked = enterSize(applyBannerCanvasReturn(enterSize(st, "r16x9"), "bg", EDITED)!, "r4x5");
    expect(variantOf(tweaked, "r16x9")).toMatchObject({ bgImage: EDITED, bgCanvasEdited: true });
    expect(tweaked.bgImage).toBe(c.image);
    expect(bgOf(tweaked, "r9x16")).toEqual(before.r9x16);
  });
});

describe("R4-L GPT 訂閱生圖＋對話調整", () => {
  const sub: SceneSource = { ...src, model: "codex-image" };
  const callsOf = (h: ReturnType<typeof harness>) => (h.generate.mock.calls as unknown as [{ model: string; prompt: string; aspect: string; refs: string[] }][]).map(([o]) => o);
  it("同一組輸入：訂閱生圖送出的 prompt／參考圖／比例與付費模型完全相同，只差 model（兩個入口共用 sceneSourceOf）", async () => {
    const st: State = { ...design, aiBgSubject: "spa counter", copyBrief: "精油芳療", aiBgModel: "nano-banana-2" };
    const paidSrc = sceneSourceOf(st), subSrc = sceneSourceOf({ ...st, aiBgModel: "codex-image" });
    expect({ ...subSrc, model: paidSrc.model }).toEqual(paidSrc);
    expect(subSrc.model).toBe("codex-image");
    const a = harness(st), b = harness(st);
    await a.flow.draw(a.state(), 2, paidSrc);
    await b.flow.draw(b.state(), 2, subSrc);
    // same refs, ratio and scene words; only how the product size is asked differs (percentage / GPT's camera-distance sentence)
    const same = (o: { refs: string[]; aspect: string; prompt: string }) => ({ refs: o.refs.filter((r) => r !== GUIDE), aspect: o.aspect, prompt: o.prompt.replace(/Image 2 is a LAYOUT GUIDE ONLY:.*?empty look\. /, "").replace(/\d+(\.\d+)?%/g, "N%") });
    expect(callsOf(b).map(same)).toEqual(callsOf(a).map(same));
    expect(callsOf(b).every((o) => o.model === "codex-image")).toBe(true);
    const read = (f: string) => readFileSync(join(__dirname, f), "utf8");
    expect(read("steps/StepAi.tsx")).toMatch(/sceneSourceOf\(applied\)/);
    expect(read("steps/StepCanvas.tsx")).toMatch(/sceneSourceOf\(s\)/);
    // the 參考圖 switch rides both entries the same way (critic m2)
    const withRef: State = { ...st, aiBgRefMode: "ref", aiBgRefImage: "data:image/png;base64,STYLE" };
    expect(sceneSourceOf(withRef).styleRefs).toEqual(["data:image/png;base64,STYLE"]);
  });
  it("非操作者看不到這個模型；banner 內它能合成商品，全域 PRODUCT_COMPOSITE_MODELS 不動", () => {
    expect(bannerModels(false).some((m) => m.value === "codex-image")).toBe(false);
    expect(bannerModels(true).some((m) => m.value === "codex-image")).toBe(true);
    // 畫面: GPT 訂閱 and Codex 訂閱 are two groups, listed first (operator: 「Codex 訂閱是另外的」)
    expect(bannerModels(true)[0]).toMatchObject({ value: "codex-image", label: "GPT 訂閱生圖", group: "GPT 訂閱" }); // 畫面: its own group, first
    expect(modelLabel("codex-image")).toBe("GPT 訂閱生圖");
    expect(compositeModel("codex-image")).toBe("codex-image");
    expect(PRODUCT_COMPOSITE_MODELS).not.toContain("codex-image");
  });
  it("訂閱圖價錢寫「訂閱，0 元」、不寫 NT$ 數字；付費模型照舊標價", () => {
    expect(candidatesLabel("codex-image", false, 3)).toBe("訂閱，0 元");
    expect(candidatesLabel("codex-image", true, 3)).toMatch(/^訂閱，0 元＋量商品約 NT\$/);
    expect(otherSizesPrice(2, "codex-image", "extend")).toBe("訂閱，0 元");
    expect(candidatesLabel("nano-banana-2", false, 3)).toMatch(/^約 NT\$/);
    expect(imageNtd("codex-image")).toBe(0);
  });
  it("非 16:9 只被置中裁切：crop169 的範圍；流程只呼叫 to169，沒有 genfill / bria", async () => {
    expect(crop169(1536, 1024)).toEqual({ x: 0, y: 80, w: 1536, h: 864 });
    expect(crop169(1024, 1536)).toEqual({ x: 0, y: 480, w: 1024, h: 576 });
    expect(crop169(2400, 1000)).toEqual({ x: 311, y: 0, w: 1778, h: 1000 });
    expect(crop169(1920, 1080)).toBeNull();
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const h = harness(design);
    await h.flow.draw(h.state(), 1, sub);
    expect(h.pics.to169).toHaveBeenCalledTimes(1);
    expect(fetchSpy.mock.calls.some(([u]) => /genfill|bria/.test(String(u)))).toBe(false);
    fetchSpy.mockRestore();
    const p = harness(design);
    await p.flow.draw(p.state(), 1, src);
    expect(p.pics.to169).not.toHaveBeenCalled();
  });
  it("對話一句＝一次生成：參考圖[選中的圖, 商品照]、16:9，成為新候選格，舊格保留", async () => {
    const h = harness(design);
    const c = await drawAndPick(h);
    h.generate.mockClear();
    h.generate.mockResolvedValueOnce("data:image/png;base64,OTHER" as never);
    expect(await h.flow.refine(c, "光線暖一點", sub)).toBe(true);
    const [o] = callsOf(h);
    expect(h.generate).toHaveBeenCalledTimes(1);
    expect(o).toMatchObject({ model: "codex-image", aspect: "16:9", refs: [c.image, PRODUCT] });
    expect(o.prompt).toContain("光線暖一點");
    const cells = h.view().cells;
    expect(cells).toHaveLength(2);
    expect(cells[0]).toBe(c);
    expect(cells[1]).toMatchObject({ state: "ok", image: "data:image/png;base64,OTHER", product: PRODUCT });
    expect(h.state().generating).toBe(false);
  });
  it("生成中再送出被拒（一次一筆）", async () => {
    const h = harness(design);
    const c = await drawAndPick(h);
    let release!: (v: string) => void;
    h.generate.mockImplementationOnce(() => new Promise<string>((r) => { release = r; }) as never);
    const first = h.flow.refine(c, "商品再大一點", sub);
    await tick();
    expect(h.state().generating).toBe(true);
    expect(await h.flow.refine(c, "再亮一點", sub)).toBe(false);
    expect(h.generate).toHaveBeenCalledTimes(2); // the candidate draw + the first sentence only
    release(SCENE);
    await first;
    expect(h.state().generating).toBe(false);
  });
  it("筆電沒開／額度用完＝顯示原因、不加格子、不卡按鈕、不扣錢", async () => {
    const h = harness(design);
    const c = await drawAndPick(h);
    h.generate.mockRejectedValueOnce(Object.assign(new Error("筆電沒開"), { code: "codex_worker_offline" }));
    expect(await h.flow.refine(c, "光線暖一點", sub)).toBe(false); // the box keeps the sentence
    expect(h.view().cells).toHaveLength(1);
    expect(h.state().error).toBe(`${plainError("codex_worker_offline")}（訂閱，未計費）`);
    expect(h.state().error).toMatch(/^筆電沒開/);
    expect(h.state().generating).toBe(false);
    expect(await h.flow.refine(c, "   ", sub)).toBe(false);
  });
});

describe("R4-L RISK 訂閱圖每條路都只裁成要的比例", () => {
  it("cropToRatio: a 3:2 subscription picture is cut (never filled) to 16:9, 9:16 and 3:1; an exact ratio is left alone", () => {
    expect(cropToRatio(1536, 1024, 16 / 9)).toEqual({ x: 0, y: 80, w: 1536, h: 864 });
    expect(cropToRatio(1536, 1024, 9 / 16)).toEqual({ x: 480, y: 0, w: 576, h: 1024 });
    expect(cropToRatio(1536, 1024, 3)).toEqual({ x: 0, y: 256, w: 1536, h: 512 });
    expect(cropToRatio(1920, 1080, 16 / 9)).toBeNull();
    expect(ratioOf("21:9")).toBeCloseTo(21 / 9);
  });
  it("the crop sits in generateBgPicture, the one door of every banner picture (candidates, own sizes, single background)", () => {
    const src = readFileSync(join(__dirname, "scene-flow.ts"), "utf8");
    const door = src.slice(src.indexOf("export async function generateBgPicture"), src.indexOf("async function generateRaw"));
    expect(door).toContain("cropToRatio(w, h, ratioOf(o.aspect))");
    expect(src).not.toMatch(/genfill|bria-expand/);
  });
});

describe("R4-L critic 修正", () => {
  const ok = (product: string | null): OkCell => ({ state: "ok", image: "data:image/png;base64,PICK", product, area: null });
  const at = (m: string): State => ({ ...INIT, aiBgModel: m } as State);
  const base: SceneSource = { scene: "s", product: null, model: "nano-banana-2", styleRefs: [] };
  it("M1 對話調整的模型吃得下兩張參考圖：FLUX Kontext／dev／schnell 改走 Nano Banana 2，訂閱與 Pro 照用", () => {
    expect(refineSource(base, ok("data:p"), at("flux-kontext-pro")).model).toBe("nano-banana-2");
    expect(refineSource(base, ok(null), at("flux-dev")).model).toBe("nano-banana-2");
    expect(refineSource(base, ok(null), at("flux-schnell")).model).toBe("nano-banana-2");
    expect(refineSource(base, ok("data:p"), at("codex-image")).model).toBe("codex-image");
    expect(refineSource(base, ok("data:p"), at("nano-banana-pro")).model).toBe("nano-banana-pro");
  });
  it("M1 路由自己擋下（4xx、沒有供應商 code）＝未計費；供應商失敗帶 code、照舊標最多已計費", async () => {
    const spy = vi.spyOn(globalThis, "fetch");
    spy.mockResolvedValueOnce(new Response(JSON.stringify({ ok: false, error: "此模型最多 1 張參考圖" }), { status: 400 }));
    await expect(generateBgPicture({ model: "flux-dev", prompt: "x", aspect: "16:9", refs: ["a", "b"] })).rejects.toMatchObject({ unbilled: true });
    spy.mockResolvedValueOnce(new Response(JSON.stringify({ ok: false, error: "生成失敗：E9", code: "E9" }), { status: 200 }));
    await expect(generateBgPicture({ model: "flux-dev", prompt: "x", aspect: "16:9" })).rejects.toMatchObject({ unbilled: false, code: "E9" });
    spy.mockRestore();
  });
  it("m1 卡片不露供應商代碼：未知 code＝「生成失敗」；訂閱的 code 說出原因", () => {
    expect(plainError("E9")).toBe("生成失敗");
    expect(plainError("生成失敗：E9")).toBe("生成失敗");
    expect(plainError("codex_quota_exhausted")).toMatch(/額度用完/);
  });
  it("m3 訂閱圖一張一張送（筆電工人一次畫一張），付費模型照舊同時送", async () => {
    const h = harness(design);
    let release!: (v: string) => void;
    h.generate.mockImplementation(() => new Promise<string>((r) => { release = r; }) as never);
    const run = h.flow.draw(h.state(), 3, { ...src, model: "codex-image" });
    await tick();
    expect(h.generate).toHaveBeenCalledTimes(1);
    release(SCENE); await tick(); await tick();
    expect(h.generate).toHaveBeenCalledTimes(2);
    release(SCENE); await tick(); await tick();
    release(SCENE); await run;
    expect(h.generate).toHaveBeenCalledTimes(3);
  });
});




describe("banner GPT 訂閱＝按鍵就做（操作者：按鍵 > GPT 生成 > 傳到 banner > 編輯或接受）", () => {
  const read = (f: string) => readFileSync(join(__dirname, f), "utf8");
  const ai = read("steps/StepAi.tsx"), staff = read("BannerStudioStaff.tsx");
  it("下面那顆：條件同上面的一鍵設計，文字走法與場景都換成 GPT 訂閱；結果直接成候選；沒有「到 ChatGPT 說代碼」", () => {
    expect(ai).toContain('const textRoute: BannerTextRoute = by === "gpt" ? "gpt" : route;');
    expect(ai).toContain("{busyText(\"gpt\") ?? \"✨ AI 一鍵設計（全用 GPT 訂閱）\"}"); // only the pressed button says 設計中
    expect(btns.SUB_ROUTES.gpt.chain).toBe("codex"); // GPT 訂閱 never hands over to the paid API
    expect(ai).toContain('staff.scriptForge("design", fields, designModel, textRoute)');
    expect(ai).toContain("onClick={() => void generateFullDesign(SUBSCRIPTION_MODEL, \"gpt\")} data-testid=\"banner-ai-design-subscription\"");
    expect(ai).toContain('"✨ AI 一鍵設計（全用 GPT 訂閱）"');
    expect(ai).toContain("await drawHere(applied, scenesWanted, sceneSourceOf(applied))");
    for (const f of [ai, staff, read("scene-flow.ts"), read("BannerStudio.tsx")]) expect(f).not.toMatch(/gpt-lane|gpt-job|GptPanel|說代碼/);
  });
  it("文字走法四顆；每個訂閱都是按下就由筆電做，模型寫死（Claude＝Opus、Codex／GPT＝sol）", () => {
    const src = read("TextRouteButtons.tsx");
    for (const l of ['api: "API"', 'claude: "Claude 訂閱"', 'codex: "Codex 訂閱"', 'gpt: "GPT 訂閱"']) expect(src).toContain(l);
    expect(btns.SUB_ROUTES).toMatchObject({ claude: { chain: "claude+api", model: "sub-claude-opus" },
      codex: { chain: "codex+api", model: "sub-codex-sol" }, gpt: { chain: "codex", model: "sub-codex-sol" } });
    expect(staff).toContain("chain: r.chain, ...(r.chain === \"claude+api\" ? { claudeModel: r.model } : { codexModel: r.model })");
    expect(staff).toContain('const sub = route !== "api";');
    expect(ai).not.toContain("TextChainButtons"); // the design door may not reach the subscription APIs
  });
  it("文案模型／設計模型兩列只在「API」出現；Claude／Codex 訂閱只寫一行改走 API 的模型；GPT 訂閱什麼都不寫（操作者 2026-12-04）", () => {
    expect(ai).toContain('{route === "api" ? <>');
    expect(ai).toContain(': route !== "gpt" && (');
    expect(ai).toContain("不行時改走 API：文案 {modelLabelOf(copyModel)}");
  });
  it("按鈕下那行字＝真正送出的模型（四種走法實際渲染）", () => {
    const note = (route: "api" | "claude" | "codex" | "gpt") =>
      renderToStaticMarkup(createElement(btns.TextRouteButtons, { route, onChange: () => {}, disabled: false })).match(/data-testid="banner-text-route-note">([^<]*)</)?.[1];
    expect(note("api")).toBe("付費 API，按下面兩列的模型計價");
    expect(note("claude")).toBe("寫字模型固定：Claude Opus（你的 Claude 方案，筆電，0 元）；不行才改走 API");
    expect(note("codex")).toBe("寫字模型固定：GPT-6.1 sol（你的 ChatGPT 方案，筆電，0 元）；不行才改走 API");
    expect(note("gpt")).toBe("寫字模型固定：GPT-6.1 sol（你的 ChatGPT 方案，筆電，0 元）；不會改走 API");
  });
});

describe("GPT 訂閱的場景照規範（操作者 2026-11-30：商品尺寸位置跑掉、三張一樣又沒主題）", () => {
  it("商品高度：Nano Banana 會畫大 2.2 倍所以要小一點；GPT 照字面畫，直接要目標高度", async () => {
    const { askedProductH } = await import("./scene-flow");
    expect(askedProductH("nano-banana-2")).toBeCloseTo(MASTER_TARGET.h / 2.2);
    expect(askedProductH("codex-image")).toBeCloseTo(MASTER_TARGET.h);
  });
  it("banner 送出的參考圖一律是新畫面的主角，不是要修的照片", () => {
    expect(readFileSync(join(__dirname, "scene-flow.ts"), "utf8")).toContain('aspectRatio: o.aspect, refRole: "subject" })');
  });
});

describe("GPT 跟著比例位置圖畫（操作者 2026-12-03：程式裡夾帶一張商品比例位置圖）", () => {
  it("GPT 候選送 [商品照, 比例位置圖]，圖是商品在 MASTER_TARGET 的大小位置；prompt 說第 2 張只管構圖；Nano Banana 不送", async () => {
    const h = harness(design);
    await h.flow.draw(h.state(), 1, { ...src, model: "codex-image" });
    const [[o]] = h.generate.mock.calls as unknown as [[{ refs: string[]; prompt: string }]];
    expect(o.refs).toEqual([PRODUCT, GUIDE]);
    expect(h.pics.layoutGuide).toHaveBeenCalledWith(PRODUCT, MASTER_TARGET, "16:9");
    expect(o.prompt).toContain("Image 2 is a LAYOUT GUIDE ONLY");
    const p = harness(design);
    await p.flow.draw(p.state(), 1, src);
    expect(p.pics.layoutGuide).not.toHaveBeenCalled();
    expect((p.generate.mock.calls as unknown as [[{ prompt: string }]])[0][0].prompt).not.toContain("LAYOUT GUIDE");
  });
});

describe("畫面的單張背景也是一張 16:9、不含文字（操作者 2026-12-03）", () => {
  it("StepCanvas 畫 MASTER_KEY 的 16:9，提示詞走 scenePrompt（no text, no product）", async () => {
    const canvas = readFileSync(join(__dirname, "steps/StepCanvas.tsx"), "utf8");
    expect(canvas).toContain("aspect: PRESETS[MASTER_KEY].aspect");
    expect(canvas).toContain('scenePrompt({ subject: effectiveBgPrompt, vibe: "", textArea: null, productArea: null })');
    expect(canvas).not.toContain("aspect: p.aspect");
    const { scenePrompt } = await import("./banner-design");
    expect(scenePrompt({ subject: "a studio", vibe: "", textArea: null, productArea: null })).toMatch(/no text, no letters/);
    expect(PRESETS.r16x9.aspect).toBe("16:9");
  });
});

describe("R4-N 筆電本機生圖（操作者 2026-12-03：本機生圖的所有模型都要加入，並註明其特色）", () => {
  const LAPTOP = ["laptop-zimage", "laptop-klein", "laptop-qwen-edit"];
  const ids = (owner: boolean, product: boolean) => bannerModels(owner, product).map((m) => m.value as string);
  it("非擁有者看不到「筆電（免費）」分組；擁有者看到，排在 GPT 訂閱後面", () => {
    for (const product of [false, true]) {
      expect(bannerModels(false, product).some((m) => m.group === "筆電（免費）" || LAPTOP.includes(m.value))).toBe(false);
    }
    const owner = bannerModels(true, false);
    expect(owner.map((m) => m.group).slice(0, 3)).toEqual(["GPT 訂閱", "筆電（免費）", "筆電（免費）"]);
  });
  it("有商品照時 Z-Image 不出現（不能放參考圖），Klein／Qwen 出現；沒有商品照時 Qwen 不出現（一定要參考圖）", () => {
    expect(ids(true, true)).not.toContain("laptop-zimage");
    expect(ids(true, true)).toEqual(expect.arrayContaining(["laptop-klein", "laptop-qwen-edit"]));
    expect(ids(true, false)).not.toContain("laptop-qwen-edit");
    expect(ids(true, false)).toEqual(expect.arrayContaining(["laptop-zimage", "laptop-klein"]));
    // a free pick never turns into a paid model: an earlier Z-Image pick with a product runs on Qwen, still 0 元
    expect(compositeModel("laptop-zimage")).toBe("laptop-qwen-edit");
    expect(sceneSourceOf({ ...design, aiBgModel: "laptop-zimage" }).model).toBe("laptop-qwen-edit");
    expect(sceneSourceOf({ ...design, productImage: null, aiBgModel: "laptop-qwen-edit" }).model).toBe("laptop-zimage");
  });
  it("三顆的特色字出現在按鈕下，價錢寫「筆電，0 元」", () => {
    const note = (v: string) => bannerModels(true, v !== "laptop-zimage").find((m) => m.value === v)?.note;
    expect(note("laptop-zimage")).toBe("寫實場景最好；只吃文字；圖上可能有字");
    expect(note("laptop-klein")).toBe("場景快；放商品會跑位、字變樣");
    expect(note("laptop-qwen-edit")).toBe("位置照規範；標籤小字糊；約2分鐘");
    expect(modelPrice("laptop-klein")).toBe("筆電，0 元");
    expect(candidatesLabel("laptop-klein", false, 3)).toBe("筆電，0 元");
    expect(candidatesLabel("laptop-qwen-edit", true, 3)).toMatch(/^筆電，0 元＋量商品約 NT\$/);
    expect(imageNtd("laptop-qwen-edit")).toBe(0);
    const canvas = readFileSync(join(__dirname, "steps/StepCanvas.tsx"), "utf8");
    expect(canvas).toContain('{isFree(m.value) && <span data-testid="banner-model-note"');
    expect(canvas).toContain("{money.text(modelPrice(m.value))}");
  });
  it("R4-N4 筆電改圖模型的商品候選：只送 [比例位置圖] 當底圖（多送商品照會讓商品跑位，實測 63%／54%）、prompt 是「換掉灰底、商品不動」、比例 16:9，只裁成 16:9", async () => {
    for (const model of ["laptop-klein", "laptop-qwen-edit"] as const) {
      const h = harness(design);
      await h.flow.draw(h.state(), 1, { ...src, model });
      const [[o]] = h.generate.mock.calls as unknown as [[{ model: string; refs: string[]; prompt: string; aspect: string }]];
      expect(o).toMatchObject({ model, refs: [GUIDE], aspect: "16:9" });
      expect(o.prompt).toMatch(/^Edit this image\. It shows one product on a plain flat grey background\. The grey is NOT part of the scene/);
      expect(o.prompt).toContain("Replace the entire grey background with this scene: spa counter.");
      expect(o.prompt).toContain("the same size, the same position in the frame, the same shape, label, text and colors -- unchanged");
      expect(o.prompt).toContain("soft contact shadow");
      expect(o.prompt).not.toContain("Image 2");
      expect(o.prompt).not.toContain("Image 2 is a LAYOUT GUIDE ONLY");
      expect(h.pics.layoutGuide).toHaveBeenCalledWith(PRODUCT, MASTER_TARGET, "16:9");
      expect(h.pics.to169).toHaveBeenCalledTimes(1);
    }
  });
  it("R4-N2 GPT 照舊：[商品照, 比例位置圖]＋guided；比例位置圖畫不出來時筆電改圖模型不送、不計費", async () => {
    const g = harness(design);
    await g.flow.draw(g.state(), 1, { ...src, model: "codex-image" });
    const [[o]] = g.generate.mock.calls as unknown as [[{ refs: string[]; prompt: string; aspect: string }]];
    expect(o).toMatchObject({ refs: [PRODUCT, GUIDE], aspect: "16:9" });
    expect(o.prompt).toContain("Image 2 is a LAYOUT GUIDE ONLY");
    expect(o.prompt).not.toContain("Edit this image");
    const h = harness(design);
    h.pics.layoutGuide.mockRejectedValueOnce(new Error("canvas"));
    await h.flow.draw(h.state(), 1, { ...src, model: "laptop-qwen-edit" });
    expect(h.generate).not.toHaveBeenCalled();
    expect(h.view().cells[0]).toEqual({ state: "err", error: "比例位置圖畫不出來，未生成、未計費" });
    expect(h.state().generating).toBe(false);
  });
  it("R4-N3 比例位置圖的寬度只來自 LAYOUT_GUIDE_W（≥ 2048，大於筆電引擎 16:9 的 1344）", async () => {
    const { LAYOUT_GUIDE_W } = await import("./scene-flow");
    expect(LAYOUT_GUIDE_W).toBeGreaterThanOrEqual(2048);
    const flowSrc = readFileSync(join(__dirname, "scene-flow.ts"), "utf8");
    const guideFn = flowSrc.slice(flowSrc.indexOf("async layoutGuide("), flowSrc.indexOf("/** Paid part of one product candidate"));
    expect(guideFn).toContain("const W = LAYOUT_GUIDE_W, H = Math.round(W / ratioOf(aspect))");
    expect(guideFn).not.toMatch(/\b\d{4}\b/); // no second width hard-coded beside the constant
  });
  it("R4-N2 等待字說筆電與最多 8 分鐘（= codex-bridge COMFY_LEASE_MS）", async () => {
    const { LAPTOP_WAITING } = await import("./scene-flow");
    const { COMFY_LEASE_MS } = await import("@/lib/tarot/codex-bridge");
    expect(LAPTOP_WAITING).toBe(`筆電繪製中，最多約 ${COMFY_LEASE_MS / 60_000} 分鐘…`);
  });
  it("一張顯示卡：筆電的圖一張一張送（付費模型照舊同時送）", async () => {
    const run = async (model: string) => {
      const h = harness(design);
      let now = 0, most = 0;
      h.generate.mockImplementation((async () => { now++; most = Math.max(most, now); await tick(); now--; return SCENE; }) as never);
      await h.flow.draw(h.state(), 3, { ...src, model: model as SceneSource["model"] });
      expect(h.generate).toHaveBeenCalledTimes(3);
      return most;
    };
    expect(await run("laptop-klein")).toBe(1);
    expect(await run("nano-banana-2")).toBe(3);
  });
  it("顯示卡忙／記憶體不足＝格子說筆電的原因＋「筆電，未計費」，不提 Codex", async () => {
    const h = harness(design);
    h.generate.mockRejectedValueOnce(Object.assign(new Error("busy"), { code: "laptop_gpu_busy" }));
    await h.flow.draw(h.state(), 1, { ...src, model: "laptop-klein" });
    const cell = h.view().cells[0] as { state: string; error: string };
    expect(cell.state).toBe("err");
    expect(cell.error).toBe(`${plainError("laptop_gpu_busy")}（筆電，未計費）`);
    expect(cell.error).toMatch(/^筆電顯示卡/);
    expect(cell.error).not.toMatch(/Codex|訂閱/);
    expect(plainError("laptop_worker_offline")).toMatch(/^筆電沒開/);
    expect(h.state().generating).toBe(false);
  });
});

// Card R4-D (named tests): a candidate click spends nothing; the other-sizes button's price; the other sizes extend the
// picked picture into each size's product area; both entries run the one scene flow. R4-F1: every candidate a finished
// 16:9 master (generate -> locate -> outpaint), a click puts it on every size (the preview is the result).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { INIT, IN_FLIGHT, PRESETS, designSig, enterSize, pushHistory, restoreSnapshot, toggleSizePick, variantOf, withSizeBackgrounds, type PresetKey, type State } from "./banner-state";
import { EMPTY_VIEW, imageNtd, otherSizesLabel, otherSizesNtd, sceneFlow, type FlowView, type OkCell, type PictureOps, type SceneSource } from "./scene-flow";
import { areaOnCanvas, layoutBanner, REF_PX } from "./banner-layout";
import { applyBannerCanvasReturn } from "./banner-canvas-return";

const PRODUCT = "data:image/png;base64,PPPP", SCENE = "data:image/png;base64,SSSS", DRAWN = "data:image/png;base64,DRAWN";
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
/** Picture work without a browser: sizes by name; an outpaint answers at its canvas, shrunk past 5000 px as bria does. */
function fakePictures(box = BIG) {
  const sizes = new Map<string, { w: number; h: number }>([[SCENE, { w: 2752, h: 1536 }], ["data:image/png;base64,OTHER", { w: 2752, h: 1536 }]]);
  let n = 0;
  const pics = {
    size: vi.fn(async (s: string) => { const got = sizes.get(s); if (!got) throw new Error("unknown picture"); return got; }),
    crop: vi.fn(async (_s: string, r: { w: number; h: number }) => { const out = `data:image/jpeg;base64,CROP${++n}`; sizes.set(out, { w: Math.round(r.w), h: Math.round(r.h) }); return out; }),
    locate: vi.fn(async () => box),
    expand: vi.fn(async (_s: string, c: { W: number; H: number }) => {
      const k = Math.min(1, 5000 / Math.max(c.W, c.H)), out = `data:image/png;base64,EXP${++n}`;
      sizes.set(out, { w: Math.round(c.W * k), h: Math.round(c.H * k) }); return out;
    }),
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
    expect(h.pics.expand).not.toHaveBeenCalled();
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
    expect(ai).toContain("await drawHere(applied, scenesWanted, {");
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

describe("R4-F1 候選＝各自構圖、各自量好補齊的 16:9 底圖", () => {
  it("3 candidates: 3 distinct prompts with the same scene / product-area text; each one generate, locate and expand", async () => {
    const h = harness(design);
    expect(await h.flow.draw(h.state(), 3, src)).toBe(true);
    const prompts = (h.generate.mock.calls as unknown as [{ prompt: string; aspect: string }][]).map(([o]) => o);
    expect(new Set(prompts.map((o) => o.prompt)).size).toBe(3);
    const shared = prompts.map((o) => o.prompt.slice(0, o.prompt.indexOf(" Composition of this version:")));
    expect(new Set(shared).size).toBe(1);
    expect(shared[0]).toContain("spa counter");
    const a = areaOf.r16x9, pc = (v: number) => `${Math.round(v * 100)}%`;
    expect(shared[0]).toContain(`x ${pc(a.x0)}-${pc(a.x1)}`);
    expect(prompts.every((o) => o.aspect === "16:9")).toBe(true);
    expect(h.pics.locate).toHaveBeenCalledTimes(3);
    expect(h.pics.expand).toHaveBeenCalledTimes(3);
    const cells = h.view().cells as OkCell[];
    expect(cells.map((c) => c.state)).toEqual(["ok", "ok", "ok"]);
    for (const c of cells) expect(c.image).toMatch(/EXP/); // the finished master, not the raw picture
  });
  it("locate fails: that candidate is an err cell naming what was billed, its outpaint is never called", async () => {
    const h = harness(design);
    h.pics.locate.mockRejectedValueOnce(new Error("product_not_found"));
    await h.flow.draw(h.state(), 1, src);
    const c = h.view().cells[0];
    expect(c.state).toBe("err");
    expect(c.state === "err" && c.error).toMatch(/^量不到商品（product_not_found）；最多已計費圖片.*＋量商品/);
    expect(h.pics.expand).not.toHaveBeenCalled();
  });
  it("a plain scene is drawn 16:9 too, with no locate / expand", async () => {
    const h = harness({ ...design, productImage: null });
    await h.flow.draw(h.state(), 2, { ...src, product: null });
    expect((h.generate.mock.calls as unknown as [{ aspect: string }][]).map(([o]) => o.aspect)).toEqual(["16:9", "16:9"]);
    expect(h.pics.locate).not.toHaveBeenCalled();
    expect(h.pics.expand).not.toHaveBeenCalled();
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
  it("all 12 sizes (R4-E run-2 picture: 2752x1536, product x1800 y225 w360 h1280) through their own placement", async () => {
    const h = harness({ ...design, multiSizes: ALL_SIZES.filter((k) => k !== "r4x5") });
    const c = await drawAndPick(h);
    expect(h.generate).toHaveBeenCalledTimes(1); // the click spent nothing
    const st = h.state(), pic = h.sizes.get(c.image)!;
    expect(h.flow.leftOf(st, c)).toEqual([]);
    for (const k of ALL_SIZES) {
      const v = variantOf(st, k), size = PRESETS[k];
      expect(v).toMatchObject({ bgImage: c.image, bgImageHasProduct: true });
      const b = drawn(v.bgProductArea!, pic, v, size);
      expect(b.x).toBeGreaterThanOrEqual(-0.5); expect(b.y).toBeGreaterThanOrEqual(-0.5);
      expect(b.x + b.w).toBeLessThanOrEqual(size.w + 0.5); expect(b.y + b.h).toBeLessThanOrEqual(size.h + 0.5);
    }
  });
  it("phone sizes with a full word stack: no text box over the product, everything inside; 9:16 inside 14-65%", async () => {
    const full: State = { ...design, multiSizes: ["r9x16", "r2x3", "r3x4", "r1x1"],
      headline: "不會畫畫也能被療癒的週末午後", subtext: "週末兩小時，跟著老師畫出第一幅作品", showPrice: true, priceNow: "NT$1,280", priceWas: "NT$1,600",
      ctaText: "立即報名", trustType: "stars", trustStars: 5, trustText: "4.9 分" };
    const h = harness(full);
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
      if (k === "r9x16") for (const b of [prod, ...words]) { expect(b.y).toBeGreaterThanOrEqual(0.14 * size.h - 1); expect(b.y + b.h).toBeLessThanOrEqual(0.65 * size.h + 1); }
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
    expect(h.pics.expand).not.toHaveBeenCalled();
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

// Card R4-D (named tests): a candidate click spends nothing; the other-sizes button's price; the other sizes extend the
// picked picture into each size's product area; both entries run the one scene flow.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { INIT, IN_FLIGHT, PRESETS, designSig, pushHistory, restoreSnapshot, toggleSizePick, variantOf, type PresetKey, type State } from "./banner-state";
import {
  EMPTY_VIEW, EXPAND_NTD, LOCATE_NTD, applyAllLabel, applyAllNtd, applySizesOf, imageNtd, leftSizesOf, otherSizesLabel, otherSizesNtd, otherSizesOf, sceneFlow,
  type FlowView, type OkCell, type PictureOps, type SceneSource,
} from "./scene-flow";
import { areaOnCanvas, layoutBanner, REF_PX } from "./banner-layout";

const PRODUCT = "data:image/png;base64,PPPP", SCENE = "data:image/png;base64,SSSS";
const areaOf: Record<string, { x0: number; y0: number; x1: number; y1: number }> = {
  r4x5: { x0: 0.3, y0: 0.5, x1: 0.7, y1: 0.95 }, r1x1: { x0: 0.3, y0: 0.4, x1: 0.7, y1: 0.95 }, r9x16: { x0: 0.25, y0: 0.6, x1: 0.75, y1: 0.95 }, r16x9: { x0: 0.6, y0: 0.2, x1: 0.95, y1: 0.9 },
};
const areas = vi.fn(async (_v: State, k: PresetKey) => ({
  text: { x0: 0.05, y0: 0.05, x1: 0.55, y1: 0.4 }, product: areaOf[k], aspect: PRESETS_ASPECT[k], visible: { x0: 0, y0: 0, x1: 1, y1: 1 },
}));
const PRESETS_ASPECT: Record<string, "4:5" | "9:16" | "16:9" | "1:1"> = { r1x1: "1:1", r4x5: "4:5", r9x16: "9:16", r16x9: "16:9" };
const src: SceneSource = { scene: "spa counter", product: PRODUCT, model: "nano-banana-2", styleRefs: [] };
// R4-E run 2: the AI drew the product 84% tall on a 2752 x 1536 picture
const BIG = { x0: 1800 / 2752, y0: 225 / 1536, x1: 2160 / 2752, y1: 1505 / 1536 };
/** Picture work without a browser: sizes by name; an outpaint answers at its canvas, shrunk past 5000 px as bria does. */
function fakePictures() {
  const sizes = new Map<string, { w: number; h: number }>([[SCENE, { w: 2752, h: 1536 }], ["data:image/png;base64,OTHER", { w: 2752, h: 1536 }]]);
  let n = 0;
  const pics = {
    size: vi.fn(async (s: string) => { const got = sizes.get(s); if (!got) throw new Error("unknown picture"); return got; }),
    crop: vi.fn(async (_s: string, r: { w: number; h: number }) => { const out = `data:image/jpeg;base64,CROP${++n}`; sizes.set(out, { w: Math.round(r.w), h: Math.round(r.h) }); return out; }),
    locate: vi.fn(async () => BIG),
    expand: vi.fn(async (_s: string, c: { W: number; H: number }) => {
      const k = Math.min(1, 5000 / Math.max(c.W, c.H)), out = `data:image/png;base64,EXP${++n}`;
      sizes.set(out, { w: Math.round(c.W * k), h: Math.round(c.H * k) }); return out;
    }),
  } satisfies PictureOps;
  return { pics, sizes };
}

function harness(start: State) {
  let st = start, view: FlowView = EMPTY_VIEW;
  const generate = vi.fn(async () => SCENE);
  const { pics, sizes } = fakePictures();
  const flow = sceneFlow({
    current: () => st, apply: (fn) => { st = fn(st); }, view: (fn) => { view = fn(view); },
    check: async () => ({ patch: {}, unmet: [] } as never), generate, areas, pictures: pics,
  });
  return { flow, generate, pics, sizes, state: () => st, view: () => view };
}
const design: State = { ...INIT, preset: "r4x5", multiSizes: ["r9x16", "r16x9"], productImage: PRODUCT, aiBgCompositeProduct: true };
const cell: OkCell = { state: "ok", image: SCENE, product: PRODUCT, area: areaOf.r4x5 };

describe("R4-D 點縮圖＝免費預覽", () => {
  it("picking a candidate applies it to the main size and calls no generation", async () => {
    const h = harness(design);
    expect(await h.flow.pick(0, cell)).toBe(true);
    expect(h.generate).not.toHaveBeenCalled();
    expect(h.state()).toMatchObject({ bgImage: SCENE, bgImageHasProduct: true, bgProductArea: areaOf.r4x5 });
    expect(variantOf(h.state(), "r9x16").bgImage).toBe(SCENE); // other sizes crop it until the paid button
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
  it("each other size is one call: the picked picture then the product as references, that size's ratio and product area", async () => {
    const h = harness(design);
    await h.flow.pick(0, cell);
    await h.flow.drawOthers(cell, src, "extend");
    expect(h.generate).toHaveBeenCalledTimes(2);
    for (const k of ["r9x16", "r16x9"] as const) {
      const call = (h.generate.mock.calls as unknown as [{ refs: string[]; aspect: string; prompt: string }][]).find(([o]) => o.aspect === PRESETS_ASPECT[k])![0];
      expect(call.refs).toEqual([SCENE, PRODUCT]);
      expect(call.prompt).toContain("Redraw that SAME scene at this picture's aspect ratio");
      const a = areaOf[k], pc = (v: number) => `${Math.round(v * 100)}%`;
      expect(call.prompt).toContain(`x ${pc(a.x0)}-${pc(a.x1)}`);
      expect(variantOf(h.state(), k)).toMatchObject({ bgImageHasProduct: true, bgProductArea: a });
    }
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

describe("R4-D 付費生成中點縮圖不作廢已付費的圖", () => {
  it("a pick while the other sizes are drawing is refused; the paid pictures still land", async () => {
    const h = harness(design);
    await h.flow.pick(0, cell);
    const waiting: (() => void)[] = [];
    h.generate.mockImplementation(() => new Promise<string>((r) => { waiting.push(() => r(SCENE)); }));
    const release = () => waiting.splice(0).forEach((f) => f());
    const run = h.flow.drawOthers(cell, src, "extend");
    await new Promise((r) => setTimeout(r, 0));
    expect(h.state().generating).toBe(true);
    expect(await h.flow.pick(1, { ...cell, image: "data:image/png;base64,OTHER" })).toBe(false);
    release(); await new Promise((r) => setTimeout(r, 0)); release();
    await run;
    expect(h.state()).toMatchObject({ bgImage: SCENE, generating: false });
    expect(variantOf(h.state(), "r9x16").bgProductArea).toEqual(areaOf.r9x16);
  });
});

describe("R4-D Codex F1 換商品後不付費畫舊商品", () => {
  it("after 換圖 the picked cell offers no other sizes and the button spends nothing", async () => {
    const h = harness(design);
    await h.flow.pick(0, cell);
    expect(otherSizesOf(h.state(), cell)).toEqual(["r9x16", "r16x9"]);
    const swapped: State = { ...h.state(), productImage: "data:image/png;base64,NEWPRODUCT" };
    expect(otherSizesOf(swapped, cell)).toEqual([]);
    const h2 = harness(swapped);
    await h2.flow.drawOthers(cell, src, "extend");
    expect(h2.generate).not.toHaveBeenCalled();
  });
});

describe("R4-D Codex F2 付費中取消的尺寸不寫入", () => {
  it("a size dropped while the other sizes draw gets no picture and is named as billed, not applied", async () => {
    const h = harness(design);
    await h.flow.pick(0, cell);
    const waiting: (() => void)[] = [];
    h.generate.mockImplementation(() => new Promise<string>((r) => { waiting.push(() => r(SCENE)); }));
    const release = () => waiting.splice(0).forEach((f) => f());
    const run = h.flow.drawOthers(cell, src, "extend");
    await new Promise((r) => setTimeout(r, 0));
    // StepSize disables the size buttons while generating; the flow must still hold if the picked sizes change
    const dropped = toggleSizePick(h.state(), "r9x16");
    Object.assign(h.state(), dropped);
    release(); await new Promise((r) => setTimeout(r, 0)); release();
    await run;
    expect(h.state().multiSizes).toEqual(["r16x9"]);
    expect(h.state().sizeOverrides.r9x16?.bgImage).toBeUndefined();
    expect(h.view().sizeJobs.r9x16).toMatch(/^這個尺寸已取消，這張沒有套用（已計費/);
    expect(variantOf(h.state(), "r16x9").bgProductArea).toEqual(areaOf.r16x9);
  });
});

describe("R4-D Codex 複審 付費進行中不能再付費", () => {
  it("while the paid pictures are still being contrast-checked, a second paid click and a new candidate draw are refused", async () => {
    let st: State = design, view: FlowView = EMPTY_VIEW, checking: (() => void) | null = null, checks = 0;
    const generate = vi.fn(async () => SCENE);
    const flow = sceneFlow({
      current: () => st, apply: (fn) => { st = fn(st); }, view: (fn) => { view = fn(view); }, generate, areas, pictures: fakePictures().pics,
      check: () => { checks++; return checks === 1 ? Promise.resolve({ patch: {}, unmet: [] } as never)
        : new Promise((r) => { checking = () => r({ patch: {}, unmet: [] } as never); }); },
    });
    await flow.pick(0, cell);
    const run = flow.drawOthers(cell, src, "extend");
    for (let i = 0; i < 20 && !checking; i++) await new Promise((r) => setTimeout(r, 0));
    expect(checking).not.toBeNull();               // pictures drawn, contrast check pending
    expect(generate).toHaveBeenCalledTimes(2);
    expect(st.generating).toBe(true);
    expect(await flow.drawOthers(cell, src, "extend")).toBe(false);
    expect(await flow.draw(st, 2, src)).toBe(false);
    expect(generate).toHaveBeenCalledTimes(2);     // nothing paid twice
    checking!(); expect(await run).toBe(true);
    expect(st.generating).toBe(false);
    expect(variantOf(st, "r9x16").bgProductArea).toEqual(areaOf.r9x16);
    expect(view.sizeJobs).toEqual({});
  });
});

describe("R4-D Codex 第三、四輪 AI 一鍵設計與付費場景互斥", () => {
  const rig = () => {
    let st: State = design, view: FlowView = EMPTY_VIEW, checking: (() => void) | null = null, checks = 0;
    const generate = vi.fn(async () => SCENE);
    const flow = sceneFlow({
      current: () => st, apply: (fn) => { st = fn(st); }, view: (fn) => { view = fn(view); }, generate, areas, pictures: fakePictures().pics,
      check: () => { checks++; return checks === 1 ? Promise.resolve({ patch: {}, unmet: [] } as never)
        : new Promise((r) => { checking = () => r({ patch: {}, unmet: [] } as never); }); },
    });
    return { flow, generate, st: () => st, view: () => view, release: () => checking?.(), checking: () => checking };
  };
  it("AI 一鍵設計 pressed while paid other sizes are being checked is refused; the paid sizes still land", async () => {
    const h = rig();
    await h.flow.pick(0, cell);
    const run = h.flow.drawOthers(cell, src, "extend");
    for (let i = 0; i < 20 && !h.checking(); i++) await new Promise((r) => setTimeout(r, 0));
    const job = vi.fn(async () => {});
    expect(await h.flow.hold(job)).toBe(false);
    expect(job).not.toHaveBeenCalled();             // the design call is never sent
    h.release(); expect(await run).toBe(true);
    expect(variantOf(h.st(), "r9x16").bgProductArea).toEqual(areaOf.r9x16);
    expect(h.view().picked).toBe(0);
  });
  it("while AI 一鍵設計's design call runs, 合成進場景 is refused; the design's own scenes are drawn", async () => {
    const h = rig();
    let answer: (() => void) | null = null;
    const design1 = h.flow.hold(async (drawHere) => {
      await new Promise<void>((r) => { answer = r; });   // the paid design call
      await drawHere(h.st(), 2, src);
    });
    await new Promise((r) => setTimeout(r, 0));
    expect(h.st().generating).toBe(true);
    expect(await h.flow.draw(h.st(), 3, src)).toBe(false);
    answer!(); expect(await design1).toBe(true);
    expect(h.generate).toHaveBeenCalledTimes(2);
    expect(h.view().cells.map((c) => c.state)).toEqual(["ok", "ok"]);
    expect(h.st().generating).toBe(false);
    const ai = readFileSync(join(__dirname, "steps/StepAi.tsx"), "utf8");
    expect(ai).toContain("await flow.hold(async (drawHere) => {");
    expect(ai).toContain("await drawHere(applied, scenesWanted, {");
    expect(ai).not.toMatch(/flow\.(draw|reset)\(/);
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

// ── R4-E (named tests): one 16:9 master, every size = that master + its own placement ──
const all: State = { ...design, multiSizes: ["r9x16", "r1x1", "r4x3", "r16x9", "r3x1"] };
const master: OkCell = { state: "ok", image: SCENE, product: PRODUCT, area: { x0: 0.6, y0: 0.2, x1: 0.95, y1: 0.9 } };
/** Where the renderer draws picture-share `a` on a `size` canvas, NOT clipped (banner-layers.ts 背景). */
const drawn = (a: { x0: number; y0: number; x1: number; y1: number }, pic: { w: number; h: number }, v: State, size: { w: number; h: number }) => {
  const sc = Math.max(size.w / pic.w, size.h / pic.h) * v.bgImgScale, sw = pic.w * sc, sh = pic.h * sc;
  const left = (size.w - sw) / 2 + v.bgImgX * size.w, top = (size.h - sh) / 2 + v.bgImgY * size.h;
  return { x: left + a.x0 * sw, y: top + a.y0 * sh, w: (a.x1 - a.x0) * sw, h: (a.y1 - a.y0) * sh };
};

describe("R4-E 套用到所有尺寸＝量＋擴圖＋各尺寸位置", () => {
  it("the price names the most it spends; one measure, the master and 9:16's column outpainted, no picture redrawn", async () => {
    expect(applyAllNtd(["r4x5", "r16x9"])).toBeCloseTo(LOCATE_NTD + EXPAND_NTD);
    expect(applyAllNtd(["r4x5", "r9x16"])).toBeCloseTo(LOCATE_NTD + 2 * EXPAND_NTD);
    expect(applyAllLabel(["r4x5", "r9x16"])).toMatch(/^套用到所有 2 個尺寸（最多 NT\$/);
    const h = harness(all);
    await h.flow.pick(0, master);
    expect(applySizesOf(h.state(), master, h.view().applied)).toEqual(["r9x16", "r4x5", "r1x1", "r4x3", "r16x9", "r3x1"]);
    expect(await h.flow.applyAll(master)).toBe(true);
    expect(h.pics.locate).toHaveBeenCalledTimes(1);
    expect(h.pics.expand).toHaveBeenCalledTimes(2);
    expect(h.generate).not.toHaveBeenCalled();
    expect(h.view().applied?.mains).toEqual([h.state().bgImage, variantOf(h.state(), "r9x16").bgImage]);
    expect(applySizesOf(h.state(), master, h.view().applied)).toEqual([]); // applied: the button is gone, not paid twice
  });

  it("每個尺寸的商品框完整在畫面內 -- through its own placement, still a drag of the one master", async () => {
    const h = harness(all);
    await h.flow.pick(0, master);
    await h.flow.applyAll(master);
    const st = h.state(), mainPic = st.bgImage!, pic = h.sizes.get(mainPic)!;
    expect(h.view().left).toEqual([]);
    for (const k of ["r4x5", "r1x1", "r4x3", "r16x9", "r3x1"] as PresetKey[]) {
      const v = variantOf(st, k), size = PRESETS[k];
      expect(v.bgImage).toBe(mainPic); // the master itself, no cropped copy
      expect(v.bgImageHasProduct).toBe(true);
      const b = drawn(v.bgProductArea!, pic, v, size);
      expect(b.x).toBeGreaterThanOrEqual(0); expect(b.y).toBeGreaterThanOrEqual(0);
      expect(b.x + b.w).toBeLessThanOrEqual(size.w + 0.5); expect(b.y + b.h).toBeLessThanOrEqual(size.h + 0.5);
      expect(areaOnCanvas(v.bgProductArea!, pic, v, size.w, size.h)!.h).toBeCloseTo(b.h, 3);
    }
    const story = variantOf(st, "r9x16");
    expect(story.bgImage).not.toBe(mainPic); // its own outpainted column, centred
    expect(story).toMatchObject({ bgImgScale: 1, bgImgX: 0, bgImgY: 0, bgImageHasProduct: true });
    expect(story.bgProductArea!.y0).toBeGreaterThanOrEqual(0.33 - 0.005);
    expect(story.bgProductArea!.y1).toBeLessThanOrEqual(0.63 + 0.005);
  });
});

describe("R4-E 量不到商品／擴圖失敗＝不扣第二次、說明已計費", () => {
  it("no box: nothing else is paid, nothing applied, the note says the measure was billed", async () => {
    const h = harness(all);
    await h.flow.pick(0, master);
    const before = h.state();
    h.pics.locate.mockRejectedValueOnce(new Error("product_not_found"));
    expect(await h.flow.applyAll(master)).toBe(true);
    expect(h.pics.expand).not.toHaveBeenCalled();
    expect(h.generate).not.toHaveBeenCalled();
    expect(h.state().bgImage).toBe(before.bgImage);
    expect(h.state().sizeOverrides).toEqual(before.sizeOverrides);
    expect(h.view().note).toMatch(/^量不到商品（product_not_found），沒有套用；最多已計費量商品/);
    expect(h.state().generating).toBe(false);
  });
  it("the master's outpaint fails: no second outpaint, nothing applied, both charges named", async () => {
    const h = harness(all);
    await h.flow.pick(0, master);
    const before = h.state();
    h.pics.expand.mockRejectedValueOnce(new Error("genfill_failed"));
    await h.flow.applyAll(master);
    expect(h.pics.expand).toHaveBeenCalledTimes(1);
    expect(h.state().sizeOverrides).toEqual(before.sizeOverrides);
    expect(h.view().note).toMatch(/^底圖擴圖失敗（genfill_failed），沒有套用；最多已計費量商品.*＋擴圖/);
  });
});

describe("R4-E 付費中拒絕第二筆", () => {
  it("while 套用到所有尺寸 is measuring, a second apply, a pick, a candidate draw, other sizes and AI 一鍵設計 are refused", async () => {
    const h = harness(all);
    await h.flow.pick(0, master);
    let answer: (() => void) | null = null;
    h.pics.locate.mockImplementationOnce(() => new Promise((r) => { answer = () => r(BIG); }));
    const run = h.flow.applyAll(master);
    await new Promise((r) => setTimeout(r, 0));
    expect(h.state().generating).toBe(true);
    expect(await h.flow.applyAll(master)).toBe(false);
    expect(await h.flow.pick(1, { ...master, image: "data:image/png;base64,OTHER" })).toBe(false);
    expect(await h.flow.draw(h.state(), 2, src)).toBe(false);
    expect(await h.flow.drawOthers(master, src, "extend")).toBe(false);
    const job = vi.fn(async () => {});
    expect(await h.flow.hold(job)).toBe(false);
    expect(job).not.toHaveBeenCalled();
    answer!(); expect(await run).toBe(true);
    expect(h.pics.locate).toHaveBeenCalledTimes(1);
    expect(h.generate).not.toHaveBeenCalled();
    expect(h.state().generating).toBe(false);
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

describe("R4-E Codex F1/F2 裁不進的尺寸（含主尺寸）可補畫，檢查失敗按鈕不消失", () => {
  const WIDE = { x0: 0.3, y0: 0.4, x1: 0.95, y1: 0.6 }; // too wide for a square crop of the frame
  const square: State = { ...design, preset: "r1x1", multiSizes: ["r16x9"] };
  it("the main size no crop holds is offered and drawn on its own; a failed contrast check keeps it offered", async () => {
    let st: State = square, view: FlowView = EMPTY_VIEW, checks = 0, failNext = false;
    const { pics } = fakePictures();
    pics.locate.mockResolvedValue(WIDE);
    const generate = vi.fn(async () => "data:image/png;base64,DRAWN11");
    const flow = sceneFlow({
      current: () => st, apply: (fn) => { st = fn(st); }, view: (fn) => { view = fn(view); }, generate, areas, pictures: pics,
      check: async () => { checks++; if (failNext) throw new Error("contrast"); return { patch: {}, unmet: [] } as never; },
    });
    await flow.pick(0, master);
    await flow.applyAll(master);
    expect(view.left).toContain("r1x1");
    const left = leftSizesOf(st, master, view.applied, view.left);
    expect(left).toContain("r1x1");
    failNext = true;
    expect(await flow.drawOthers(master, src, "extend", left)).toBe(true);
    expect(view.left).toContain("r1x1"); // paid picture not applied: its button stays
    failNext = false;
    expect(await flow.drawOthers(master, src, "extend", leftSizesOf(st, master, view.applied, view.left))).toBe(true);
    expect(st.bgImage).toBe("data:image/png;base64,DRAWN11");
    expect(view.left).not.toContain("r1x1");
    expect(checks).toBeGreaterThan(2);
  });
});

describe("R4-E Codex 第二輪 同批補畫部分成功", () => {
  it("main 1:1 drawn, 9:16 failed: 9:16 is still offered and still shows the master, not the 1:1 picture", async () => {
    let st: State = { ...design, preset: "r1x1", multiSizes: ["r9x16"] }, view: FlowView = EMPTY_VIEW;
    const { pics } = fakePictures();
    pics.locate.mockResolvedValue({ x0: 0.3, y0: 0.4, x1: 0.95, y1: 0.6 });
    const generate = vi.fn(async (o: { aspect: string }) => { if (o.aspect === "9:16") throw new Error("busy"); return "data:image/png;base64,DRAWN11"; });
    const flow = sceneFlow({
      current: () => st, apply: (fn) => { st = fn(st); }, view: (fn) => { view = fn(view); }, generate, areas, pictures: pics,
      check: async () => ({ patch: {}, unmet: [] } as never),
    });
    await flow.pick(0, master);
    await flow.applyAll(master);
    const masterPic = st.bgImage;
    expect(view.left).toEqual(expect.arrayContaining(["r1x1", "r9x16"]));
    await flow.drawOthers(master, src, "extend", leftSizesOf(st, master, view.applied, view.left));
    expect(st.bgImage).toBe("data:image/png;base64,DRAWN11");
    expect(variantOf(st, "r9x16").bgImage).toBe(masterPic);
    expect(leftSizesOf(st, master, view.applied, view.left)).toEqual(["r9x16"]);
  });
});

describe("R4-E Codex 第三輪 套用後加尺寸／預覽失敗", () => {
  it("a size picked after the run offers the button again; a failed preview of another candidate keeps the run", async () => {
    let st: State = { ...design, multiSizes: ["r16x9"] }, view: FlowView = EMPTY_VIEW, fail = false;
    const flow = sceneFlow({
      current: () => st, apply: (fn) => { st = fn(st); }, view: (fn) => { view = fn(view); }, generate: vi.fn(async () => SCENE), areas,
      pictures: fakePictures().pics, check: async () => { if (fail) throw new Error("contrast"); return { patch: {}, unmet: [] } as never; },
    });
    await flow.pick(0, master);
    await flow.applyAll(master);
    expect(applySizesOf(st, master, view.applied)).toEqual([]);
    st = { ...st, multiSizes: ["r9x16", "r16x9"] };
    expect(applySizesOf(st, master, view.applied)).toEqual(["r9x16", "r4x5", "r16x9"]);
    const run = view.applied;
    fail = true;
    expect(await flow.pick(1, { ...master, image: "data:image/png;base64,OTHER" })).toBe(false);
    expect(view.applied).toEqual(run);
    expect(view.picked).toBe(0);
  });
});

describe("R4-E Codex 第九輪 同一張圖再套用＝不重買、不丟已付費的圖", () => {
  it("after a size was drawn on its own (paid), adding a size and applying again keeps that picture and re-buys nothing", async () => {
    let st: State = { ...design, preset: "r1x1", multiSizes: ["r16x9"] }, view: FlowView = EMPTY_VIEW;
    const { pics } = fakePictures();
    pics.locate.mockResolvedValue({ x0: 0.3, y0: 0.4, x1: 0.95, y1: 0.6 }); // too wide for the square crop: 1:1 is left
    const generate = vi.fn(async () => "data:image/png;base64,DRAWN11");
    const flow = sceneFlow({
      current: () => st, apply: (fn) => { st = fn(st); }, view: (fn) => { view = fn(view); }, generate, areas, pictures: pics,
      check: async () => ({ patch: {}, unmet: [] } as never),
    });
    await flow.pick(0, master);
    await flow.applyAll(master);
    expect(view.left).toContain("r1x1");
    await flow.drawOthers(master, src, "extend", leftSizesOf(st, master, view.applied, view.left));
    expect(st.bgImage).toBe("data:image/png;base64,DRAWN11");
    const locates = pics.locate.mock.calls.length, expands = pics.expand.mock.calls.length, draws = generate.mock.calls.length;
    st = { ...st, multiSizes: ["r16x9", "r4x3"] };                                 // a size picked after the run
    expect(applySizesOf(st, master, view.applied)).toContain("r4x3");
    expect(applyAllNtd(["r1x1", "r4x3", "r16x9"], flow.paidOf(master.image))).toBe(0); // the button says free
    expect(await flow.applyAll(master)).toBe(true);
    expect(pics.locate.mock.calls.length).toBe(locates);                           // not measured again
    expect(pics.expand.mock.calls.length).toBe(expands);                           // master not outpainted again
    expect(generate.mock.calls.length).toBe(draws);                                // 1:1 not drawn again
    expect(st.bgImage).toBe("data:image/png;base64,DRAWN11");                      // the paid picture stays
    expect(leftSizesOf(st, master, view.applied, view.left)).not.toContain("r1x1"); // and is not offered again
    expect(variantOf(st, "r4x3").bgImage).not.toBe("data:image/png;base64,DRAWN11");
  });
});

describe("R4-E critic M1/m1 已付費的成果跟著那張圖，不跟著這次按鈕", () => {
  it("re-picking the applied picture, another candidate and back, or a failed check never drops or re-buys what was paid", async () => {
    let st: State = { ...design, preset: "r1x1", multiSizes: ["r16x9"] }, view: FlowView = EMPTY_VIEW, fail = false;
    const { pics } = fakePictures();
    pics.locate.mockResolvedValue({ x0: 0.3, y0: 0.4, x1: 0.95, y1: 0.6 }); // 1:1 is left: drawn on its own (paid)
    const generate = vi.fn(async () => "data:image/png;base64,DRAWN11");
    const flow = sceneFlow({
      current: () => st, apply: (fn) => { st = fn(st); }, view: (fn) => { view = fn(view); }, generate, areas, pictures: pics,
      check: async () => { if (fail) throw new Error("contrast"); return { patch: {}, unmet: [] } as never; },
    });
    await flow.pick(0, master);
    fail = true;
    await flow.applyAll(master);                                  // paid, then the check fails: nothing applied
    fail = false;
    const paidOnce = { locate: pics.locate.mock.calls.length, expand: pics.expand.mock.calls.length };
    expect(flow.paidOf(master.image)?.frame).toBeTruthy();         // kept although the check failed
    await flow.applyAll(master);
    expect(pics.locate.mock.calls.length).toBe(paidOnce.locate);    // not measured again
    expect(pics.expand.mock.calls.length).toBe(paidOnce.expand);    // not outpainted again
    await flow.drawOthers(master, src, "extend", leftSizesOf(st, master, view.applied, view.left));
    const draws = generate.mock.calls.length;
    expect(await flow.pick(0, master)).toBe(true);                // the applied picture again: no-op
    expect(st.bgImage).toBe("data:image/png;base64,DRAWN11");
    await flow.pick(1, { ...master, image: "data:image/png;base64,OTHER" });
    await flow.pick(0, master);                                   // back to it: a free preview
    expect(applyAllNtd(["r1x1", "r16x9"], flow.paidOf(master.image))).toBe(0);
    await flow.applyAll(master);
    expect(pics.locate.mock.calls.length).toBe(paidOnce.locate);
    expect(pics.expand.mock.calls.length).toBe(paidOnce.expand);
    expect(generate.mock.calls.length).toBe(draws);                // 1:1 not drawn again
    expect(st.bgImage).toBe("data:image/png;base64,DRAWN11");     // its paid picture back
  });
});

describe("R4-E worker RISK 缺擴圖權限＝按鈕先停用，不先扣量商品", () => {
  it("the apply button is gated on studio.image and, when it may outpaint, studio.fill (before anything is billed)", () => {
    const ui = readFileSync(join(__dirname, "steps/SceneFlow.tsx"), "utf8");
    expect(ui).toContain('const blockedBy = !canUse("studio.image") ? "studio.image" : fills && !canUse("studio.fill") ? "studio.fill" : null;');
    expect(ui).toMatch(/disabled=\{flow\.busy \|\| s\.generating \|\| !!blockedBy\}/);
  });
});

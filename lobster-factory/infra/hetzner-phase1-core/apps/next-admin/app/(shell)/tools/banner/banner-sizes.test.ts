// Card C11 (named tests): the 尺寸 buttons are a multi-select -- press adds / drops, dropping the size being edited moves
// editing to the first size left, and with one size picked nothing differs from the single-size tool.
import { describe, expect, it } from "vitest";
import { INIT, editingSizeOf, selectedSizes, toggleSizePick, type State } from "./banner-state";

const base: State = { ...INIT, preset: "r191x1", headlineSize: 64 };

describe("尺寸 multi-select", () => {
  it("press adds a size, press again drops it; the last one stays", () => {
    const two = toggleSizePick(base, "r9x16");
    expect(selectedSizes(two)).toEqual(["r9x16", "r191x1"]);
    expect(two.preset).toBe("r191x1");
    expect(editingSizeOf(two)).toBe("r191x1");
    const back = toggleSizePick(two, "r9x16");
    expect(selectedSizes(back)).toEqual(["r191x1"]);
    expect(toggleSizePick(back, "r191x1")).toBe(back);
  });

  it("dropping the size being edited edits the first size left", () => {
    let st = toggleSizePick(toggleSizePick(base, "r9x16"), "r1x1");            // picked: 9:16, 1:1, 1.91:1 (main)
    st = toggleSizePick(toggleSizePick(st, "r1x1"), "r1x1");                    // drop + re-add keeps the main
    // edit 9:16, then drop it -> editing moves to 1:1 (first left); the main size stays 1.91:1
    const editing916: State = { ...st, preset: "r9x16", editingSize: { key: "r9x16", main: { preset: "r191x1", headlineSize: 64 } } };
    const after = toggleSizePick(editing916, "r9x16");
    expect(selectedSizes(after)).toEqual(["r1x1", "r191x1"]);
    expect(editingSizeOf(after)).toBe("r1x1");
    // drop the main size while editing it -> the first size left becomes the main one and is edited
    const mainDropped = toggleSizePick(st, "r191x1");
    expect(selectedSizes(mainDropped)).toEqual(["r9x16", "r1x1"]);
    expect(mainDropped.preset).toBe("r9x16");
    expect(editingSizeOf(mainDropped)).toBe("r9x16");
  });

  it("one size picked = the single-size tool: nothing added to the design", () => {
    expect(selectedSizes(base)).toEqual(["r191x1"]);
    expect(editingSizeOf(base)).toBe("r191x1");
    expect(toggleSizePick(base, "r191x1")).toBe(base);
    // old data that listed the main size in multiSizes still loads as the same pick
    expect(selectedSizes({ ...base, multiSizes: ["r191x1"] })).toEqual(["r191x1"]);
  });
});

// Codex round 2 (C13): the guidance line covers only a design nobody touched; a background colour alone shows the preview.
describe("empty-preview guidance", () => {
  it("only the untouched design counts as empty", async () => {
    const { isUntouched } = await import("./banner-state");
    expect(isUntouched(INIT)).toBe(true);
    expect(isUntouched({ ...INIT, copyBrief: "咖啡", multiSizes: ["r9x16"] })).toBe(true);   // the topic and sizes are not the picture
    expect(isUntouched({ ...INIT, bgColor: "#123456" })).toBe(false);
    expect(isUntouched({ ...INIT, bgMode: "gradient" })).toBe(false);
    expect(isUntouched({ ...INIT, gradFrom: "#000000" })).toBe(false);
  });
});

// R2-B1 (PLAN-R2 §4): 清除設計 = the blank design, keeping the picked sizes; a size being tweaked comes back as its main size.
describe("清除設計", () => {
  it("keeps the picked sizes, clears everything else", async () => {
    const { clearDesign, designSig } = await import("./banner-state");
    const st: State = {
      ...toggleSizePick(base, "r9x16"), headline: "夏日", copyBrief: "咖啡", bgColor: "#123456",
      sizeOverrides: { r9x16: { textPos: 0 } },
    };
    const tweaking: State = { ...st, preset: "r9x16", editingSize: { key: "r9x16", main: { preset: "r191x1", headlineSize: 64 } } };
    for (const s of [st, tweaking]) {
      const c = clearDesign(s);
      expect(selectedSizes(c)).toEqual(["r9x16", "r191x1"]);
      expect(c.preset).toBe("r191x1");
      expect(designSig({ ...c, preset: INIT.preset, multiSizes: [] })).toBe(designSig(INIT));
    }
  });
});

// Codex review of R2-B1: clearing within the 500 ms typing debounce lost the step before it; a copy list alone could not
// be cleared (designSig leaves copyVariants out).
describe("清除設計 and undo", () => {
  it("title typed then cleared at once -> undo returns the title", async () => {
    const { clearDesign, pushHistory } = await import("./banner-state");
    const typed: State = { ...INIT, headline: "夏日咖啡" };          // typed, the 500 ms timer not fired yet
    let h = { hist: [INIT], idx: 0 };
    h = pushHistory(h.hist, h.idx, typed, true);                   // commitHistoryNow: the current state first
    h = pushHistory(h.hist, h.idx, clearDesign(typed), true);      // then the cleared design as its own step
    expect(h.hist[h.idx].headline).toBe("");
    expect(h.hist[h.idx - 1].headline).toBe("夏日咖啡");
  });

  it("a copy list alone can be cleared, and undo brings it back", async () => {
    const { canClear, clearDesign, pushHistory } = await import("./banner-state");
    const listed: State = { ...INIT, copyVariants: [{ headline: "甲", subtext: "乙" }] };
    expect(canClear(INIT)).toBe(false);
    expect(canClear(listed)).toBe(true);
    // the list never got its own step: by design it equals the blank step before it
    let h = { hist: [INIT], idx: 0 };
    h = pushHistory(h.hist, h.idx, listed);
    expect(h.idx).toBe(0);
    h = pushHistory(h.hist, h.idx, listed, true);                  // commitHistoryNow
    h = pushHistory(h.hist, h.idx, clearDesign(listed), true);
    expect(h.hist[h.idx - 1].copyVariants).toHaveLength(1);
  });
});

// ── R4-I (named tests): a direct element edit on the size shown changes only that size ──
import { ELEM_KEYS } from "./banner-layers";
import { BG_PLACE_RESET, SIZE_KEYS, TEMPLATES, applyLayout, editShown, enterSize, leaveSize, templatePatch, variantOf, type PresetKey } from "./banner-state";

const PICKED: PresetKey[] = ["r4x5", "r16x9hero", "r3x1"];
const multi: State = {
  ...INIT, preset: "r4x5", multiSizes: ["r16x9hero", "r3x1"], headline: "夏日", subtext: "副標", ctaText: "買", badgeText: "限時",
  showPrice: true, priceNow: "99", trustType: "stars", productImage: "data:image/png;base64,P", logoImage: "data:image/png;base64,L",
  bgMode: "upload", bgImage: "data:image/png;base64,BG", positions: { headline: { x: 0.4, y: 0.3 } }, bgImgX: 0.1,
  // an old saved design: r3x1 holds a partial override (a drag of its own + legacy hand type px without typeAuto)
  sizeOverrides: { r3x1: { positions: { cta: { x: 0.8, y: 0.8 } }, headlineSize: 50 } },
};
const shown = (st: State, k: PresetKey) => Object.fromEntries(SIZE_KEYS.map((f) => [f, variantOf(st, k)[f]]));
const shownAll = (st: State) => Object.fromEntries(PICKED.map((k) => [k, shown(st, k)]));
const others = (st: State, k: PresetKey) => { const a = shownAll(st); delete a[k]; return a; };

describe("R4-I 拖曳一個尺寸的元素，其他尺寸不動", () => {
  for (const key of ELEM_KEYS) {
    it(`drag ${key} on the main size (no 單獨微調 first): only the main size moves`, () => {
      const before = others(multi, "r4x5");
      const next = editShown(multi, { positions: { ...multi.positions, [key]: { x: 0.71, y: 0.62 } } });
      expect(next.positions[key]).toEqual({ x: 0.71, y: 0.62 });
      expect(others(next, "r4x5")).toEqual(before);
    });
    for (const k of ["r16x9hero", "r3x1"] as const) {
      it(`drag ${key} inside the ${k} tweak: only ${k} moves`, () => {
        const before = others(multi, k);
        const inK = enterSize(multi, k);
        const back = leaveSize(editShown(inK, { positions: { ...inK.positions, [key]: { x: 0.33, y: 0.44 } } }));
        expect(variantOf(back, k).positions[key]).toEqual({ x: 0.33, y: 0.44 });
        expect(others(back, k)).toEqual(before);
      });
    }
  }
});

describe("R4-I 每條元素編輯路徑在主尺寸只改主尺寸", () => {
  const paths: [string, Partial<State>][] = [
    ["回到自動排版", { positions: {} }], ["product position", { productPos: "left" }], ["text position", { textPos: 1 }], ["text position slider", { textPos: 0.3 }],
    ["alignment", { textAlignH: "right" }], ["badge position", { badgePos: "tl" }], ["logo position", { logoPos: "tr" }],
    ["type px", { typeAuto: false, headlineSize: 90 }], ["tracking", { letterSpacing: 6 }], ["body tracking", { bodyLetterSpacing: 3 }],
    ["product scale", { productScale: 0.6 }], ["badge scale", { badgeScale: 1.6 }], ["logo size", { logoAuto: false, logoScale: 0.3 }],
    ["background zoom", { bgImgScale: 1.5 }], ["background drag", { bgImgX: -0.3, bgImgY: 0.2 }], ["background reset", { ...BG_PLACE_RESET }],
  ];
  for (const [name, patch] of paths) {
    it(`${name}: every other picked size renders as before; in a size tweak only that size changes`, () => {
      const before = others(multi, "r4x5");
      const next = editShown(multi, patch);
      expect(others(next, "r4x5")).toEqual(before);
      const k = "r16x9hero", keep = others(multi, k);
      expect(others(leaveSize(editShown(enterSize(multi, k), patch)), k)).toEqual(keep);
    });
  }
});

describe("R4-I 全設計動作仍套到每個尺寸", () => {
  it("a template, words and a colour reach every size", () => {
    const t = TEMPLATES.find((x) => x.key === "sale-blast")!;
    const tpl = applyLayout(multi, templatePatch(t, multi.preset));
    for (const k of PICKED) expect(variantOf(tpl, k)).toMatchObject({ badgePos: "tr", textColor: "#ffffff", ctaText: "立即選購" });
    // Codex R4-I F1: a template after a main-size edit (which pinned the other sizes) still reaches them
    const urgency = TEMPLATES.find((x) => x.key === "urgency")!;
    const after = applyLayout(editShown(multi, { badgePos: "tl", productScale: 0.6 }), templatePatch(urgency, multi.preset));
    for (const k of PICKED) expect(variantOf(after, k).badgePos).toBe(urgency.patch.badgePos);
    // Codex R4-I round 2 F1: a size whose group layout sets the field keeps its own value (the template cannot reach it)
    const lux = TEMPLATES.find((x) => x.key === "luxury-min")!;
    const own = { ...multi, sizeOverrides: { ...multi.sizeOverrides, r16x9hero: { textAlignH: "center" as const } } };
    expect(variantOf(applyLayout(own, templatePatch(lux, own.preset)), "r16x9hero").textAlignH).toBe("center");
    // round 2 F2: a template picked inside a size tweak reaches every size
    const inTweak = applyLayout(enterSize(editShown(multi, { badgePos: "tl" }), "r3x1"), templatePatch(urgency, multi.preset));
    for (const k of PICKED) expect(variantOf(inTweak, k).badgePos).toBe(urgency.patch.badgePos);
    const words = { ...multi, headline: "冬日", textColor: "#123456" };
    for (const k of PICKED) expect(variantOf(words, k)).toMatchObject({ headline: "冬日", textColor: "#123456" });
  });
});

describe("R4-I 舊存檔載入不變", () => {
  it("an old saved design with partial size overrides renders as stored, and keeps its legacy hand type after a main edit", () => {
    const loaded: State = { ...INIT, ...JSON.parse(JSON.stringify(multi)) }; // a stored state (fields it predates take INIT)
    expect(shownAll(loaded)).toEqual(shownAll(multi));
    expect(variantOf(loaded, "r3x1")).toMatchObject({ typeAuto: false, headlineSize: 50, positions: { cta: { x: 0.8, y: 0.8 } } });
    const dragged = editShown(loaded, { positions: { headline: { x: 0.9, y: 0.9 } } });
    expect(shown(dragged, "r3x1")).toEqual(shown(loaded, "r3x1"));
  });
});

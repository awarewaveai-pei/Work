// R4-E (named tests): the 16:9 master frame puts the measured product at x 75% / y 57% / 45% tall; every size's crop
// holds the whole product, stays on the picture, and puts the product where the operator's numbers say. R4-H: the frame
// never reaches outside the picture (nothing is outpainted); phone sizes are the tallest crop of their ratio.
import { describe, expect, it } from "vitest";
import { PRESETS, type PresetKey } from "./banner-state";
import { MASTER_TARGET, WIDE_PRODUCT_X, frameMaster, masterCrop, masterCrops, phoneCrop, placementOf } from "./master-crop";
import { areaOnCanvas } from "./banner-layout";

// the R4-E run-2 master: 5097 x 2867, product at 75% / 56.9% / 45.1%
const W = 5097, H = 2867;
const p = { x: 0.75 * W - 131, y: 0.569 * H - 0.451 * H / 2, w: 262, h: 0.451 * H };
const ALL = Object.keys(PRESETS) as PresetKey[];

describe("R4-E 底圖框到 75% / 57% / MASTER_TARGET.h", () => {
  it("frameMaster puts a product that fits at the target; a too-big one gets the biggest 16:9 frame ON the picture", () => {
    const small = { x: 1950, y: 700, w: 120, h: 400 }, frame = frameMaster(2752, 1536, small)!;
    expect(small.h / frame.h).toBeCloseTo(MASTER_TARGET.h, 5);
    expect((small.x + small.w / 2 - frame.x) / frame.w).toBeCloseTo(MASTER_TARGET.cx, 5);
    expect((small.y + small.h / 2 - frame.y) / frame.h).toBeCloseTo(MASTER_TARGET.cy, 5);
    const big = frameMaster(2752, 1536, { x: 1800, y: 225, w: 360, h: 1280 })!; // run 2: the AI drew it 84% tall
    expect(big.w / big.h).toBeCloseTo(16 / 9, 5);
    expect(big.h).toBeCloseTo(1536, 5);
    expect(big.x).toBeGreaterThanOrEqual(0); expect(big.x + big.w).toBeLessThanOrEqual(2752);
  });
});

describe("R4-E 每個尺寸的裁切", () => {
  it("every size holds the whole product and stays on the picture (no 1 px overrun)", () => {
    for (const c of masterCrops(ALL, W, H, p)) {
      expect(c.ok).toBe(true);
      if (!c.ok) continue;
      expect(c.crop.x).toBeGreaterThanOrEqual(0);
      expect(c.crop.y).toBeGreaterThanOrEqual(0);
      expect(c.crop.x + c.crop.w).toBeLessThanOrEqual(W);
      expect(c.crop.y + c.crop.h).toBeLessThanOrEqual(H);
      expect(c.crop.x).toBeLessThanOrEqual(p.x);
      expect(c.crop.x + c.crop.w).toBeGreaterThanOrEqual(p.x + p.w);
      expect(c.crop.y).toBeLessThanOrEqual(p.y);
      expect(c.crop.y + c.crop.h).toBeGreaterThanOrEqual(p.y + p.h);
      expect(c.crop.w / c.crop.h).toBeCloseTo(PRESETS[c.key].w / PRESETS[c.key].h, 2);
    }
  });
  it("wide sizes put the product centre at the operator's share (16:9 75%, 3:2 73%, 4:3 70%); tall ones centre it", () => {
    for (const [k, want] of Object.entries(WIDE_PRODUCT_X) as [PresetKey, number][]) {
      const c = masterCrop(k, W, H, p);
      if (!c.ok) throw new Error(k);
      expect((p.x + p.w / 2 - c.crop.x) / c.crop.w).toBeCloseTo(want, 2);
    }
    const t = masterCrop("r9x16", W, H, p);
    if (!t.ok) throw new Error("r9x16");
    expect((p.x + p.w / 2 - t.crop.x) / t.crop.w).toBeCloseTo(0.5, 2);
  });
  it("a product taller than a size's crop is refused for that size (drawn on its own), not cut", () => {
    expect(masterCrop("r3x1", 2752, 1536, { x: 1800, y: 225, w: 360, h: 1050 })).toMatchObject({ ok: false, reason: "product_too_tall" });
  });
});

describe("R4-E critic m2/m3/m4 -- 不是真的框就不裁；差幾 px 不付費擴圖", () => {
  it("zero / NaN / partly-off-picture boxes and an unloaded picture are refused, never cropped", () => {
    expect(frameMaster(2752, 1536, { x: 0, y: 0, w: 0, h: 0 })).toBeNull();
    expect(frameMaster(2752, 1536, { x: NaN, y: 0, w: 10, h: NaN })).toBeNull();
    expect(masterCrop("r1x1", 5097, 2867, { x: NaN, y: 100, w: 100, h: 100 })).toMatchObject({ ok: false, reason: "bad_box" });
    expect(masterCrop("r1x1", 0, 0, { x: 0, y: 0, w: 0, h: 0 })).toMatchObject({ ok: false, reason: "bad_box" });
    expect(masterCrop("r9x16", 5097, 2867, { x: 5000, y: 500, w: 300, h: 1000 })).toMatchObject({ ok: false, reason: "bad_box" });
  });
  it("R4-H: a frame never passes the picture's edge, by a few px or by a lot", () => {
    for (const p of [{ x: 1340, y: 372, w: 200, h: 487 }, { x: 1300, y: 300, w: 200, h: 560 }]) {
      const f = frameMaster(1920, 1080, p)!;
      expect(f.x).toBeGreaterThanOrEqual(0); expect(f.y).toBeGreaterThanOrEqual(0);
      expect(f.x + f.w).toBeLessThanOrEqual(1920 + 1e-9); expect(f.y + f.h).toBeLessThanOrEqual(1080 + 1e-9);
      expect(f.w / f.h).toBeCloseTo(16 / 9, 5);
    }
  });
  it("R4-H phoneCrop: the tallest crop of the ratio on the 16:9 picture, product centred across and wholly inside", () => {
    const p = { x: 1256, y: 500, w: 240, h: 691 }; // 45% of 1536 tall, mid-picture (near an edge the crop stops at it)
    for (const k of ["r9x16", "r2x3", "r3x4", "r4x5", "r1x1"] as PresetKey[]) {
      const c = phoneCrop(k, 2752, 1536, p);
      if (!c.ok) throw new Error(k);
      expect(c.crop.h).toBe(1536);
      expect(c.crop.w / c.crop.h).toBeCloseTo(PRESETS[k].w / PRESETS[k].h, 2);
      expect((p.x + p.w / 2 - c.crop.x) / c.crop.w).toBeCloseTo(0.5, 2);
      expect(c.crop.x + c.crop.w).toBeLessThanOrEqual(2752);
    }
    expect(phoneCrop("r9x16", 2752, 1536, { x: 100, y: 100, w: 900, h: 600 })).toMatchObject({ ok: false, reason: "product_too_wide" });
  });
});

describe("R4-E placementOf 畫出來的範圍＝裁切框", () => {
  it("the renderer's cover fit x bgImgScale / X / Y draws exactly the crop on every size (±1 px)", () => {
    for (const c of masterCrops(ALL, W, H, p)) {
      if (!c.ok) throw new Error(c.key);
      const size = PRESETS[c.key], at = placementOf({ w: W, h: H }, c.crop, size)!;
      const share = (r: { x: number; y: number; w: number; h: number }) => ({ x0: r.x / W, y0: r.y / H, x1: (r.x + r.w) / W, y1: (r.y + r.h) / H });
      const whole = areaOnCanvas(share(c.crop), { w: W, h: H }, at, size.w, size.h)!; // clipped to the canvas
      for (const [got, want] of [[whole.x, 0], [whole.y, 0], [whole.w, size.w], [whole.h, size.h]]) expect(Math.abs(got - want)).toBeLessThanOrEqual(1);
      // inside the canvas the mapping is exact too (an overrun would hide behind the clip above)
      const k = size.w / c.crop.w, prod = areaOnCanvas(share(p), { w: W, h: H }, at, size.w, size.h)!;
      expect(Math.abs(prod.x - (p.x - c.crop.x) * k)).toBeLessThanOrEqual(1);
      expect(Math.abs(prod.y - (p.y - c.crop.y) * k)).toBeLessThanOrEqual(1);
      expect(Math.abs(prod.h - p.h * k)).toBeLessThanOrEqual(1);
    }
  });
});

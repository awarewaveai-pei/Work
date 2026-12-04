// R4-E (operator 2026-11-29, her crop sheets + numbers): ONE 16:9 picture serves every picked size by cropping.
// 1. frameMaster: the 16:9 frame on the generated picture that puts the MEASURED product (never the requested area --
//    the AI over-draws it) at MASTER_TARGET, shrunk / pulled until it lies wholly on the picture.
// 2. masterCrop: each wide size cut from that frame -- the product centre at its WIDE_PRODUCT_X share (the words keep
//    the left). A crop always holds the whole product box (+ margin where the picture leaves room for it); a size that
//    cannot is `ok: false` (offered its own priced drawing). A box that is not a real box on the picture is refused.
// R4-H (operator 2026-11-30「沒有要擴圖」): nothing is outpainted. Phone sizes take the tallest crop of their ratio
//    inside the picture (phoneCrop).
import { PRESETS, type PresetKey } from "./banner-state";
import { FIELD_RANGES } from "./field-ranges";

export interface PxRect { x: number; y: number; w: number; h: number }
export type MasterCrop =
  | { key: PresetKey; ok: true; crop: PxRect; out: { w: number; h: number }; upscale: number }
  | { key: PresetKey; ok: false; reason: "product_too_tall" | "product_too_wide" | "bad_box" };

/** Operator 2026-11-29: on the 16:9 master the product centre sits at x 75% / y 57%. Height 33% (operator 2026-11-30:
 *  「商品尺寸太大」): every size is cut from this one picture without outpainting, so a 3:1 crop (59% of the master's
 *  height) shows the product 1.69x taller -- 45% made it 76% of a 3:1 banner; 33% makes it ~56%. */
// cy 0.72 (operator 2026-12-03「這版面 不能看」, R4-L): phone sizes are cut at the picture's full height, so the product's
// top (~55%) leaves the upper half for the words; at 0.57 its top sat at ~40% and the title was squeezed beside it.
export const MASTER_TARGET = { cx: 0.75, cy: 0.72, h: 0.33 } as const;
export const MASTER_RATIO = 16 / 9;
/** Operator 2026-11-29: the product centre's share of the width on the wide sizes cut narrower than the master. */
export const WIDE_PRODUCT_X: Partial<Record<PresetKey, number>> = { r16x9: 0.75, r16x9hero: 0.75, r3x2: 0.73, r4x3: 0.70 };
/** A real box on a real W x H picture: finite, positive size, wholly on the picture. */
export function boxOnPicture(W: number, H: number, p: PxRect): boolean {
  const fin = [W, H, p.x, p.y, p.w, p.h].every(Number.isFinite);
  return fin && W > 0 && H > 0 && p.w > 0 && p.h > 0 && p.x >= 0 && p.y >= 0 && p.x + p.w <= W && p.y + p.h <= H;
}

/** Above this the crop is enlarged by more than ~5% to reach the size's pixels: run it through the upscaler. */
export const UPSCALE_OVER = 1.05;

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi));

/** The 16:9 frame on the picture that puts product box `p` at MASTER_TARGET, scaled down (keeping 16:9) and shifted
 *  until it lies wholly on the `W`x`H` picture; null = `p` is not a real box on the picture. */
export function frameMaster(W: number, H: number, p: PxRect): PxRect | null {
  if (!boxOnPicture(W, H, p)) return null;
  const fh0 = p.h / MASTER_TARGET.h, k = Math.min(1, W / (fh0 * MASTER_RATIO), H / fh0), h = fh0 * k, w = h * MASTER_RATIO;
  const x = p.x + p.w / 2 - MASTER_TARGET.cx * w, y = p.y + p.h / 2 - MASTER_TARGET.cy * h;
  return { x: clamp(x, 0, W - w), y: clamp(y, 0, H - h), w, h };
}

/** The crop of size `k` on a `W`x`H` master holding product box `p` with `margin` (share of the crop's short side). */
export function masterCrop(k: PresetKey, W: number, H: number, p: PxRect, margin = 0.04): MasterCrop {
  if (!boxOnPicture(W, H, p)) return { key: k, ok: false, reason: "bad_box" };
  const ps = PRESETS[k], r = ps.w / ps.h;
  const cw = Math.min(W, H * r), ch = cw / r; // the biggest crop of ratio r that fits the master
  const m = margin * Math.min(cw, ch);
  if (p.h + 2 * m > ch) return { key: k, ok: false, reason: "product_too_tall" };
  if (p.w + 2 * m > cw) return { key: k, ok: false, reason: "product_too_wide" };
  const pcx = p.x + p.w / 2, pcy = p.y + p.h / 2;
  const at = WIDE_PRODUCT_X[k] ?? (r >= 1.2 ? MASTER_TARGET.cx : 0.5);
  const x = clamp(pcx - at * cw, p.x + p.w + m - cw, p.x - m);
  const y = clamp(pcy - ch / 2, p.y + p.h + m - ch, p.y - m);
  // rounded as one rect: x + w never passes the picture's edge (separately rounded they overran it by 1 px)
  const w = Math.min(Math.round(cw), W), h = Math.min(Math.round(ch), H);
  const crop = { x: Math.round(clamp(x, 0, W - w)), y: Math.round(clamp(y, 0, H - h)), w, h };
  return { key: k, ok: true, crop, out: { w: ps.w, h: ps.h }, upscale: ps.w / crop.w };
}

/** Every picked size's crop on one master. */
export const masterCrops = (keys: readonly PresetKey[], W: number, H: number, p: PxRect): MasterCrop[] =>
  keys.map((k) => masterCrop(k, W, H, p));

/** The size the candidates are drawn at and every crop is cut from (R4-E: one 16:9 master per scene). */
export const MASTER_KEY: PresetKey = "r16x9";

export interface Placement { bgImgScale: number; bgImgX: number; bgImgY: number }
/** `crop` (px on a `pic`-sized picture) as the background placement that makes the renderer draw exactly that crop on
 *  a `size` canvas (banner-layers.ts 背景: cover fit x bgImgScale, centre offset / canvas). null = the zoom it needs is
 *  outside the slider's range (FIELD_RANGES.bgImgScale): that size is drawn on its own instead. */
export function placementOf(pic: { w: number; h: number }, crop: PxRect, size: { w: number; h: number }): Placement | null {
  const cover = Math.max(size.w / pic.w, size.h / pic.h), s = size.w / crop.w, k = s / cover;
  const r = FIELD_RANGES.bgImgScale;
  if (!Number.isFinite(k) || k < r.min || k > r.max) return null;
  const sw = pic.w * s, sh = pic.h * s;
  return { bgImgScale: k, bgImgX: (-crop.x * s - (size.w - sw) / 2) / size.w, bgImgY: (-crop.y * s - (size.h - sh) / 2) / size.h };
}

/** Operator 2026-11-29 (one file for Stories + Reels): on 9:16 the product centre at 48% of the height. R4-H: the
 *  product sits there when the picture leaves room; else as near as holding the whole product allows. */
export const STORY_TARGET = { h: 0.30, cy: 0.48 } as const;

/** R4-H: phone size `k` on a W x H picture = the tallest crop of its ratio inside the picture, product centred
 *  horizontally and at STORY_TARGET.cy vertically, both clamped so the whole product stays in. Product wider / taller
 *  than that crop = not croppable (offered its own priced drawing). */
export function phoneCrop(k: PresetKey, W: number, H: number, p: PxRect): MasterCrop {
  if (!boxOnPicture(W, H, p)) return { key: k, ok: false, reason: "bad_box" };
  const ps = PRESETS[k], r = ps.w / ps.h;
  const tall = H * r <= W, w = tall ? Math.min(W, Math.round(H * r)) : W, h = tall ? H : Math.min(H, Math.round(W / r));
  if (p.w > w) return { key: k, ok: false, reason: "product_too_wide" };
  if (p.h > h) return { key: k, ok: false, reason: "product_too_tall" };
  const pcx = p.x + p.w / 2, pcy = p.y + p.h / 2;
  const x = clamp(clamp(pcx - w / 2, p.x + p.w - w, p.x), 0, W - w), y = clamp(clamp(pcy - STORY_TARGET.cy * h, p.y + p.h - h, p.y), 0, H - h);
  const crop = { x: Math.round(x), y: Math.round(y), w, h };
  return { key: k, ok: true, crop, out: { w: ps.w, h: ps.h }, upscale: ps.w / crop.w };
}

/** Every size's crop on one picture (`p` = the measured product, picture px): wide sizes (group card / web) cut inside
 *  the 16:9 frame (masterCrop), phone sizes the tallest crop of their ratio (phoneCrop). */
export function cropOnMaster(k: PresetKey, W: number, H: number, p: PxRect): MasterCrop {
  if (PRESETS[k].group === "phone") return phoneCrop(k, W, H, p);
  const f = frameMaster(W, H, p);
  if (!f) return { key: k, ok: false, reason: "bad_box" };
  const inFrame = { ...p, x: p.x - f.x, y: p.y - f.y };
  if (!boxOnPicture(f.w, f.h, inFrame)) return { key: k, ok: false, reason: "product_too_wide" };
  const c = masterCrop(k, f.w, f.h, inFrame);
  return c.ok ? { ...c, crop: { ...c.crop, x: Math.round(c.crop.x + f.x), y: Math.round(c.crop.y + f.y) } } : c;
}

/** The placement of every size of `sizes` on a `pic`-sized master with product `area` (shares); `left` = the
 *  sizes no crop holds (shown centred, offered their own priced drawing). */
export function masterPlacements(pic: { w: number; h: number }, area: { x0: number; y0: number; x1: number; y1: number }, sizes: readonly PresetKey[]):
  { placed: Partial<Record<PresetKey, Placement>>; left: PresetKey[] } {
  const p = { x: area.x0 * pic.w, y: area.y0 * pic.h, w: (area.x1 - area.x0) * pic.w, h: (area.y1 - area.y0) * pic.h };
  const placed: Partial<Record<PresetKey, Placement>> = {}, left: PresetKey[] = [];
  for (const k of sizes) {
    const c = cropOnMaster(k, pic.w, pic.h, p), at = c.ok ? placementOf(pic, c.crop, PRESETS[k]) : null;
    if (at) placed[k] = at; else left.push(k);
  }
  return { placed, left };
}

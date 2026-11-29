// R4-E (operator 2026-11-29, her crop sheets + numbers): ONE 16:9 master serves every picked size by cropping.
// 1. frameMaster: the 16:9 frame on the generated picture that puts the MEASURED product (never the requested area --
//    T1 and R4-E run 1: the AI drew it ~2x the asked height) at MASTER_TARGET. Too small = frame inside the picture
//    (free); too big / too near an edge = the frame reaches outside it and those margins are outpainted (priced).
// 2. masterCrop: each size cut from that frame -- wide sizes put the product centre at their WIDE_PRODUCT_X share
//    (the words keep the left), tall / square ones centre on the product. A crop always holds the whole product box
//    (+ margin where the picture leaves room for it: a product against the picture's edge gets none on that side);
//    a size that cannot is `ok: false` (draw it on its own, priced). A box that is not a real box on the picture
//    (zero / NaN / partly outside it) is refused, never cropped.
// R4-F1 (operator 2026-11-30): the master is built per candidate (masterCanvas: frame + phone band outpainted) and the
//    phone sizes are cut from the band (phoneCrop), so the free preview of a candidate IS the result.
import { PRESETS, type PresetKey } from "./banner-state";
import { FIELD_RANGES } from "./field-ranges";

export interface PxRect { x: number; y: number; w: number; h: number }
export type MasterCrop =
  | { key: PresetKey; ok: true; crop: PxRect; out: { w: number; h: number }; upscale: number }
  | { key: PresetKey; ok: false; reason: "product_too_tall" | "product_too_wide" | "bad_box" };

/** Operator 2026-11-29: on the 16:9 master the product centre sits at x 75% / y 57% and is 45% of the height. */
export const MASTER_TARGET = { cx: 0.75, cy: 0.57, h: 0.45 } as const;
export const MASTER_RATIO = 16 / 9;
/** Operator 2026-11-29: the product centre's share of the width on the wide sizes cut narrower than the master. */
export const WIDE_PRODUCT_X: Partial<Record<PresetKey, number>> = { r16x9: 0.75, r16x9hero: 0.75, r3x2: 0.73, r4x3: 0.70 };
/** A frame passing the picture's edge by at most this share of its width is pulled inside instead of outpainted
 *  (a 3 px overrun is not worth a paid expand; float noise must not flip the decision). */
export const OUTSIDE_TOLERANCE = 0.005;
/** A real box on a real W x H picture: finite, positive size, wholly on the picture. */
export function boxOnPicture(W: number, H: number, p: PxRect): boolean {
  const fin = [W, H, p.x, p.y, p.w, p.h].every(Number.isFinite);
  return fin && W > 0 && H > 0 && p.w > 0 && p.h > 0 && p.x >= 0 && p.y >= 0 && p.x + p.w <= W && p.y + p.h <= H;
}

/** Above this the crop is enlarged by more than ~5% to reach the size's pixels: run it through the upscaler. */
export const UPSCALE_OVER = 1.05;

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi));

/** The 16:9 frame (picture px, may reach outside `W`x`H`) that puts product box `p` at MASTER_TARGET; null = `p` is
 *  not a real box on the picture. Passing an edge by <= OUTSIDE_TOLERANCE of the width: shifted inside (no outpaint). */
export function frameMaster(W: number, H: number, p: PxRect): { frame: PxRect; outside: boolean } | null {
  if (!boxOnPicture(W, H, p)) return null;
  const fh = p.h / MASTER_TARGET.h, fw = fh * MASTER_RATIO, tol = OUTSIDE_TOLERANCE * fw;
  let x = p.x + p.w / 2 - MASTER_TARGET.cx * fw, y = p.y + p.h / 2 - MASTER_TARGET.cy * fh;
  const outside = x < -tol || y < -tol || x + fw > W + tol || y + fh > H + tol;
  if (outside) return { frame: { x, y, w: fw, h: fh }, outside };
  const w = Math.min(fw, W), h = Math.min(fh, H);
  x = clamp(x, 0, W - w); y = clamp(y, 0, H - h);
  return { frame: { x, y, w, h }, outside };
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

/** Operator 2026-11-29 (one file for Stories + Reels): on 9:16 the product is ~30% tall, its centre at 48% (inside
 *  33-63%); the words take 14-31% and the bottom 35% stays free (composition.ts safe band). R4-F1: every phone size. */
export const STORY_TARGET = { h: 0.30, cy: 0.48 } as const;

/** R4-F1: the master canvas of a generated W x H picture with product box `p` (picture px) = the bounding box of the
 *  picture, the 16:9 frame (MASTER_TARGET) and the phone band (the frame's x-range x the rows where the product is
 *  STORY_TARGET tall). `expand` null = nothing passes the picture by more than OUTSIDE_TOLERANCE (no paid outpaint);
 *  else the picture goes at x / y on a W x H canvas (ints). null = `p` is not a real box on the picture. */
export function masterCanvas(W: number, H: number, p: PxRect): { expand: { W: number; H: number; x: number; y: number } | null } | null {
  if (!boxOnPicture(W, H, p)) return null;
  const fh = p.h / MASTER_TARGET.h, fw = fh * MASTER_RATIO, bh = p.h / STORY_TARGET.h, tol = OUTSIDE_TOLERANCE * fw;
  const pcx = p.x + p.w / 2, pcy = p.y + p.h / 2, fx = pcx - MASTER_TARGET.cx * fw, fy = pcy - MASTER_TARGET.cy * fh, by = pcy - STORY_TARGET.cy * bh;
  const x0 = Math.min(0, fx), y0 = Math.min(0, fy, by), x1 = Math.max(W, fx + fw), y1 = Math.max(H, fy + fh, by + bh);
  if (-x0 <= tol && -y0 <= tol && x1 - W <= tol && y1 - H <= tol) return { expand: null };
  const ix = Math.floor(x0), iy = Math.floor(y0);
  return { expand: { W: Math.ceil(x1) - ix, H: Math.ceil(y1) - iy, x: -ix, y: -iy } };
}

/** R4-F1: the crop of phone size `k` on a W x H master: as tall as the phone band (product STORY_TARGET.h of it), product
 *  centre at x .5 / y STORY_TARGET.cy, clamped inside the master and around the whole product. Too wide / tall for the
 *  master or the product = not croppable (that size is drawn on its own). */
export function phoneCrop(k: PresetKey, W: number, H: number, p: PxRect): MasterCrop {
  if (!boxOnPicture(W, H, p)) return { key: k, ok: false, reason: "bad_box" };
  const ps = PRESETS[k], r = ps.w / ps.h;
  const h = Math.min(Math.round(p.h / STORY_TARGET.h), H), w = Math.round(h * r); // a band a few px past the master: fit
  if (w > W) return { key: k, ok: false, reason: "product_too_wide" };
  if (p.w > w) return { key: k, ok: false, reason: "product_too_wide" };
  const pcx = p.x + p.w / 2, pcy = p.y + p.h / 2;
  const x = clamp(clamp(pcx - w / 2, p.x + p.w - w, p.x), 0, W - w), y = clamp(clamp(pcy - STORY_TARGET.cy * h, p.y + p.h - h, p.y), 0, H - h);
  const crop = { x: Math.round(x), y: Math.round(y), w, h };
  return { key: k, ok: true, crop, out: { w: ps.w, h: ps.h }, upscale: ps.w / crop.w };
}

/** R4-F1: every size's crop on one master (`p` = the measured product, master px): wide sizes (group card / web) cut
 *  inside the 16:9 frame (masterCrop), phone sizes from the phone band (phoneCrop). */
export function cropOnMaster(k: PresetKey, W: number, H: number, p: PxRect): MasterCrop {
  if (PRESETS[k].group === "phone") return phoneCrop(k, W, H, p);
  const fm = frameMaster(W, H, p);
  if (!fm) return { key: k, ok: false, reason: "bad_box" };
  // the master holds the frame (masterCanvas); a frame still past it (no expand) is pulled onto it
  const fw = Math.min(fm.frame.w, W), fh = Math.min(fm.frame.h, H);
  const f = { x: clamp(fm.frame.x, 0, W - fw), y: clamp(fm.frame.y, 0, H - fh), w: fw, h: fh };
  const inFrame = { ...p, x: p.x - f.x, y: p.y - f.y };
  if (!boxOnPicture(f.w, f.h, inFrame)) return { key: k, ok: false, reason: "product_too_wide" };
  const c = masterCrop(k, f.w, f.h, inFrame);
  return c.ok ? { ...c, crop: { ...c.crop, x: Math.round(c.crop.x + f.x), y: Math.round(c.crop.y + f.y) } } : c;
}

/** R4-F1: the placement of every size of `sizes` on a `pic`-sized master with product `area` (shares); `left` = the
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

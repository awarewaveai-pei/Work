// R4-D (operator 2026-11-27「照三點改」): the one scene flow behind AI 一鍵設計 and 畫面「AI 合成進場景」. Invariants:
// money is spent only on a priced button; every size of one design is the same scene; both entries run this module
// (steps/SceneFlow.tsx is its React side). R4-E (operator 2026-11-29): with a product, N priced 16:9 candidates -> a click
// previews one (free) -> 「套用到所有尺寸」 (priced) measures the product, frames ONE 16:9 master on it (outpainting past
// the picture) and gives every picked size that master + its own placement (still draggable); 9:16 gets the master's
// product column outpainted; a size no crop can hold is offered its own priced drawing (R4-D extend).
import { roleHeader } from "@/lib/ops-role";
import { fetchAwaitingCodex } from "@/lib/studio/codex-wait";
import { STUDIO_MODEL_OPTIONS, modelCompositesProduct, modelsFor, type ModelAspectRatio, type StudioModel } from "@/lib/studio/model-options";
import { boxOnPicture, compositePrompt, extendPrompt, ntdLabel, scenePrompt, type PicArea } from "./banner-design";
import { bannerLayout, loadImage, renderBannerLayers } from "./banner-layers";
import { reservedAreas } from "./banner-layout";
import { guardDrawn, type GuardResult, type PxBox } from "./design-colors";
import { guardLane, sameDrawInputs } from "./contrast-run";
import {
  PRESETS, groundingOn, mainOf, measureBackground, pictureAspect, sceneBackground, selectedSizes, variantOf, withMasterBackground, withSharedBackground,
  withSizeBackgrounds, type BakedPicture, type PresetKey, type State,
} from "./banner-state";
import { locateNtd } from "@/lib/studio/locate-product";
import { MASTER_KEY, frameMaster, masterCrop, placementOf, storyStrip, type Placement, type PxRect } from "./master-crop";

/** NT$ of one picture from `model` (the 圖片模型 button's price). */
export const imageNtd = (model: StudioModel): number => STUDIO_MODEL_OPTIONS.find((m) => m.value === model)?.costNt ?? 0;
const maxRefs = (model: StudioModel): number => STUDIO_MODEL_OPTIONS.find((m) => m.value === model)?.maxRefs ?? 0;

/** One picture from the studio route. Throws the route's message on failure. */
export async function generateBgPicture(o: { model: StudioModel; prompt: string; aspect: ModelAspectRatio; refs?: string[] }): Promise<string> {
  const res = await fetchAwaitingCodex("/api/tools/studio/generate", {
    method:  "POST",
    headers: { "Content-Type": "application/json", ...roleHeader("operator") },
    body:    JSON.stringify({ model: o.model, prompt: o.prompt, referenceImages: o.refs ?? [], aspectRatio: o.aspect }),
  });
  const data = await res.json() as { ok: boolean; image?: string; error?: string };
  if (!data.ok || !data.image) throw new Error(data.error ?? "generation_failed");
  return data.image;
}
export type Generate = typeof generateBgPicture;

/** The layout engine's reserved areas (reservedAreas) on size `k` of the design, as shares of the picture `model` draws
 *  for that size, and that picture's ratio (pictureAspect). Invariant: the prompt's areas and the generated ratio come
 *  from this one call, so a 3:1 drawn at 21:9 is told 21:9 coordinates. */
export async function drawnAreas(v: State, k: PresetKey, model: StudioModel):
  Promise<{ text: PicArea | null; product: PicArea | null; aspect: ModelAspectRatio; visible: PicArea }> {
  const ps = PRESETS[k], aspect = pictureAspect(k, model);
  const { text, product } = reservedAreas(await bannerLayout(v, ps));
  return { text: text ? boxOnPicture(text, ps, aspect) : null, product: product ? boxOnPicture(product, ps, aspect) : null, aspect,
    visible: boxOnPicture({ x: 0, y: 0, w: ps.w, h: ps.h }, ps, aspect) };
}
export type DrawnAreas = typeof drawnAreas;

/** The model a product composite runs on: the picked one when it places a product as an object, else Nano Banana 2. */
export const compositeModel = (m: StudioModel): StudioModel => (modelCompositesProduct(m) ? m : "nano-banana-2");

/** How the other sizes are drawn. "extend" (default): the picked picture + the product as references, the same scene
 *  redrawn at each ratio. "regenerate": the product composited into the scene WORDS again (pre-R4-D) -- kept only for
 *  R4-C to compare both once; the page reads `?otherSizes=regenerate`. */
export type OtherSizesMode = "extend" | "regenerate";
/** The model other sizes run on: extending takes two references (picture, product), so a one-reference model
 *  (FLUX Kontext) hands it to Nano Banana 2. */
export const otherSizesModel = (model: StudioModel, mode: OtherSizesMode): StudioModel =>
  mode === "regenerate" || maxRefs(model) >= 2 ? model : "nano-banana-2";
/** The price on 「生成其他 N 個尺寸」: one picture per other size. */
export const otherSizesNtd = (n: number, model: StudioModel, mode: OtherSizesMode): number => n * imageNtd(otherSizesModel(model, mode));
export const otherSizesLabel = (n: number, model: StudioModel, mode: OtherSizesMode): string =>
  `生成其他 ${n} 個尺寸（${ntdLabel(otherSizesNtd(n, model, mode))}）`;

/** What the candidates are drawn from. `model` is already the one that runs (compositeModel with a product). */
export interface SceneSource { scene: string; product: string | null; model: StudioModel; styleRefs: string[] }
/** One candidate cell: drawing, drawn (the product picture it was drawn with, null = plain scene; its product area),
 *  or failed (the message with the at-most-billed amount). */
export type SceneCell = { state: "wait" } | { state: "ok"; image: string; product: string | null; area: PicArea | null } | { state: "err"; error: string };
export type OkCell = Extract<SceneCell, { state: "ok" }>;
/** `applied` = the run of 「套用到所有尺寸」 on the picked picture `cell`: `mains` = every picture that run (and the own
 *  drawings of its left sizes) put on the main size -- the master, 9:16's column, a main size drawn on its own. Paid
 *  follow-ups belong to the run while the main size shows one of them (every picture the run made is listed: any of
 *  its sizes may be made the main size). `left` = the picked sizes it
 *  could not crop (offered their own priced drawing); `note` = what happened to the money / the run, null = nothing to say. */
/** One run of 「套用到所有尺寸」 on picked picture `cell` (what the design shows). */
export interface AppliedRun { cell: string; mains: readonly string[]; sizes: readonly PresetKey[] }
/** What has been paid for on one candidate picture: its measured, framed master and every paid picture for a size
 *  (9:16's column, a size drawn on its own). Invariant: kept per picture from the moment it is paid until new candidates
 *  are drawn -- a re-pick, another candidate, a failed contrast check or adding sizes never drops or re-buys it. */
export interface PaidWork { frame: MasterFrame | null; own: Partial<Record<PresetKey, BakedPicture>> }
export interface FlowView {
  cells: SceneCell[]; picked: number | null; sizeJobs: Partial<Record<PresetKey, string>>; src: SceneSource | null;
  applying: boolean; applied: AppliedRun | null; left: PresetKey[]; note: string | null;
}
export const EMPTY_VIEW: FlowView = { cells: [], picked: null, sizeJobs: {}, src: null, applying: false, applied: null, left: [], note: null };
const NO_APPLY = { applying: false, applied: null, left: [], note: null } as const satisfies Partial<FlowView>;
export const SIZE_DRAWING = "生成中…";

const errText = (err: unknown) => (err instanceof Error ? err.message : String(err));
const TEXT_ELEMS = ["headline", "subtext", "price", "trust"] as const;

/** R4-E: NT$ ceiling of measuring the product on a picture (lib/studio/locate-product.ts, the route's own call). */
export const LOCATE_NTD = locateNtd();
/** NT$ of one outpaint (bria-expand: the master past the picture's edge; 9:16's column). */
export const EXPAND_NTD = modelsFor("outpaint").find((m) => m.value === "bria-expand")?.costNt ?? 0;
/** The most 「套用到所有尺寸」 spends: measure + outpaint the master + outpaint 9:16's column when 9:16 is picked. A size
 *  no crop holds is not drawn by it (its own priced button). */
export const applyAllNtd = (sizes: readonly PresetKey[], paid: PaidWork | null = null): number =>
  (paid?.frame ? 0 : LOCATE_NTD + EXPAND_NTD) + (sizes.includes("r9x16") && !paid?.own.r9x16 ? EXPAND_NTD : 0);
export const applyAllLabel = (sizes: readonly PresetKey[], paid: PaidWork | null = null): string => {
  const ntd = applyAllNtd(sizes, paid);
  return `套用到所有 ${sizes.length} 個尺寸（${ntd > 0 ? `最多 ${ntdLabel(ntd).replace(/^約 /, "")}` : "免費，沿用這張的底圖"}）`;
};

/** The picture work 「套用到所有尺寸」 needs (browser defaults below; the tests pass their own). */
export interface PictureOps {
  size(src: string): Promise<{ w: number; h: number }>;
  /** Rect `r` (px) of `src` as a JPEG data URL, at most `maxSide` px a side. */
  crop(src: string, r: PxRect, maxSide?: number): Promise<string>;
  /** Paid (LOCATE_NTD): the product's box on `image`, shares of it. Throws the route's message. */
  locate(image: string, product: string | null): Promise<PicArea>;
  /** Paid (EXPAND_NTD): `image` placed at x / y on a W x H canvas, the rest outpainted. Throws the route's message. */
  expand(image: string, canvas: { W: number; H: number; x: number; y: number }): Promise<string>;
}
async function postJson(url: string, body: unknown): Promise<Record<string, unknown>> {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", ...roleHeader("operator") }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({ ok: false, error: `http_${res.status}` })) as Record<string, unknown>;
  if (!data.ok) throw new Error(typeof data.error === "string" ? data.error : "request_failed");
  return data;
}
const cropPicture = async (src: string, r: PxRect, maxSide = Infinity): Promise<string> => {
  const img = await loadImage(src), k = Math.min(1, maxSide / Math.max(r.w, r.h));
  const cv = document.createElement("canvas");
  cv.width = Math.max(1, Math.round(r.w * k)); cv.height = Math.max(1, Math.round(r.h * k));
  const ctx = cv.getContext("2d");
  if (!ctx) throw new Error("canvas_unavailable");
  ctx.drawImage(img, r.x, r.y, r.w, r.h, 0, 0, cv.width, cv.height);
  return cv.toDataURL("image/jpeg", 0.92);
};
const pictureSize = async (src: string) => { const i = await loadImage(src); return { w: i.naturalWidth, h: i.naturalHeight }; };
export const browserPictures: PictureOps = {
  size: pictureSize,
  crop: cropPicture,
  async locate(image, product) {
    const { w, h } = await pictureSize(image); // the box comes back in shares: a 1024 px copy measures the same
    const data = await postJson("/api/tools/studio/locate-product", { image: await cropPicture(image, { x: 0, y: 0, w, h }, 1024), product });
    return data.box as PicArea;
  },
  async expand(image, canvas) {
    return (await postJson("/api/tools/studio/genfill", { image, model: "bria-expand", expandTo: canvas })).image as string;
  },
};

/** Free preview of a picked 16:9 candidate: each picked size cut around the area the product was ASKED into (not
 *  measured yet -- the AI draws it bigger), as placements of the one picture. A size that cannot hold it stays centred. */
function askedPlacements(pic: { w: number; h: number }, area: PicArea, sizes: readonly PresetKey[]): Partial<Record<PresetKey, Placement>> {
  const box = { x: area.x0 * pic.w, y: area.y0 * pic.h, w: (area.x1 - area.x0) * pic.w, h: (area.y1 - area.y0) * pic.h };
  return Object.fromEntries(sizes.flatMap((k) => {
    const c = masterCrop(k, pic.w, pic.h, box), at = c.ok ? placementOf(pic, c.crop, PRESETS[k]) : null;
    return at ? [[k, at]] : [];
  }));
}

/** The paid, once-per-picture part of 「套用到所有尺寸」: the product measured on `image` and the 16:9 frame around it
 *  (the master outpainted when the frame passes the picture). Picture px; `billed` = what it cost. */
export interface MasterFrame { image: string; W: number; H: number; frame: PxRect; box: PxRect; billed: string[] }
/** What 「套用到所有尺寸」 computed: the master (picture + product box, picture shares), every croppable size's
 *  placement on it, the sizes holding their own picture (9:16, or kept from the run) and the sizes left over. */
export interface MasterPlan { master: BakedPicture; placed: Partial<Record<PresetKey, Placement>>; own: Partial<Record<PresetKey, BakedPicture>>; left: PresetKey[]; notes: string[] }
const failWith = (billed: readonly string[]) => (what: string, err?: unknown) =>
  new Error(`${what}${err ? `（${errText(err)}）` : ""}，沒有套用；最多已計費${billed.join("＋")}`);
/** Paid: measure, frame, outpaint the master if the frame passes the picture. Throws (with what was billed). */
export async function measureMaster(image: string, product: string | null, pics: PictureOps): Promise<MasterFrame> {
  const billed = [`量商品${ntdLabel(LOCATE_NTD)}`], fail = failWith(billed);
  let { w: W, h: H } = await pics.size(image);
  let a: PicArea;
  try { a = await pics.locate(image, product); } catch (err) { throw fail("量不到商品", err); }
  let box: PxRect = { x: a.x0 * W, y: a.y0 * H, w: (a.x1 - a.x0) * W, h: (a.y1 - a.y0) * H };
  const fm = frameMaster(W, H, box);
  if (!fm) throw fail("量到的商品框不在圖上");
  let master = image, frame = fm.frame;
  if (fm.outside) {
    const x0 = Math.min(0, Math.floor(frame.x)), y0 = Math.min(0, Math.floor(frame.y));
    const canvas = { W: Math.max(W, Math.ceil(frame.x + frame.w)) - x0, H: Math.max(H, Math.ceil(frame.y + frame.h)) - y0, x: -x0, y: -y0 };
    billed.push(`擴圖${ntdLabel(EXPAND_NTD)}`);
    try { master = await pics.expand(await pics.crop(image, { x: 0, y: 0, w: W, h: H }), canvas); } catch (err) { throw fail("底圖擴圖失敗", err); }
    const got = await pics.size(master), k = got.w / canvas.W; // bria shrinks a canvas over 5000 px: follow its scale
    const moved = (r: PxRect): PxRect => ({ x: (r.x - x0) * k, y: (r.y - y0) * k, w: r.w * k, h: r.h * k });
    box = moved(box); frame = moved(frame); W = got.w; H = got.h;
  }
  return { image: master, W, H, frame, box, billed };
}
/** Every size of `sizes` on master `mf`: free placements; 9:16 keeps `keep.r9x16` or gets its column outpainted (paid);
 *  a size `keep` holds a paid picture for stays on it (never re-bought). */
export async function placeSizes(mf: MasterFrame, sizes: readonly PresetKey[], keep: Partial<Record<PresetKey, BakedPicture>>, pics: PictureOps): Promise<MasterPlan> {
  const { image: master, W, H, frame, box } = mf, billed = [...mf.billed];
  const inFrame = { ...box, x: box.x - frame.x, y: box.y - frame.y };
  const placed: MasterPlan["placed"] = {}, own: MasterPlan["own"] = {}, left: PresetKey[] = [], notes: string[] = [];
  for (const k of sizes) {
    if (keep[k]) { own[k] = keep[k]; continue; }
    if (k === "r9x16") continue;
    const c = masterCrop(k, frame.w, frame.h, inFrame);
    const at = c.ok ? placementOf({ w: W, h: H }, { ...c.crop, x: c.crop.x + frame.x, y: c.crop.y + frame.y }, PRESETS[k]) : null;
    if (at) placed[k] = at; else left.push(k);
  }
  if (sizes.includes("r9x16") && !own.r9x16) {
    const plan = storyStrip(frame, box);
    if (!plan) left.push("r9x16");
    else {
      billed.push(`9:16 擴圖${ntdLabel(EXPAND_NTD)}`);
      try { own.r9x16 = { image: await pics.expand(await pics.crop(master, plan.strip), plan.canvas), area: plan.area }; }
      catch (err) { left.push("r9x16"); notes.push(`9:16 擴圖失敗（${errText(err)}），其他尺寸已套用；這次最多已計費${billed.join("＋")}`); }
    }
  }
  return { master: { image: master, area: { x0: box.x / W, y0: box.y / H, x1: (box.x + box.w) / W, y1: (box.y + box.h) / H } }, placed, own, left, notes };
}
/** measureMaster + placeSizes for a first run on `image`. */
export async function planMaster(image: string, product: string | null, sizes: readonly PresetKey[], pics: PictureOps): Promise<MasterPlan> {
  return placeSizes(await measureMaster(image, product, pics), sizes, {}, pics);
}

/** Contrast on `st` as the renderer draws it: every picked size rendered for its text boxes, the background measured from
 *  `st` itself, then guardDrawn. Free (browser only). Applied only through a guardLane (contrast-run.ts). */
export async function guardOnDrawn(st: State, kit: readonly string[] | null, roles?: { raw: Record<string, unknown>; palette: readonly string[] }): Promise<GuardResult> {
  const sel = selectedSizes(st), m = mainOf(st);
  const bg = await measureBackground(m, sel); // a picture that cannot be read fails the check (no stand-in background)
  const drawn = await Promise.all(sel.map(async (k) => {
    const doc = await renderBannerLayers(variantOf(st, k), PRESETS[k], { flat: true });
    return { w: doc.w, h: doc.h, boxes: TEXT_ELEMS.map((e) => doc.boxes[e]).filter((b): b is PxBox => !!b) };
  }));
  const g = guardDrawn(st, bg, drawn, kit, roles);
  if (g.unmet.length) console.warn("[banner] contrast not met after the guard:", g.unmet);
  return g;
}

/** Every other picked size from the picked picture, in parallel. A failed size = its message with the at-most-billed amount. */
export async function drawOtherSizes(st: State, sizes: readonly PresetKey[], o: { src: SceneSource; picked: string; mode: OtherSizesMode },
  d: { generate: Generate; areas: DrawnAreas }): Promise<{ pics: Partial<Record<PresetKey, BakedPicture>>; errs: Partial<Record<PresetKey, string>> }> {
  const product = o.src.product!;
  const model = otherSizesModel(o.src.model, o.mode);
  const got = await Promise.all(sizes.map(async (k) => {
    try {
      const a = await d.areas(variantOf(st, k), k, model);
      if (!a.product) throw new Error("no_product_area");
      const zone = { scene: o.src.scene, productArea: a.product, textArea: a.text, visible: a.visible };
      const [prompt, refs] = o.mode === "extend"
        ? [extendPrompt(zone), [o.picked, product]]
        : [compositePrompt(zone), [product, ...o.src.styleRefs].slice(0, maxRefs(model))];
      return [k, { image: await d.generate({ model, prompt, aspect: a.aspect, refs }), area: a.product }] as const;
    } catch (err) {
      return [k, err instanceof Error ? err : new Error(String(err))] as const;
    }
  }));
  const pics: Partial<Record<PresetKey, BakedPicture>> = {}, errs: Partial<Record<PresetKey, string>> = {};
  for (const [k, v] of got) {
    if (!(v instanceof Error)) pics[k] = v;
    else errs[k] = `${v.message}（最多已計費${ntdLabel(imageNtd(model))}）`;
  }
  return { pics, errs };
}

/** What paid work on a picked cell is paid against still holds: the main picture is the cell's picture (or the master
 *  「套用到所有尺寸」 made from it) with the product baked in, and that product is the one on the page now (a 換圖 after
 *  the pick must not pay for the old product). Checked when a button is offered and again before paid pictures apply. */
function stillPicked(st: State, cell: OkCell, run: readonly string[] = []): boolean {
  const m = mainOf(st);
  return !!cell.product && cell.product === m.productImage && !!m.bgImage && (m.bgImage === cell.image || run.includes(m.bgImage)) && m.bgImageHasProduct;
}

/** The other picked sizes a picked cell can still be drawn at (stillPicked; a plain scene is cropped by every size for
 *  free). */
export function otherSizesOf(st: State, cell: SceneCell | undefined): PresetKey[] {
  if (!cell || cell.state !== "ok" || !stillPicked(st, cell)) return [];
  return selectedSizes(st).filter((k) => k !== mainOf(st).preset);
}
/** The sizes of `left` (the ones 「套用到所有尺寸」 could not crop) that can still be drawn on their own -- the main size
 *  included: a main size no crop holds shows the master centred until it is drawn. */
export function leftSizesOf(st: State, cell: SceneCell | undefined, applied: FlowView["applied"], left: readonly PresetKey[]): PresetKey[] {
  if (!cell || cell.state !== "ok" || applied?.cell !== cell.image || !stillPicked(st, cell, applied.mains)) return [];
  return selectedSizes(st).filter((k) => left.includes(k));
}
/** The sizes 「套用到所有尺寸」 would place for a picked cell: every picked size, while the cell (or its run) is still
 *  the main picture -- offered again only when a size was picked after the run (it has no placement of its own). */
export function applySizesOf(st: State, cell: SceneCell | undefined, applied: FlowView["applied"]): PresetKey[] {
  if (!cell || cell.state !== "ok") return [];
  const run = applied?.cell === cell.image ? applied : null, sizes = selectedSizes(st);
  if (!stillPicked(st, cell, run?.mains ?? [])) return [];
  // the main size back on the free preview (undo after a run): offered again
  // by reference: a run always writes a new area object, undo brings back the preview's own (cell.area)
  const m = mainOf(st), preview = m.bgImage === cell.image && m.bgProductArea === cell.area;
  return run && !preview && sizes.every((k) => run.sizes.includes(k)) ? [] : sizes;
}

/** The flow's actions on the page's state (`current` / `apply`) and its own view. Picks and other-size runs share one
 *  guardLane: the newest claim wins (contrast-run.ts), so an older pick's late pictures are dropped. */
export function sceneFlow(deps: {
  current(): State; apply(fn: (prev: State) => State): void; view(fn: (v: FlowView) => FlowView): void;
  check(st: State): Promise<GuardResult>; generate?: Generate; areas?: DrawnAreas; pictures?: PictureOps;
}) {
  const generate = deps.generate ?? generateBgPicture, areas = deps.areas ?? drawnAreas, pics = deps.pictures ?? browserPictures;
  const lane = guardLane<State, GuardResult>({ same: sameDrawInputs, current: deps.current, apply: deps.apply });
  const merge = (built: State, g: GuardResult): State => ({ ...built, ...g.patch, error: null });
  const failed = (what: string) => (prev: State, err: unknown): State => ({ ...prev, error: `對比檢查失敗（${errText(err)}）：${what}` });
  let drawId = 0, paidRuns = 0;
  let applied: FlowView["applied"] = null; // the view's, kept here so the paid steps read it synchronously
  const setApplied = (a: FlowView["applied"]) => { applied = a; };
  const runOf = (cell: OkCell): readonly string[] => (applied?.cell === cell.image ? applied.mains : []);
  // PaidWork per candidate picture (cleared only when new candidates are drawn)
  const paidFor = new Map<string, PaidWork>();
  const paidOf = (image: string): PaidWork | null => paidFor.get(image) ?? null;
  const keepPaid = (image: string, w: Partial<PaidWork>) => {
    const was = paidFor.get(image) ?? { frame: null, own: {} };
    paidFor.set(image, { frame: w.frame ?? was.frame, own: { ...was.own, ...w.own } });
  };
  // Invariant: one paid run at a time, held from the click until its pictures are applied (contrast check included).
  // It holds `generating` (save / export / 清除設計 / sizes / AI 一鍵設計 / the other entry's buttons wait). Every entry
  // that claims the lane -- draw, drawOthers, hold (through paid()) and pick -- is refused HERE while it runs, not only
  // by disabled buttons, so nothing can supersede pictures already paid for, pay twice, or take the slot between a paid
  // design call and its scenes.
  const paid = async (job: () => Promise<void>): Promise<boolean> => {
    if (paidRuns) return false;
    paidRuns++; deps.apply((prev) => ({ ...prev, generating: true }));
    try { await job(); return true; } finally { if (--paidRuns === 0) deps.apply((prev) => ({ ...prev, generating: false })); }
  };

  /** Paid: `n` candidates -- with a product, 16:9 masters (MASTER_KEY's layout) with it composited in; a plain scene at
   *  the main size. false = refused (a paid run is still in progress), nothing sent. */
  function draw(st: State, n: number, src: SceneSource): Promise<boolean> { return paid(() => drawNow(st, n, src)); }
  async function drawNow(st: State, n: number, src: SceneSource): Promise<void> {
    const id = ++drawId;
    lane.claim(); // a pick still checking or other sizes still drawing belong to the old candidates
    setApplied(null); paidFor.clear();
    deps.view(() => ({ ...EMPTY_VIEW, cells: Array.from({ length: n }, () => ({ state: "wait" })), src }));
    const cell = (i: number, c: SceneCell) => { if (id === drawId) deps.view((v) => ({ ...v, cells: v.cells.map((x, j) => (j === i ? c : x)) })); };
    const m = mainOf(st), k = src.product ? MASTER_KEY : m.preset;
    try {
      const a = await areas(variantOf(m, k), k, src.model);
      if (src.product && !a.product) throw new Error("no_product_area");
      const prompt = src.product
        ? compositePrompt({ scene: src.scene, productArea: a.product!, textArea: a.text, visible: a.visible })
        : scenePrompt({ subject: src.scene, vibe: "", textArea: a.text, productArea: null });
      const refs = src.product ? [src.product, ...src.styleRefs].slice(0, maxRefs(src.model)) : [];
      await Promise.all(Array.from({ length: n }, async (_, i) => {
        try { cell(i, { state: "ok", product: src.product, area: src.product ? a.product : null, image: await generate({ model: src.model, prompt, aspect: a.aspect, refs }) }); }
        catch (err) { cell(i, { state: "err", error: `${errText(err)}（最多已計費${ntdLabel(imageNtd(src.model))}）` }); }
      }));
    } catch (err) {
      // the layout could not be read: nothing was sent, nothing billed
      if (id === drawId) deps.view((v) => ({ ...v, cells: v.cells.map(() => ({ state: "err", error: `版面讀取失敗（${errText(err)}），未生成、未計費` })) }));
    }
  }

  /** Free: candidate `i` becomes the background of every picked size (a baked 16:9 master: each size cut around the
   *  asked product area, askedPlacements; else centred), contrast checked. */
  async function pick(i: number, cell: OkCell): Promise<boolean> {
    if (paidRuns) return false;
    if (applied?.cell === cell.image) { deps.view((v) => ({ ...v, picked: i })); return true; } // already on every size
    const bg = sceneBackground(cell.image, cell.product, mainOf(deps.current()).productImage, cell.area);
    const token = lane.claim();
    let before: number | null = null;
    deps.view((v) => { before = v.picked; return { ...v, picked: i, sizeJobs: {} }; });
    // an unreadable picture previews centred (free; 「套用到所有尺寸」 reads it again and says so if it still fails)
    const pic = bg.bgImageHasProduct && cell.area ? await pics.size(cell.image).catch(() => null) : null;
    // a plain scene under a product the program draws: grounding on
    const ok = await lane.runAs(token, (prev) => {
      if (pic && cell.area) {
        const sizes = selectedSizes(prev);
        return withMasterBackground(prev, { image: cell.image, area: cell.area }, askedPlacements(pic, cell.area, sizes), {}, sizes);
      }
      return { ...withSharedBackground(prev, bg), ...(!bg.bgImageHasProduct && prev.productImage ? { grounding: groundingOn(prev.grounding) } : {}) };
    }, deps.check, merge, failed("沒有換成這張場景，請再點一次。"));
    // the run on the design ends only when a preview replaces it; a failed one leaves both (its left sizes keep buttons)
    if (ok) { setApplied(null); deps.view((v) => ({ ...v, ...NO_APPLY })); }
    else if (lane.isLatest(token)) deps.view((v) => ({ ...v, picked: before }));
    return ok;
  }

  /** Paid: other picked sizes drawn on their own from the picked cell (otherSizesOf), or with `only` just those sizes
   *  「套用到所有尺寸」 could not crop (leftSizesOf, the main size included), applied while stillPicked holds.
   *  false = refused (nothing to draw, or a paid run is still in progress), nothing sent. */
  function drawOthers(cell: OkCell, src: SceneSource, mode: OtherSizesMode, only?: readonly PresetKey[]): Promise<boolean> {
    const sizesNow = (st: State) => (only ? leftSizesOf(st, cell, applied, only) : otherSizesOf(st, cell));
    if (!sizesNow(deps.current()).length) return Promise.resolve(false);
    return paid(() => drawOthersNow(cell, src, mode, sizesNow, !!only));
  }
  async function drawOthersNow(cell: OkCell, src: SceneSource, mode: OtherSizesMode, sizesNow: (st: State) => PresetKey[], ofRun: boolean): Promise<void> {
    const others = sizesNow(deps.current()), run = runOf(cell);
    const token = lane.claim();
    deps.view((v) => ({ ...v, sizeJobs: Object.fromEntries(others.map((k) => [k, SIZE_DRAWING])) }));
    const { pics, errs } = await drawOtherSizes(deps.current(), others, { src, picked: cell.image, mode }, { generate, areas });
    if (!lane.isLatest(token)) return; // a newer pick / draw owns the sizes now
    // what they were paid against changed while they were drawn (main picture / product replaced, size dropped):
    // those paid pictures are not applied -- say so per size
    const now = deps.current(), gone = !stillPicked(now, cell, run), live = selectedSizes(now);
    const billed = `（已計費${ntdLabel(imageNtd(otherSizesModel(src.model, mode)))}）`;
    const unused = Object.keys(pics).filter((k) => gone || !live.includes(k as PresetKey))
      .map((k) => [k, `${gone ? "主背景或商品已換" : "這個尺寸已取消"}，這張沒有套用${billed}`]);
    deps.view((v) => ({ ...v, sizeJobs: { ...errs, ...Object.fromEntries(unused) } }));
    if (gone || unused.length === Object.keys(pics).length) return;
    // a size leaves `left` only once its picture is applied (a failed contrast check keeps its button)
    // a size of the run whose drawing failed keeps what the run wrote (the master centred), never another size's picture
    const landed = await lane.runAs(token, (prev) => {
      if (!stillPicked(prev, cell, run)) return prev;
      const sizes = others.filter((k) => selectedSizes(prev).includes(k) && (!ofRun || pics[k]));
      return withSizeBackgrounds(prev, Object.fromEntries(sizes.flatMap((k) => (pics[k] ? [[k, pics[k]]] : []))), sizes);
    }, deps.check, (built, g) => ({ ...built, ...g.patch }), failed("其他尺寸的圖沒有套用，請再按一次。"));
    if (!landed) return;
    if (ofRun) keepPaid(cell.image, { own: pics });
    if (ofRun && applied?.cell === cell.image) setApplied({ ...applied, mains: [...applied.mains, ...Object.values(pics).map((p) => p!.image)] });
    deps.view((v) => ({ ...v, applied: ofRun ? applied : v.applied, left: v.left.filter((k) => !(k in pics) || unused.some(([u]) => u === k)) }));
  }

  /** Paid (最多 applyAllNtd): planMaster on the picked cell, then every picked size gets the master and its placement in
   *  one write (withMasterBackground), applied while stillPicked holds. A failure before there is a master applies
   *  nothing, pays nothing more and says what was billed. false = refused (not offered, or a paid run in progress). */
  function applyAll(cell: OkCell): Promise<boolean> {
    if (!applySizesOf(deps.current(), cell, applied).length) return Promise.resolve(false);
    return paid(() => applyAllNow(cell));
  }
  async function applyAllNow(cell: OkCell): Promise<void> {
    const token = lane.claim(), sizes = selectedSizes(deps.current());
    deps.view((v) => ({ ...v, applying: true, note: null, sizeJobs: {} })); // an earlier run stays until this one lands
    // what this picture already paid for is reused (re-pick, sizes added, a failed check): only what is new may cost
    let plan: MasterPlan;
    try {
      const mf = paidOf(cell.image)?.frame ?? await measureMaster(cell.image, cell.product, pics);
      keepPaid(cell.image, { frame: mf });
      plan = await placeSizes(mf, sizes, paidOf(cell.image)!.own, pics);
      keepPaid(cell.image, { own: plan.own });
    } catch (err) { deps.view((v) => ({ ...v, applying: false, note: errText(err) })); return; }
    if (!lane.isLatest(token)) return;
    const run = runOf(cell);
    if (!stillPicked(deps.current(), cell, run)) {
      deps.view((v) => ({ ...v, applying: false, note: "主背景或商品已換，沒有套用（量商品與擴圖最多已計費）" }));
      return;
    }
    const ok = await lane.runAs(token, (prev) => {
      if (!stillPicked(prev, cell, run)) return prev;
      const live = selectedSizes(prev);
      return withMasterBackground(prev, plan.master, plan.placed, plan.own, sizes.filter((k) => live.includes(k)));
    }, deps.check, merge, failed("沒有套用到所有尺寸，請再按一次。"));
    // every picture of the run counts as its main picture: any of its sizes may become the main size later
    if (ok) setApplied({ cell: cell.image, mains: [...run, plan.master.image, ...Object.values(plan.own).map((p) => p!.image)], sizes });
    // failed check: the design kept the earlier run (if any), so the view keeps it and its left sizes too
    deps.view((v) => ({ ...v, applying: false, applied, left: ok ? plan.left : v.left,
      note: ok ? plan.notes.join("；") || null : "沒有套用到所有尺寸（對比檢查失敗）；量商品與擴圖最多已計費" }));
  }

  /** Paid work that starts outside the flow and ends in candidates (AI 一鍵設計: the design call, then its scenes) holds
   *  the one paid slot for its whole span: the old candidates are cleared first and `drawHere` draws the new ones inside
   *  the slot. false = refused (another paid run holds it), nothing sent. */
  function hold(job: (drawHere: (st: State, n: number, src: SceneSource) => Promise<void>) => Promise<void>): Promise<boolean> {
    return paid(async () => { drawId++; lane.claim(); setApplied(null); paidFor.clear(); deps.view(() => EMPTY_VIEW); await job(drawNow); });
  }

  return { draw, pick, drawOthers, applyAll, hold, paidOf };
}
export type SceneFlow = ReturnType<typeof sceneFlow>;

// R4-D (operator 2026-11-27「照三點改」): the one scene flow behind AI 一鍵設計 and 畫面「AI 合成進場景」. Invariants:
// money is spent only on a priced button; every size of one design is the same scene; both entries run this module
// (steps/SceneFlow.tsx is its React side). R4-F1 (operator 2026-11-30): every candidate is a 16:9 picture with its own
// composition direction; with a product ONE paid candidate = generate -> measure the product -> outpaint the master
// canvas (master-crop.ts masterCanvas), so a click (free) puts that finished master on every size through its own
// placement and the preview IS the result. A size no crop holds is offered its own priced drawing (R4-D extend).
import { roleHeader } from "@/lib/ops-role";
import { fetchAwaitingCodex } from "@/lib/studio/codex-wait";
import { STUDIO_MODEL_OPTIONS, modelCompositesProduct, modelsFor, type ModelAspectRatio, type StudioModel } from "@/lib/studio/model-options";
import { boxOnPicture, compositePrompt, extendPrompt, ntdLabel, scenePrompt, type PicArea } from "./banner-design";
import { bannerLayout, loadImage, renderBannerLayers } from "./banner-layers";
import { reservedAreas } from "./banner-layout";
import { guardDrawn, type GuardResult, type PxBox } from "./design-colors";
import { guardLane, sameDrawInputs } from "./contrast-run";
import {
  PRESETS, groundingOn, leaveSize, mainOf, measureBackground, pictureAspect, sceneBackground, selectedSizes, variantOf, withMasterBackground, withSharedBackground,
  withSizeBackgrounds, type BakedPicture, type PresetKey, type State,
} from "./banner-state";
import { locateNtd } from "@/lib/studio/locate-product";
import { MASTER_KEY, masterCanvas, masterPlacements, type PxRect } from "./master-crop";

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
/** One candidate cell: drawing, drawn (with a product: the finished 16:9 master, `area` = the MEASURED product box as
 *  shares of it, `product` = the product picture it was drawn with; a plain scene: the picture, null, null), or failed
 *  (the message with the at-most-billed amount). */
export type SceneCell = { state: "wait" } | { state: "ok"; image: string; product: string | null; area: PicArea | null } | { state: "err"; error: string };
export type OkCell = Extract<SceneCell, { state: "ok" }>;
export interface FlowView { cells: SceneCell[]; picked: number | null; sizeJobs: Partial<Record<PresetKey, string>>; src: SceneSource | null }
export const EMPTY_VIEW: FlowView = { cells: [], picked: null, sizeJobs: {}, src: null };
export const SIZE_DRAWING = "生成中…";

const errText = (err: unknown) => (err instanceof Error ? err.message : String(err));
const TEXT_ELEMS = ["headline", "subtext", "price", "trust"] as const;

/** NT$ ceiling of measuring the product on a picture (lib/studio/locate-product.ts, the route's own call). */
export const LOCATE_NTD = locateNtd();
/** NT$ of one outpaint (bria-expand: the master canvas past the picture's edge). */
export const EXPAND_NTD = modelsFor("outpaint").find((m) => m.value === "bria-expand")?.costNt ?? 0;
/** NT$ of one candidate: with a product composited the most it spends (picture + measure + outpaint), else the picture. */
export const candidateNtd = (model: StudioModel, composited: boolean): number => imageNtd(model) + (composited ? LOCATE_NTD + EXPAND_NTD : 0);
/** `ntd` as printed on a candidate price: 「最多」 when a product is composited (the outpaint runs only when needed). */
export const candidateLabel = (ntd: number, composited: boolean): string => (composited ? `最多 ${ntdLabel(ntd).replace(/^約 /, "")}` : ntdLabel(ntd));

/** R4-F1: the composition direction candidate `i` adds to the shared prompt, so N candidates are N different pictures of
 *  the one scene (scene words, product area and text area stay the same). */
export const CANDIDATE_COMPOSITIONS = [
  "eye-level camera, soft key light from the left, props grouped low on the left side",
  "camera slightly above, looking down about 20 degrees, warm light from the right, props spread along the back",
  "low camera close to the surface, soft backlight with a rim on the product, few props and more open space",
  "wider framing that shows more of the place, daylight from a window behind, props in the foreground corners",
] as const;
export const withComposition = (prompt: string, i: number): string =>
  `${prompt} Composition of this version: ${CANDIDATE_COMPOSITIONS[i % CANDIDATE_COMPOSITIONS.length]}; the product position and the clear text area stay exactly as specified.`;

/** The picture work a product candidate needs (browser defaults below; the tests pass their own). */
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

/** Paid part of one product candidate after its picture: the product measured on `image`, the master canvas outpainted
 *  when it passes the picture (masterCanvas). Throws naming `billed` (the picture's charge first) plus what it ran. */
export async function finishMaster(image: string, product: string | null, pics: PictureOps, billed: string[]):
  Promise<{ image: string; area: PicArea; w: number; h: number }> {
  const fail = (what: string, err?: unknown) => new Error(`${what}${err ? `（${errText(err)}）` : ""}；最多已計費${billed.join("＋")}`);
  let W: number, H: number;
  try { ({ w: W, h: H } = await pics.size(image)); } catch (err) { throw fail("讀不到生成的圖", err); }
  billed.push(`量商品${ntdLabel(LOCATE_NTD)}`);
  let a: PicArea;
  try { a = await pics.locate(image, product); } catch (err) { throw fail("量不到商品", err); }
  let box: PxRect = { x: a.x0 * W, y: a.y0 * H, w: (a.x1 - a.x0) * W, h: (a.y1 - a.y0) * H };
  const plan = masterCanvas(W, H, box);
  if (!plan) throw fail("量到的商品框不在圖上");
  let master = image;
  if (plan.expand) {
    const c = plan.expand;
    billed.push(`擴圖${ntdLabel(EXPAND_NTD)}`);
    let got: { w: number; h: number };
    try { master = await pics.expand(await pics.crop(image, { x: 0, y: 0, w: W, h: H }), c); got = await pics.size(master); }
    catch (err) { throw fail("底圖擴圖失敗", err); }
    const k = got.w / c.W; // bria shrinks a canvas over 5000 px: follow its scale
    box = { x: (box.x + c.x) * k, y: (box.y + c.y) * k, w: box.w * k, h: box.h * k }; W = got.w; H = got.h;
  }
  return { image: master, area: { x0: box.x / W, y0: box.y / H, x1: (box.x + box.w) / W, y1: (box.y + box.h) / H }, w: W, h: H };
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

/** Size `k` still shows picked cell `cell` (its master, product baked in) and the product on the page is the one it was
 *  drawn with (a 換圖 after the pick must not pay for the old product). Checked when the button is offered and again
 *  before the paid pictures apply. */
function stillShows(st: State, cell: OkCell, k: PresetKey): boolean {
  const v = variantOf(st, k);
  return !!cell.product && cell.product === mainOf(st).productImage && v.bgImage === cell.image && v.bgImageHasProduct;
}

/** The flow's actions on the page's state (`current` / `apply`) and its own view. Picks and other-size runs share one
 *  guardLane: the newest claim wins (contrast-run.ts), so an older pick's late pictures are dropped. `blocked` = why a
 *  product candidate (it also measures and outpaints) may not run on this account; null / absent = it may. */
export function sceneFlow(deps: {
  current(): State; apply(fn: (prev: State) => State): void; view(fn: (v: FlowView) => FlowView): void;
  check(st: State): Promise<GuardResult>; generate?: Generate; areas?: DrawnAreas; pictures?: PictureOps;
  blocked?(src: SceneSource): string | null;
}) {
  const generate = deps.generate ?? generateBgPicture, areas = deps.areas ?? drawnAreas, pics = deps.pictures ?? browserPictures;
  const lane = guardLane<State, GuardResult>({ same: sameDrawInputs, current: deps.current, apply: deps.apply });
  const merge = (built: State, g: GuardResult): State => ({ ...built, ...g.patch, error: null });
  const failed = (what: string) => (prev: State, err: unknown): State => ({ ...prev, error: `對比檢查失敗（${errText(err)}）：${what}` });
  let drawId = 0, paidRuns = 0;
  // per candidate master: its px size, and the sizes drawn on their own for it (paid). Kept until new candidates are
  // drawn, so a re-pick, another candidate and back, or a failed check never drops or re-buys what was paid.
  const sizeOf = new Map<string, { w: number; h: number }>();
  const ownFor = new Map<string, Partial<Record<PresetKey, BakedPicture>>>();
  const forget = () => { sizeOf.clear(); ownFor.clear(); };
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

  /** Paid: `n` 16:9 candidates (MASTER_KEY's layout), each with its own composition direction; with a product each one
   *  is finished into its master (finishMaster). false = refused (a paid run is still in progress), nothing sent. */
  function draw(st: State, n: number, src: SceneSource): Promise<boolean> { return paid(() => drawNow(st, n, src)); }
  async function drawNow(st: State, n: number, src: SceneSource): Promise<void> {
    // refused before anything changes: the candidates already on the page stay
    const blocked = src.product ? deps.blocked?.(src) ?? null : null;
    if (blocked) { deps.apply((prev) => ({ ...prev, error: `${blocked}（合成商品要量商品、擴圖），未生成、未計費` })); return; }
    const id = ++drawId;
    lane.claim(); // a pick still checking or other sizes still drawing belong to the old candidates
    forget();
    deps.view(() => ({ ...EMPTY_VIEW, cells: Array.from({ length: n }, () => ({ state: "wait" })), src }));
    const cell = (i: number, c: SceneCell) => { if (id === drawId) deps.view((v) => ({ ...v, cells: v.cells.map((x, j) => (j === i ? c : x)) })); };
    const all = (error: string) => { if (id === drawId) deps.view((v) => ({ ...v, cells: v.cells.map(() => ({ state: "err", error })) })); };
    let a: Awaited<ReturnType<DrawnAreas>>;
    try {
      a = await areas(variantOf(mainOf(st), MASTER_KEY), MASTER_KEY, src.model);
      if (src.product && !a.product) throw new Error("no_product_area");
    } catch (err) { all(`版面讀取失敗（${errText(err)}），未生成、未計費`); return; } // nothing was sent
    const prompt = src.product
      ? compositePrompt({ scene: src.scene, productArea: a.product!, textArea: a.text, visible: a.visible })
      : scenePrompt({ subject: src.scene, vibe: "", textArea: a.text, productArea: null });
    const refs = src.product ? [src.product, ...src.styleRefs].slice(0, maxRefs(src.model)) : [];
    await Promise.all(Array.from({ length: n }, async (_, i) => {
      let image: string;
      try { image = await generate({ model: src.model, prompt: withComposition(prompt, i), aspect: a.aspect, refs }); }
      catch (err) { cell(i, { state: "err", error: `${errText(err)}（最多已計費${ntdLabel(imageNtd(src.model))}）` }); return; }
      if (!src.product) { cell(i, { state: "ok", image, product: null, area: null }); return; }
      try {
        const mf = await finishMaster(image, src.product, pics, [`圖片${ntdLabel(imageNtd(src.model))}`]);
        if (id === drawId) sizeOf.set(mf.image, { w: mf.w, h: mf.h });
        cell(i, { state: "ok", image: mf.image, product: src.product, area: mf.area });
      } catch (err) { cell(i, { state: "err", error: errText(err) }); }
    }));
  }

  /** Free: candidate `i` becomes the background of every picked size -- its master through each size's own placement
   *  (masterPlacements; a size no crop holds shows it centred and is offered its own drawing, leftOf), a plain scene
   *  centred -- contrast checked. */
  async function pick(i: number, cell: OkCell): Promise<boolean> {
    if (paidRuns) return false;
    // already on every picked size: clicking it again keeps each size's drag / zoom; else it is put on all of them anew
    const now = deps.current();
    if (selectedSizes(now).every((k) => stillShows(now, cell, k))) { deps.view((v) => ({ ...v, picked: i })); return true; }
    const bg = sceneBackground(cell.image, cell.product, mainOf(deps.current()).productImage, cell.area);
    const token = lane.claim();
    let before: number | null = null;
    deps.view((v) => { before = v.picked; return { ...v, picked: i, sizeJobs: {} }; });
    // an unreadable master shows centred on every size (free)
    const pic = bg.bgImageHasProduct && cell.area
      ? sizeOf.get(cell.image) ?? await pics.size(cell.image).then((p) => { sizeOf.set(cell.image, p); return p; }).catch(() => null)
      : null;
    const ok = await lane.runAs(token, (prev) => {
      if (pic && cell.area) {
        const sizes = selectedSizes(prev);
        return withMasterBackground(prev, { image: cell.image, area: cell.area }, masterPlacements(pic, cell.area, sizes).placed, ownFor.get(cell.image) ?? {}, sizes);
      }
      // a plain scene under a product the program draws: grounding on
      return { ...withSharedBackground(prev, bg), ...(!bg.bgImageHasProduct && prev.productImage ? { grounding: groundingOn(prev.grounding) } : {}) };
    }, deps.check, merge, failed("沒有換成這張場景，請再點一次。"));
    if (!ok && lane.isLatest(token)) deps.view((v) => ({ ...v, picked: before }));
    return ok;
  }

  /** The picked sizes no crop of `cell`'s master holds that still show it (centred) -- offered their own priced drawing. */
  function leftOf(st: State, cell: SceneCell | undefined): PresetKey[] {
    if (!cell || cell.state !== "ok" || !cell.area) return [];
    const pic = sizeOf.get(cell.image);
    if (!pic) return [];
    return masterPlacements(pic, cell.area, selectedSizes(st)).left.filter((k) => stillShows(st, cell, k));
  }

  /** Sizes picked after `cell` was clicked (Codex R4-F1 F1) while it is still on the design (some picked size shows its
   *  master): they hold neither a picture nor a placement of their own (withMasterBackground writes one for every size it
   *  ran over), so they borrow the main size's -- which may be its own drawing (R4-G). placeAdded gives them the master. */
  function addedOf(st: State, cell: SceneCell | undefined): PresetKey[] {
    if (!cell || cell.state !== "ok" || !cell.area || !sizeOf.get(cell.image)) return [];
    const sel = selectedSizes(st);
    if (!sel.some((k) => stillShows(st, cell, k))) return [];
    const m = leaveSize(st), own = (k: PresetKey) => m.sizeOverrides[k]?.bgImage !== undefined || m.sizeOverrides[k]?.bgImgScale !== undefined;
    return sel.filter((k) => k !== m.preset && !own(k));
  }
  /** Free: the addedOf sizes get their own placement on `cell`'s master (a size no crop holds: centred, then leftOf);
   *  every other size keeps what it shows now (its placement, drag included, or its own drawn picture). */
  async function placeAdded(cell: OkCell): Promise<boolean> {
    const pic = sizeOf.get(cell.image), area = cell.area;
    if (paidRuns || !pic || !area || !addedOf(deps.current(), cell).length) return false;
    return lane.runAs(lane.claim(), (prev) => {
      const added = addedOf(prev, cell), sizes = selectedSizes(prev);
      if (!added.length) return prev;
      const placed: Partial<Record<PresetKey, Pick<State, "bgImgScale" | "bgImgX" | "bgImgY">>> = masterPlacements(pic, area, added).placed;
      const own: Partial<Record<PresetKey, BakedPicture>> = {};
      for (const k of sizes) {
        if (added.includes(k)) continue;
        const v = variantOf(prev, k);
        if (v.bgImage === cell.image) placed[k] = { bgImgScale: v.bgImgScale, bgImgX: v.bgImgX, bgImgY: v.bgImgY };
        else if (v.bgImage && v.bgImageHasProduct) own[k] = { image: v.bgImage, area: v.bgProductArea };
      }
      return withMasterBackground(prev, { image: cell.image, area }, placed, own, sizes);
    }, deps.check, merge, failed("新加的尺寸沒有套用這張，請再按一次。"));
  }

  /** Paid: the leftOf sizes drawn on their own from the picked master (R4-D extend), each applied while it still shows
   *  that master. false = refused (nothing to draw, or a paid run is still in progress), nothing sent. */
  function drawOthers(cell: OkCell, src: SceneSource, mode: OtherSizesMode): Promise<boolean> {
    if (!leftOf(deps.current(), cell).length) return Promise.resolve(false);
    return paid(() => drawOthersNow(cell, src, mode));
  }
  async function drawOthersNow(cell: OkCell, src: SceneSource, mode: OtherSizesMode): Promise<void> {
    const others = leftOf(deps.current(), cell);
    const token = lane.claim();
    deps.view((v) => ({ ...v, sizeJobs: Object.fromEntries(others.map((k) => [k, SIZE_DRAWING])) }));
    const { pics: drawn, errs } = await drawOtherSizes(deps.current(), others, { src, picked: cell.image, mode }, { generate, areas });
    if (!lane.isLatest(token)) return; // a newer pick / draw owns the sizes now
    // what they were paid against changed while they were drawn (master / product replaced, size dropped): those paid
    // pictures are not applied -- say so per size
    const now = deps.current(), live = selectedSizes(now);
    const billed = `（已計費${ntdLabel(imageNtd(otherSizesModel(src.model, mode)))}）`;
    const unused = new Map((Object.keys(drawn) as PresetKey[]).filter((k) => !live.includes(k) || !stillShows(now, cell, k))
      .map((k) => [k, `${live.includes(k) ? "主背景或商品已換" : "這個尺寸已取消"}，這張沒有套用${billed}`]));
    deps.view((v) => ({ ...v, sizeJobs: { ...errs, ...Object.fromEntries(unused) } }));
    const use = (Object.keys(drawn) as PresetKey[]).filter((k) => !unused.has(k));
    if (!use.length) return;
    const picsOf = (ks: readonly PresetKey[]) => Object.fromEntries(ks.map((k) => [k, drawn[k]!])) as Partial<Record<PresetKey, BakedPicture>>;
    const landed = await lane.runAs(token, (prev) => {
      const sizes = use.filter((k) => selectedSizes(prev).includes(k) && stillShows(prev, cell, k));
      return sizes.length ? withSizeBackgrounds(prev, picsOf(sizes), sizes) : prev;
    }, deps.check, (built, g) => ({ ...built, ...g.patch }), failed("其他尺寸的圖沒有套用，請再按一次。"));
    if (landed) ownFor.set(cell.image, { ...ownFor.get(cell.image), ...picsOf(use) });
  }

  /** Paid work that starts outside the flow and ends in candidates (AI 一鍵設計: the design call, then its scenes) holds
   *  the one paid slot for its whole span: the old candidates are cleared first and `drawHere` draws the new ones inside
   *  the slot. false = refused (another paid run holds it), nothing sent. */
  function hold(job: (drawHere: (st: State, n: number, src: SceneSource) => Promise<void>) => Promise<void>): Promise<boolean> {
    return paid(async () => { drawId++; lane.claim(); forget(); deps.view(() => EMPTY_VIEW); await job(drawNow); });
  }

  return { draw, pick, leftOf, addedOf, placeAdded, drawOthers, hold };
}
export type SceneFlow = ReturnType<typeof sceneFlow>;

// R4-D (operator 2026-11-27「照三點改」): the one scene flow behind AI 一鍵設計 and 畫面「AI 合成進場景」. Invariants:
// money is spent only on a priced button; every size of one design is the same scene; both entries run this module
// (steps/SceneFlow.tsx is its React side). R4-H (operator 2026-11-30「沒有要擴圖!!!! 只有要生成16:9的圖!!!!」): a candidate
// is ONE generated 16:9 picture with its own composition direction (+ with a product one paid measure of it); nothing is
// ever outpainted. A click (free) puts that picture on every size through its own crop (master-crop.ts); a size no crop
// holds is offered its own priced drawing (R4-D extend).
import { roleHeader } from "@/lib/ops-role";
import { fetchAwaitingCodex } from "@/lib/studio/codex-wait";
import { STUDIO_MODEL_OPTIONS, modelCompositesProduct, type ModelAspectRatio, type StudioModel as LibModel, type StudioModelOption } from "@/lib/studio/model-options";
import type { BannerModel as StudioModel } from "./banner-state";
type BannerOption = Omit<StudioModelOption, "value"> & { value: StudioModel };
import { boxOnPicture, compositePrompt, extendPrompt, guideBasePrompt, ntdLabel, refinePrompt, scenePrompt, type PicArea } from "./banner-design";
import { bannerLayout, loadImage, renderBannerLayers } from "./banner-layers";
import { reservedAreas } from "./banner-layout";
import { guardDrawn, type GuardResult, type PxBox } from "./design-colors";
import { guardLane, sameDrawInputs } from "./contrast-run";
import {
  PRESETS, groundingOn, leaveSize, mainOf, measureBackground, pictureAspect, sceneBackground, sceneTextOf, selectedSizes, variantOf, withMasterBackground, withMasterOnSizes, withSharedBackground,
  withSizeBackgrounds, type BakedPicture, type PresetKey, type State,
} from "./banner-state";
import { locateNtd } from "@/lib/studio/locate-product";
import { friendlyImageError } from "@/lib/studio/image-errors";
import { MASTER_KEY, MASTER_TARGET, masterPlacements, type PxRect } from "./master-crop";

/** FREE models: the catalog's operatorOnly rows (image-models.js), drawn by the owner's laptop worker through
 *  lib/tarot/codex-bridge.ts -- owner only, 0 NT$, one picture at a time (one worker / one GPU), each centre-cropped to the
 *  asked ratio, a product placed by the layout guide. Two kinds share every rule below and differ in their words only:
 *  GPT 訂閱 (operator 2026-11-30: 「按鍵 > GPT 生成 > 傳到 banner > 編輯或接受」, codex-image on her ChatGPT plan) and
 *  筆電 (R4-N, operator 2026-12-03: 「本機生圖的所有模型都要加入, 並註明其特色」, local ComfyUI on her GPU). */
export const SUBSCRIPTION_MODEL: StudioModel = "codex-image";
export const SUBSCRIPTION_LABEL = "GPT 訂閱生圖";
export const SUBSCRIPTION_GROUP = "GPT 訂閱";
/** Banner-only trait under the GPT 訂閱 button (R4-N 2; the catalog's own note serves the other tools). */
export const SUBSCRIPTION_NOTE = "打光照片、參考圖細節、人像不變最好";
/** The catalog group of the laptop's local models (image-models.js). */
export const LAPTOP_GROUP = "筆電（免費）";
const BANNER_OPTIONS: BannerOption[] = [...STUDIO_MODEL_OPTIONS];
const rowOf = (m: StudioModel) => BANNER_OPTIONS.find((o) => o.value === m);
export const isSubscription = (m: StudioModel): boolean => m === SUBSCRIPTION_MODEL;
/** Owner only and 0 NT$ (GPT 訂閱 or 筆電). */
export const isFree = (m: StudioModel): boolean => !!rowOf(m)?.operatorOnly;
export const isLaptop = (m: StudioModel): boolean => isFree(m) && rowOf(m)?.group === LAPTOP_GROUP;
/** The word a free model's price / bill is said with. */
const freeWord = (m: StudioModel): string => (isSubscription(m) ? "訂閱" : "筆電");
/** The model's reference-picture limits. */
export const bannerMaxRefs = (model: StudioModel): number => rowOf(model)?.maxRefs ?? 0;
const minRefs = (model: StudioModel): number => rowOf(model)?.minRefs ?? 0;
/** Only inside the banner is a free model that takes a reference a product compositor (PRODUCT_COMPOSITE_MODELS stays as
 *  it is for the other tools). */
export const bannerComposites = (m: StudioModel): boolean => (isFree(m) && bannerMaxRefs(m) >= 1) || modelCompositesProduct(m as LibModel);
/** Can `m` draw a candidate here: with a product it must composite it (a free model never falls back to a paid one, so
 *  one that cannot -- Z-Image -- is not offered); without one it must draw from words alone (Qwen-Image-Edit needs a
 *  reference). Paid rows that do not composite stay listed: they hand the product to Nano Banana 2, priced on the button. */
const offered = (m: BannerOption, product: boolean): boolean => (product ? !isFree(m.value) || bannerComposites(m.value) : (m.minRefs ?? 0) === 0);
const rank = (m: StudioModel) => (isSubscription(m) ? 0 : isLaptop(m) ? 1 : 2);
/** The banner's image models: the free ones only for the owner, as their own groups listed first (GPT 訂閱, then 筆電),
 *  each with its trait (`note`); `product` = a product is composited (the candidates' references). */
export const bannerModels = (owner: boolean, product = false) => BANNER_OPTIONS.filter((m) => (owner || !isFree(m.value)) && offered(m, product))
  .map((m) => (isSubscription(m.value) ? { ...m, label: SUBSCRIPTION_LABEL, group: SUBSCRIPTION_GROUP, note: SUBSCRIPTION_NOTE } : m))
  .sort((a, b) => rank(a.value) - rank(b.value));
export const modelLabel = (m: StudioModel): string => (isSubscription(m) ? SUBSCRIPTION_LABEL : rowOf(m)?.label ?? m);
/** The 圖片模型 group button `m` sits under. */
export const modelGroup = (m: StudioModel): string => (isSubscription(m) ? SUBSCRIPTION_GROUP : rowOf(m)?.group ?? "Google+");
/** The price on a model button: a free model's 「訂閱，0 元」/「筆電，0 元」, else NT$. */
export const modelPrice = (m: StudioModel): string => (isFree(m) ? `${freeWord(m)}，0 元` : `NT$${rowOf(m)?.costNt ?? 0}`);
/** How a product candidate of `m` takes the layout guide (image-models.js `layoutGuide`): "reference" = [product, guide]
 *  and the `guided` words (GPT); "base" = [guide] alone, edited into the scene (guideBasePrompt; the laptop edit models);
 *  null = no guide (paid rows: a percentage in the words, overDraw). */
export const guideUse = (m: StudioModel): "reference" | "base" | null => rowOf(m)?.layoutGuide ?? null;
/** Where a model that cannot run a job goes: the same kind (a laptop model to a laptop model, so free stays free), else
 *  Nano Banana 2. `refs` = the job sends references. */
const fallbackFor = (m: StudioModel, refs: boolean): StudioModel =>
  isLaptop(m) ? (refs ? "laptop-qwen-edit" : "laptop-zimage") : refs ? "nano-banana-2" : m;

/** NT$ of one picture from `model` (the 圖片模型 button's price). */
export const imageNtd = (model: StudioModel): number => BANNER_OPTIONS.find((m) => m.value === model)?.costNt ?? 0;
/** What a failed picture of `model` cost, in the words of a card / tooltip. */
const atMostBilled = (model: StudioModel): string => (isFree(model) ? `${freeWord(model)}，未計費` : `最多已計費${ntdLabel(imageNtd(model))}`);
const pictureBilled = (model: StudioModel): string => (isFree(model) ? `圖片 0 元（${freeWord(model)}）` : `圖片${ntdLabel(imageNtd(model))}`);
const maxRefs = bannerMaxRefs;

/** One picture from the studio route at `o.aspect`. A free model draws its own sizes (GPT 1536x1024, 筆電 1344x768...): its picture is
 *  centre-cropped to the asked ratio HERE, the one door every banner picture goes through (candidates, sizes drawn on their
 *  own, the single background) -- crop only, never a fill or an outpaint (R4-H). Throws the route's message on failure. */
export async function generateBgPicture(o: { model: StudioModel; prompt: string; aspect: ModelAspectRatio; refs?: string[] }): Promise<string> {
  const image = await generateRaw(o);
  if (!isFree(o.model)) return image;
  const { w, h } = await pictureSize(image), r = cropToRatio(w, h, ratioOf(o.aspect));
  return r ? cropPicture(image, r) : image;
}
async function generateRaw(o: { model: StudioModel; prompt: string; aspect: ModelAspectRatio; refs?: string[] }): Promise<string> {
  const res = await fetchAwaitingCodex("/api/tools/studio/generate", {
    method:  "POST",
    headers: { "Content-Type": "application/json", ...roleHeader("operator") },
    // the banner's references are always what the new picture shows (product, style, the picked scene): never an edit target
    body:    JSON.stringify({ model: o.model, prompt: o.prompt, referenceImages: o.refs ?? [], aspectRatio: o.aspect, refRole: "subject" }),
  }, isLaptop(o.model) ? { waitingText: LAPTOP_WAITING } : undefined);
  const data = await res.json() as { ok: boolean; image?: string; error?: string; code?: string };
  // a 4xx without a provider code = the route refused the request itself (bad refs, role...): no model ran, nothing billed
  if (!data.ok || !data.image) throw Object.assign(new Error(data.error ?? "generation_failed"),
    { code: data.code, unbilled: res.status >= 400 && res.status < 500 && !data.code });
  return data.image;
}
/** The waiting pill of a laptop picture (the default one says Codex); the minutes = codex-bridge.ts COMFY_LEASE_MS. */
export const LAPTOP_WAITING = "筆電繪製中，最多約 8 分鐘…";
/** A failed picture's own code (the route's `code`, else its message) and what it cost. */
const codeOf = (err: unknown): string => (err as { code?: string }).code ?? errText(err);
const billedOf = (err: unknown, model: StudioModel): string => ((err as { unbilled?: boolean }).unbilled ? "未計費" : atMostBilled(model));
/** A free model's laptop worker draws one picture at a time (one Codex session / one GPU) and drops a job queued over
 *  4 min (codex-bridge QUEUE_WAIT_MS): its pictures are sent one after another; paid models in parallel. */
async function eachPicture<T, R>(model: StudioModel, xs: readonly T[], f: (x: T, i: number) => Promise<R>): Promise<R[]> {
  if (!isFree(model)) return Promise.all(xs.map(f));
  const out: R[] = [];
  for (let i = 0; i < xs.length; i++) out.push(await f(xs[i], i));
  return out;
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

/** The model a product composite runs on: the picked one when it places a product as an object, else fallbackFor (a
 *  laptop model: Qwen-Image-Edit, still free; any other: Nano Banana 2). */
export const compositeModel = (m: StudioModel): StudioModel => (bannerComposites(m) ? m : fallbackFor(m, true));
/** The model the candidates run on: compositeModel with a product; without one, a model that needs a reference
 *  (Qwen-Image-Edit) hands the words-only picture to its own kind (Z-Image). */
export const sceneModelOf = (m: StudioModel, product: boolean): StudioModel => (product ? compositeModel(m) : minRefs(m) > 0 ? fallbackFor(m, false) : m);

/** How the other sizes are drawn. "extend" (default): the picked picture + the product as references, the same scene
 *  redrawn at each ratio. "regenerate": the product composited into the scene WORDS again (pre-R4-D) -- kept only for
 *  R4-C to compare both once; the page reads `?otherSizes=regenerate`. */
export type OtherSizesMode = "extend" | "regenerate";
/** The model other sizes run on: extending takes two references (picture, product), so a one-reference model
 *  (FLUX Kontext) hands it to Nano Banana 2 (a laptop one to Qwen-Image-Edit: fallbackFor). */
export const otherSizesModel = (model: StudioModel, mode: OtherSizesMode): StudioModel =>
  mode === "regenerate" || maxRefs(model) >= 2 ? model : fallbackFor(model, true);
/** The price on 「生成其他 N 個尺寸」: one picture per other size. */
export const otherSizesNtd = (n: number, model: StudioModel, mode: OtherSizesMode): number => n * imageNtd(otherSizesModel(model, mode));
/** A price in the words of a button: a free model's pictures are 0 NT$ and say so. */
const priceWords = (model: StudioModel, ntd: number): string => (isFree(model) ? `${freeWord(model)}，0 元` : ntdLabel(ntd));
export const otherSizesPrice = (n: number, model: StudioModel, mode: OtherSizesMode): string =>
  priceWords(otherSizesModel(model, mode), otherSizesNtd(n, model, mode));
/** The calls behind 「生成其他 N 個尺寸」, one by one (useViewerMoney calls: a customer is charged per call). */
export const otherSizesCalls = (n: number, model: StudioModel, mode: OtherSizesMode): number[] => Array(n).fill(imageNtd(otherSizesModel(model, mode)));
export const otherSizesLabel = (n: number, model: StudioModel, mode: OtherSizesMode): string => `生成其他 ${n} 個尺寸（${otherSizesPrice(n, model, mode)}）`;

/** What the candidates are drawn from. `model` is already the one that runs (compositeModel with a product). */
export interface SceneSource { scene: string; product: string | null; model: StudioModel; styleRefs: string[] }
/** R4-L invariant 7: THE source of a candidate, for both entries (AI 一鍵設計, 畫面「AI 合成進場景」) and for either model --
 *  the subscription one differs from a paid one in `model` only. */
export function sceneSourceOf(st: State): SceneSource {
  const m = mainOf(st);
  return { scene: sceneTextOf(m), product: m.productImage, model: sceneModelOf(m.aiBgModel, !!m.productImage), styleRefs: styleRefsOf(m) };
}
/** The style reference the 參考圖 switch holds (product first, so it only rides a model's spare slots: candidateRefs). */
export const styleRefsOf = (st: State): string[] => (st.aiBgRefMode === "ref" && st.aiBgRefImage ? [st.aiBgRefImage] : []);
/** 對話調整 redraws `cell` on the model picked NOW, from what that cell was drawn with. It sends [that picture, product]
 *  as references: a model taking fewer than 2 (FLUX Kontext / dev = img2img that drifts, schnell / ideogram none) hands
 *  it to Nano Banana 2 -- the otherSizesModel rule -- so the button's price is the model that runs. */
export function refineSource(src: SceneSource, cell: OkCell, st: State): SceneSource {
  const m = mainOf(st).aiBgModel;
  return { ...src, product: cell.product, model: otherSizesModel(cell.product ? compositeModel(m) : m, "extend") };
}
/** One candidate cell: drawing, drawn (the 16:9 picture; with a product `area` = the MEASURED product box as shares of
 *  it, `product` = the product picture it was drawn with; a plain scene: null, null), or failed (`error` = plain 繁中 with
 *  what was billed, `code` = the route's own code, shown only as a tooltip). */
export type SceneCell = { state: "wait" } | { state: "ok"; image: string; product: string | null; area: PicArea | null } | { state: "err"; error: string; code?: string };
export type OkCell = Extract<SceneCell, { state: "ok" }>;
export interface FlowView { cells: SceneCell[]; picked: number | null; sizeJobs: Partial<Record<PresetKey, string>>; src: SceneSource | null }
export const EMPTY_VIEW: FlowView = { cells: [], picked: null, sizeJobs: {}, src: null };
export const SIZE_DRAWING = "生成中…";

const errText = (err: unknown) => (err instanceof Error ? err.message : String(err));
const TEXT_ELEMS = ["headline", "subtext", "price", "trust"] as const;

/** NT$ ceiling of measuring the product on a picture (lib/studio/locate-product.ts, the route's own call). */
export const LOCATE_NTD = locateNtd();
/** NT$ of one candidate: the picture, + measuring the product when one is composited. */
export const candidateNtd = (model: StudioModel, composited: boolean): number => imageNtd(model) + (composited ? LOCATE_NTD : 0);
/** The price on a candidate button for `n` pictures: a paid model's NT$, a free one's 「訂閱，0 元」/「筆電，0 元」 (+ the
 *  product measure, which is billed whatever draws the picture). */
/** The calls behind `n` candidates, one by one: each picture, and each product measure when one is composited. */
export const candidateCalls = (model: StudioModel, composited: boolean, n = 1): number[] =>
  [...Array(n).fill(isFree(model) ? 0 : imageNtd(model)), ...(composited ? Array(n).fill(LOCATE_NTD) : [])];
export const candidatesLabel = (model: StudioModel, composited: boolean, n = 1): string =>
  !isFree(model) ? ntdLabel(n * candidateNtd(model, composited))
    : composited ? `${freeWord(model)}，0 元＋量商品${ntdLabel(n * LOCATE_NTD)}` : `${freeWord(model)}，0 元`;

/** The one wording of a failed candidate step (no provider codes on the card; the code goes to the tooltip). */
export function plainError(code: string): string {
  if (/429|rate.?limit|too many/i.test(code)) return "服務忙線，請稍後再試";
  if (/timeout|timed out|逾時/i.test(code)) return "生成逾時，請再試一次";
  if (/no_credits|點數不足/.test(code)) return "點數不足";
  if (/content_policy|moderation|refus|safety|內容安全/i.test(code)) return "內容被模型拒絕，請調整描述後再試";
  if (code === "product_not_found") return "圖上找不到商品";
  // a free model's own reasons (筆電沒開、額度用完、顯示卡忙、記憶體不足、只限擁有者…) are the operator's to act on: say them
  if (/^(codex|sub|laptop)_/.test(code)) return friendlyImageError(code);
  return "生成失敗";
}

/** How much taller than asked a model draws the product: Nano Banana / FLUX 2-2.4x (handoffs/2026-11-26-banner-pro-design/
 *  t2/run2/run.json). A free model (GPT image, the laptop's) gets the layout guide instead (candidateRefsFor): it is asked
 *  the target itself. The measured box still decides every crop. */
const overDraw = (model: StudioModel): number => (guideUse(model) ? 1 : 2.2);
/** R4-H: the product area a product candidate ASKS for -- MASTER_TARGET.h / overDraw tall around MASTER_TARGET's centre,
 *  the layout's column kept, so it lands near 45%. The shown band is told the same height x 2 (zoning asks half of it).
 *  The measured box decides every crop. */
export const askedProductH = (model: StudioModel): number => MASTER_TARGET.h / overDraw(model);
export function askedZone(a: PicArea, visible: PicArea, model: StudioModel): { productArea: PicArea; visible: PicArea } {
  // centred on MASTER_TARGET, not on the layout's product column (operator 2026-11-30: 「商品位置都靠太右邊」); the
  // column's width is kept
  const h = askedProductH(model), cy = MASTER_TARGET.cy, half = (a.x1 - a.x0) / 2, cx = Math.min(Math.max(MASTER_TARGET.cx, half), 1 - half);
  return { productArea: { x0: cx - half, x1: cx + half, y0: cy - h / 2, y1: cy + h / 2 }, visible: { ...visible, y0: cy - h, y1: cy + h } };
}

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

/** R4-L invariant 7: the prompt every candidate of `src` is drawn from (before its composition direction) and its reference
 *  pictures -- AI 一鍵設計, 畫面「AI 合成進場景」 and 對話調整 all send these; only `src.model` differs between models. */
export function candidatePrompt(src: SceneSource, a: Awaited<ReturnType<DrawnAreas>>): string {
  if (!src.product) return scenePrompt({ subject: src.scene, vibe: "", textArea: a.text, productArea: null });
  const zone = { scene: src.scene, textArea: a.text, ...askedZone(a.product!, a.visible, src.model) }, use = guideUse(src.model);
  return use === "base" ? guideBasePrompt(zone) : compositePrompt({ ...zone, guided: use === "reference" });
}
export const candidateRefs = (src: SceneSource): string[] => (src.product ? [src.product, ...src.styleRefs].slice(0, maxRefs(src.model)) : []);

/** The picture work a product candidate needs (browser defaults below; the tests pass their own). */
export interface PictureOps {
  size(src: string): Promise<{ w: number; h: number }>;
  /** Paid (LOCATE_NTD): the product's box on `image`, shares of it. Throws the route's message. */
  locate(image: string, product: string | null): Promise<PicArea>;
  /** Free: `image` centre-cropped to 16:9 (crop only -- never a fill or an outpaint); the same picture when it already is. */
  to169(image: string): Promise<string>;
  /** Free: a `aspect` layout guide -- `product` (its see-through margin trimmed) `target.h` of the height tall, centred at
   *  (`target.cx`, `target.cy`), on plain grey. Sent to GPT as image 2 (banner-design GUIDED). */
  layoutGuide(product: string, target: { cx: number; cy: number; h: number }, aspect: ModelAspectRatio): Promise<string>;
}
/** Width of every layout guide (px; height from the aspect). The larger of 2048 and the widest picture a model draws
 *  (laptop engine run.py SIZES: 1344 at 16:9), so the product pasted on it keeps as many pixels as the edit can use. */
export const LAYOUT_GUIDE_W = 2048;
/** "16:9" -> 16/9. */
export const ratioOf = (aspect: string): number => { const [a, b] = aspect.split(":").map(Number); return a > 0 && b > 0 ? a / b : 16 / 9; };
/** The centred 16:9 crop of a w x h picture, or null when it already is 16:9 (within 1%). */
export const crop169 = (w: number, h: number): PxRect | null => cropToRatio(w, h, 16 / 9);
/** The centred crop of a w x h picture to ratio `t`, or null when it already is (within 1%). */
export function cropToRatio(w: number, h: number, t: number): PxRect | null {
  const r = w / h;
  if (Math.abs(r - t) / t < 0.01) return null;
  if (r > t) { const cw = Math.round(h * t); return { x: Math.round((w - cw) / 2), y: 0, w: cw, h }; }
  const ch = Math.round(w / t);
  return { x: 0, y: Math.round((h - ch) / 2), w, h: ch };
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
  async locate(image, product) {
    const { w, h } = await pictureSize(image); // the box comes back in shares: a 1024 px copy measures the same
    const data = await postJson("/api/tools/studio/locate-product", { image: await cropPicture(image, { x: 0, y: 0, w, h }, 1024), product });
    return data.box as PicArea;
  },
  async to169(image) {
    const { w, h } = await pictureSize(image), r = crop169(w, h);
    return r ? cropPicture(image, r) : image;
  },
  async layoutGuide(product, target, aspect) {
    const img = await loadImage(product);
    const sw = img.naturalWidth, sh = img.naturalHeight;
    // the product's own box: rows / columns with a visible pixel (a cut-out's transparent margin is not the product)
    const probe = document.createElement("canvas"); probe.width = sw; probe.height = sh;
    const pc = probe.getContext("2d")!; pc.drawImage(img, 0, 0);
    const px = pc.getImageData(0, 0, sw, sh).data;
    let x0 = sw, y0 = sh, x1 = -1, y1 = -1;
    for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) if (px[(y * sw + x) * 4 + 3] > 16) {
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    if (x1 < 0) { x0 = 0; y0 = 0; x1 = sw - 1; y1 = sh - 1; }
    const W = LAYOUT_GUIDE_W, H = Math.round(W / ratioOf(aspect)), bw = x1 - x0 + 1, bh = y1 - y0 + 1;
    const dh = target.h * H, dw = dh * (bw / bh);
    const c = document.createElement("canvas"); c.width = W; c.height = H;
    const g = c.getContext("2d")!;
    g.fillStyle = "#d6d6d6"; g.fillRect(0, 0, W, H);
    g.drawImage(img, x0, y0, bw, bh, target.cx * W - dw / 2, target.cy * H - dh / 2, dw, dh);
    return c.toDataURL("image/jpeg", 0.9);
  },
};

/** Paid part of one product candidate after its picture: the product measured on `image` (one locate, no outpaint).
 *  Throws an Error whose message is plain 繁中 naming `billed` (the picture's charge first) plus the measure, `code` the
 *  route's own code. */
export async function measureCandidate(image: string, product: string | null, pics: PictureOps, billed: string):
  Promise<{ area: PicArea; w: number; h: number }> {
  const fail = (what: string, err?: unknown) => Object.assign(new Error(`${what}；已計費最多${billed}`), { code: err === undefined ? undefined : errText(err) });
  let size: { w: number; h: number };
  try { size = await pics.size(image); } catch (err) { throw fail("讀不到生成的圖", err); }
  billed += `＋量商品${ntdLabel(LOCATE_NTD)}`;
  let a: PicArea;
  try { a = await pics.locate(image, product); } catch (err) { throw fail(`量不到商品（${plainError(errText(err))}）`, err); }
  const ok = [a.x0, a.y0, a.x1, a.y1].every(Number.isFinite) && a.x0 >= 0 && a.y0 >= 0 && a.x1 <= 1 && a.y1 <= 1 && a.x1 > a.x0 && a.y1 > a.y0;
  if (!ok) throw fail("量到的商品框不在圖上");
  return { area: a, ...size };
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
  const got = await eachPicture(model, sizes, async (k) => {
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
  });
  const pics: Partial<Record<PresetKey, BakedPicture>> = {}, errs: Partial<Record<PresetKey, string>> = {};
  for (const [k, v] of got) {
    if (!(v instanceof Error)) pics[k] = v;
    else errs[k] = `${v.message}（${billedOf(v, model)}）`;
  }
  return { pics, errs };
}

/** Size `k` still shows picked cell `cell` (its master, product baked in) and the product on the page is the one it was
 *  drawn with (a 換圖 after the pick must not pay for the old product). Checked when the button is offered and again
 *  before the paid pictures apply. The background must be the AI picture (bgMode is shared: 純色 / 漸層 hide it on every
 *  size, banner-layout bgHasProduct). */
function stillShows(st: State, cell: OkCell, k: PresetKey): boolean {
  const v = variantOf(st, k);
  return !!cell.product && cell.product === mainOf(st).productImage && v.bgMode === "ai" && v.bgImage === cell.image && v.bgImageHasProduct;
}

/** The flow's actions on the page's state (`current` / `apply`) and its own view. Picks and other-size runs share one
 *  guardLane: the newest claim wins (contrast-run.ts), so an older pick's late pictures are dropped. `blocked` = why a
 *  product candidate (it also measures the product) may not run on this account; null / absent = it may. */
export function sceneFlow(deps: {
  current(): State; apply(fn: (prev: State) => State): void; view(fn: (v: FlowView) => FlowView): void;
  check(st: State): Promise<GuardResult>; generate?: Generate; areas?: DrawnAreas; pictures?: PictureOps;
  blocked?(src: SceneSource): string | null;
}) {
  const generate = deps.generate ?? generateBgPicture, areas = deps.areas ?? drawnAreas, pics = deps.pictures ?? browserPictures;
  /** A product candidate's references by guideUse: "reference" (GPT) = [product, its layout guide, ...style refs] up to
   *  its limit, a guide that cannot be drawn = the plain refs (the words still ask the place); "base" (laptop edit
   *  models) = [guide] alone -- the picture its prompt edits (a second picture moves the product, guideBasePrompt), so
   *  no guide = null (nothing can be sent); none = candidateRefs as before. */
  const candidateRefsFor = async (src: SceneSource, aspect: ModelAspectRatio): Promise<string[] | null> => {
    const use = src.product ? guideUse(src.model) : null;
    if (!src.product || !use) return candidateRefs(src);
    const guide = await pics.layoutGuide(src.product, MASTER_TARGET, aspect).catch(() => null);
    if (use === "base") return guide ? [guide] : null;
    return guide ? [src.product, guide, ...src.styleRefs].slice(0, maxRefs(src.model)) : candidateRefs(src);
  };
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
   *  has its product measured (measureCandidate). false = refused (a paid run is still in progress), nothing sent. */
  function draw(st: State, n: number, src: SceneSource): Promise<boolean> { return paid(() => drawNow(st, n, src)); }
  async function drawNow(st: State, n: number, src: SceneSource): Promise<void> {
    // refused before anything changes: the candidates already on the page stay
    const blocked = src.product ? deps.blocked?.(src) ?? null : null;
    if (blocked) { deps.apply((prev) => ({ ...prev, error: `${blocked}（合成商品要量商品），未生成、未計費` })); return; }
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
    const prompt = candidatePrompt(src, a), refs = await candidateRefsFor(src, a.aspect);
    if (!refs) { all("比例位置圖畫不出來，未生成、未計費"); return; } // nothing was sent
    await eachPicture(src.model, Array.from({ length: n }, (_, i) => i), async (i) => {
      cell(i, await drawCell(src, { prompt: withComposition(prompt, i), aspect: a.aspect, refs }, id));
    });
  }
  /** One candidate's picture (a free model's centre-cropped to 16:9), then with a product its measure: the finished cell,
   *  or an err cell naming what was billed. */
  async function drawCell(src: SceneSource, o: { prompt: string; aspect: ModelAspectRatio; refs: string[] }, id: number): Promise<SceneCell> {
    let image: string;
    try {
      image = await generate({ model: src.model, ...o });
      if (isFree(src.model)) image = await pics.to169(image);
    } catch (err) { return { state: "err", error: `${plainError(codeOf(err))}（${billedOf(err, src.model)}）`, code: codeOf(err) }; }
    if (!src.product) return { state: "ok", image, product: null, area: null };
    try {
      const mc = await measureCandidate(image, src.product, pics, pictureBilled(src.model));
      if (id === drawId) sizeOf.set(image, { w: mc.w, h: mc.h });
      return { state: "ok", image, product: src.product, area: mc.area };
    } catch (err) { return { state: "err", error: errText(err), code: (err as { code?: string }).code }; }
  }

  /** R4-L 對話調整: one sentence redraws the picked candidate (`cell`) as a NEW candidate -- the same prompt as its
   *  siblings plus the sentence, the references [that picture, the product]; the old cells stay. A refused / failed
   *  redraw adds no cell: its reason goes to the page's error line. true = a new cell came (the box may clear); false =
   *  refused (a paid run holds the slot, no sentence) or failed -- the sentence stays to send again. */
  async function refine(cell: OkCell, line: string, src: SceneSource): Promise<boolean> {
    if (!line.trim()) return false;
    let added = false;
    await paid(async () => { added = await refineNow(cell, line, src); });
    return added;
  }
  async function refineNow(cell: OkCell, line: string, src: SceneSource): Promise<boolean> {
    const said = (error: string) => deps.apply((prev) => ({ ...prev, error }));
    const blocked = src.product ? deps.blocked?.(src) ?? null : null;
    if (blocked) { said(`${blocked}（合成商品要量商品），未生成、未計費`); return false; }
    let a: Awaited<ReturnType<DrawnAreas>>;
    try {
      a = await areas(variantOf(mainOf(deps.current()), MASTER_KEY), MASTER_KEY, src.model);
      if (src.product && !a.product) throw new Error("no_product_area");
    } catch (err) { said(`版面讀取失敗（${errText(err)}），未生成、未計費`); return false; }
    const waiting: SceneCell = { state: "wait" };
    deps.view((v) => ({ ...v, cells: [...v.cells, waiting] }));
    const prompt = refinePrompt({ base: candidatePrompt(src, a), line, product: !!src.product });
    const got = await drawCell(src, { prompt, aspect: a.aspect, refs: src.product ? [cell.image, src.product] : [cell.image] }, drawId);
    deps.view((v) => ({ ...v, cells: got.state === "ok" ? v.cells.map((x) => (x === waiting ? got : x)) : v.cells.filter((x) => x !== waiting) }));
    if (got.state === "err") said(got.error);
    return got.state === "ok";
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
    // an unreadable picture shows centred on every size (free)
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
  /** Free: the addedOf sizes get `cell`'s master with their own placement (a size no crop holds: centred, then leftOf);
   *  every other size keeps what it shows now (withMasterOnSizes). */
  async function placeAdded(cell: OkCell): Promise<boolean> {
    const pic = sizeOf.get(cell.image), area = cell.area;
    if (paidRuns || !pic || !area || !addedOf(deps.current(), cell).length) return false;
    return lane.runAs(lane.claim(), (prev) => {
      const added = addedOf(prev, cell);
      return added.length ? withMasterOnSizes(prev, { image: cell.image, area }, masterPlacements(pic, area, added).placed, added) : prev;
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
    const om = otherSizesModel(src.model, mode), billed = isFree(om) ? `（${freeWord(om)}，未計費）` : `（已計費${ntdLabel(imageNtd(om))}）`;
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

  return { draw, refine, pick, leftOf, addedOf, placeAdded, drawOthers, hold };
}
export type SceneFlow = ReturnType<typeof sceneFlow>;

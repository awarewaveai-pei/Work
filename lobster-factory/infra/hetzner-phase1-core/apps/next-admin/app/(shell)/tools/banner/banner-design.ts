// Card C9: the banner's two AI calls -- the model buttons (a subset of the shared text-model menu, with a per-call NT$
// estimate) and AI 一鍵設計整張 across several sizes: one call returns the shared words / colours plus one layout per chosen
// size; designPlan() turns that into the main size's layout and every other size's override. Pure (node-testable).
import { BANNER_COPY_VARIANTS, BANNER_DESIGN_COPY_VARIANTS } from "@/lib/script-forge/modules";
import { AI_TEXT_MODELS, type AiTextModel } from "@/lib/ai/text-model-options";
import { textCallCostUsd, toolCostUsd, usdToNtd } from "@/lib/ai/cost-calculator";
import { PRESETS, type CopyVariant, type PresetKey, type State } from "./banner-state";
import { COMPOSITION, textPosOf, type TextPos } from "./composition";

/** The models offered on the banner's AI buttons (operator 2026-11-26). Defaults from the bake-off on production
 *  (ai_call_logs, same brief, 2026-11-26): 一鍵設計 stays Claude Opus 5.5. 生成文案 = Claude Sonnet 5.5 (operator 2026-11-26,
 *  after the 12-model 塔羅牌 run: the only cheap one that writes 促銷; GPT-6.2 sol read like lifestyle copy). */
const BANNER_AI_MODEL_IDS = ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5", "gpt-6.2-sol"] as const satisfies readonly AiTextModel[];
export const BANNER_AI_MODELS = BANNER_AI_MODEL_IDS.map((value) => ({ value, label: AI_TEXT_MODELS.find((m) => m.value === value)!.label }));
export type BannerAiModel = (typeof BANNER_AI_MODEL_IDS)[number];
export const DEFAULT_COPY_MODEL: BannerAiModel = "claude-sonnet-5-5";
export const DEFAULT_DESIGN_MODEL: BannerAiModel = "claude-opus-5-5";
const COPY_VARIANTS = BANNER_COPY_VARIANTS;

/** Measured NT$ of one 生成文案 call per model when it asked for 5 pairs (production ai_call_logs, same brief, 2026-11-26;
 *  Sonnet was NT$0.14 on the 塔羅牌 run, the higher figure is kept). Each model answers at its own length, so one token guess
 *  cannot price them all; other calls are scaled from this by the cost table (more pairs = a longer answer). */
const COPY_MEASURED_NTD: Record<BannerAiModel, number> = { "claude-opus-5-5": 0.6, "claude-sonnet-5-5": 0.39, "gpt-6.2-sol": 0.1, "claude-haiku-5-5": 0.01 };
const typicalTokens = (task: "copy" | "design", sizes: number) => {
  const m = task === "design" && sizes > 1 ? sizes : 0; // one call whatever the size count; each size adds a layout
  // design: C12 +~350 for the background / palette part; R2-C +~200 in / ~65 out per word set (copyVariants)
  return task === "copy" ? { inputTokens: 900, outputTokens: 152 * (sizes || 5) }
    : { inputTokens: 1550 + 120 * m, outputTokens: 1100 + 65 * BANNER_DESIGN_COPY_VARIANTS + 250 * m };
};
/** About what one call costs, NT$: the measured copy price, scaled for the design call by the cost-table price of its
 *  typical prompt / answer against the copy call's. An estimate on the button, not the bill. */
export function bannerCallNtd(model: BannerAiModel, task: "copy" | "design", sizes = 1): number {
  const at = (t: "copy" | "design", n: number) => textCallCostUsd({ model, ...typicalTokens(t, n) });
  // the measurement is a 5-pair copy call; a copy call is priced at COPY_VARIANTS pairs
  return COPY_MEASURED_NTD[model] * (at(task, task === "copy" ? COPY_VARIANTS : sizes) / at("copy", 5));
}
/** NT$ of one product cut-out (Replicate 851-labs, cost-model TOOL_RATES "bg-remove", billed by the second). */
export const removeBgNtd = (): number => usdToNtd(toolCostUsd("bg-remove"));
/** A paid button's price, to NT$0.1: "約 NT$0.6"; under NT$0.05 "不到 NT$0.1". */
export function ntdLabel(v: number): string {
  return v < 0.05 ? "不到 NT$0.1" : `約 NT$${(Math.round(v * 10) / 10).toFixed(1)}`;
}

/** What the AI decides for one size: intent only (where the words / product / badge / logo go). Sizes, positions and
 *  every pixel are the layout engine's (banner-layout.ts), so a position button always works on an AI design. */
export interface LayoutPatch {
  textPos?: TextPos;
  textAlignH?: "left" | "center" | "right";
  productPos?: "center" | "left" | "right" | "bottom-right";
  badgePos?: "tl" | "tr";
  logoPos?: "bl" | "br" | "tl" | "tr";
}
export interface SizeSpec { key: PresetKey; ratio: string; use: string; w: number; h: number }

const enumOf = <T extends string>(v: unknown, allowed: readonly T[]) => (typeof v === "string" && (allowed as readonly string[]).includes(v) ? (v as T) : undefined);

/** One size's layout from the AI answer: the intent fields with a known value; anything else (old answers' pixel sizes
 *  and positions included) is dropped. */
export function sanitizeLayout(raw: unknown): LayoutPatch {
  if (!raw || typeof raw !== "object") return {};
  const r = raw as Record<string, unknown>;
  const out: LayoutPatch = {};
  const tp = textPosOf(r.textPos); if (tp !== undefined) out.textPos = tp;
  const ta = enumOf(r.textAlignH, ["left", "center", "right"] as const); if (ta) out.textAlignH = ta;
  const pp = enumOf(r.productPos, ["center", "left", "right", "bottom-right"] as const); if (pp) out.productPos = pp;
  const bp = enumOf(r.badgePos, ["tl", "tr"] as const); if (bp) out.badgePos = bp;
  const lp = enumOf(r.logoPos, ["bl", "br", "tl", "tr"] as const); if (lp) out.logoPos = lp;
  return out;
}

/** The layout of a size the AI left out: its composition group's (composition.ts). */
export function shapeLayout(key: PresetKey): LayoutPatch {
  return { ...COMPOSITION[PRESETS[key].group].layout };
}

/** The AI answer's per-size layouts -> the main size's layout and an override for every other chosen size (a size the
 *  answer left out, the main one too, gets shapeLayout). No chosen sizes = the single-size answer: its top-level intent fields, no overrides. */
export function designPlan(raw: Record<string, unknown>, main: SizeSpec, chosen: readonly SizeSpec[]): { main: LayoutPatch; overrides: Record<string, LayoutPatch> } {
  if (!chosen.length) return { main: sanitizeLayout(raw), overrides: {} };
  const layouts = raw.layouts && typeof raw.layouts === "object" ? (raw.layouts as Record<string, unknown>) : {};
  const layoutOf = (s: SizeSpec) => { const l = sanitizeLayout(layouts[s.key]); return Object.keys(l).length ? l : shapeLayout(s.key); };
  const overrides: Record<string, LayoutPatch> = {};
  for (const s of chosen) if (s.key !== main.key) overrides[s.key] = layoutOf(s);
  return { main: layoutOf(main), overrides };
}

// ── R2-C: the word sets and applying the design ──

/** One word set of AI 一鍵設計 (the 生成文案 list holds headline + subtext only; the other two are then absent). */
export interface DesignCopy extends CopyVariant { ctaText?: string; badgeText?: string }

const COPY_MAX = { headline: 60, subtext: 120, ctaText: 30, badgeText: 30 } as const;
/** The answer's copyVariants: objects with a headline, each field a trimmed string within its length, the same headline
 *  once, at most BANNER_DESIGN_COPY_VARIANTS. A field the AI left out stays absent (picking the set keeps that word). */
export function sanitizeCopyVariants(raw: unknown): DesignCopy[] {
  const out: DesignCopy[] = [];
  for (const v of Array.isArray(raw) ? raw : []) {
    if (!v || typeof v !== "object") continue;
    const o = v as Record<string, unknown>;
    const str = (k: keyof typeof COPY_MAX) => (typeof o[k] === "string" ? (o[k] as string).trim().slice(0, COPY_MAX[k]) : undefined);
    const headline = str("headline");
    if (!headline || out.some((c) => c.headline === headline)) continue;
    const c: DesignCopy = { headline, subtext: str("subtext") ?? "" };
    const cta = str("ctaText"), badge = str("badgeText");
    if (cta !== undefined) c.ctaText = cta;
    if (badge !== undefined) c.badgeText = badge;
    out.push(c);
    if (out.length >= BANNER_DESIGN_COPY_VARIANTS) break;
  }
  return out;
}
/** The words a set puts on the design (a field it does not carry is left as it is). */
export function copyWords(c: DesignCopy): Partial<State> {
  return {
    headline: c.headline, subtext: c.subtext,
    ...(c.ctaText !== undefined ? { ctaText: c.ctaText } : {}), ...(c.badgeText !== undefined ? { badgeText: c.badgeText } : {}),
  };
}
/** Whether the design shows exactly this set's words. */
export const showsCopy = (st: State, c: DesignCopy): boolean =>
  st.headline === c.headline && st.subtext === c.subtext &&
  (c.ctaText === undefined || st.ctaText === c.ctaText) && (c.badgeText === undefined || st.badgeText === c.badgeText);

// ── C10: reading the AI's JSON answer ──
// Production 2026-11-26: a full, billed 2,055-token design answer failed JSON.parse once and worked on the next press.
// Invariant: an answer that holds one complete object is usable; only a really broken one fails, and it is kept to look at.

/** The stream's trailing markers (app/api/tools/script-forge/route.ts): a receipt and an error line. */
const STREAM_MARKERS = ["\n[SF_BUDGET]", "[SF_BUDGET]", "\n[ERROR]", "[ERROR]"];

/** The first complete JSON object / array in `text` (strings and escapes respected), or null when it never closes. */
function firstBalanced(text: string): string | null {
  const start = text.search(/[[{]/);
  if (start < 0) return null;
  const stack: string[] = [];
  let inStr = false, esc = false;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (inStr) { if (esc) esc = false; else if (c === "\\") esc = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true;
    else if (c === "{" || c === "[") stack.push(c === "{" ? "}" : "]");
    else if (c === "}" || c === "]") { if (stack.pop() !== c) return null; if (!stack.length) return text.slice(start, i + 1); }
  }
  return null;
}
/** Small repairs outside / inside strings: trailing commas dropped, raw line breaks and tabs inside strings escaped. */
function repairJson(s: string): string {
  let out = "", inStr = false, esc = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (inStr) {
      if (esc) { esc = false; out += c; continue; }
      if (c === "\\") { esc = true; out += c; continue; }
      if (c === '"') { inStr = false; out += c; continue; }
      out += c === "\n" ? "\\n" : c === "\r" ? "\\r" : c === "\t" ? "\\t" : c;
      continue;
    }
    if (c === '"') { inStr = true; out += c; continue; }
    if (c === ",") { const rest = s.slice(i + 1).match(/^\s*([}\]])/); if (rest) continue; }
    out += c;
  }
  return out;
}
/** `refused` = the route's [ERROR] line came with no answer: the provider said no (balance, key, quota) -- asking again
 *  only repeats it. */
export type AiJson = { ok: true; value: unknown } | { ok: false; error: string; refused?: boolean };
/** Parse the AI's answer: markers and code fences cut, the first complete object taken, common slips repaired. */
export function parseAiJson(text: string): AiJson {
  let body = text;
  let streamError = "";
  for (const m of STREAM_MARKERS) {
    const i = body.indexOf(m);
    if (i >= 0) { if (m.includes("ERROR")) streamError = text.slice(text.indexOf(m) + m.length).split("\n")[0].trim(); body = body.slice(0, i); }
  }
  body = body.replace(/```(?:json)?/gi, "");
  const found = firstBalanced(body);
  if (!found) return streamError && !body.trim() ? { ok: false, error: streamError, refused: true } : { ok: false, error: streamError || "no complete JSON object" };
  for (const candidate of [found, repairJson(found)]) {
    try { return { ok: true, value: JSON.parse(candidate) }; } catch { /* try the repaired one */ }
  }
  return { ok: false, error: streamError || "JSON.parse failed" };
}

/** Ask, parse; an answer that does not parse is asked once more (same model, same fields). `raw` = the last answer text. */
export async function askJsonWithRetry(call: () => Promise<string>, onRetry?: () => void):
  Promise<{ ok: true; value: unknown; calls: number } | { ok: false; error: string; calls: number; raw: string; refused?: boolean }> {
  let raw = "";
  for (let calls = 1; calls <= 2; calls++) {
    if (calls === 2) onRetry?.();
    raw = await call();
    const parsed = parseAiJson(raw);
    if ("value" in parsed) return { ok: true, value: parsed.value, calls };
    const refused = "refused" in parsed && !!parsed.refused;
    // a refusal (no answer, only the route's [ERROR]) is not asked again: the same call gets the same no
    if (calls === 2 || refused) return { ok: false, error: "error" in parsed ? parsed.error : "JSON.parse failed", calls, raw, ...(refused ? { refused } : {}) };
  }
  return { ok: false, error: "unreachable", calls: 2, raw };
}

/** The whole streamed answer text; `onChunk` sees it grow (the copy card shows the tail while it streams). */
export async function readAiStream(res: Response, onChunk?: (full: string) => void): Promise<string> {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let full = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    full += dec.decode(value, { stream: true });
    onChunk?.(full);
  }
  return full + dec.decode();
}
/** The message after a retried answer still did not parse; the raw answer (first 2,000 characters) goes to the console. */
export function aiFormatError(got: { error: string; calls: number; raw: string; refused?: boolean }, ntdPerCall: number): string {
  if (got.refused) return aiRefusal(got.error);
  console.error("[banner] AI answer did not parse:", got.error, got.raw.slice(0, 2000));
  return `AI 回傳格式錯誤（已重試一次），本次已計費${ntdLabel(ntdPerCall * got.calls)}`;
}

// ── R3-C: AI scenes and the per-size product composite ──
// Invariant: a generated picture is told where the layout engine puts the text and the product AT THAT SIZE, in the
// picture's own coordinates (the model draws at its nearest ratio; the canvas shows a centred cover crop of it).

/** An area as shares (0-1) of the generated picture. */
export interface PicArea { x0: number; y0: number; x1: number; y1: number }
type Box = { x: number; y: number; w: number; h: number };

const ratioOf = (aspect: string): number => { const [a, b] = aspect.split(":").map(Number); return a > 0 && b > 0 ? a / b : 1; };
/** A canvas box (px on a w×h canvas) as shares of a picture generated at `aspect` and drawn cover-centred (bgImgScale 1,
 *  no offset): 3:1 is generated at 16:9, so its top / bottom ~20% are never seen. */
export function boxOnPicture(box: Box, size: { w: number; h: number }, aspect: string): PicArea {
  const pic = ratioOf(aspect), can = size.w / size.h;
  const sx = pic > can ? can / pic : 1, sy = pic > can ? 1 : pic / can; // the visible share of the picture on each axis
  const fx = (px: number) => 0.5 + (px / size.w - 0.5) * sx, fy = (py: number) => 0.5 + (py / size.h - 0.5) * sy;
  const c = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 100) / 100;
  return { x0: c(fx(box.x)), y0: c(fy(box.y)), x1: c(fx(box.x + box.w)), y1: c(fy(box.y + box.h)) };
}
const pct = (v: number) => `${Math.round(v * 100)}%`;
const zoneWord = (a: PicArea) => {
  const cx = (a.x0 + a.x1) / 2, cy = (a.y0 + a.y1) / 2;
  const v = cy < 0.38 ? "upper" : cy > 0.62 ? "lower" : "middle", h = cx < 0.38 ? "left" : cx > 0.62 ? "right" : "centre";
  return v === "middle" && h === "centre" ? "centre" : `${v} ${h}`;
};
/** "the lower right (x 55%-90%, y 40%-95% of the picture)". */
export const areaText = (a: PicArea): string => `the ${zoneWord(a)} (x ${pct(a.x0)}-${pct(a.x1)}, y ${pct(a.y0)}-${pct(a.y1)} of the picture)`;

/** One AI 一鍵設計 scene: the AI's subject / vibe, no product and no lettering; the text area kept calm and the product's
 *  area left open (the page draws the product there later). */
export function scenePrompt(o: { subject: string; vibe: string; textArea: PicArea | null; productArea: PicArea | null }): string {
  const scene = [o.subject.trim(), o.vibe.trim()].filter(Boolean).join(", ") || "a clean professional studio background";
  return `Advertising banner background photo. Scene: ${scene}. ` +
    `No product, no packaging, no bottles, no people, no text, no letters, no logos, no watermark. ` +
    (o.textArea ? `Keep ${areaText(o.textArea)} calm and uncluttered -- soft, low-detail, even tone -- a headline is set there. ` : "") +
    (o.productArea ? `Leave ${areaText(o.productArea)} as an open, empty surface: a product is placed there later, nothing stands there. ` : "") +
    `Professional commercial photography.`;
}

/** 合成進場景 at one size: the product composited into the scene inside the area the layout engine reserves for it at that
 *  size (reservedAreas via drawnAreas), whole and inside the picture; the text area kept clear. R4 (T1 決定 3, measured
 *  2026-11-27 t1/T1-measure.md): the AI follows x (centres within 2 points) but not size or y -- landscape products came
 *  out 49-57% tall whatever was asked and their tops ran into the text.
 *  Invariant: the zoning words come from the two areas' geometry, never from the size's group, so the prompt cannot ask
 *  for two things the layout does not do (Codex on R4-B: a landscape size with the product centred stacks text and
 *  product in one column).
 *  - side by side (their x ranges do not overlap): zoned by x ONLY -- the product in its column inside the shown band,
 *    about half the shown height tall; the text column kept clear top to bottom.
 *  - otherwise (stacked, or no text): the product inside its area at that area's height (portrait sizes came out
 *    0.94-1.24x the asked height); the text band kept clear across the whole width, on its side of the product.
 *  `visible` = the band of the picture the canvas shows (3:1 cuts the rest). */
/** GPT image does not take a size from a percentage (live 2026-12-03: told 33% and 18%, drew 61% and 57% on average; GPT
 *  itself: percentages are hints, not geometry). It is sent a layout guide as image 2 (scene-flow layoutGuide: the product
 *  at its exact size and place on grey) and told what that picture is for (compositePrompt `guided`). */
const GUIDED = `Image 2 is a LAYOUT GUIDE ONLY: it shows this same product at the exact size and position it must have in the new ` +
  `picture. Match that size and position precisely. Render a completely new photorealistic scene around it; do NOT copy the ` +
  `guide's grey background, flat lighting or empty look. `;
export function compositePrompt(o: { scene: string; productArea: PicArea; textArea: PicArea | null; visible?: PicArea; guided?: boolean }): string {
  const scene = o.scene.trim() || "a clean professional studio background";
  const { placement, keepClear } = zoning(o);
  return `Scene: ${scene}. Composite the provided product photo INTO this scene as the hero subject. ` + placement + (o.guided ? GUIDED : "") +
    `Physically PLACE it resting on a real surface that belongs to the scene -- a table, counter or shelf -- ` +
    `standing upright with its base actually touching the surface (a grounded contact shadow beneath it), ` +
    `NOT floating, NOT pasted flat over the background. ` +
    `Match the scene's camera perspective, depth of field, lighting direction and color temperature; ` +
    `add soft contact shadows and subtle surface reflection so it looks physically present. ` +
    PRODUCT_UNCHANGED + keepClear;
}

/** A laptop EDIT model (Qwen-Image-Edit, FLUX.2 klein; image-models.js layoutGuide "base") is sent the layout guide as
 *  image 1, the picture to edit: the product already stands at its exact size and place, so the edit only repaints the
 *  grey around it. Image 2 is the original product photo: with the guide alone the label came out blurred (live run
 *  2026-12-04, R4-N3), so the edit copies label, text and colours from it onto image 1's product. Sent beside the product photo instead, Qwen drew the product 56% tall at 73%/62% where the guide said 33% at
 *  75%/72% (banner live run 2026-12-04). The grey is named as a placeholder so it is not read as part of the scene. */
export function guideBasePrompt(o: { scene: string; productArea: PicArea; textArea: PicArea | null; visible?: PicArea }): string {
  const scene = o.scene.trim() || "a clean professional studio background";
  const { keepClear } = zoning(o);
  return `Edit image 1. It shows one product on a plain flat grey background. The grey is NOT part of the scene and NOT a ` +
    `wall or a backdrop: it is only an empty placeholder, replace ALL of it. ` +
    `Replace the entire grey background with this scene: ${scene}. ` +
    `Keep the product exactly as it is: the same size, the same position in the frame, the same shape, label, text and ` +
    `colors -- unchanged, not moved, not resized, not redrawn, not relabeled. ` +
    `Image 2 is the same product photographed at full detail: copy its label, text and colors exactly onto the product ` +
    `in image 1, without moving or resizing it. Image 2 is only that detail source -- draw nothing else from it. ` +
    `Make it stand on a real surface of the scene -- a table, counter or shelf -- with a soft contact shadow beneath it, ` +
    `and light it to match the scene's light direction and color temperature. ` +
    `Photorealistic advertising photo; add no text, letters or logos anywhere. ` + keepClear;
}

const PRODUCT_UNCHANGED = `Keep the product's exact shape, label, colors, text and proportions unchanged -- do not distort, recolor, relabel or redraw it. `;

/** The placement and keep-clear sentences of a product picture at one size (compositePrompt's rules above). */
function zoning(o: { productArea: PicArea; textArea: PicArea | null; visible?: PicArea }): { placement: string; keepClear: string } {
  const v = o.visible ?? { x0: 0, y0: 0, x1: 1, y1: 1 };
  const a = o.productArea, t = o.textArea;
  if (t && (t.x1 <= a.x0 || a.x1 <= t.x0)) {
    return {
      placement: `Place the product in the column x ${pct(a.x0)}-${pct(a.x1)} of the picture, centred in it, the WHOLE product inside that column ` +
        `and between y ${pct(v.y0)} and ${pct(v.y1)} (the part of the picture that is shown), never cropped by an edge; ` +
        `the product about ${pct((v.y1 - v.y0) * 0.5)} of the picture height tall -- about half of the shown height, not bigger. `,
      keepClear: `Keep the whole column x ${pct(t.x0)}-${pct(t.x1)}, top to bottom, clean and uncluttered for a headline -- the product and anything tall stay out of it; nothing else in the picture carries text.`,
    };
  }
  // the lower-right rule-of-thirds crossing, named only when the layout put the product there (shares of the shown band)
  const cx = ((a.x0 + a.x1) / 2 - v.x0) / (v.x1 - v.x0), cy = ((a.y0 + a.y1) / 2 - v.y0) / (v.y1 - v.y0);
  const crossing = Math.abs(cx - 2 / 3) <= 0.1 && Math.abs(cy - 2 / 3) <= 0.1 ? " -- the lower-right crossing of the rule-of-thirds lines" : "";
  const above = !!t && (t.y0 + t.y1) / 2 < (a.y0 + a.y1) / 2;
  return {
    placement: `Place the product inside ${areaText(a)}${crossing}: the WHOLE product inside that area and inside the picture, ` +
      `never cropped by the edge, about ${pct(a.y1 - a.y0)} of the picture height tall -- not bigger. `,
    keepClear: !t ? `Keep clean negative space for a headline.`
      : `Keep the ${above ? "top" : "bottom"} band y ${pct(t.y0)}-${pct(t.y1)} of the picture, across its whole width, clean and uncluttered for a headline -- ` +
        `the product stays ${above ? "below" : "above"} it; nothing else in the picture carries text.`,
  };
}

/** R4-D: another size of a picked scene. The call carries TWO references -- the picked picture first, the product photo
 *  second -- and asks for that same scene redrawn at this size's ratio (not a new scene from the words), the product
 *  in this size's product area (the same zoning as compositePrompt). */
export function extendPrompt(o: { scene: string; productArea: PicArea; textArea: PicArea | null; visible?: PicArea }): string {
  const scene = o.scene.trim();
  const { placement, keepClear } = zoning(o);
  return `The FIRST reference image is an approved advertising scene; the SECOND is the product photo. ` +
    `Redraw that SAME scene at this picture's aspect ratio: the same setting, surfaces, props, lighting, colour palette and camera feel, ` +
    `extended or reframed to fill the new shape -- not a different scene${scene ? ` (the scene: ${scene})` : ""}. ` +
    `The same product as in both references. ` + placement +
    `It stands on the same surface as in the first reference, base touching it with a grounded contact shadow, NOT floating. ` +
    PRODUCT_UNCHANGED + keepClear;
}

/** R4-L 對話調整: the candidate's own prompt (same scene, product and text areas) sent with the picked picture as the FIRST
 *  reference (the product photo SECOND) and the operator's one sentence as the only change. */
export function refinePrompt(o: { base: string; line: string; product: boolean }): string {
  return `${o.base} The FIRST reference image is the approved picture of this scene${o.product ? "; the SECOND is the product photo" : ""}. ` +
    `Redraw it as the same 16:9 picture with ONE change, as the client asked: "${o.line.trim()}". ` +
    `Keep everything else the same -- the setting, surfaces, props, the product's position and size, the clear text area; no text, no letters, no logos.`;
}

/** AI 一鍵設計's scene choice: how many pictures it draws (operator 2026-11-27: pick one of several; default 3). */
export const SCENE_COUNTS = [1, 2, 3] as const;
export const DEFAULT_SCENE_COUNT = 3;

/** The provider refused before answering (production 2026-11-30: Anthropic 「credit balance is too low」 shown as
 *  「AI 回傳格式錯誤…已計費」): its reason in plain words. Nothing was generated, so nothing was billed -- except a
 *  timeout, whose own message says what was kept. */
export function aiRefusal(full: string): string {
  // "<subscription skipped> || <API error>" (BannerStudioStaff): the subscription's reason first
  const cut = full.indexOf(" || ");
  if (cut >= 0) return `訂閱沒走成（${full.slice(0, cut)}），改走 API 也不行：${aiRefusal(full.slice(cut + 4))}`;
  const msg = full;
  if (/credit balance/i.test(msg)) return "Claude API 帳戶餘額不足（要到 Anthropic 儲值），這次未計費。可改用上面的訂閱走法。";
  if (/insufficient_quota|billing_hard_limit/i.test(msg)) return "OpenAI API 帳戶額度用完（要到 OpenAI 加額度），這次未計費。可改用上面的訂閱走法。";
  if (/超過 \d+ 秒/.test(msg)) return msg;
  if (msg.startsWith("訂閱沒能完成")) return `${msg}，這次未計費。`;
  return `AI 服務拒絕了這次請求（${msg.slice(0, 160)}），這次未計費。`;
}

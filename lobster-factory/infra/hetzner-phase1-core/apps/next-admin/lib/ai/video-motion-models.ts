/**
 * Replicate image/text-to-video models: the one list. lib/tarot/video-motion-gen.ts calls them; video-workbench
 * (apps/video-workbench/backend/replicate-video.cjs) loads this file with Node type stripping, so it imports
 * nothing and uses only erasable TypeScript. Prices: cost-model.ts VIDEO_MOTION_RATES (keys checked by type).
 *
 * Read 2026-11-30 (both make sound; prices = Replicate bills / page, cost-model.ts):
 *   - Seedance 2.0 Mini: first frame "image"; "reference_images" up to 9, "Cannot be used together with first/last frame
 *     images"; duration integer up to 15 (-1 = model picks, unused); generate_audio default true (sent false for 靜音,
 *     same price assumed: muted runs not yet measured); prompt names the pictures [Image1], [Image2]. Refuses a
 *     real-person reference picture (E005, not billed: replicate-video.cjs).
 *   - Kling 4.0 Flash: first frame "start_image"; "reference_images", up to 10 counting start_image; 3-20 s; always has
 *     sound (no field); aspect_ratio ignored with start_image; prompt names them @image_1 (start_image first).
 *   - Kling: pictures .jpg/.jpeg/.png only (imageTypes); Seedance names no type limit.
 *   - Last frame (read 2026-12-04): Seedance 2.0 Mini and Fast "last_frame_image", "Only works if a first frame image is
 *     also provided. Cannot be combined with reference images."; Kling 4.0 Flash has no end-frame field (start_image only).
 *   - Seedance 2.0 Fast: the same fields as Mini (image / reference_images up to 9 / duration up to 15 / 480p|720p /
 *     generate_audio); a 5 s 720p run with sound billed $0.75 (2026-11-30). Only for 破框 (onlyFor): the one model that
 *     broke cleanly out of the post on 2026-11-15 (tools/ai-models MeasuredRuns breakout-video).
 *   (Kling 3.0 Omni was tested too and left out by the operator, 2026-11-30.)
 * breakout = the model may run 破框貼文動畫 (measured breaking out of the post, MeasuredRuns breakout-video; operator
 * 2026-11-30: Gemini Omni, Seedance 2.0 Fast, Seedance 2.0 Mini — Kling 4.0 Flash never left the photo). onlyFor = the one
 * tool the model is for; no other list offers it (isVideoMotionModel here, video-workbench generation-policy.cjs).
 * Operator 2026-11-30: only these two plus Gemini Omni (video-workbench gemini-video.cjs). Runway Gen-4 Turbo, Luma Ray 3.2,
 * Veo 3.1 and Veo 3.1 Fast were removed (none broke out of the frame: tools/ai-models MeasuredRuns breakout-video); old
 * jobs and settings naming them: video-workbench generation-policy.cjs RETIRED_VIDEO_MODELS, here isVideoMotionModel = false.
 * The prompt line naming the pictures is added here (the vendor adapter), so callers' prompts stay vendor-neutral.
 */

export type VideoMotionModel =
  | "seedance-2-0-mini"
  | "seedance-2-0-fast"
  | "kling-v4-flash";

export interface MotionInputOptions {
  imageUrl?: string;
  /** The last frame; read only by a model with lastFrame, and only beside imageUrl (never with references). */
  endImageUrl?: string;
  /** Subject references (2 or more pictures of the characters and props). Only a model with maxReferenceImages > 1 reads it. */
  referenceImageUrls?: readonly string[];
  prompt: string;
  aspectRatio: "16:9" | "9:16";
  durationSec: number;
  /** Omitted = 720p. Read only by a model whose resolutions list it (Seedance 480p = video-workbench 草稿, card I1). */
  resolution?: MotionResolution;
  /** false = no sound track (靜音); only a model with canMute reads it. Omitted = with sound. */
  audio?: boolean;
}

/** Output resolutions this app sends (schema enum; prices: cost-model.ts VIDEO_MOTION_RATES usdPerSec = 720p, lowRes). */
export type MotionResolution = "480p" | "720p";

export interface MotionConfig {
  slug: string;
  /** The schema's resolution values, lowest first; ["720p"] = no resolution field (Kling 4.0 Flash). */
  resolutions: readonly MotionResolution[];
  defaultDurationSec: number;
  /** Durations this app offers (a subset of the schema: only the ones priced in VIDEO_MOTION_RATES). */
  durations: readonly number[];
  ratios: readonly ("16:9" | "9:16")[];
  requiresImage: boolean;
  /** Most pictures one run takes. 1 = the first frame only. */
  maxReferenceImages: number;
  /** Lengths allowed when more than one picture is sent (absent = every length in durations). */
  multiImageDurations?: readonly number[];
  /** Picture types the vendor takes (absent = png, jpeg and webp). video-workbench replicate-video.cjs refuses others before the call. */
  imageTypes?: readonly ("png" | "jpeg" | "webp")[];
  /** The output has a sound track (both do). */
  audio: boolean;
  /** Takes a last frame beside the first one (endImageUrl). */
  lastFrame: boolean;
  /** The sound track can be switched off (Seedance generate_audio:false); Kling 4.0 Flash has no such field. */
  canMute: boolean;
  /** May run 破框貼文動畫 (see the header). */
  breakout: boolean;
  /** The one tool this model is for (absent = every list). */
  onlyFor?: "breakout";
  buildInput: (opts: MotionInputOptions) => Record<string, unknown>;
}

const range = (from: number, to: number): number[] => Array.from({ length: to - from + 1 }, (_, i) => from + i);
/** "<names> are the character reference images." before the prompt; nothing without references. */
const namePictures = (prompt: string, refs: readonly string[] | undefined, name: (n: number) => string): string =>
  refs?.length ? `${refs.map((_, i) => name(i + 1)).join(" ")} ${refs.length > 1 ? "are the character reference images" : "is the character reference image"}.\n${prompt}` : prompt;

/** Seedance 2.0 Mini and Fast take the same input. */
const seedanceInput = ({ imageUrl, endImageUrl, referenceImageUrls, prompt, aspectRatio, durationSec, resolution, audio }: MotionInputOptions): Record<string, unknown> => ({
  ...(referenceImageUrls?.length ? { reference_images: [...referenceImageUrls] } : imageUrl ? { image: imageUrl, ...(endImageUrl ? { last_frame_image: endImageUrl } : {}) } : {}),
  prompt: namePictures(prompt, referenceImageUrls, (n) => `[Image${n}]`), aspect_ratio: aspectRatio, duration: durationSec,
  resolution: resolution ?? "720p", generate_audio: audio !== false,
});

export const MOTION_MODELS: Record<VideoMotionModel, MotionConfig> = {
  // Per-second price at 720p, so every length the schema allows is priced; 4 s is the shortest sent (the schema gives no minimum).
  "seedance-2-0-mini": {
    slug: "bytedance/seedance-2.0-mini",
    resolutions: ["480p", "720p"],
    defaultDurationSec: 5,
    durations: range(4, 15),
    ratios: ["16:9", "9:16"],
    requiresImage: false,
    maxReferenceImages: 9,
    audio: true,
    lastFrame: true,
    canMute: true,
    breakout: true,
    buildInput: (opts) => seedanceInput(opts),
  },
  "seedance-2-0-fast": {
    slug: "bytedance/seedance-2.0-fast",
    resolutions: ["480p", "720p"],
    defaultDurationSec: 5,
    durations: range(4, 15),
    ratios: ["16:9", "9:16"],
    requiresImage: false,
    maxReferenceImages: 9,
    audio: true,
    lastFrame: true,
    canMute: true,
    breakout: true,
    onlyFor: "breakout",
    buildInput: (opts) => seedanceInput(opts),
  },
  "kling-v4-flash": {
    slug: "kwaivgi/kling-v4-flash",
    resolutions: ["720p"],
    defaultDurationSec: 5,
    durations: range(3, 20),
    ratios: ["16:9", "9:16"],
    requiresImage: false,
    maxReferenceImages: 10,
    imageTypes: ["png", "jpeg"],
    audio: true,
    lastFrame: false,
    canMute: false,
    breakout: false,
    buildInput: ({ imageUrl, referenceImageUrls, prompt, aspectRatio, durationSec }) => ({
      ...(referenceImageUrls?.length ? { reference_images: [...referenceImageUrls] } : imageUrl ? { start_image: imageUrl } : {}),
      prompt: namePictures(prompt, referenceImageUrls, (n) => `@image_${n}`), aspect_ratio: aspectRatio, duration: durationSec,
    }),
  },
};

/** A model next-admin's own pipelines may run: listed and not reserved for one tool (onlyFor: video-workbench 破框). */
export function isVideoMotionModel(v: unknown): v is VideoMotionModel {
  return typeof v === "string" && Object.prototype.hasOwnProperty.call(MOTION_MODELS, v) && !MOTION_MODELS[v as VideoMotionModel].onlyFor;
}

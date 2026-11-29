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
 *   (Kling 3.0 Omni was tested too and left out by the operator, 2026-11-30.)
 * Operator 2026-11-30: only these two plus Gemini Omni (video-workbench gemini-video.cjs). Runway Gen-4 Turbo, Luma Ray 3.2,
 * Veo 3.1 and Veo 3.1 Fast were removed (none broke out of the frame: tools/ai-models MeasuredRuns breakout-video); old
 * jobs and settings naming them: video-workbench generation-policy.cjs RETIRED_VIDEO_MODELS, here isVideoMotionModel = false.
 * The prompt line naming the pictures is added here (the vendor adapter), so callers' prompts stay vendor-neutral.
 */

export type VideoMotionModel =
  | "seedance-2-0-mini"
  | "kling-v4-flash";

export interface MotionInputOptions {
  imageUrl?: string;
  /** Subject references (2 or more pictures of the characters and props). Only a model with maxReferenceImages > 1 reads it. */
  referenceImageUrls?: readonly string[];
  prompt: string;
  aspectRatio: "16:9" | "9:16";
  durationSec: number;
  /** Omitted = the model's own default (NA's video pipeline relies on that). */
  resolution?: "720p";
  /** false = no sound track (靜音); only a model with canMute reads it. Omitted = with sound. */
  audio?: boolean;
}

export interface MotionConfig {
  slug: string;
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
  /** The sound track can be switched off (Seedance generate_audio:false); Kling 4.0 Flash has no such field. */
  canMute: boolean;
  buildInput: (opts: MotionInputOptions) => Record<string, unknown>;
}

const range = (from: number, to: number): number[] => Array.from({ length: to - from + 1 }, (_, i) => from + i);
/** "<names> are the character reference images." before the prompt; nothing without references. */
const namePictures = (prompt: string, refs: readonly string[] | undefined, name: (n: number) => string): string =>
  refs?.length ? `${refs.map((_, i) => name(i + 1)).join(" ")} ${refs.length > 1 ? "are the character reference images" : "is the character reference image"}.\n${prompt}` : prompt;

export const MOTION_MODELS: Record<VideoMotionModel, MotionConfig> = {
  // Per-second price at 720p, so every length the schema allows is priced; 4 s is the shortest sent (the schema gives no minimum).
  "seedance-2-0-mini": {
    slug: "bytedance/seedance-2.0-mini",
    defaultDurationSec: 5,
    durations: range(4, 15),
    ratios: ["16:9", "9:16"],
    requiresImage: false,
    maxReferenceImages: 9,
    audio: true,
    canMute: true,
    buildInput: ({ imageUrl, referenceImageUrls, prompt, aspectRatio, durationSec, audio }) => ({
      ...(referenceImageUrls?.length ? { reference_images: [...referenceImageUrls] } : imageUrl ? { image: imageUrl } : {}),
      prompt: namePictures(prompt, referenceImageUrls, (n) => `[Image${n}]`), aspect_ratio: aspectRatio, duration: durationSec,
      resolution: "720p", generate_audio: audio !== false,
    }),
  },
  "kling-v4-flash": {
    slug: "kwaivgi/kling-v4-flash",
    defaultDurationSec: 5,
    durations: range(3, 20),
    ratios: ["16:9", "9:16"],
    requiresImage: false,
    maxReferenceImages: 10,
    imageTypes: ["png", "jpeg"],
    audio: true,
    canMute: false,
    buildInput: ({ imageUrl, referenceImageUrls, prompt, aspectRatio, durationSec }) => ({
      ...(referenceImageUrls?.length ? { reference_images: [...referenceImageUrls] } : imageUrl ? { start_image: imageUrl } : {}),
      prompt: namePictures(prompt, referenceImageUrls, (n) => `@image_${n}`), aspect_ratio: aspectRatio, duration: durationSec,
    }),
  },
};

export function isVideoMotionModel(v: unknown): v is VideoMotionModel {
  return typeof v === "string" && Object.prototype.hasOwnProperty.call(MOTION_MODELS, v);
}

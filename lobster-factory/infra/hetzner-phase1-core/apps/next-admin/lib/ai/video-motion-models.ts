/**
 * Replicate image/text-to-video models: the one list. lib/tarot/video-motion-gen.ts calls them; video-workbench
 * (apps/video-workbench/backend/replicate-video.cjs) loads this file with Node type stripping, so it imports
 * nothing and uses only erasable TypeScript. Prices: cost-model.ts VIDEO_MOTION_RATES (keys checked by type).
 *
 * Input schemas read from GET /v1/models/<slug> (2026-09-12, rechecked 2026-11-05):
 *   - Runway Gen-4 Turbo: image required, field "image"; 5/10 s
 *   - Google Veo 3.1 / 3.1 Fast: image optional, field "image"; 4/6/8 s; resolution defaults to 1080p (price is
 *     per output second by audio variant only, not resolution); generate_audio off (narration is made separately)
 *   - Luma Ray 3.2: first frame "start_image" (only with 5 s; aspect_ratio then follows the image); priced per video
 *     by resolution x duration, rate pinned for 720p 5 s
 *
 * Reference images (schemas read 2026-11-27): only Veo 3.1 has "reference_images" (1-3 subject references, 8 s only;
 * "Last frame is ignored if reference images are provided"). Veo 3.1 Fast, Runway and Luma take one image, the first
 * frame. So: imageUrl = the first frame; referenceImageUrls = subject references, sent instead of it, never with it.
 *
 * Read 2026-11-30 (both make sound; prices = Replicate bills / page, cost-model.ts):
 *   - Seedance 2.0 Mini: first frame "image"; "reference_images" up to 9, "Cannot be used together with first/last frame
 *     images"; duration integer up to 15 (-1 = model picks, unused); generate_audio default true; prompt names the
 *     pictures [Image1], [Image2]. Refuses a real-person reference picture (E005, not billed: replicate-video.cjs).
 *   - Kling 4.0 Flash: first frame "start_image"; "reference_images", up to 10 counting start_image; 3-20 s; always has
 *     sound (no field); aspect_ratio ignored with start_image; prompt names them @image_1 (start_image first).
 *   - Kling: pictures .jpg/.jpeg/.png only (imageTypes); Seedance names no type limit.
 *   (Kling 3.0 Omni was tested too and left out by the operator, 2026-11-30.)
 * The prompt line naming the pictures is added here (the vendor adapter), so callers' prompts stay vendor-neutral.
 */

export type VideoMotionModel =
  | "runway-gen4-turbo"
  | "veo-3-1-fast"
  | "veo-3-1"
  | "luma-ray-3-2"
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
  /** The output has a sound track. Veo is sent generate_audio:false, Runway and Luma make none; Seedance is
   *  sent generate_audio:true and Kling 4.0 Flash always has it. */
  audio: boolean;
  buildInput: (opts: MotionInputOptions) => Record<string, unknown>;
}

const range = (from: number, to: number): number[] => Array.from({ length: to - from + 1 }, (_, i) => from + i);
/** "<names> are the character reference images." before the prompt; nothing without references. */
const namePictures = (prompt: string, refs: readonly string[] | undefined, name: (n: number) => string): string =>
  refs?.length ? `${refs.map((_, i) => name(i + 1)).join(" ")} ${refs.length > 1 ? "are the character reference images" : "is the character reference image"}.\n${prompt}` : prompt;

export const MOTION_MODELS: Record<VideoMotionModel, MotionConfig> = {
  "runway-gen4-turbo": {
    slug: "runwayml/gen4-turbo",
    defaultDurationSec: 5,
    durations: [5, 10],
    ratios: ["16:9", "9:16"],
    requiresImage: true,
    maxReferenceImages: 1,
    audio: false,
    buildInput: ({ imageUrl, prompt, aspectRatio, durationSec }) => ({
      image: imageUrl, prompt, aspect_ratio: aspectRatio, duration: durationSec,
    }),
  },
  "veo-3-1-fast": {
    slug: "google/veo-3.1-fast",
    defaultDurationSec: 8,
    durations: [4, 6, 8],
    ratios: ["16:9", "9:16"],
    requiresImage: false,
    maxReferenceImages: 1,
    audio: false,
    buildInput: ({ imageUrl, prompt, aspectRatio, durationSec, resolution }) => ({
      ...(imageUrl ? { image: imageUrl } : {}), prompt, aspect_ratio: aspectRatio, duration: durationSec, generate_audio: false,
      ...(resolution ? { resolution } : {}),
    }),
  },
  "veo-3-1": {
    slug: "google/veo-3.1",
    defaultDurationSec: 8,
    durations: [4, 6, 8],
    ratios: ["16:9", "9:16"],
    requiresImage: false,
    maxReferenceImages: 3,
    multiImageDurations: [8],
    audio: false,
    buildInput: ({ imageUrl, referenceImageUrls, prompt, aspectRatio, durationSec, resolution }) => ({
      ...(referenceImageUrls?.length ? { reference_images: [...referenceImageUrls] } : imageUrl ? { image: imageUrl } : {}), prompt, aspect_ratio: aspectRatio, duration: durationSec, generate_audio: false,
      ...(resolution ? { resolution } : {}),
    }),
  },
  "luma-ray-3-2": {
    slug: "luma/ray-3.2",
    defaultDurationSec: 5,
    durations: [5],
    ratios: ["16:9", "9:16"],
    requiresImage: false,
    maxReferenceImages: 1,
    audio: false,
    buildInput: ({ imageUrl, prompt, aspectRatio, durationSec }) => ({
      ...(imageUrl ? { start_image: imageUrl } : {}), prompt, aspect_ratio: aspectRatio, duration: durationSec, resolution: "720p",
    }),
  },
  // Per-second price at 720p, so every length the schema allows is priced; 4 s is the shortest sent (the schema gives no minimum).
  "seedance-2-0-mini": {
    slug: "bytedance/seedance-2.0-mini",
    defaultDurationSec: 5,
    durations: range(4, 15),
    ratios: ["16:9", "9:16"],
    requiresImage: false,
    maxReferenceImages: 9,
    audio: true,
    buildInput: ({ imageUrl, referenceImageUrls, prompt, aspectRatio, durationSec }) => ({
      ...(referenceImageUrls?.length ? { reference_images: [...referenceImageUrls] } : imageUrl ? { image: imageUrl } : {}),
      prompt: namePictures(prompt, referenceImageUrls, (n) => `[Image${n}]`), aspect_ratio: aspectRatio, duration: durationSec,
      resolution: "720p", generate_audio: true,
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
    buildInput: ({ imageUrl, referenceImageUrls, prompt, aspectRatio, durationSec }) => ({
      ...(referenceImageUrls?.length ? { reference_images: [...referenceImageUrls] } : imageUrl ? { start_image: imageUrl } : {}),
      prompt: namePictures(prompt, referenceImageUrls, (n) => `@image_${n}`), aspect_ratio: aspectRatio, duration: durationSec,
    }),
  },
};

export function isVideoMotionModel(v: unknown): v is VideoMotionModel {
  return typeof v === "string" && Object.prototype.hasOwnProperty.call(MOTION_MODELS, v);
}

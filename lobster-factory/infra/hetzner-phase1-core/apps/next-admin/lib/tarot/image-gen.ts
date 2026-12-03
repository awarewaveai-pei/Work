// Server-side image generation for the tarot print-file tool.
// Models (provider keys in app env), cheapest → priciest:
//   flux-schnell/dev  → Replicate BFL (text2img; dev adds img2img)
//   openai-low/med/hi → OpenAI images (OPENAI_IMAGE_MODEL in lib/ai/cost-model.ts); openai-25-edit → gpt-image-2.5-sunburst,
//                       openai-26-edit → gpt-image-2.6-sunburst (config.openaiModel; the only model that takes `mask`)
//   ideogram-*        → Ideogram via Replicate (v2a-turbo/v3-balanced/v4-turbo/v4-quality/character)
//   nano-banana-2     → Google Gemini Nano Banana 2.1, direct (half the price of Replicate's Nano Banana 2, ranked higher; 2026-11-10)
//   nano-banana-pro   → Google Gemini Image via Replicate
//   flux-2-max        → BFL Flux.2 Max via Replicate
//   codex-image       → the operator's laptop, Codex on her ChatGPT plan (lib/tarot/codex-bridge.ts; free, operator only)
//   laptop-*          → the operator's laptop GPU, local ComfyUI models through the same bridge (tool "comfy"; free, operator only)
// Returns uniform `data:image/png;base64,...` so the client treats all models the same.
// Prompts arrive in English: the studio translates non-English subject/style once per deck (lib/tarot/translate.ts), never here.

import sharp from "sharp";
import { getDesignsPublicBase } from "../storage/r2";
import { MODEL_SPECS } from "./model-specs";
import { providerUrl } from "@/lib/ai/gateway";
import { readPrediction } from "@/lib/ai/replicate-poll";
import { fetchReplicateOutput } from "@/lib/ai/replicate-output";
import type { Grant } from "@/lib/entitlements/can";
import { holdCost, logImageResult } from "@/lib/ai/log-ai-call";
import { imageCostUsd } from "@/lib/ai/cost-calculator";
import { CODEX_JOB_MS, COMFY_JOB_MS, codexAllowed, codexDeferred, runOnLaptop, type CodexRef, type ComfyEngine } from "./codex-bridge";
import { IMAGE_MODELS, imageRunUsd } from "../../public/editor-shared/image-models.js";
import { GEMINI_IMAGE_TOKEN_RATES, OPENAI_IMAGE_MODEL, OPENAI_IMAGE_TOKEN_RATES, geminiMediaUsd, type GeminiMediaUsage } from "@/lib/ai/cost-model";
import { isAspectRatio, modelTakesRatio, VALID_ASPECT_RATIOS, type AspectRatio, type ModelAspectRatio } from "@/lib/studio/model-options";

const GEN_TIMEOUT_MS = 58_000; // default; a model sets ModelConfig.timeoutMs when its route allows more (app nginx proxy_read_timeout is 300s)
// Replicate holds a "Prefer: wait" request up to this many seconds, then answers with the running prediction: shorter
// than GEN_TIMEOUT_MS so the prediction id is always in hand before our own deadline (cancel + log it, below).
const REPLICATE_WAIT_S = 45;
export const REPLICATE_POLL_MS = 2_500;
// flux-dev guidance scale. BFL recommends 1.5–5; >5 oversaturates. Higher = closer prompt adherence
// which pushes art style onto figures. flux-schnell dropped guidance entirely (sending it may 422).
const FLUX_DEV_GUIDANCE = 5;

export type TarotModel =
  | "flux-schnell"
  | "flux-dev"
  | "flux-kontext-dev"
  | "flux-kontext-pro"
  | "openai-low"
  | "openai-medium"
  | "openai-high"
  | "openai-25-edit"
  | "openai-26-edit"
  | "flux-2-klein-4b"
  | "flux-kontext-fast"
  | "ideogram-v2a-turbo"
  | "ideogram-v3-balanced"
  | "ideogram-v4-turbo"
  | "ideogram-v4-quality"
  | "ideogram-character"
  | "nano-banana-2"
  | "nano-banana-pro"
  | "flux-2-max"
  | "codex-image"
  | "laptop-zimage"
  | "laptop-klein"
  | "laptop-qwen-edit";

// Ratios: one list, lib/studio/model-options.ts (catalog image-models.js). "2:3" is the traditional tarot portrait format.
export { isAspectRatio, VALID_ASPECT_RATIOS, type AspectRatio };

/** Input to a model's buildInput function — shared across all apps using this combo-pack. */
export interface BuildInputParams {
  prompt: string;
  aspectRatio: AspectRatio;
  seed: number;
  referenceImages: string[]; // base64 data URLs or HTTPS URLs
}

interface ModelConfig {
  provider: "flux" | "openai" | "replicate" | "gemini" | "codex" | "laptop";
  /** provider "laptop": the local ComfyUI model the worker runs (reference counts: its catalog row's minRefs..maxRefs). */
  engine?: ComfyEngine;
  /** Gemini model id (provider "gemini"; GEMINI_IMAGE_TOKEN_RATES key). */
  geminiModel?: string;
  /** Replicate slug for legacy flux models (owner/name). */
  fluxModel?: string;
  /** Replicate slug for generic replicate models (owner/name). */
  slug?: string;
  supportsImg2img: boolean;
  quality?: "low" | "medium" | "high";
  /** OpenAI image model id when not OPENAI_IMAGE_MODEL (2026-11-01: gpt-image-2.5-sunburst keeps an edited photo's unmasked pixels and prints onto fabric following its folds; gpt-image-2 did not). */
  openaiModel?: string;
  /** Overrides GEN_TIMEOUT_MS; the calling route's maxDuration must cover it. */
  timeoutMs?: number;
  /**
   * Per-model input builder. Returns the full `input` object sent to the Replicate prediction API.
   * This is the flexible combo-pack abstraction reusable across apps beyond Tarot Studio.
   */
  buildInput?: (p: BuildInputParams) => Record<string, unknown>;
}


// ── Aspect ratio mapping helpers (verified against live Replicate schemas 2026-06-11) ──

// Ideogram v4 has NO aspect_ratio — resolution enum (WxH strings) only. NO seed either.
// All five values below confirmed present in the live v4 resolution enum; 1792x2240 = 4:5 exact.
// 4:3/3:4/16:9 entries are approximate ~3-4MP values (unverified against live enum; may 422 on v4).
const IDEOGRAM_V4_RES: Record<AspectRatio, string> = {
  "2:3": "1664x2496",
  "3:2": "2496x1664",
  "4:5": "1792x2240",
  "1:1": "2048x2048",
  "9:16": "1440x2560",
  "4:3": "2048x1536",
  "3:4": "1536x2048",
  "16:9": "2560x1440",
};

export const TAROT_MODELS: Record<TarotModel, ModelConfig> = {
  // ── Existing Flux (via Replicate) ──────────────────────────────────────────
  "flux-schnell": {
    provider: "flux",
    fluxModel: "black-forest-labs/flux-schnell",
    supportsImg2img: false,
  },
  "flux-dev": {
    provider: "flux",
    fluxModel: "black-forest-labs/flux-dev",
    supportsImg2img: true,
  },
  // ── BFL FLUX Kontext (in-context image editing via Replicate) ─────────────
  // input_image accepts a single reference URL/base64; aspect_ratio passes through as BFL string.
  // Kontext is designed to incorporate a reference image contextually into a new generation,
  // making it well-suited for mockup (design → garment) use cases.
  "flux-kontext-dev": {
    provider: "replicate",
    slug: "black-forest-labs/flux-kontext-dev",
    supportsImg2img: true,
    buildInput: ({ prompt, aspectRatio, referenceImages }) => {
      const input: Record<string, unknown> = {
        prompt,
        aspect_ratio: aspectRatio,
        output_format: "png",
      };
      if (referenceImages.length > 0) input.input_image = referenceImages[0];
      return input;
    },
  },
  "flux-kontext-pro": {
    provider: "replicate",
    slug: "black-forest-labs/flux-kontext-pro",
    supportsImg2img: true,
    buildInput: ({ prompt, aspectRatio, referenceImages }) => {
      const input: Record<string, unknown> = {
        prompt,
        aspect_ratio: aspectRatio,
        output_format: "png",
      };
      if (referenceImages.length > 0) input.input_image = referenceImages[0];
      return input;
    },
  },
  // ── OpenAI gpt-image-1 ────────────────────────────────────────────────────
  "openai-low": { provider: "openai", supportsImg2img: true, quality: "low" },
  "openai-medium": { provider: "openai", supportsImg2img: true, quality: "medium" },
  "openai-high": { provider: "openai", supportsImg2img: true, quality: "high" },
  // 25-35 s measured 2026-11-01 (4 edits, high, 2 refs); fabric-print route maxDuration 120.
  "openai-25-edit": { provider: "openai", supportsImg2img: true, quality: "high", openaiModel: "gpt-image-2.5-sunburst", timeoutMs: 110_000 },
  // 2.6 sunburst (OpenAI 2026-11-09: "precise edits"); the genfill route's mask edit (TarotGenParams.mask).
  "openai-26-edit": { provider: "openai", supportsImg2img: true, quality: "high", openaiModel: "gpt-image-2.6-sunburst", timeoutMs: 110_000 },
  // ── Ideogram via Replicate ────────────────────────────────────────────────
  // v2a/v3 keep seed support; v4 dropped seed entirely (live schema 2026-06-11).
  // Optional enum params (style_type/magic_prompt_option) omitted — defaults are fine and the
  // live enum casing is "Auto"/"None" (sending "AUTO" would 422).
  // v2a enum lacks 4:5 (live 422 verified 2026-06-11) — map to nearest 3:4.
  "ideogram-v2a-turbo": {
    provider: "replicate",
    slug: "ideogram-ai/ideogram-v2a-turbo",
    supportsImg2img: false,
    buildInput: ({ prompt, aspectRatio, seed }) => ({
      prompt,
      aspect_ratio: aspectRatio === "4:5" ? "3:4" : aspectRatio,
      seed,
    }),
  },
  "ideogram-v3-balanced": {
    provider: "replicate",
    slug: "ideogram-ai/ideogram-v3-balanced",
    supportsImg2img: false,
    buildInput: ({ prompt, aspectRatio, seed }) => ({
      prompt,
      aspect_ratio: aspectRatio,
      seed,
    }),
  },
  "ideogram-v4-turbo": {
    provider: "replicate",
    slug: "ideogram-ai/ideogram-v4-turbo",
    supportsImg2img: false,
    buildInput: ({ prompt, aspectRatio }) => ({
      prompt,
      resolution: IDEOGRAM_V4_RES[aspectRatio],
    }),
  },
  "ideogram-v4-quality": {
    provider: "replicate",
    slug: "ideogram-ai/ideogram-v4-quality",
    supportsImg2img: false,
    buildInput: ({ prompt, aspectRatio }) => ({
      prompt,
      resolution: IDEOGRAM_V4_RES[aspectRatio],
    }),
  },
  // character_reference_image is a SINGULAR string and REQUIRED (live schema).
  "ideogram-character": {
    provider: "replicate",
    slug: "ideogram-ai/ideogram-character",
    supportsImg2img: true,
    buildInput: ({ prompt, aspectRatio, seed, referenceImages }) => {
      if (referenceImages.length === 0) throw new Error("character_reference_required");
      return {
        prompt,
        aspect_ratio: aspectRatio,
        seed,
        rendering_speed: "Default",
        character_reference_image: referenceImages[0],
      };
    },
  },
  // ── Google models via Replicate (no seed param on any of them) ────────────
  // The two cheap whole-image editors (2026-11-09). klein: `images` + output_megapixels "1" (billed per MP in and out, image-models.js);
  // kontext-fast (Pruna's distilled FLUX Kontext): `img_cond_path` is the image, and aspect_ratio defaults to the input's.
  "flux-2-klein-4b": {
    provider: "replicate",
    slug: "black-forest-labs/flux-2-klein-4b",
    supportsImg2img: true,
    buildInput: ({ prompt, aspectRatio, seed, referenceImages }) => {
      const input: Record<string, unknown> = {
        prompt, seed, output_format: "png", output_megapixels: "1",
        aspect_ratio: referenceImages.length > 0 ? "match_input_image" : aspectRatio,
      };
      if (referenceImages.length > 0) input.images = referenceImages;
      return input;
    },
  },
  "flux-kontext-fast": {
    provider: "replicate",
    slug: "prunaai/flux-kontext-fast",
    supportsImg2img: true,
    buildInput: ({ prompt, seed, referenceImages }) => ({
      prompt, seed, img_cond_path: referenceImages[0], output_format: "png", aspect_ratio: "match_input_image",
    }),
  },
  // App id kept (saved picks, cost rows); runs Nano Banana 2.1 at 2K like the Replicate Nano Banana 2 it replaced.
  "nano-banana-2": {
    provider: "gemini",
    geminiModel: "gemini-nano-banana-2.1",
    supportsImg2img: true,
  },
  "nano-banana-pro": {
    provider: "replicate",
    slug: "google/nano-banana-pro",
    supportsImg2img: true,
    buildInput: ({ prompt, aspectRatio, referenceImages }) => {
      const input: Record<string, unknown> = {
        prompt,
        aspect_ratio: aspectRatio,
        resolution: "2K",
        output_format: "png",
        // Its fallback is a ByteDance model (Replicate schema, 2026-10-22); the deck never uses Chinese-vendor models.
        allow_fallback_model: false,
      };
      if (referenceImages.length > 0) {
        input.image_input = referenceImages;
      }
      return input;
    },
  },
  // ── BFL Flux.2 Max via Replicate ──────────────────────────────────────────
  // Live schema has a native aspect_ratio enum covering all five ratios — simpler than w×h.
  "flux-2-max": {
    provider: "replicate",
    slug: "black-forest-labs/flux-2-max",
    supportsImg2img: false,
    buildInput: ({ prompt, aspectRatio, seed }) => ({
      prompt,
      aspect_ratio: aspectRatio,
      resolution: "1 MP",
      seed,
      output_format: "png",
    }),
  },
  // The operator's laptop (codex-bridge.ts). Runs only detached from the browser's request (deferCodexWork), so its time
  // is the bridge's queue wait + lease, not Cloudflare's ~100 s: measured 47-83 s to draw, 76-115 s to edit with a reference.
  "codex-image": { provider: "codex", supportsImg2img: true, timeoutMs: CODEX_JOB_MS },
  // The operator's laptop GPU (WSL ComfyUI, scripts/local-image-engine/), queued on the same bridge as Codex (tool "comfy").
  // Measured 2026-12-03 at 1344x768: klein 9-15 s, qwen edit 75-141 s. Reference counts: the catalog rows (PLAN §L9):
  // Z-Image draws from text only, Klein takes up to 2, Qwen-Image-Edit edits 1-2 and needs at least one.
  "laptop-zimage": { provider: "laptop", engine: "zimage", supportsImg2img: false, timeoutMs: COMFY_JOB_MS },
  "laptop-klein": { provider: "laptop", engine: "klein", supportsImg2img: true, timeoutMs: COMFY_JOB_MS },
  "laptop-qwen-edit": { provider: "laptop", engine: "qwen-edit", supportsImg2img: true, timeoutMs: COMFY_JOB_MS },
};

export function isTarotModel(v: unknown): v is TarotModel {
  return typeof v === "string" && Object.prototype.hasOwnProperty.call(TAROT_MODELS, v);
}


export interface TarotGenParams {
  model: TarotModel;
  prompt: string;
  /**
   * data: URLs of reference images for style transfer (where the model supports it).
   * FLUX uses only the first; gpt-image-2 can consume several; nano-banana accepts up to 14.
   */
  referenceImages?: string[];
  /** "subject": referenceImages are what a NEW picture shows (a product to place, a style), not a picture to edit. Codex
   *  only (its worker words the references by it); other providers take references their own way. */
  refRole?: "subject";
  /** Mask over referenceImages[0] (same pixel size), WHITE = change, as a PNG data URL. OpenAI /images/edits only (it wants
   *  transparent = edit: converted in generateOpenai); other providers ignore it. */
  mask?: string;
  /** Reproducibility seed (most Replicate models; gpt-image-2 ignores it). */
  seed?: number | null;
  /** Output aspect ratio. Defaults to "2:3" (traditional tarot portrait). One the model does not take is refused
   *  (runGeneration, modelTakesRatio): only a catalog row with `ratios` reaches past AspectRatio. */
  aspectRatio?: ModelAspectRatio;
  /** When true, FLUX models use explicit print-quality pixel dims instead of megapixels:"1".
   *  Tarot cards: 300 DPI @ 7.6×12.6 cm = 896×1488 px. Studio/Mockup: omit (stays 1 MP). */
  printQuality?: boolean;
  /** Where the cost row says the image came from; the row itself is always written (generateTarotImage). */
  costLog?: { route: string; tool: string; jobId?: string | null };
}

export type TarotGenResult =
  /** costUsd: the exact charge when the provider reports usage (OpenAI images); otherwise the per-image price applies. */
  | { ok: true; image: string; seed: number | null; costUsd?: number; /** extra ledger facts (Codex: tokens, plan quota %) */ logMeta?: Record<string, number | boolean> }
  /** billed: the provider finished (and charged) before the failure, so the caller still logs the cost. */
  | { ok: false; error: string; billed?: boolean; costUsd?: number };

function parseDataUrl(dataUrl: string): { mime: string; buffer: Buffer } | null {
  const m = /^data:(.+?);base64,(.+)$/.exec(dataUrl);
  if (!m) return null;
  return { mime: m[1], buffer: Buffer.from(m[2], "base64") };
}

const MAX_OUTPUT_BYTES = 20 * 1024 * 1024;


// Inbound reference images may arrive as our own My Designs picks — public R2 URLs
// (Replicate models fetch those directly; gpt-image-1 needs raw bytes). Only the
// designs bucket's own public origin is fetchable here (SSRF guard, same allowlist
// the studio route validates against via getDesignsPublicBase).
function isAllowedInputUrl(raw: string): boolean {
  const base = getDesignsPublicBase();
  if (!raw.startsWith(base + "/")) return false;
  try {
    const u = new URL(raw);
    return u.protocol === "https:" && u.host === new URL(base).host;
  } catch {
    return false;
  }
}

// gpt-image-1 /images/edits only accepts these three; map to the filename extension
// OpenAI expects. Anything else is rejected here with a clear cause rather than letting
// OpenAI bounce the whole request with an opaque error.
const OPENAI_REF_MIME: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

async function ownDesignUrlToBlob(
  url: string,
  signal: AbortSignal,
): Promise<{ blob: Blob; ext: string } | null> {
  // redirect:"manual" fails closed (opaque status 0 → !res.ok) so a 3xx cannot bounce
  // off the allowlisted origin and defeat isAllowedInputUrl's SSRF guard.
  const res = await fetch(url, { signal, redirect: "manual" });
  if (!res.ok) return null;
  const mime = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  const ext = OPENAI_REF_MIME[mime];
  if (!ext) return null;
  if (Number(res.headers.get("content-length") ?? "0") > MAX_OUTPUT_BYTES) return null;
  // Stream with a hard ceiling: content-length can be absent on chunked responses, so we
  // must bound the read itself — never buffer the whole body before checking its size
  // (an oversized object would OOM the box, which is already memory-constrained).
  const reader = res.body?.getReader();
  if (!reader) return null;
  const chunks: BlobPart[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_OUTPUT_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return { blob: new Blob(chunks, { type: mime }), ext };
}

async function urlToDataUrl(url: string, signal: AbortSignal): Promise<string> {
  // Replicate output hosts only, on every redirect hop (SSRF guard); a refusal throws output_url_not_allowed.
  const res = await fetchReplicateOutput(url, fetch, { signal });
  if (!res.ok) throw new Error(`fetch_output_failed_${res.status}`);
  const declared = Number(res.headers.get("content-length") ?? "0");
  if (declared > MAX_OUTPUT_BYTES) throw new Error("output_too_large");
  const ab = await res.arrayBuffer();
  if (ab.byteLength > MAX_OUTPUT_BYTES) throw new Error("output_too_large");
  const mime = res.headers.get("content-type") ?? "image/png";
  return `data:${mime};base64,${Buffer.from(ab).toString("base64")}`;
}

// Retry once on Replicate 429 after honouring the retry_after window.
// Account balance < $5 → burst=1, 6 req/min; retry_after is typically 3–12s.
export async function fetchWithRetry429(url: string, options: RequestInit & { signal?: AbortSignal }): Promise<Response> {
  const res = await fetch(url, options);
  if (res.status !== 429) return res;
  const bodyText = await res.text().catch(() => "");
  let waitMs = 12_000; // safe default above the max observed retry_after
  try {
    const b = JSON.parse(bodyText) as { retry_after?: number };
    if (typeof b.retry_after === "number" && b.retry_after > 0)
      waitMs = Math.min(15_000, Math.ceil(b.retry_after) * 1000 + 1_000); // cap at 15s; +1s cushion
  } catch {}
  console.info(`[tarot] 429 rate-limited — waiting ${waitMs}ms before retry`);
  // Wire wait to the AbortSignal so the 58s route timeout can short-circuit before the 60s hard kill.
  await new Promise<void>((resolve, reject) => {
    if (options.signal?.aborted) return reject(new Error("The operation was aborted."));
    const t = setTimeout(resolve, waitMs);
    options.signal?.addEventListener("abort", () => { clearTimeout(t); reject(new Error("The operation was aborted.")); }, { once: true });
  });
  return fetch(url, options);
}

interface Prediction { status: string; output?: string[] | string; error?: string; urls?: { get?: string; cancel?: string } }

/** Polls a created prediction to its end. At our deadline it is cancelled and reported billed: Replicate charges for the
 *  time it already ran, and without this the cost would vanish with the aborted request. */
async function pollPrediction(start: Prediction, token: string, signal: AbortSignal): Promise<{ prediction: Prediction } | { failed: TarotGenResult }> {
  let prediction = start;
  try {
    while (prediction.status === "starting" || prediction.status === "processing") {
      if (!prediction.urls?.get) break;
      await new Promise((r) => setTimeout(r, REPLICATE_POLL_MS));
      if (signal.aborted) throw new Error("The operation was aborted.");
      const read = await readPrediction<Prediction>(prediction.urls.get, token, signal);
      if (!read) continue;
      if (read.ok === false) return { failed: { ok: false, error: `replicate_poll_${read.status}`, billed: true } };
      prediction = read.prediction;
    }
    return { prediction };
  } catch (e: unknown) {
    if (!signal.aborted) throw e;
    // Our own signal is spent: a fresh request, not awaited, so the response is not held up.
    if (prediction.urls?.cancel) void fetch(prediction.urls.cancel, { method: "POST", headers: { Authorization: `Bearer ${token}` } }).catch(() => {});
    return { failed: { ok: false, error: "generation_timeout", billed: true } };
  }
}

// ── FLUX (Replicate) — legacy path kept for backward compatibility ─────────────
async function generateFlux(params: TarotGenParams, config: ModelConfig, signal: AbortSignal, grant: Grant): Promise<TarotGenResult> {
  const token = process.env.REPLICATE_API_TOKEN;
  if (!token) return { ok: false, error: "missing_replicate_api_token" };

  const seed = params.seed ?? Math.floor(Math.random() * 1_000_000_000);
  const ar = (params.aspectRatio ?? "2:3") as AspectRatio;
  // FLUX schnell/dev only accept aspect_ratio from a named enum — no width/height params in schema.
  // printQuality is a no-op for FLUX; use aspect_ratio for all requests.
  const input: Record<string, unknown> = {
    prompt: params.prompt,
    aspect_ratio: ar,
    output_format: "png",
    output_quality: 100,
    num_outputs: 1,
    megapixels: "1",
    // go_fast=true uses fp8-quantized weights: faster but NON-deterministic even with fixed seed.
    // Force bf16 for reproducible deck generation.
    go_fast: false,
    seed,
  };
  if (config.fluxModel === "black-forest-labs/flux-dev") {
    input.guidance = FLUX_DEV_GUIDANCE;
  }
  const fluxRef = params.referenceImages?.[0];
  if (config.supportsImg2img && fluxRef) {
    input.image = fluxRef;
    input.prompt_strength = 0.82;
  }

  const headers = {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
    Prefer: `wait=${REPLICATE_WAIT_S}`,
  };

  const createRes = await fetchWithRetry429(providerUrl(grant, "replicate", `/v1/models/${config.fluxModel}/predictions`), {
    method: "POST",
    headers,
    body: JSON.stringify({ input }),
    signal,
  });
  if (!createRes.ok) {
    const detail = await createRes.text().catch(() => "");
    console.error("[tarot] replicate create failed", createRes.status, detail.slice(0, 500));
    return { ok: false, error: `replicate_${createRes.status}` };
  }

  const polled = await pollPrediction((await createRes.json()) as Prediction, token, signal);
  if ("failed" in polled) return polled.failed;
  const prediction = polled.prediction;

  if (prediction.status !== "succeeded") {
    console.error("[tarot] replicate not succeeded", prediction.status, prediction.error ?? "");
    return { ok: false, error: `replicate_${prediction.status}` };
  }

  const outUrl = Array.isArray(prediction.output) ? prediction.output[0] : prediction.output;
  if (!outUrl) return { ok: false, error: "replicate_empty_output", billed: true };
  return fetchFinishedOutput(outUrl as string, signal, seed);
}

// The prediction succeeded, so Replicate has charged: a failed download is reported as billed.
async function fetchFinishedOutput(url: string, signal: AbortSignal, seed: number | null): Promise<TarotGenResult> {
  try {
    return { ok: true, image: await urlToDataUrl(url, signal), seed };
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    return { ok: false, error: msg === "The operation was aborted." ? "generation_timeout" : msg, billed: true };
  }
}

// ── Generic Replicate — new models via per-model buildInput abstraction ─────────
async function generateReplicate(params: TarotGenParams, config: ModelConfig, signal: AbortSignal, grant: Grant): Promise<TarotGenResult> {
  const token = process.env.REPLICATE_API_TOKEN;
  if (!token) return { ok: false, error: "missing_replicate_api_token" };
  if (!config.slug || !config.buildInput) return { ok: false, error: "model_config_incomplete" };

  const seed = params.seed ?? Math.floor(Math.random() * 1_000_000_000);
  const input = config.buildInput({
    prompt: params.prompt,
    aspectRatio: (params.aspectRatio ?? "2:3") as AspectRatio, // a Replicate row lists no model-only ratio (runGeneration)
    seed,
    referenceImages: params.referenceImages ?? [],
  });
  // Provider prompt rewriting (Ideogram Magic Prompt) would replace the card's RWS details; off where the model allows.
  Object.assign(input, MODEL_SPECS[params.model].rewriteOff ?? {});

  const headers = {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
    Prefer: `wait=${REPLICATE_WAIT_S}`,
  };

  const createRes = await fetchWithRetry429(providerUrl(grant, "replicate", `/v1/models/${config.slug}/predictions`), {
    method: "POST",
    headers,
    body: JSON.stringify({ input }),
    signal,
  });
  if (!createRes.ok) {
    const detail = await createRes.text().catch(() => "");
    console.error(`[tarot] ${config.slug} create failed`, createRes.status, detail.slice(0, 500));
    return { ok: false, error: `replicate_${createRes.status}` };
  }

  const polled = await pollPrediction((await createRes.json()) as Prediction, token, signal);
  if ("failed" in polled) return polled.failed;
  const prediction = polled.prediction;

  if (prediction.status !== "succeeded") {
    console.error(`[tarot] ${config.slug} not succeeded`, prediction.status, prediction.error ?? "");
    return { ok: false, error: `replicate_${prediction.status}` };
  }

  const outUrl = Array.isArray(prediction.output) ? prediction.output[0] : prediction.output;
  if (!outUrl) return { ok: false, error: "replicate_empty_output", billed: true };
  return fetchFinishedOutput(outUrl as string, signal, seed);
}

// ── OpenAI images (OPENAI_IMAGE_MODEL) ──────────────────────────────────────────
async function generateOpenai(params: TarotGenParams, config: ModelConfig, signal: AbortSignal, grant: Grant): Promise<TarotGenResult> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return { ok: false, error: "missing_openai_api_key" };

  // The images API supports three sizes; map unsupported ratios to nearest.
  const sizeMap: Record<AspectRatio, string> = {
    "2:3": "1024x1536",
    "3:2": "1536x1024",
    "4:5": "1024x1536", // no 4:5 — use portrait
    "1:1": "1024x1024",
    "9:16": "1024x1536", // no 9:16 — use portrait
    "4:3": "1536x1024", // landscape → nearest (3:2)
    "3:4": "1024x1536", // portrait → nearest (2:3)
    "16:9": "1536x1024", // widescreen → nearest landscape
  };
  const SIZE = sizeMap[(params.aspectRatio ?? "2:3") as AspectRatio]; // OpenAI rows list no model-only ratio (runGeneration)
  const quality = config.quality ?? "medium";
  let res: Response;

  const refs = params.referenceImages ?? [];
  if (refs.length > 0) {
    const form = new FormData();
    form.append("model", config.openaiModel ?? OPENAI_IMAGE_MODEL);
    form.append("prompt", params.prompt);
    form.append("size", SIZE);
    form.append("quality", quality);
    for (let i = 0; i < refs.length; i++) {
      const ref = refs[i];
      const parsed = parseDataUrl(ref);
      if (parsed) {
        form.append("image[]", new Blob([new Uint8Array(parsed.buffer)], { type: parsed.mime }), `reference-${i}.png`);
        continue;
      }
      const fetched = isAllowedInputUrl(ref) ? await ownDesignUrlToBlob(ref, signal) : null;
      if (!fetched) return { ok: false, error: "invalid_reference_image" };
      form.append("image[]", fetched.blob, `reference-${i}.${fetched.ext}`);
    }
    if (params.mask) {
      const mask = await openaiMask(params.mask);
      if (!mask) return { ok: false, error: "invalid_mask" };
      form.append("mask", new Blob([new Uint8Array(mask)], { type: "image/png" }), "mask.png");
    }
    res = await fetch(providerUrl(grant, "openai", "/v1/images/edits"), {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}` },
      body: form,
      signal,
    });
  } else {
    res = await fetch(providerUrl(grant, "openai", "/v1/images/generations"), {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: config.openaiModel ?? OPENAI_IMAGE_MODEL, prompt: params.prompt, size: SIZE, quality, n: 1 }),
      signal,
    });
  }

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    console.error("[tarot] openai image failed", res.status, detail.slice(0, 500));
    let code = "";
    try { code = ((JSON.parse(detail) as { error?: { code?: string } })?.error?.code) ?? ""; } catch { /* non-JSON */ }
    return { ok: false, error: code ? `openai_${code}` : `openai_${res.status}` };
  }

  const json = (await res.json()) as { data?: { b64_json?: string }[]; usage?: OpenAiImageUsage };
  const costUsd = openaiImageCostUsd(json.usage);
  const b64 = json.data?.[0]?.b64_json;
  if (!b64) return { ok: false, error: "openai_empty_output", billed: true, costUsd }; // a 200 from the images API is charged
  return { ok: true, image: `data:image/png;base64,${b64}`, seed: null, costUsd };
}

// ── Google Gemini image, direct (Interactions API; aistudio.google.com/docs/image-generation, read 2026-11-10) ──────────
// Up to 14 references; every AspectRatio here is offered; 2K = 1,680 output tokens. store:false = Google keeps no copy.
async function generateGemini(params: TarotGenParams, config: ModelConfig, signal: AbortSignal, grant: Grant): Promise<TarotGenResult> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return { ok: false, error: "missing_gemini_api_key" };
  if (!config.geminiModel) return { ok: false, error: "model_config_incomplete" };
  const input: Record<string, unknown>[] = [{ type: "text", text: params.prompt }];
  for (const ref of params.referenceImages ?? []) {
    const own = parseDataUrl(ref) || !isAllowedInputUrl(ref) ? null : await ownDesignUrlToBlob(ref, signal);
    const parsed = parseDataUrl(ref) ?? (own ? { mime: own.blob.type, buffer: Buffer.from(await own.blob.arrayBuffer()) } : null);
    if (!parsed) return { ok: false, error: "invalid_reference_image" };
    input.push({ type: "image", mime_type: parsed.mime, data: parsed.buffer.toString("base64") });
  }
  const res = await fetch(providerUrl(grant, "gemini", "/v1beta/interactions"), {
    method: "POST",
    headers: { "x-goog-api-key": apiKey, "Content-Type": "application/json" },
    body: JSON.stringify({ model: config.geminiModel, input, response_format: { type: "image", aspect_ratio: params.aspectRatio ?? "2:3", image_size: "2K" }, store: false }),
    signal,
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    console.error(`[tarot] ${config.geminiModel} failed`, res.status, detail.slice(0, 500));
    return { ok: false, error: `gemini_${res.status}` };
  }
  const json = (await res.json()) as { steps?: { content?: { type?: string; data?: string; mime_type?: string }[] }[]; usage?: GeminiMediaUsage };
  const costUsd = geminiImageCostUsd(config.geminiModel, json.usage);
  const part = (json.steps ?? []).flatMap((s) => s.content ?? []).find((c) => c.type === "image" && c.data);
  if (!part?.data) return { ok: false, error: "gemini_empty_output", billed: true, costUsd };
  const png = part.mime_type === "image/png" ? part.data : (await sharp(Buffer.from(part.data, "base64")).png().toBuffer()).toString("base64");
  return { ok: true, image: `data:image/png;base64,${png}`, seed: null, costUsd };
}

/** The charge for one Gemini image reply, from its own usage (undefined when it reports none: the per-image price applies). */
function geminiImageCostUsd(model: string, u: GeminiMediaUsage | undefined): number | undefined {
  const r = GEMINI_IMAGE_TOKEN_RATES[model];
  return r && u && Number.isFinite(Number(u.total_output_tokens)) ? geminiMediaUsd(r, u) : undefined;
}

/** WHITE = change mask → the images API's RGBA mask whose TRANSPARENT pixels mark the area to edit (alpha = 255 − luminance). */
async function openaiMask(maskDataUrl: string): Promise<Buffer | null> {
  const parsed = parseDataUrl(maskDataUrl);
  if (!parsed) return null;
  const { data, info } = await sharp(parsed.buffer).removeAlpha().greyscale().raw().toBuffer({ resolveWithObject: true });
  const rgba = Buffer.alloc(info.width * info.height * 4);
  for (let i = 0; i < info.width * info.height; i++) rgba[i * 4 + 3] = 255 - data[i];
  return sharp(rgba, { raw: { width: info.width, height: info.height, channels: 4 } }).png().toBuffer();
}

interface OpenAiImageUsage {
  input_tokens_details?: { text_tokens?: number; image_tokens?: number };
  output_tokens?: number;
}
/** The charge for one images-API response, from its own usage (undefined when it reports none). */
function openaiImageCostUsd(u: OpenAiImageUsage | undefined): number | undefined {
  if (!u) return undefined;
  const r = OPENAI_IMAGE_TOKEN_RATES;
  return ((u.input_tokens_details?.text_tokens ?? 0) * r.textInPerM + (u.input_tokens_details?.image_tokens ?? 0) * r.imageInPerM
    + (u.output_tokens ?? 0) * r.imageOutPerM) / 1_000_000;
}

/** Shared by tarot, studio, content and video: the caller asks for its own product's feature (e.g. grantFor("studio.image")). */
export async function generateTarotImage(params: TarotGenParams, grant: Grant): Promise<TarotGenResult> {
  // Before any hold: a ratio this model does not take (image-models.js ratiosFor) never reaches a provider.
  if (params.aspectRatio != null && !modelTakesRatio(params.model, params.aspectRatio)) return { ok: false, error: "aspect_ratio_unsupported" };
  // Credits are held at the per-image price before the provider runs (Grant.hold); the settle uses the reported cost.
  // A per-megapixel row (image-models.js imageRunUsd) is held for its measured references + the most output it can return
  // (maxOutputMp), and charged for the output it actually returned.
  const mpRow = IMAGE_MODELS.find((m) => m.value === params.model && ("usdPerInputMp" in m || "usdPerOutputMp" in m));
  // Only references the model is sent count (a text-only model ignores them).
  // Invariant: the hold covers the input this call is billed for, so a reference whose size cannot be read is not sent.
  const inputMp = mpRow && TAROT_MODELS[params.model]?.supportsImg2img ? await megapixels(params.referenceImages ?? []) : 0;
  if (inputMp === null) return { ok: false, error: "invalid_reference_image" };
  const hold = await holdCost(grant, mpRow ? imageRunUsd(mpRow, { inputMp, outputMp: mpRow.maxOutputMp ?? 1 }) : imageCostUsd(params.model));
  if (!hold) return { ok: false, error: "no_credits" };
  const result = await runGeneration(params, grant);
  if (mpRow && result.costUsd === undefined && (result.ok || ("billed" in result && result.billed)))
    result.costUsd = imageRunUsd(mpRow, { inputMp, outputMp: (result.ok && (await megapixels([result.image]))) || 1 });
  // The one place an image's cost is logged: only here are all of its facts known -- whether the provider charged
  // (ok, or billed after a failed download), the model that ran, and the account the grant bills. Callers pass costLog.
  logImageResult(result, { route: params.costLog?.route ?? "tarot/image-gen", model: params.model, tool: params.costLog?.tool ?? "image",
    jobId: params.costLog?.jobId ?? null, grant, hold, ...(result.ok && result.logMeta ? { metadata: result.logMeta } : {}) });
  return result;
}

/** Codex on the operator's laptop: free, so never billed; refused to anyone but her (codexAllowed). No mask: the
 *  built-in Codex image tool takes none (its SKILL.md: masks are the API-key CLI path only), so a masked call is refused
 *  rather than silently repainting the whole picture. */
async function generateCodex(params: TarotGenParams, signal: AbortSignal, grant: Grant): Promise<TarotGenResult> {
  if (!codexAllowed(grant.actor)) return { ok: false, error: "codex_operator_only" };
  // A picture takes up to ~2 min: only a caller that answered the browser already (deferIfCodex) may wait for one.
  if (!codexDeferred()) return { ok: false, error: "codex_not_deferred" };
  if (params.mask) return { ok: false, error: "codex_no_mask" };
  const refs = await bridgeRefs(params.referenceImages ?? [], signal);
  if (!refs) return { ok: false, error: "invalid_reference_image" };
  const r = await runOnLaptop({ prompt: params.prompt, aspectRatio: params.aspectRatio ?? "2:3", refs, ...(params.refRole ? { refRole: params.refRole } : {}) }, signal);
  if ("error" in r) return { ok: false, error: r.error };
  if (!parseDataUrl(r.image)) return { ok: false, error: "codex_empty_output" };
  return { ok: true, image: r.image, seed: null, costUsd: 0, logMeta: { ...r.usage, free: true } };
}

/** A local ComfyUI model on the operator's laptop GPU: free, so never billed; the owner only, deferred only (as Codex).
 *  A reference count the engine does not take is refused here (laptop_bad_refs), before the laptop is asked. No mask. */
async function generateLaptop(params: TarotGenParams, config: ModelConfig, signal: AbortSignal, grant: Grant): Promise<TarotGenResult> {
  if (!codexAllowed(grant.actor)) return { ok: false, error: "laptop_operator_only" };
  if (!codexDeferred()) return { ok: false, error: "codex_not_deferred" };
  const row = (IMAGE_MODELS as readonly { value: string; maxRefs: number; minRefs?: number }[]).find((m) => m.value === params.model);
  if (!config.engine || !row) return { ok: false, error: "model_config_incomplete" };
  if (params.mask) return { ok: false, error: "laptop_no_mask" };
  const given = params.referenceImages ?? [];
  if (given.length < (row.minRefs ?? 0) || given.length > row.maxRefs) return { ok: false, error: "laptop_bad_refs" };
  const refs = await bridgeRefs(given, signal);
  if (!refs) return { ok: false, error: "invalid_reference_image" };
  const r = await runOnLaptop({ prompt: params.prompt, aspectRatio: params.aspectRatio ?? "2:3", refs, engine: config.engine,
    ...(params.refRole ? { refRole: params.refRole } : {}) }, signal);
  if ("error" in r) return { ok: false, error: r.error };
  if (!parseDataUrl(r.image)) return { ok: false, error: "laptop_engine_failed" };
  return { ok: true, image: r.image, seed: null, costUsd: 0, logMeta: { free: true } };
}

/** Reference pictures as the bridge carries them (mime + base64): data URLs, or own My Designs URLs fetched through the
 *  SSRF guard. null = one could not be read. */
async function bridgeRefs(images: readonly string[], signal: AbortSignal): Promise<CodexRef[] | null> {
  const refs: CodexRef[] = [];
  for (const ref of images) {
    const own = parseDataUrl(ref) || !isAllowedInputUrl(ref) ? null : await ownDesignUrlToBlob(ref, signal);
    const parsed = parseDataUrl(ref) ?? (own ? { mime: own.blob.type, buffer: Buffer.from(await own.blob.arrayBuffer()) } : null);
    if (!parsed) return null;
    refs.push({ mime: parsed.mime, b64: parsed.buffer.toString("base64") });
  }
  return refs;
}

/** Megapixels of images together, read from their own bytes (sharp): a data URL, or an own My Designs URL fetched
 *  through the same SSRF guard the OpenAI path uses (ownDesignUrlToBlob). null = one could not be measured. */
async function megapixels(images: readonly string[]): Promise<number | null> {
  let mp = 0;
  for (const url of images) {
    try {
      const own = parseDataUrl(url) ? null : isAllowedInputUrl(url) ? await ownDesignUrlToBlob(url, AbortSignal.timeout(15_000)) : null;
      const bytes = parseDataUrl(url)?.buffer ?? (own ? Buffer.from(await own.blob.arrayBuffer()) : null);
      const { width, height } = bytes ? await sharp(bytes).metadata() : { width: 0, height: 0 };
      if (!width || !height) return null;
      mp += (width * height) / 1_000_000;
    } catch {
      return null;
    }
  }
  return mp;
}

async function runGeneration(params: TarotGenParams, grant: Grant): Promise<TarotGenResult> {
  const config = TAROT_MODELS[params.model];
  if (!config) return { ok: false, error: "unknown_model" };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.timeoutMs ?? GEN_TIMEOUT_MS);
  try {
    if (config.provider === "flux") return await generateFlux(params, config, controller.signal, grant);
    if (config.provider === "replicate") return await generateReplicate(params, config, controller.signal, grant);
    if (config.provider === "gemini") return await generateGemini(params, config, controller.signal, grant);
    if (config.provider === "codex") return await generateCodex(params, controller.signal, grant);
    if (config.provider === "laptop") return await generateLaptop(params, config, controller.signal, grant);
    return await generateOpenai(params, config, controller.signal, grant);
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    return { ok: false, error: msg === "The operation was aborted." ? "generation_timeout" : msg };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Cost model SSOT — machine-readable unit prices for every paid AI/tool surface the app calls,
 * plus the recurring infrastructure baseline. Powers the /ops/costs accounting page and the
 * report-app-costs script.
 *
 * Why this file exists: prices were previously only human-readable strings in model-comparison.ts
 * (text) and a numeric costUsd in tarot/model-comparison.ts (image). Neither is summable. This is
 * the single numeric source — change a rate here and both the live page and the report follow.
 *
 * Sources (USD): text rows -- each row's `verifiedAt` is the last day scripts/probe-models.mjs got a real
 * answer from that id (prices: vendor list pages); Replicate per-image costUsd from
 * lib/tarot/model-comparison.ts; OpenAI image API. Currency:
 * NT$ via TWD_RATE (public/editor-shared/image-models.js). Image rows derive from that catalog (IMAGE_MODELS / EDIT_TOOLS).
 *
 * INFRA: Hetzner figures are the ACTUAL billed price from the Hetzner console PRICE field
 * (screenshots 2026-06-17), NOT the Hetzner API /v1/pricing list price — the API returns the
 * current catalog rate ($30.99/$41.99), which is higher than this account's locked-in rate
 * ($18.49/$16.49 in console). Always trust the console PRICE field for actual spend. Cloudflare
 * real from /zones API. Domains + other SaaS remain `estimate: true` (not in any API).
 */

import { CREDIT_MARKUP, EDIT_TOOLS, IMAGE_MODELS, TWD_RATE } from "../../public/editor-shared/image-models.js";

/** USD → NT$ reference rate: the one copy lives in public/editor-shared/image-models.js (browser and server read it). */
export { TWD_RATE };
/** What a customer is charged per NT$ of our cost (image-models.js, the one copy); the video workbench reads it here. */
export { CREDIT_MARKUP };

/** Per-1M-token prices in USD. input/output billed separately; cache read ≈0.1×, write ≈1.25×. */
export interface TextRate {
  inputPerM: number;
  outputPerM: number;
  /** Cache-read multiplier vs input (Anthropic ≈ 0.1). */
  cacheReadMult: number;
  /** Cache-write multiplier vs input (Anthropic 5-min ≈ 1.25). */
  cacheWriteMult: number;
  label: string;
  vendor: "Anthropic" | "OpenAI" | "Google" | "Serper";
  /** active = may be picked / sent; legacy = kept only to price old cost-log rows and remap saved picks; retired = vendor 404s it. */
  status: "active" | "legacy" | "retired";
  /** YYYY-MM-DD of the last successful real call by scripts/probe-models.mjs (`--write-verified`); absent = never probed OK. */
  verifiedAt?: string;
  /** Vendor-announced shutdown date (YYYY-MM-DD). probe-models.mjs fails an active row within 30 days of it, so a default moves before the vendor pulls it. */
  retireOn?: string;
  /**
   * An active key. Active rows: another vendor where one exists (an outage of one vendor must not take both out).
   * Legacy/retired rows: the same-vendor successor -- normalizeAiTextModel remaps a saved pick of this id to it.
   */
  fallback?: string;
}

/**
 * Keyed by the EXACT model id the code sends (so logAiCall can look it up by response model).
 * Anthropic ids per generate-core.ts ALLOWED_MODELS; OpenAI per OPENAI_MODELS; Gemini per ops-inbox.
 */
export const TEXT_RATES: Record<string, TextRate> = {
  "claude-haiku-5-5":          { inputPerM: 0.1, outputPerM: 0.5, cacheReadMult: 0.1, cacheWriteMult: 1.25, label: "Claude Haiku 5.5", vendor: "Anthropic", status: "active", fallback: "gpt-5.4-nano", verifiedAt: "2026-10-28" },
  "claude-haiku-4-5-20251001": { inputPerM: 1, outputPerM: 5, cacheReadMult: 0.1, cacheWriteMult: 1.25, label: "Claude Haiku 4.5", vendor: "Anthropic", status: "legacy", fallback: "claude-haiku-5-5", verifiedAt: "2026-10-28" },
  "claude-haiku-4-5":          { inputPerM: 1, outputPerM: 5, cacheReadMult: 0.1, cacheWriteMult: 1.25, label: "Claude Haiku 4.5", vendor: "Anthropic", status: "legacy", fallback: "claude-haiku-5-5", verifiedAt: "2026-10-28" },
  "claude-sonnet-4-6":         { inputPerM: 3, outputPerM: 15, cacheReadMult: 0.1, cacheWriteMult: 1.25, label: "Claude Sonnet 4.6", vendor: "Anthropic", status: "legacy", fallback: "claude-sonnet-5-5", verifiedAt: "2026-10-28" },
  // Sonnet 5.5 (platform.claude.com models overview 2026-11-09, $2 / $10): the successor the deprecation page names for Sonnet 4.x.
  "claude-sonnet-5-5":         { inputPerM: 2, outputPerM: 10, cacheReadMult: 0.1, cacheWriteMult: 1.25, label: "Claude Sonnet 5.5", vendor: "Anthropic", status: "active", fallback: "gpt-5.4" },
  "claude-opus-5-5":           { inputPerM: 4, outputPerM: 20, cacheReadMult: 0.05, cacheWriteMult: 1.25, label: "Claude Opus 5.5", vendor: "Anthropic", status: "active", fallback: "gpt-5.5", verifiedAt: "2026-10-28" },
  // Opus 5 = a classifier-fallback target of Opus 5.5 (lib/ai/gateway.ts); priced so a rescued call is not mispriced.
  "claude-opus-5":             { inputPerM: 5, outputPerM: 25, cacheReadMult: 0.1, cacheWriteMult: 1.25, label: "Claude Opus 5", vendor: "Anthropic", status: "legacy", fallback: "claude-opus-5-5", verifiedAt: "2026-10-28" },
  "claude-opus-4-8":           { inputPerM: 5, outputPerM: 25, cacheReadMult: 0.1, cacheWriteMult: 1.25, label: "Claude Opus 4.8", vendor: "Anthropic", status: "legacy", fallback: "claude-opus-5-5", verifiedAt: "2026-10-28" },
  "claude-fable-5-1":          { inputPerM: 10, outputPerM: 50, cacheReadMult: 0.025, cacheWriteMult: 1.25, label: "Claude Fable 5.1", vendor: "Anthropic", status: "active", fallback: "gpt-5.5", verifiedAt: "2026-10-28" },
  "claude-fable-5":            { inputPerM: 10, outputPerM: 50, cacheReadMult: 0.1, cacheWriteMult: 1.25, label: "Claude Fable 5", vendor: "Anthropic", status: "legacy", fallback: "claude-fable-5-1", verifiedAt: "2026-10-28" },
  "gpt-5.5":                   { inputPerM: 5, outputPerM: 30, cacheReadMult: 0.1, cacheWriteMult: 1, label: "GPT-5.5", vendor: "OpenAI", status: "active", fallback: "claude-opus-5-5", verifiedAt: "2026-10-28" },
  "gpt-5.4":                   { inputPerM: 2.5, outputPerM: 15, cacheReadMult: 0.1, cacheWriteMult: 1, label: "GPT-5.4", vendor: "OpenAI", status: "active", fallback: "claude-opus-5-5", verifiedAt: "2026-10-28" },
  "gpt-5.4-mini":              { inputPerM: 0.75, outputPerM: 4.5, cacheReadMult: 0.1, cacheWriteMult: 1, label: "GPT-5.4 mini", vendor: "OpenAI", status: "active", fallback: "claude-haiku-5-5", verifiedAt: "2026-10-28" },
  "gpt-5.4-nano":              { inputPerM: 0.2, outputPerM: 1.25, cacheReadMult: 0.1, cacheWriteMult: 1, label: "GPT-5.4 nano", vendor: "OpenAI", status: "active", fallback: "claude-haiku-5-5", verifiedAt: "2026-10-28" },
  // GPT-6 family (developers.openai.com/api/docs/pricing 2026-11-22). cacheReadMult 0.1 = same as GPT-5.4, not looked up.
  "gpt-6-luna":              { inputPerM: 0.1, outputPerM: 0.5, cacheReadMult: 0.1, cacheWriteMult: 1, label: "GPT-6 luna", vendor: "OpenAI", status: "active", fallback: "claude-haiku-5-5", verifiedAt: "2026-11-22" },
  "gpt-6.1-terra":           { inputPerM: 1, outputPerM: 5, cacheReadMult: 0.1, cacheWriteMult: 1, label: "GPT-6.1 terra", vendor: "OpenAI", status: "active", fallback: "claude-haiku-5-5", verifiedAt: "2026-11-22" },
  "gpt-6.2-sol":             { inputPerM: 2, outputPerM: 10, cacheReadMult: 0.1, cacheWriteMult: 1, label: "GPT-6.2 sol", vendor: "OpenAI", status: "active", fallback: "claude-opus-5-5", verifiedAt: "2026-11-22" },
  "gpt-6.2-astra":           { inputPerM: 8, outputPerM: 40, cacheReadMult: 0.1, cacheWriteMult: 1, label: "GPT-6.2 astra", vendor: "OpenAI", status: "active", fallback: "claude-opus-5-5", verifiedAt: "2026-11-22" },
  // OpenAI deprecations page 2026-11-09: gpt-4o, gpt-4o-mini, gpt-4.1 and gpt-4.1-mini shut down 2027-01-14.
  "gpt-4o":                    { inputPerM: 2.5, outputPerM: 10, cacheReadMult: 0.5, cacheWriteMult: 1, label: "GPT-4o", vendor: "OpenAI", status: "legacy", fallback: "gpt-5.4", verifiedAt: "2026-10-28", retireOn: "2027-01-14" },
  // Former outreach default (lib/outreach/ai-openai.ts); kept for older cost-log rows.
  "gpt-4o-mini":               { inputPerM: 0.15, outputPerM: 0.6, cacheReadMult: 0.5, cacheWriteMult: 1, label: "GPT-4o mini", vendor: "OpenAI", status: "legacy", fallback: "gpt-5.4-mini", verifiedAt: "2026-10-28", retireOn: "2027-01-14" },
  // video-workbench text default until 2026-11-09 (now gpt-5.4-mini); kept for its cost-log rows until the shutdown.
  "gpt-4.1-mini":              { inputPerM: 0.4, outputPerM: 1.6, cacheReadMult: 0.25, cacheWriteMult: 1, label: "GPT-4.1 mini", vendor: "OpenAI", status: "legacy", fallback: "gpt-5.4-mini", retireOn: "2027-01-14" },
  // lib/kb/config.ts KB_EMBEDDING. No fallback: stored vectors are bound to this model's 1536 dims.
  "text-embedding-3-small":    { inputPerM: 0.02, outputPerM: 0, cacheReadMult: 1, cacheWriteMult: 1, label: "OpenAI text-embedding-3-small", vendor: "OpenAI", status: "active", verifiedAt: "2026-10-28" },
  // Gemini Flash-Lite: lib/ai/gemini-models.ts GEMINI_LITE_MODEL (ops-inbox diagnostics, cs fallback). Google list price
  // 2026-10-24: $0.30 / $2.50 per 1M, cache read $0.03. 2.0 is retired (404) and stays for older cost-log rows.
  "gemini-3.5-flash-lite":     { inputPerM: 0.3, outputPerM: 2.5, cacheReadMult: 0.1, cacheWriteMult: 1, label: "Gemini 3.5 Flash-Lite", vendor: "Google", status: "active", fallback: "claude-haiku-5-5", verifiedAt: "2026-10-28" },
  // Outreach default (lib/outreach/ai-gemini.ts) is the alias, whose target Google does not publish: priced as the newest
  // Flash on the list (3.8 Flash, $0.75 / $3.75, cache $0.075, through 2026-12-31; it doubles on 2027-01-01).
  "gemini-flash-latest":       { inputPerM: 0.75, outputPerM: 3.75, cacheReadMult: 0.1, cacheWriteMult: 1, label: "Gemini Flash (latest alias, est.)", vendor: "Google", status: "active", fallback: "claude-haiku-5-5" },
  "gemini-2.0-flash-lite":     { inputPerM: 0.1, outputPerM: 0.4, cacheReadMult: 0.25, cacheWriteMult: 1, label: "Gemini 2.0 Flash-Lite (retired)", vendor: "Google", status: "retired", fallback: "gemini-3.5-flash-lite" },
};

/** Fallback when an unknown text model id is logged — the app default model's rate. */
export const FALLBACK_TEXT_MODEL = "claude-opus-5-5";

/** Per-image price in USD, keyed by the app's model / tool id (what logImageCost receives). Rows come from the catalog
 *  public/editor-shared/image-models.js (IMAGE_MODELS + EDIT_TOOLS); only the free Pexels rows live here. OpenAI rows are
 *  token-billed (OPENAI_IMAGE_TOKEN_RATES): the logged cost comes from each response's usage, the catalog usd is the estimate. */
export const IMAGE_RATES: Record<string, { usd: number; label: string; vendor: string }> = {
  "pexels-video":        { usd: 0,     label: "Pexels 真實影片 $0", vendor: "Pexels (免費)" },
  "pexels-all":          { usd: 0,     label: "Pexels 免費照片 $0", vendor: "Pexels (免費)" },
  // Left the catalog 2026-11-10 (Google discontinued Imagen 4; Replicate's page 404s, no official price): kept so old cost rows read.
  "imagen-4":            { usd: 0.04,  label: "Imagen 4（已下架）", vendor: "Google/Replicate" },
  ...Object.fromEntries([...IMAGE_MODELS, ...EDIT_TOOLS].map((m) => [m.value, { usd: m.usd, label: m.label, vendor: m.vendor }])),
};

/** Default image model the app uses for cheap drafts (lib/tarot/image-gen.ts default). */
export const DEFAULT_IMAGE_MODEL = "flux-schnell";

/**
 * Image / video / editing-tool registry, keyed by what the VENDOR sees (Replicate owner/name, OpenAI image model id) --
 * prices stay keyed by app id in IMAGE_RATES / VIDEO_MOTION_RATES / TOOL_RATES. scripts/probe-models.mjs checks each row
 * with a free metadata GET (no image is generated); model-registry.test.ts fails on a slug, pinned version or OpenAI
 * image id in code that is missing here, and on code still calling a retired row. One row per line: the probe parses it.
 */
export interface MediaModel {
  vendor: "Replicate" | "OpenAI" | "Google";
  kind: "image" | "video" | "tool";
  status: "active" | "retired";
  /** Pinned Replicate version the code sends (probe checks this version, not just the model). */
  version?: string;
  verifiedAt?: string;
  /** Vendor-announced shutdown date; see TextRate.retireOn. */
  retireOn?: string;
}

export const MEDIA_MODELS: Record<string, MediaModel> = {
  "black-forest-labs/flux-schnell":    { vendor: "Replicate", kind: "image", status: "active", verifiedAt: "2026-10-28" },
  "black-forest-labs/flux-dev":        { vendor: "Replicate", kind: "image", status: "active", verifiedAt: "2026-10-28" },
  "black-forest-labs/flux-kontext-dev": { vendor: "Replicate", kind: "image", status: "active", verifiedAt: "2026-10-28" },
  "black-forest-labs/flux-kontext-pro": { vendor: "Replicate", kind: "image", status: "active", verifiedAt: "2026-10-28" },
  "black-forest-labs/flux-2-max":      { vendor: "Replicate", kind: "image", status: "active", verifiedAt: "2026-10-28" },
  "black-forest-labs/flux-2-klein-4b": { vendor: "Replicate", kind: "image", status: "active", verifiedAt: "2026-11-09" },
  "prunaai/flux-kontext-fast":         { vendor: "Replicate", kind: "image", status: "active", verifiedAt: "2026-11-09" },
  "ideogram-ai/ideogram-v2a-turbo":    { vendor: "Replicate", kind: "image", status: "active", verifiedAt: "2026-10-28" },
  "ideogram-ai/ideogram-v3-balanced":  { vendor: "Replicate", kind: "image", status: "active", verifiedAt: "2026-10-28" },
  "ideogram-ai/ideogram-v4-turbo":     { vendor: "Replicate", kind: "image", status: "active", verifiedAt: "2026-10-28" },
  "ideogram-ai/ideogram-v4-quality":   { vendor: "Replicate", kind: "image", status: "active", verifiedAt: "2026-10-28" },
  "ideogram-ai/ideogram-character":    { vendor: "Replicate", kind: "image", status: "active", verifiedAt: "2026-10-28" },
  // 生成填色 with a mask (lib/studio/generative-fill.ts); quality medium = $0.06 (replicate.com page 2026-11-09).
  "ideogram-ai/ideogram-4-5-precise-edit": { vendor: "Replicate", kind: "tool", status: "active", version: "64d91a9b8a91a4e41d10fde3aa54ea4f68e7c5213d417139935178a5f4672c85" },
  // image-gen.ts "nano-banana-2" since 2026-11-10 (GEMINI_IMAGE_TOKEN_RATES); it replaced Replicate google/nano-banana-2.
  "gemini-nano-banana-2.1":            { vendor: "Google", kind: "image", status: "active", verifiedAt: "2026-11-10" },
  "google/nano-banana-pro":            { vendor: "Replicate", kind: "image", status: "active", verifiedAt: "2026-10-28" },
  "google/imagen-4":                   { vendor: "Replicate", kind: "image", status: "retired" },
  "gpt-image-2":                       { vendor: "OpenAI", kind: "image", status: "active", verifiedAt: "2026-10-28" },
  // Same published token rates as gpt-image-2 (OPENAI_IMAGE_TOKEN_RATES); verified by 3 edits via Replicate 2026-11-01.
  "gpt-image-2.5-sunburst":            { vendor: "OpenAI", kind: "image", status: "active", verifiedAt: "2026-11-01" },
  // video-workbench default image model; same published token rates as gpt-image-2 (pricing page, 2026-11-05).
  "gpt-image-2.5-flare":               { vendor: "OpenAI", kind: "image", status: "active", verifiedAt: "2026-11-05" },
  // 2.6 (pricing page 2026-11-09, same token rates): sunburst = precise edits, takes a mask (openai-26-edit in image-models.js).
  "gpt-image-2.6-sunburst":            { vendor: "OpenAI", kind: "image", status: "active" },
  "gpt-image-2.6-flare":               { vendor: "OpenAI", kind: "image", status: "active" },
  // OpenAI deprecations: shuts down 2027-02-26. video-workbench now transcribes on our own whisper worker (backend/transcribe.cjs);
  // whisper-1 stays as its switch-back (VW_TRANSCRIBE_ENGINE=openai) and next-admin's paid engine (lib/content/video/transcription.ts).
  "whisper-1":                         { vendor: "OpenAI", kind: "tool", status: "active", verifiedAt: "2026-10-29", retireOn: "2027-02-26" },
  // video-workbench speech (OPENAI_TTS_RATES). OpenAI deprecations 2026-11-09: shuts down 2027-01-06, successor gpt-realtime-2.1-mini
  // (a different API: the /audio/speech caller in video-workbench backend/api.cjs must move before then).
  "gpt-4o-mini-tts":                   { vendor: "OpenAI", kind: "tool", status: "active", retireOn: "2027-01-06" },
  // video-workbench speech and captions since 2026-11-10 (GEMINI_TTS_RATES / GEMINI_TRANSCRIBE_RATES; backend/speech.cjs, transcribe.cjs).
  "gemini-3.8-flash-lite-tts":         { vendor: "Google", kind: "tool", status: "active", verifiedAt: "2026-11-10" },
  "gemini-3.5-transcribe":             { vendor: "Google", kind: "tool", status: "active", verifiedAt: "2026-11-10" },
  // video-workbench default video model since 2026-11-10 (GEMINI_VIDEO_RATES; backend/gemini-video.cjs).
  "gemini-omni-1.2-flash":             { vendor: "Google", kind: "video", status: "active", verifiedAt: "2026-11-10" },
  // video-workbench 音樂生成 (MUSIC_RATES; backend/music.cjs). aistudio.google.com/docs/deprecations 2026-11-13: no shutdown date.
  "lyria-3.5":                         { vendor: "Google", kind: "tool", status: "active" },
  "lyria-3-clip-preview":              { vendor: "Google", kind: "tool", status: "active" },
  // video-service default until 2026-10-28; OpenAI: "The model 'dall-e-3' does not exist".
  "dall-e-3":                          { vendor: "OpenAI", kind: "image", status: "retired" },
  // Runway / Veo 3.1 / Veo 3.1 Fast / Luma Ray 3.2: removed from the app 2026-11-30 (operator: only Gemini Omni, Seedance 2.0
  // Mini, Kling 4.0 Flash; none broke out of the frame). Still on Replicate; retired = no code may call them.
  "runwayml/gen4-turbo":               { vendor: "Replicate", kind: "video", status: "retired" },
  "google/veo-3.1-fast":               { vendor: "Replicate", kind: "video", status: "retired" },
  "google/veo-3.1":                    { vendor: "Replicate", kind: "video", status: "retired" },
  "bytedance/seedance-2.0-mini":       { vendor: "Replicate", kind: "video", status: "active", verifiedAt: "2026-11-30" },
  // video-workbench 破框 only (video-motion-models.ts onlyFor).
  "bytedance/seedance-2.0-fast":       { vendor: "Replicate", kind: "video", status: "active", verifiedAt: "2026-11-30" },
  "kwaivgi/kling-v4-flash":            { vendor: "Replicate", kind: "video", status: "active", verifiedAt: "2026-11-30" },
  // Luma Ray 2 / Flash 2 left Replicate (404 on 2026-10-28; only luma/ray-3.2 is listed), so they left the motion picker.
  "luma/ray-flash-2-720p":             { vendor: "Replicate", kind: "video", status: "retired" },
  "luma/ray-2-720p":                   { vendor: "Replicate", kind: "video", status: "retired" },
  "luma/ray-3.2":                      { vendor: "Replicate", kind: "video", status: "retired" },
  "851-labs/background-remover":       { vendor: "Replicate", kind: "tool", status: "active", version: "a029dff38972b5fda4ec5d75d7d1cd25aeff621d2cf4946a41055d7db66b80bc", verifiedAt: "2026-10-28" },
  "firtoz/trellis":                    { vendor: "Replicate", kind: "tool", status: "active", version: "e8f6c45206993f297372f5436b90350817bd9b4a0d52d2a76df50c1c8afa2b3c", verifiedAt: "2026-11-10" },
  "black-forest-labs/flux-fill-pro":   { vendor: "Replicate", kind: "tool", status: "active", version: "41c767bcbfffe54ef8f05eb4d0100f9314790f7fc43a7b88d73ec06839deddb9", verifiedAt: "2026-10-28" },
  "bria/eraser":                       { vendor: "Replicate", kind: "tool", status: "active", version: "2757d1ac2f1291af219f5f10e8ecba15e92e7c05253e2841295f3ba6bff6adc4", verifiedAt: "2026-10-28" },
  "bria/expand-image":                 { vendor: "Replicate", kind: "tool", status: "active", version: "e153045f0c4163bd76788ab927faef5123db349294d4695dac07af828786e5b9" },
  "nightmareai/real-esrgan":           { vendor: "Replicate", kind: "tool", status: "active", version: "b3ef194191d13140337468c916c2c5b96dd0cb06dffc032a022a31807f6a5ea8", verifiedAt: "2026-10-28" },
  // video-workbench AI 畫質增強 (VIDEO_ENHANCE_RATES; backend/video-enhance.cjs). Official model: called by name, no pinned version.
  "topazlabs/video-upscale":           { vendor: "Replicate", kind: "tool", status: "active", verifiedAt: "2026-11-13" },
};

/**
 * AI 影片動態（image-to-video）每秒 USD 價格。keys = lib/ai/video-motion-models.ts MOTION_MODELS。
 * 價格來源：2026-11-30 三筆（Seedance 2.0 Mini、Seedance 2.0 Fast、Kling 4.0 Flash，皆 720p 有聲）＝Replicate 帳單實扣／頁面標價
 * （廠商官方直連 API 定價與 Replicate 轉售價不同，此表只適用走 Replicate）。
 */
// Record 鍵型別釘死 VideoMotionModel（非 string）：新增動態模型時，忘記在這裡補對應費率會直接
// TS 編譯失敗，而不是靜默漏記那個模型的真實花費（IMAGE_RATES/TOOL_RATES 用 string 鍵的舊模式
// 沒有這層保護，critic 2026-09-12 建議這張新的、金額較大的表從一開始就收緊）。
// usdPerSec = 720p. lowRes = the model's one lower resolution (video-motion-models.ts resolutions[0]) and its price: the
// video-workbench 草稿 (card I1) runs at it. Absent = the model has 720p only (Kling 4.0 Flash: no resolution field).
export const VIDEO_MOTION_RATES: Record<import("./video-motion-models").VideoMotionModel, { usdPerSec: number; label: string; vendor: string; defaultDurationSec: number; lowRes?: { resolution: "480p"; usdPerSec: number } }> = {
  // 5 s 720p with sound billed $0.45 (Replicate bill 2026-11-30). 480p $0.04/s (replicate.com page, no video input, 2026-12-04).
  "seedance-2-0-mini":  { usdPerSec: 0.09,  label: "Seedance 2.0 Mini",  vendor: "ByteDance/Replicate", defaultDurationSec: 5, lowRes: { resolution: "480p", usdPerSec: 0.04 } },
  // 5 s 720p with sound billed $0.75 (Replicate bill 2026-11-30). 破框 only. 480p $0.07/s (page 2026-12-04).
  "seedance-2-0-fast":  { usdPerSec: 0.15,  label: "Seedance 2.0 Fast",  vendor: "ByteDance/Replicate", defaultDurationSec: 5, lowRes: { resolution: "480p", usdPerSec: 0.07 } },
  // Page price $0.094/s; a 5.04 s run billed $0.47 (2026-11-30).
  "kling-v4-flash":     { usdPerSec: 0.094, label: "Kling 4.0 Flash",    vendor: "Kuaishou/Replicate",  defaultDurationSec: 5 },
};
/**
 * Motion models removed 2026-11-30 (MEDIA_MODELS retired rows), at the rate a job sent before the removal was sent at:
 * read only to charge such a job that is still running (video-workbench provider-cost.cjs videoUsd). Never offered,
 * never priced for a new run (provider-cost.cjs priceOf refuses them).
 */
export const RETIRED_VIDEO_MOTION_RATES: Record<string, { usdPerSec: number; label: string; vendor: string; defaultDurationSec: number }> = {
  "runway-gen4-turbo":  { usdPerSec: 0.05, label: "Runway Gen-4 Turbo", vendor: "Runway/Replicate", defaultDurationSec: 5 },
  "veo-3-1-fast":       { usdPerSec: 0.10, label: "Google Veo 3.1 Fast",vendor: "Google/Replicate", defaultDurationSec: 8 },
  "veo-3-1":            { usdPerSec: 0.20, label: "Google Veo 3.1",     vendor: "Google/Replicate", defaultDurationSec: 8 },
  // Billed per video, not per second: 720p SDR 5s = $0.30 (replicate.com/luma/ray-3.2, 2026-10-28) -> 0.06/s at 5s only.
  "luma-ray-3-2":       { usdPerSec: 0.06, label: "Luma Ray 3.2",       vendor: "Luma/Replicate",   defaultDurationSec: 5 },
};

/**
 * Per-run prices for the studio editing tools (Replicate compute-billed; values are typical-run
 * estimates — Replicate bills by GPU-seconds so actual varies). upscale runs up to 2 passes.
 */
/** Speech-to-text, USD per audio minute (openai.com/api/pricing, whisper-1 $0.006/min). Used by video captions.
 *  host-whisper-large-v3 = apps/video-whisper-worker on ks-aw-01 (CPU): no vendor bill. */
export const TRANSCRIBE_RATES: Record<"whisper-1" | "host-whisper-large-v3", { usdPerMin: number; label: string; vendor: string }> = {
  "whisper-1": { usdPerMin: 0.006, label: "OpenAI Whisper", vendor: "OpenAI" },
  "host-whisper-large-v3": { usdPerMin: 0, label: "Whisper large-v3（自家主機）", vendor: "AwareWave" },
};

// usdPerSec: billed per second of the vendor's reported run time (replicateRunUsd); usd is then the estimate shown before the run.
export const TOOL_RATES: Record<string, { usd: number; label: string; vendor: string; estimate: boolean; usdPerSec?: number }> = {
  "bg-remove":   { usd: 0.00044, label: "去背 (851-labs, Replicate 按秒計)", vendor: "Replicate", estimate: true, usdPerSec: 0.000225 }, // replicate.com/851-labs/background-remover 2026-11-10: T4 $0.000225/s, ~$0.00044/run
  "upscale":     { usd: 0.002, label: "升頻 (real-esrgan, 每 pass)", vendor: "Replicate", estimate: true },
  "inpaint":     { usd: IMAGE_RATES["bria-eraser"].usd, label: "去物件 (bria/eraser)", vendor: "Replicate", estimate: false },
  // video-workbench image-to-3D (creative-suite-plan §0 2026-11-03; Meshy disabled). Prices: docs.stability.ai/pricing, replicate.com/firtoz/trellis.
  "3d-spar3d":   { usd: 0.04, label: "圖片轉 3D (Stability SPAR3D)", vendor: "Stability AI", estimate: false },
  "3d-sf3d":     { usd: 0.10, label: "圖片轉 3D (Stability SF3D)", vendor: "Stability AI", estimate: false },
  "3d-trellis":  { usd: 0.038, label: "圖片轉 3D (TRELLIS, Replicate 按秒計)", vendor: "Replicate", estimate: true, usdPerSec: 0.0014 }, // replicate.com/firtoz/trellis + /pricing 2026-11-10: A100 80GB $0.0014/s, ~28 s
  // Printful mockup generator + product create are free; only fulfillment (per order) costs money,
  // and that is pass-through to the customer, not an app operating cost.
  "printful-mockup": { usd: 0, label: "Printful mockup", vendor: "Printful", estimate: false },
};

/** video-workbench AI 畫質增強 (topazlabs/video-upscale on Replicate, 30 fps out). Billed in units (the prediction's
 *  metrics.unspecified_billing_metric) at usdPerUnit (replicate.com/topazlabs/video-upscale 2026-11-13: "$0.08 per unit").
 *  The charge is the run's real units (videoEnhanceUsd); the estimate before the click is
 *  max(minUnits, ceil(output seconds x unitsPerSec)). Measured 2026-11-13 (WORKLOG): 1 s→720p, 3 s→720p and 3 s→1080p
 *  each billed 2 units. unitsPerSec = Replicate's cost guide ($0.027 / $0.093 / $0.373 per 5 s at 720p / 1080p / 4K)
 *  read at the older $0.05 per unit, rounded up: the higher of the two readings, so the estimate errs high. 4K unmeasured. */
export const VIDEO_ENHANCE_RATES = {
  usdPerUnit: 0.08,
  minUnits: 2,
  resolutions: {
    "720P":  { unitsPerSec: 0.11, target: "720p" },
    "1080P": { unitsPerSec: 0.38, target: "1080p" },
    "4K":    { unitsPerSec: 1.5,  target: "4k" },
  },
} as const;
export type VideoEnhanceResolution = keyof typeof VIDEO_ENHANCE_RATES.resolutions;

/** USD of one AI 畫質增強 run: the reported units when given, else the estimate for that many output seconds. */
export function videoEnhanceUsd(resolution: string, outputSec: unknown, units?: unknown): number {
  const r = VIDEO_ENHANCE_RATES, row = (r.resolutions as Record<string, { unitsPerSec: number }>)[resolution];
  if (!row) throw new Error("not a priced AI 畫質增強 resolution: " + resolution);
  const measured = Number(units),
    counted = measured > 0 ? measured : Math.max(r.minUnits, Math.ceil(Math.max(0, Number(outputSec) || 0) * row.unitsPerSec - 1e-9));
  return Math.round(counted * r.usdPerUnit * 1e6) / 1e6;
}

/** video-workbench 音樂生成 (backend/music.cjs), keyed by the id the vendor sees. Google Lyria (aistudio.google.com/docs/pricing
 *  2026-11-13, Paid Tier only): usdPerSong, one flat price per generated song or clip. ElevenLabs Eleven Music
 *  (elevenlabs.io/pricing/api 2026-11-13: "$0.15 per minute"): usdPerMinute of the song's length -- the caller passes the
 *  longer of the length asked for and the length returned, so the charge never falls under the bill. */
export const MUSIC_RATES: Record<string, { label: string; vendor: "Google" | "ElevenLabs"; usdPerSong?: number; usdPerMinute?: number }> = {
  "lyria-3.5":            { label: "Lyria 3.5", vendor: "Google", usdPerSong: 0.08 },
  "lyria-3-clip-preview": { label: "Lyria 3 Clip", vendor: "Google", usdPerSong: 0.04 },
  "music_v2_5":           { label: "Eleven Music v2.5", vendor: "ElevenLabs", usdPerMinute: 0.15 },
};

/** video-workbench ElevenLabs rows besides music (backend/elevenlabs.cjs), keyed by the id the vendor sees. List prices,
 *  elevenlabs.io/pricing/api 2026-11-13: v2 Multilingual "$0.08" per 1K characters; Scribe v2 "$0.20" per hour; Sound
 *  Effects "$0.12" per minute; Voice Isolator "$0.12" per minute. Used only when the account's plan is not free: on the
 *  free plan a call spends the monthly credits and the bill is US$0 (backend/provider-cost.cjs elevenUsd). */
export const ELEVENLABS_RATES: Record<string, { label: string; usdPerKChars?: number; usdPerMinute?: number }> = {
  "eleven_multilingual_v2": { label: "ElevenLabs Multilingual v2", usdPerKChars: 0.08 },
  "scribe_v2":              { label: "ElevenLabs Scribe v2", usdPerMinute: 0.2 / 60 },
  // Sound Effects re-read 2026-11-25 (agency-os/handoffs/2026-11-25-video-tools-unlock/RESEARCH.md §B): "$0.12" per minute,
  // the price video-workbench charges for eleven_text_to_sound_v3 (backend/elevenlabs.cjs SOUND_MODEL).
  "sound-generation":       { label: "ElevenLabs Sound Effects", usdPerMinute: 0.12 },
  "audio-isolation":        { label: "ElevenLabs Voice Isolator", usdPerMinute: 0.12 },
};

/** video-workbench 去配樂 way A, Mirelo SFX 2.0 on Mirelo's own API (backend/mirelo.cjs). mirelo.ai/api-docs.md, read
 *  2026-11-25: 15 credits per output second per variant, "discounted 33%" to 10 until 2026-12-12; separate_speech at no
 *  extra cost. USD per credit = the Creator plan's additional credits, "$1.00" per 1,000 (mirelo.ai/pricing, 2026-11-25).
 *  prices[].from = the day a rate starts (the run's day picks it). */
export const MIRELO_RATES: Record<string, { label: string; usdPerCredit: number; prices: readonly { from: string; creditsPerSec: number }[] }> = {
  "sfx-2.0": { label: "Mirelo SFX 2.0", usdPerCredit: 0.001, prices: [
    { from: "2026-01-01", creditsPerSec: 10 },
    { from: "2026-12-13", creditsPerSec: 15 },
  ] },
};

/** USD of one Mirelo run: the job's reported credits when given (0 = nothing charged), else output seconds x that day's credits per second
 *  (one variant), at usdPerCredit. */
export function mireloUsd(model: string, seconds: unknown, credits?: unknown, at?: number | string | Date): number {
  const rate = MIRELO_RATES[model];
  if (!rate) throw new Error("not a priced Mirelo model: " + model);
  // credits given (0 = Mirelo charged nothing, e.g. an unmetered key) is the bill; only an unknown bill is estimated.
  const charged = credits === undefined || credits === null ? NaN : Number(credits);
  if (charged >= 0) return Math.round(charged * rate.usdPerCredit * 1e6) / 1e6;
  const day = new Date(at ?? Date.now()).toISOString().slice(0, 10), price = rate.prices.filter((p) => p.from <= day).at(-1) ?? rate.prices[0];
  return Math.round(Math.max(0, Number(seconds) || 0) * price.creditsPerSec * rate.usdPerCredit * 1e6) / 1e6;
}

/** USD of one ElevenLabs call at list price: characters x per-1K price, or seconds x per-minute price / 60. */
export function elevenlabsListUsd(model: string, amount: unknown): number {
  const rate = ELEVENLABS_RATES[model];
  if (!rate) throw new Error("not a priced ElevenLabs model: " + model);
  const n = Math.max(0, Number(amount) || 0);
  return Math.round((rate.usdPerKChars !== undefined ? n / 1000 * rate.usdPerKChars : n / 60 * (rate.usdPerMinute ?? 0)) * 1e6) / 1e6;
}

/** USD of one music generation: the song price, or the per-minute price x seconds / 60. */
export function musicUsd(model: string, seconds?: unknown): number {
  const rate = MUSIC_RATES[model];
  if (!rate) throw new Error("not a priced music model: " + model);
  if (rate.usdPerSong !== undefined) return rate.usdPerSong;
  return Math.round(Math.max(0, Number(seconds) || 0) / 60 * (rate.usdPerMinute ?? 0) * 1e6) / 1e6;
}

/** USD of one Replicate run billed per GPU second (a TOOL_RATES row with usdPerSec): predict_time (the prediction's
 *  metrics.predict_time) x usdPerSec. No run time reported = the row's estimate. The one function for every run-time-billed
 *  Replicate model (next-admin and video-workbench). */
export function replicateRunUsd(key: string, predictTimeSec: unknown): number {
  const rate = TOOL_RATES[key];
  if (!rate?.usdPerSec) throw new Error("not a run-time-billed tool: " + key);
  const seconds = Number(predictTimeSec);
  return seconds > 0 ? Math.round(seconds * rate.usdPerSec * 1e6) / 1e6 : rate.usd;
}

/**
 * Typical token usage per text feature — used by the slider estimator when NO real logged data
 * exists yet (ai_call_logs empty). Once logs accumulate, the page prefers real averages over these.
 * inputTok/outputTok are rough per-call medians; model is the id the route actually sends.
 */
export interface FeatureProfile {
  key: string;
  label: string;
  route: string;
  model: string;
  inputTok: number;
  outputTok: number;
  /** Extra flat USD per call (e.g. paid search API alongside article gen). */
  extraUsd?: number;
}

export const TEXT_FEATURES: FeatureProfile[] = [
  { key: "article",     label: "文章生成 (Content Studio)", route: "/api/content/generate", model: "gpt-6.2-sol", inputTok: 5333, outputTok: 5062, extraUsd: 0.006 }, // tokens = 2026-11-22 real run (model-bakeoff/2026-11-article/ledger.jsonl)
  { key: "humanize",    label: "AI 去味 / 人性化",          route: "/api/content/humanize", model: "gpt-6.2-sol", inputTok: 4000, outputTok: 6000 },
  { key: "seo-fix",     label: "SEO 修正 (RankMath)",        route: "/api/content/seo-fix",  model: "claude-haiku-5-5", inputTok: 4500, outputTok: 6000 },
  { key: "brand-voice", label: "品牌語氣擷取",               route: "/api/content/brand-voice", model: "claude-haiku-5-5", inputTok: 3000, outputTok: 1500 },
  { key: "outline",     label: "大綱生成",                   route: "/api/content/outline",  model: "claude-haiku-5-5", inputTok: 400, outputTok: 700 },
  { key: "title",       label: "標題建議 (5 個)",            route: "/api/content/title",    model: "claude-haiku-5-5", inputTok: 400, outputTok: 500 },
  { key: "keywords",    label: "LSI/NLP 關鍵字 (20)",        route: "/api/content/keywords", model: "claude-haiku-5-5", inputTok: 300, outputTok: 600 },
  { key: "market-analysis", label: "競業與痛點分析",      route: "/api/content/market-analysis", model: "claude-opus-5-5", inputTok: 320, outputTok: 750 },
  { key: "content-plan", label: "每月題目規劃（28 題）",    route: "/api/content/topics/plan", model: "claude-opus-5-5", inputTok: 1800, outputTok: 3500 },
  // lib/content/topics/daily.ts: 30 trend titles + the brand voice in, a score and reason each + 3 titles out
  { key: "content-daily", label: "每日熱題打分（30 則）",    route: "lib/schedules/content_pipeline:daily", model: "claude-haiku-5-5", inputTok: 2500, outputTok: 2500 },
  { key: "hook-brief",  label: "Hook Brief 草稿（批次）",     route: "/api/content/hook-brief", model: "claude-haiku-5-5", inputTok: 600, outputTok: 500 },
  { key: "syndicate",   label: "社群多平台改寫",             route: "/api/content/syndicate", model: "gpt-6.2-sol", inputTok: 1500, outputTok: 2000 },
  { key: "tarot-prompt",label: "塔羅 prompt 建議",           route: "/api/tools/tarot/suggest-prompt", model: "claude-haiku-5-5", inputTok: 500, outputTok: 400 },
  { key: "product-copy",label: "POD 商品文案 (SEO)",         route: "lib/studio/product-copy", model: "claude-opus-5-5", inputTok: 600, outputTok: 1000 },
  { key: "video-script",label: "影片腳本生成 (6 場景)",       route: "lib/content/video/video-script-core", model: "gpt-6.2-sol", inputTok: 1200, outputTok: 2200 },
  // One lead's website, the ceiling (lib/collect/run.ts LEAD_RESEARCH_BUDGET 15 pages x ~3.5k tokens in, ~400 out), plus its
  // social profile ladder at most: a search and the Facebook actor (lib/outreach/social-research.ts APIFY_USD).
  { key: "outreach-research", label: "客戶研究（網站最多 15 頁＋社群頁）", route: "/api/outreach/leads/research", model: "gpt-5.4-nano", inputTok: 52500, outputTok: 6000, extraUsd: 0.0076 },
];

/**
 * Recurring monthly infrastructure / SaaS baseline, in USD/month.
 * ⚠️ EVERY `estimate: true` row is a guess — the repo documents NO costs (all self-hosted on 2
 * Hetzner VPS). Replace with the real figure from each provider's console; flip estimate→false once
 * verified. The page shows an "估算" badge on estimated rows so the number is never mistaken for real.
 */
export interface InfraCost {
  key: string;
  label: string;
  usdPerMonth: number;
  estimate: boolean;
  note: string;
}

export const INFRA_MONTHLY: InfraCost[] = [
  // 2026-08-28 consolidation: the two Hetzner Cloud VPS below (SG 5.223.93.113 / EU
  // 204.168.175.41) were merged into one OVH dedicated box and deleted at Hetzner console
  // 2026-08-30 -- kept here commented out as a historical price reference, not billed any more.
  // { key: "hetzner-sg", label: "Hetzner SG VPS (5.223.93.113, CPX22 2c/4GB, sin)", usdPerMonth: 18.49, estimate: false, note: "真實 $18.49/月 (Hetzner console PRICE；含新加坡加價)" },
  // { key: "hetzner-eu", label: "Hetzner EU VPS (204.168.175.41, CPX32 4c/8GB, hel1)", usdPerMonth: 16.49, estimate: false, note: "真實 $16.49/月 (Hetzner console PRICE)；Supabase/n8n/Postiz/Trigger 全自託管於此" },
  { key: "ovh-ks-aw-01", label: "OVH KS-6 (145.239.195.47, EPYC 7351P 16c/32t / 128GB ECC / 2x1TB NVMe RAID1, Gravelines FR)", usdPerMonth: 59.8, estimate: false, note: "真實 $59.80/月；KS-6 host switch completed 2026-08-31. It replaces the prior SYS-GAME-2 while retaining the consolidated soulful+Chatwoot+SG+EU workload." },
  { key: "cloudflare", label: "Cloudflare (DNS/WAF/R2)", usdPerMonth: 0, estimate: false, note: "真實: 2 zones (aware-wave.com / weartheworld.org) 皆 Free plan $0，CF API；R2 在免費額度內(10GB)，量大再加" },
  // aware-wave.com + weartheworld.org = Cloudflare Registrar (at-cost: .com/.org ~$10.44/yr each,
  // CF doesn't mark up). soulfulexpression.org migrated Hostinger -> ks-aw-01 (OVH) 2026-08-28,
  // ahead of the originally-planned Oct 2026 date; Hostinger kept frozen as rollback through the
  // observation window, not billed for new usage after cutover.
  // CF Registrar API needs #account.registrar scope (token 403'd); read exact in CF dash.
  { key: "domains", label: "網域續約攤提 (aware-wave + weartheworld @CF; soulful @Hostinger，已於 8/28 切至 ks-aw-01)", usdPerMonth: 2.9, estimate: true, note: "2 CF 網域 at-cost ~$10.44/年×2=$20.88(可信)；soulful 舊 Hostinger 主機凍結當回滾，觀察期滿解約，估算沿用 ~$14/年直到正式退租" },
  { key: "saas-other", label: "其他 SaaS (Sentry/PostHog 等，若付費)", usdPerMonth: 0, estimate: true, note: "推測免費額度；有付費方案再加" },
];

/** gpt-image-2, USD per 1M tokens (OpenAI pricing page, 2026-10-25): text input, image input, image output. */
export const OPENAI_IMAGE_MODEL = "gpt-image-2";
export const OPENAI_IMAGE_TOKEN_RATES = { textInPerM: 5, imageInPerM: 8, imageOutPerM: 30 } as const;
/** OpenAI image models billed at exactly OPENAI_IMAGE_TOKEN_RATES (pricing page, 2026-11-05). A model not listed here has
 *  no price: callers that charge by these rates refuse it rather than guess from its name. */
export const OPENAI_TOKEN_PRICED_IMAGE_MODELS: readonly string[] = ["gpt-image-2", "gpt-image-2.5-sunburst", "gpt-image-2.5-flare", "gpt-image-2.6-sunburst", "gpt-image-2.6-flare"];

/** OpenAI speech (video-workbench /audio/speech), developers.openai.com/api/docs/pricing 2026-11-10. tts-1 rows: USD per 1M
 *  input characters. gpt-4o-mini-tts is token-billed (text in $0.60, audio out $12 per 1M tokens) and /audio/speech answers
 *  with audio bytes only, no usage: its cost is estimated by the published rules -- audio out = 1 token per 50 ms
 *  (developers.openai.com/api/docs/guides/realtime-costs, assistant audio) and text in <= 1 token per character. */
export type TtsRate = { label: string; usdPerMChars: number } | { label: string; textInPerM: number; audioOutPerM: number; audioTokensPerSec: number };
export const OPENAI_TTS_RATES: Record<string, TtsRate> = {
  "gpt-4o-mini-tts": { textInPerM: 0.6, audioOutPerM: 12, audioTokensPerSec: 20, label: "gpt-4o-mini-tts" },
  "tts-1": { usdPerMChars: 15, label: "TTS-1" },
  "tts-1-hd": { usdPerMChars: 30, label: "TTS-1 HD" },
};

/** Gemini speech (video-workbench backend/speech.cjs), aistudio.google.com/docs/pricing 2026-11-10, Standard tier, USD per 1M
 *  tokens: text in, audio out; audio = 25 tokens per second. The reply carries usage (total_input_tokens, total_output_tokens).
 *  Google doubles the price on 2027-01-01: prices[] = from-date rows, the last row whose from <= the day of the call applies. */
/** Gemini speech-to-text (video-workbench backend/transcribe.cjs), aistudio.google.com/docs/pricing 2026-11-10, Standard tier:
 *  audio in $2 and text out $12 per 1M tokens; Google's per-minute estimate uses 25 audio tokens per second and 175 text
 *  tokens per minute (= $0.005/min). The reply's usage is what is charged. */
export const GEMINI_TRANSCRIBE_RATES: Record<string, { label: string; audioInPerM: number; textOutPerM: number; audioTokensPerSec: number; textTokensPerMin: number }> = {
  "gemini-3.5-transcribe": { label: "Gemini 3.5 Transcribe", audioInPerM: 2, textOutPerM: 12, audioTokensPerSec: 25, textTokensPerMin: 175 },
};
/** Gemini image/video replies (Interactions API) -> USD from their own usage: media output tokens (output_tokens_by_modality
 *  image|video) at outputPerM; the other output tokens plus thinking (total_thought_tokens, not inside total_output_tokens) at
 *  textOutPerM. No by-modality list = all output at outputPerM (upper bound). Measured 2026-11-10: Nano Banana 2.1 2K = 1,680
 *  image + 257 text out + 654 thought tokens; Omni 4 s 720p = 23,168 video + 422 thought tokens. */
export type GeminiMediaRate = { inputPerM: number; outputPerM: number; textOutPerM: number };
export interface GeminiMediaUsage {
  total_input_tokens?: number; total_output_tokens?: number; total_thought_tokens?: number;
  output_tokens_by_modality?: { modality?: string; tokens?: number }[];
}
export function geminiMediaUsd(rate: GeminiMediaRate, u: GeminiMediaUsage): number {
  const n = (v: unknown) => Math.max(0, Number(v) || 0);
  const out = n(u.total_output_tokens), byModality = u.output_tokens_by_modality;
  const media = Array.isArray(byModality) ? byModality.filter((m) => m.modality === "image" || m.modality === "video").reduce((s, m) => s + n(m.tokens), 0) : out;
  return (n(u.total_input_tokens) * rate.inputPerM + media * rate.outputPerM + (Math.max(0, out - media) + n(u.total_thought_tokens)) * rate.textOutPerM) / 1_000_000;
}
/** Gemini video (video-workbench backend/gemini-video.cjs), aistudio.google.com/docs/pricing 2026-11-10, Standard tier, USD per
 *  1M tokens: text/image in $1.50, video out $12, text and thinking out $9; 720p = 5,792 video tokens per second (~$0.0695/s,
 *  native audio included). The finished interaction's usage is charged (geminiMediaUsd). */
/*  lowRes = 360p, 1,931 video tokens per second (~$0.023/s, the same pricing page 2026-12-04): the 草稿 resolution (card I1). */
export const GEMINI_VIDEO_RATES: Record<string, GeminiMediaRate & { label: string; videoTokensPerSec: number; lowRes?: { resolution: "360p"; videoTokensPerSec: number } }> = {
  "gemini-omni-1.2-flash": { label: "Gemini Omni 1.2 Flash", inputPerM: 1.5, outputPerM: 12, textOutPerM: 9, videoTokensPerSec: 5792, lowRes: { resolution: "360p", videoTokensPerSec: 1931 } },
};
/** Gemini image (lib/tarot/image-gen.ts generateGemini), aistudio.google.com/docs/pricing 2026-11-10, Standard tier, USD per 1M
 *  tokens: text/image in $1.50, image out $30, text and thinking out $7.50; 2K = 1,680 image tokens = $0.0504. The reply's
 *  usage is charged (geminiMediaUsd); without it, image-models.js usd (0.057 = the measured 2K reply incl. thinking). */
/** imageTokens = output image tokens per image_size (aistudio.google.com/docs/pricing 2026-11-13: 1K 1,120 / 2K 1,680 /
 *  4K 3,780); a size not listed is not offered. replyTokens = the text + thinking tokens of the measured 2K reply above
 *  (257 + 654), added at textOutPerM to the button estimate (video-workbench geminiImageUsd). */
export const GEMINI_IMAGE_TOKEN_RATES: Record<string, GeminiMediaRate & { imageTokens: Readonly<Record<string, number>>; replyTokens: number }> = {
  "gemini-nano-banana-2.1": { inputPerM: 1.5, outputPerM: 30, textOutPerM: 7.5, imageTokens: { "1K": 1120, "2K": 1680, "4K": 3780 }, replyTokens: 911 },
};
/** Speech with no vendor bill: Edge TTS through our video-service (video-workbench backend/speech.cjs "edge-tts"). */
export const FREE_TTS_MODELS: readonly string[] = ["edge-tts"];
export type GeminiTtsRate = { label: string; audioTokensPerSec: number; prices: readonly { from: string; textInPerM: number; audioOutPerM: number }[] };
export const GEMINI_TTS_RATES: Record<string, GeminiTtsRate> = {
  "gemini-3.8-flash-lite-tts": { label: "Gemini 3.8 Flash-Lite TTS", audioTokensPerSec: 25, prices: [
    { from: "2026-01-01", textInPerM: 0.5, audioOutPerM: 6 },
    { from: "2027-01-01", textInPerM: 1, audioOutPerM: 12 },
  ] },
};

/** Free quotas the agency runs on (shown on /ops/costs, counted by free-quota.ts). Gemini: 500 generateContent requests
 *  per model per day on the platform key, reset at midnight US Pacific (429 quotaId GenerateRequestsPerDayPerProjectPerModel-FreeTier,
 *  2026-11-05). Email verifiers: lib/outreach/mailbox-verify.ts. */
export interface FreeQuota {
  id: "gemini_lite" | "reoon" | "zerobounce" | "hunter";
  label: string;
  limit: number;
  period: "day" | "month";
  resetNote: string;
  usedFor: string;
}
export const FREE_QUOTAS: readonly FreeQuota[] = [
  { id: "gemini_lite", label: "Gemini 3.5 Flash-Lite", limit: 500, period: "day", resetNote: "美國太平洋時間午夜歸零（約台灣下午 3～4 點）",
    usedFor: "外聯研究網站、事實核對、回信分類都用它；只算成功的呼叫。" },
  { id: "reoon", label: "Reoon", limit: 20, period: "day", resetNote: "每天歸零（以 UTC 日計，台灣早上 8 點）",
    usedFor: "寄信前驗證 email 收不收得到。11-06 起每次呼叫都記帳；之前的只依存下的驗證結果估算，所有組織合計。" },
  { id: "zerobounce", label: "ZeroBounce", limit: 100, period: "month", resetNote: "每月 1 日歸零（以 UTC 月計）",
    usedFor: "寄信前驗證 email 收不收得到。11-06 起每次呼叫都記帳；之前的只依存下的驗證結果估算，所有組織合計。" },
  { id: "hunter", label: "Hunter", limit: 50, period: "month", resetNote: "每月 1 日歸零（以 UTC 月計）",
    usedFor: "寄信前驗證 email 收不收得到。找 email 也共用這個額度。11-06 起每次呼叫都記帳；之前的只依存下的驗證結果估算，所有組織合計。" },
];

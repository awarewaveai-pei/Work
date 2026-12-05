/**
 * render-client.ts — 呼叫 Python video-service 的 /render 端點。
 *
 * 本模組只做 HTTP 包裝，不做任何渲染邏輯。
 * video-service 負責 TTS + ffmpeg 合成；本模組只傳資料、接結果。
 */
import Transitions from "../../../public/editor-shared/transitions.js";
import { optionalRendererAuthHeaders, resolveRendererAuth } from "./renderer-auth";
import { EntitlementRequired, type Grant } from "@/lib/entitlements/can";
import { grantFor } from "@/lib/entitlements/grant";

/** /render POST body 的場景格式（最小需求；duration 由服務端計算）。 */
interface RenderScene {
  id: number;
  narration: string;
  /** Card E3: the line already spoken in its character's voice (video-service capability scene_voice): no TTS for it. */
  voice_url?: string;
}

/** /render 成功回應的 outputs 結構（各平台輸出路徑）。 */
export type RenderOutputs = Record<string, string>;
export type RenderOutputMeta = Record<string, {
  width: number;
  height: number;
  expected_width?: number;
  expected_height?: number;
  byteSize?: number;
  checksumSha256?: string;
  technical_qa?: Record<string, unknown>;
  signal_qa?: Record<string, unknown>;
}>;

export interface VideoServiceCapability {
  native_multiformat: boolean;
  format_assets: boolean;
  output_dimensions: boolean;
  openai_tts?: boolean;
  footage_timeline?: boolean;
  /** Plan U5.4: joins intro / outro / transition (video-service server.py _validate_bookends). */
  bookends?: boolean;
  /** Card R2: joins bookends with any FFmpeg xfade transition name (transitions.js wire), not only crossfade / fade-black. */
  bookend_xfade?: boolean;
  /** Card W19: mixes a music bed and shot clips' own sound (video-service server.py _validate_sound). */
  audio_mix?: boolean;
  /** 2026-12-03: shot_length "longer" -- a shot lasts the longer of its voice and its clip (pipeline.py _shot_seconds). */
  shot_length?: boolean;
  /** Card E3: scenes[].voice_url -- a scene voiced from a given file instead of TTS (video-service pipeline.py generate_audio). */
  scene_voice?: boolean;
  /** Card D2: "cuts" -- one join per cut between shots (video-service server.py _validate_bookends). */
  cut_joins?: boolean;
  /** Card D3: "beat_sync" -- each cut between shots on a beat of the music (video-service pipeline.py _beat_sync). */
  beat_sync?: boolean;
  /** Card B4: "color_match" -- every shot colour-matched to one shot before the cut (video-service pipeline.py color_grades). */
  color_match?: boolean;
  /** Card D4: "speech_cuts" -- J-cut／L-cut per cut between shots (video-service pipeline.py speech_offsets). */
  speech_cuts?: boolean;
  formats: string[];
}

/** Plan U5.4: a title card, or a rendered template video (an https url the service fetches like a scene asset). */
export type BookendSegment = { title: string; duration: number } | { assetUrl: string };
export interface RenderBookends {
  intro?: BookendSegment;
  outro?: BookendSegment;
  /** video-service's name for it (public/editor-shared/transitions.js Transitions.wire: "none" or the FFmpeg xfade name). */
  transition: string;
  transitionSeconds: number;
  /** Card D2: one join per cut between shots (scenes - 1), each a wire name like `transition`; absent = every cut is it. */
  cuts?: { transition: string; transitionSeconds: number }[];
}
/** Card W19: one music bed under the shots (an https url the service fetches like a scene asset) and whether video
 * shots keep their own sound under the narration. nativeSound "off" without music sends nothing (the old sound). */
export interface RenderSound {
  musicUrl?: string;
  nativeSound: "keep" | "off";
  /** 2026-12-03 workbench 快速輸出: "longer" = a shot lasts the longer of its voice and its video clip; missing / "voice" = the voice (as before). */
  shotLength?: "voice" | "longer";
  /** Card D3: true (with musicUrl only) = each cut between shots on a beat of the music; missing = as before. */
  beatSync?: boolean;
}
/** Card B4: the shot (scene index) every other shot is colour-matched to; absent = no grading (as before). */
export interface RenderColorMatch {
  reference: number;
}
const segmentBody = (s: BookendSegment) => ("assetUrl" in s ? { asset_url: s.assetUrl } : { title: s.title, duration: s.duration });

export type RenderResult =
  | { ok: true; outputs: RenderOutputs; out_dir: string }
  | { ok: false; status: number; error: string };

/**
 * POST scenes + assets 到 video-service /render，等待完成後回傳輸出路徑。
 *
 * @param scenes  腳本場景陣列（id + narration）
 * @param assets  視覺素材路徑/URL 陣列（必須與 scenes 等長）
 * @param outName 輸出檔名前綴（例：影片標題）
 * @param baseUrl 服務基礎 URL，預設 VIDEO_SERVICE_URL 環境變數或 http://127.0.0.1:8732
 */
function svcHeaders(json: boolean): Record<string, string> {
  const h: Record<string, string> = { ...optionalRendererAuthHeaders("quick") };
  if (json) h["Content-Type"] = "application/json";
  return h;
}

const svcBase = (baseUrl?: string) => baseUrl ?? process.env.VIDEO_SERVICE_URL ?? "http://127.0.0.1:8732";

async function assertNativeMultiformat(base: string, formats: string[]): Promise<{ ok: true; capability: VideoServiceCapability } | { ok: false; error: string }> {
  try {
    const r = await fetch(`${base}/health`, {
      headers: svcHeaders(false),
      signal: AbortSignal.timeout(5_000),
    });
    const body = (await r.json().catch(() => ({}))) as {
      ok?: boolean;
      capabilities?: { native_multiformat?: boolean; format_assets?: boolean; output_dimensions?: boolean; openai_tts?: boolean; bookends?: boolean; bookend_xfade?: boolean; audio_mix?: boolean; shot_length?: boolean; cut_joins?: boolean; scene_voice?: boolean; beat_sync?: boolean; color_match?: boolean; speech_cuts?: boolean };
      formats?: string[];
    };
    const serviceFormats = new Set(body.formats ?? []);
    const supportsFormats = formats.every((fmt) => serviceFormats.has(fmt));
    if (
      r.ok &&
      body.ok &&
      body.capabilities?.native_multiformat &&
      body.capabilities?.format_assets &&
      body.capabilities?.output_dimensions &&
      supportsFormats
    ) {
      return {
        ok: true,
        capability: {
          native_multiformat: true,
          format_assets: true,
          output_dimensions: true,
          bookends: body.capabilities?.bookends === true,
          bookend_xfade: body.capabilities?.bookend_xfade === true,
          audio_mix: body.capabilities?.audio_mix === true,
          shot_length: body.capabilities?.shot_length === true,
          cut_joins: body.capabilities?.cut_joins === true,
          scene_voice: body.capabilities?.scene_voice === true,
          beat_sync: body.capabilities?.beat_sync === true,
          color_match: body.capabilities?.color_match === true,
          speech_cuts: body.capabilities?.speech_cuts === true,
          formats: body.formats ?? [],
        },
      };
    }
  } catch {
    // Return the same actionable error below; render would fail or silently fall back on old services.
  }
  return {
    ok: false,
    error: "video-service 尚未部署原生多比例版本（需 /health 回報 native_multiformat + format_assets + output_dimensions）。請先更新 EU video-service 後再輸出多比例。",
  };
}

/**
 * 提交渲染給 EU video-service（一次短請求，不等渲染）。回 EU 端 jobId。
 * 渲染在 EU 自己的背景 thread 跑（持久），由 /status 輪詢 — next-admin 不做任何背景工作。
 */
export interface RenderOpts {
  ttsProvider?: string;
  ttsVoice?: string;
  introTitle?: string;
  introDuration?: number;
  /**
   * 多格式原生輸出：每格式一組素材 URL（每組長度須與 scenes 等長）。
   * 提供（且 formats 非空）時 body 送 `format_assets` + `formats`，EU 走 render_video_multiformat
   * （每格式各自原生 compose、無 pad）；此時位置參數 `assets` 被忽略。
   * 省略 → 舊單組 `assets` 路徑（EU base+pad export，向後相容）。
   */
  formatAssets?: Record<string, string[]>;
  /** 要輸出的格式（如 ["16x9","9x16","4x5"]）；formatAssets 的鍵集。 */
  formats?: string[];
  /** Plan U5.4 片頭／片尾接成一支; multi-format only, and only to a service that says it joins them. */
  bookends?: RenderBookends;
  /** Card W19 music + native sound; multi-format only, and only to a service that says it mixes them. */
  sound?: RenderSound;
  /** Card B4 全片色調統一; multi-format only, and only to a service that says it grades. */
  colorMatch?: RenderColorMatch;
  /** Card D4 J-cut／L-cut: one offset per cut between scenes (< 0 the next narration before the cut, > 0 after it). */
  speechCuts?: number[];
}

export async function submitRender(
  scenes: RenderScene[],
  assets: string[],
  outName: string,
  baseUrl?: string,
  opts?: RenderOpts,
): Promise<{ ok: true; jobId: string; serviceCapability?: VideoServiceCapability } | { ok: false; status: number; error: string }> {
  const base = svcBase(baseUrl);
  const auth = resolveRendererAuth("quick");
  if (auth.ok === false) {
    return { ok: false, status: 503, error: "renderer authentication is not configured" };
  }
  // 多格式：formatAssets + 非空 formats → 送 format_assets（EU 原生多格式）；否則送舊單組 assets。
  const useMulti = !!opts?.formatAssets && Array.isArray(opts?.formats) && opts.formats.length > 0;
  let serviceCapability: VideoServiceCapability | undefined;
  if (useMulti) {
    const capability = await assertNativeMultiformat(base, opts!.formats!);
    if (capability.ok === false) return { ok: false, status: 503, error: capability.error };
    serviceCapability = capability.capability;
  }
  // An older service ignores unknown fields: it would deliver the video without its intro, silently (plan §9 invariant).
  if (opts?.bookends && !(useMulti && serviceCapability?.bookends)) {
    return { ok: false, status: 503, error: "video-service 尚未部署片頭接合版本（/health 需回報 bookends）；請先更新 video-service，或不加片頭先出片。" };
  }
  // Card W19: same invariant for the sound -- an older service would deliver the video without its music, silently.
  const longer = opts?.sound?.shotLength === "longer";
  const sound = opts?.sound && (opts.sound.musicUrl || opts.sound.nativeSound === "keep" || longer) ? opts.sound : undefined;
  if (sound && (sound.musicUrl || sound.nativeSound === "keep") && !(useMulti && serviceCapability?.audio_mix)) {
    return { ok: false, status: 503, error: "video-service 尚未部署配樂與鏡頭原生音版本（/health 需回報 audio_mix）；請先更新 video-service，或不加配樂、不保留原生音先出片。" };
  }
  // Same invariant: an older service would cut a long clip at its voice again, silently.
  if (longer && !(useMulti && serviceCapability?.shot_length)) {
    return { ok: false, status: 503, error: "video-service 尚未部署「鏡頭長度跟影片」版本（/health 需回報 shot_length）；請先更新 video-service。" };
  }
  // Card D3: same invariant -- an older service would cut where the narration ends, off the beat, silently.
  const beatSync = sound?.beatSync === true && Boolean(sound.musicUrl);
  if (beatSync && !(useMulti && serviceCapability?.beat_sync)) {
    return { ok: false, status: 503, error: "video-service 尚未部署「剪輯點對齊配樂節拍」版本（/health 需回報 beat_sync）；請先更新 video-service，或關掉對齊節拍先出片。" };
  }
  // Card B4: same invariant -- an older service would deliver the shots in their own colours, silently.
  const colorMatch = opts?.colorMatch;
  if (colorMatch && !(useMulti && serviceCapability?.color_match)) {
    return { ok: false, status: 503, error: "video-service 尚未部署「全片色調統一」版本（/health 需回報 color_match）；請先更新 video-service，或關掉色調統一先出片。" };
  }
  // Card D4: same invariant -- an older service would start every narration at its picture cut, silently.
  const speechCuts = opts?.speechCuts?.some((x) => x !== 0) ? opts.speechCuts : undefined;
  if (speechCuts && !(useMulti && serviceCapability?.speech_cuts)) {
    return { ok: false, status: 503, error: "video-service 尚未部署「旁白 J-cut／L-cut」版本（/health 需回報 speech_cuts）；請先更新 video-service，或把旁白接點改回同步先出片。" };
  }
  // Card R2: the transition is now an FFmpeg xfade name. A video-service from before (this app deploys every night, it
  // does not) knows only its old names: the ones it has get them (the transitions module's old names, read back), the
  // others are refused -- so 無／溶解／黑場 keep working whichever deploys first.
  let bookends = opts?.bookends;
  // Card D2: an older service would ignore the cuts and join every shot with `transition` -- refused, never silent.
  if (bookends?.cuts && !serviceCapability?.cut_joins) {
    return { ok: false, status: 503, error: "video-service 尚未部署「每個接點各自選接法」版本（/health 需回報 cut_joins）；請先更新 video-service。" };
  }
  if (bookends && !serviceCapability?.bookend_xfade) {
    const old = Object.keys(Transitions.LEGACY).find((k) => /^[a-z-]+$/.test(k) && Transitions.wire(k) === bookends!.transition);
    if (!old) return { ok: false, status: 503, error: "video-service 尚未部署全部轉場的片頭接合版本（/health 需回報 bookend_xfade）；請先更新 video-service，或改用無、溶解、黑場。" };
    bookends = { ...bookends, transition: old };
  }
  // Card E3: an older service would speak a voiced scene with TTS again, silently -- refused.
  const voiced = scenes.filter((s) => s.voice_url).length;
  if (voiced && !(useMulti && serviceCapability?.scene_voice)) {
    return { ok: false, status: 503, error: "video-service 尚未部署「角色配音」版本（/health 需回報 scene_voice）；請先更新 video-service。" };
  }
  // OpenAI narration is the paid voice (video-cost.ts "openai"); video-service calls it out of process, behind no
  // in-process seam, so the render asks here and meters when it submits (like a seam: reaching the paid work counts).
  // Card E3: a render whose every line is already spoken has no narration to pay for.
  let ttsGrant: Grant | null = null;
  if (opts?.ttsProvider === "openai" && voiced < scenes.length) {
    try { ttsGrant = await grantFor("video.tts"); } catch (e) {
      if (e instanceof EntitlementRequired) return { ok: false, status: 403, error: e.message };
      throw e;
    }
  }
  void ttsGrant?.recordUse({ provider: "openai", via: "video-service" });
  try {
    const res = await fetch(`${base}/render`, {
      method: "POST",
      headers: { ...auth.headers, "Content-Type": "application/json" },
      body: JSON.stringify({
        scenes, out_name: outName,
        ...(useMulti
          ? {
              format_assets: opts!.formatAssets,
              formats: opts!.formats,
              require_native_multiformat: true,
            }
          : { assets }),
        ...(opts?.ttsProvider && { tts_provider: opts.ttsProvider }),
        ...(opts?.ttsVoice && { tts_voice: opts.ttsVoice }),
        ...(opts?.introTitle && { intro_title: opts.introTitle }),
        ...(opts?.introDuration && { intro_duration: opts.introDuration }),
        ...(bookends && {
          ...(bookends.intro && { intro: segmentBody(bookends.intro) }),
          ...(bookends.outro && { outro: segmentBody(bookends.outro) }),
          transition: bookends.transition,
          transition_duration: bookends.transitionSeconds,
          ...(bookends.cuts && { cuts: bookends.cuts.map((c) => ({ transition: c.transition, duration: c.transitionSeconds })) }),
        }),
        ...(sound?.musicUrl && { music: { asset_url: sound.musicUrl } }),
        ...(sound?.nativeSound === "keep" && { native_sound: "keep" }),
        ...(longer && { shot_length: "longer" }),
        ...(beatSync && { beat_sync: true }),
        ...(colorMatch && { color_match: { reference: colorMatch.reference } }),
        ...(speechCuts && { speech_cuts: speechCuts }),
      }),
      signal: AbortSignal.timeout(30_000),
    });
    const body = (await res.json().catch(() => ({}))) as { jobId?: string; error?: string };
    if (!res.ok || !body.jobId) {
      return { ok: false, status: res.status || 502, error: body.error ?? `提交渲染失敗（HTTP ${res.status}）` };
    }
    return { ok: true, jobId: body.jobId, serviceCapability };
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    return { ok: false, status: 503, error: `無法連線到 video-service（${base}）：${msg}` };
  }
}

/** /render-footage POST body 的素材片段（確切 in/out 時間，非 TTS 驅動）。 */
export interface FootageClip {
  source_url: string;
  source_start_ms: number;
  duration_ms: number;
}
/** 選填的整段時間軸音軌，提供時取代各 clip 自帶的音軌。 */
export interface FootageAudio {
  source_url: string;
  source_start_ms: number;
  duration_ms: number;
}
/** 選填的絕對時間字幕 cue。 */
export interface FootageCaption {
  start_ms: number;
  end_ms: number;
  text: string;
}
export interface FootageRenderOpts {
  audio?: FootageAudio;
  captions?: FootageCaption[];
}

async function assertFootageRenderCapability(base: string): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const r = await fetch(`${base}/health`, {
      headers: svcHeaders(false),
      signal: AbortSignal.timeout(5_000),
    });
    const body = (await r.json().catch(() => ({}))) as {
      ok?: boolean;
      capabilities?: { footage_render?: boolean };
    };
    if (r.ok && body.ok && body.capabilities?.footage_render) return { ok: true };
  } catch {
    // Return the same actionable error below; render would fail or 404 on old services.
  }
  return {
    ok: false,
    error: "video-service 尚未部署實拍剪輯能力（需 /health 回報 footage_render）。請先更新 EU video-service 後再送實拍渲染。",
  };
}

/**
 * 提交實拍素材剪輯渲染給 EU video-service（trim+concat，非 TTS 驅動；一次短請求，不等渲染）。
 * 回 EU 端 jobId，輪詢沿用 pollRenderJob（同一組 /job 端點與 job 結構）。
 */
export async function submitFootageRender(
  clips: FootageClip[],
  formats: string[],
  outName: string,
  baseUrl?: string,
  opts?: FootageRenderOpts,
): Promise<{ ok: true; jobId: string } | { ok: false; status: number; error: string }> {
  const base = svcBase(baseUrl);
  const auth = resolveRendererAuth("quick");
  if (auth.ok === false) {
    return { ok: false, status: 503, error: "renderer authentication is not configured" };
  }
  const capability = await assertFootageRenderCapability(base);
  if (capability.ok === false) return { ok: false, status: 503, error: capability.error };
  try {
    const res = await fetch(`${base}/render-footage`, {
      method: "POST",
      headers: { ...auth.headers, "Content-Type": "application/json" },
      body: JSON.stringify({
        clips, formats, out_name: outName,
        ...(opts?.audio && { audio: opts.audio }),
        ...(opts?.captions && opts.captions.length > 0 && { captions: opts.captions }),
      }),
      signal: AbortSignal.timeout(30_000),
    });
    const body = (await res.json().catch(() => ({}))) as { jobId?: string; error?: string };
    if (!res.ok || !body.jobId) {
      return { ok: false, status: res.status || 502, error: body.error ?? `提交實拍渲染失敗（HTTP ${res.status}）` };
    }
    return { ok: true, jobId: body.jobId };
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    return { ok: false, status: 503, error: `無法連線到 video-service（${base}）：${msg}` };
  }
}

/** D11: present when the voice was produced from the script (captionSource "script_tts"); absent = no script captions. */
export interface RenderCaptions {
  source: "script_tts";
  cues: { startMs: number; endMs: number; text: string }[];
  srt: string;
  vtt: string;
}

export type RenderPoll =
  | { status: "running" }
  | { status: "done"; outputs: RenderOutputs; out_dir: string; outputMeta?: RenderOutputMeta; storage?: string; captions?: RenderCaptions; cleanOutputs?: RenderOutputs; mainOutputs?: RenderOutputs; mainCaptionCues?: RenderCaptions["cues"] }
  | { status: "error"; error: string };

/** 查一次 EU /job 狀態（單一短請求，給 /status 每輪呼叫；不阻塞、不輪詢）。 */
export async function pollRenderJob(jobId: string, baseUrl?: string): Promise<RenderPoll> {
  const base = svcBase(baseUrl);
  const auth = resolveRendererAuth("quick");
  if (auth.ok === false) return { status: "error", error: "renderer authentication is not configured" };
  try {
    const r = await fetch(`${base}/job?jobId=${encodeURIComponent(jobId)}`, {
      headers: auth.headers,
      signal: AbortSignal.timeout(30_000),
    });
    if (r.status === 404) return { status: "error", error: "render job 不存在（服務可能重啟）" };
    const job = (await r.json().catch(() => ({}))) as {
      status?: string;
      outputs?: RenderOutputs;
      out_dir?: string;
      output_meta?: RenderOutputMeta;
      storage?: string;
      clean_outputs?: RenderOutputs;
      main_outputs?: RenderOutputs;
      main_caption_cues?: RenderCaptions["cues"];
      caption_source?: string;
      caption_cues?: RenderCaptions["cues"];
      caption_srt?: string;
      caption_vtt?: string;
      error?: string;
    };
    if (job.status === "done") {
      if (!job.outputs || typeof job.out_dir !== "string") return { status: "error", error: "render done 但缺 outputs/out_dir" };
      const captions = job.caption_source === "script_tts" && Array.isArray(job.caption_cues) && job.caption_cues.length > 0
        ? { source: "script_tts" as const, cues: job.caption_cues, srt: job.caption_srt ?? "", vtt: job.caption_vtt ?? "" }
        : undefined;
      return { status: "done", outputs: job.outputs, out_dir: job.out_dir, outputMeta: job.output_meta, storage: job.storage, ...(captions ? { captions } : {}), ...(job.clean_outputs ? { cleanOutputs: job.clean_outputs } : {}), ...(job.main_outputs ? { mainOutputs: job.main_outputs } : {}), ...(job.main_caption_cues ? { mainCaptionCues: job.main_caption_cues } : {}) };
    }
    if (job.status === "error") return { status: "error", error: job.error ?? "render 失敗" };
    return { status: "running" };
  } catch {
    return { status: "running" }; // 暫時性網路錯 → 視為仍進行，下輪再查
  }
}

/** V4.8: burn edited captions onto the caption-less video kept at render time; polled with pollRenderJob (same /job shape). */
export async function submitCaptionReburn(
  params: { cleanUrl: string; format: string; objectKey: string; cues: RenderCaptions["cues"] },
  baseUrl?: string,
): Promise<{ ok: true; jobId: string } | { ok: false; status: number; error: string }> {
  const base = svcBase(baseUrl);
  const auth = resolveRendererAuth("quick");
  if (auth.ok === false) return { ok: false, status: 503, error: "renderer authentication is not configured" };
  try {
    const h = await fetch(`${base}/health`, { headers: svcHeaders(false), signal: AbortSignal.timeout(5_000) });
    const hb = (await h.json().catch(() => ({}))) as { capabilities?: { caption_reburn?: boolean } };
    if (!hb.capabilities?.caption_reburn) return { ok: false, status: 503, error: "video-service 尚未部署字幕重燒（需 /health 回報 caption_reburn）。" };
    const res = await fetch(`${base}/reburn-captions`, {
      method: "POST",
      headers: { ...auth.headers, "Content-Type": "application/json" },
      body: JSON.stringify({ clean_url: params.cleanUrl, format: params.format, object_key: params.objectKey, cues: params.cues }),
      signal: AbortSignal.timeout(30_000),
    });
    const body = (await res.json().catch(() => ({}))) as { jobId?: string; error?: string };
    if (!res.ok || !body.jobId) return { ok: false, status: res.status || 502, error: body.error ?? `提交字幕重燒失敗（HTTP ${res.status}）` };
    return { ok: true, jobId: body.jobId };
  } catch (e: unknown) {
    return { ok: false, status: 503, error: `無法連線到 video-service（${base}）：${e instanceof Error ? e.message : String(e)}` };
  }
}

// Google Gemini video through the Interactions API, run in the background (aistudio.google.com/docs/omni and
// api-reference/interactions-api, read 2026-11-10). Same calls as replicate-video.cjs; generation-policy.cjs videoVendor()
// picks the module by job.video.provider. Price: next-admin cost-model.ts GEMINI_VIDEO_RATES.
const API = "https://generativelanguage.googleapis.com/v1beta/interactions";
const MAX_VIDEO_BYTES = 80 * 1024 * 1024; // same cap as replicate-video.cjs

// Omni takes any whole second 3-15 (default 10) and 16:9 or 9:16; output always has native audio (no way to turn it off).
// Pictures (aistudio.google.com/docs/omni "Image inputs", read 2026-11-27): "up to 6 reference images per request (up to
// 3 images per character for up to 2 characters)". The model reads one picture by the prompt; two could also be read as
// first and last frame, so two or more references go with task "reference_to_video". Last frame (api-reference
// interactions-api video_config.task "image_to_video": "the optional second image defines the ending frame", read
// 2026-12-04): first + last go with that task; two frames allow 3-10 s only (lastFrameDurations).
// breakout: may run 破框 (next-admin video-motion-models.ts header): given the post as its one picture it started on the
// post in both 2026-11-30 runs; finishing checks that per job (backend/breakout.cjs firstFrameError).
// resolutions (card I1): the ones this app sends, lowest first (the API also has upscaled 1080p / 4k): 360p = 草稿.
const MODELS = Object.freeze({
  "gemini-omni-1.2-flash": Object.freeze({ resolutions: Object.freeze(["360p", "720p"]), defaultDurationSec: 8, durations: Object.freeze([4, 6, 8, 10, 15]), ratios: Object.freeze(["16:9", "9:16"]), requiresImage: false, maxReferenceImages: 6, audio: true, canMute: false, breakout: true, lastFrame: true, lastFrameDurations: Object.freeze([4, 6, 8, 10]) }),
});

// 503 = nothing was sent (shared/runtime.js treats it as a safe rejection).
function token(env) {
  if (!env.GEMINI_API_KEY) throw Object.assign(Error("此電腦尚未設定 GEMINI_API_KEY，無法使用這個影片模型。"), { status: 503 });
  return env.GEMINI_API_KEY;
}

async function call(fetchImpl, env, url, init = {}) {
  const r = await fetchImpl(url, {
    ...init,
    headers: { "x-goog-api-key": token(env), ...(init.body ? { "Content-Type": "application/json" } : {}) },
    signal: init.signal || AbortSignal.timeout(60_000),
  });
  const value = await r.json().catch(() => null);
  if (!r.ok) throw Object.assign(Error("Google " + r.status + "：" + String(value?.error?.message || "").slice(0, 300)), { status: r.status >= 500 ? 502 : r.status });
  return value;
}

/** Starts one background interaction; returns its id. imageUrl = one data URL; referenceImageUrls = two or more (subject references);
 *  endImageUrl = the last frame, beside imageUrl only. */
async function create({ model, prompt, imageUrl, endImageUrl, referenceImageUrls, ratio, seconds, resolution = "720p", env, fetchImpl, signal }) {
  if (!MODELS[model]?.resolutions.includes(resolution)) throw Object.assign(Error("這個影片模型沒有 " + resolution + " 解析度。"), { status: 400 });
  if (endImageUrl && (!imageUrl || referenceImageUrls?.length)) throw Object.assign(Error("尾幀只能配一張首幀（從這張畫面開始），不能和角色參考圖一起送。"), { status: 400 });
  const urls = referenceImageUrls?.length ? [...referenceImageUrls] : imageUrl ? [imageUrl, ...(endImageUrl ? [endImageUrl] : [])] : [];
  const images = urls.map((url) => {
    const m = /^data:(image\/(?:png|jpeg|webp));base64,(.+)$/.exec(url);
    if (!m) throw Error("參考圖格式無效");
    return { type: "image", data: m[2], mime_type: m[1] };
  });
  const value = await call(fetchImpl, env, API, {
    method: "POST",
    body: JSON.stringify({
      model,
      input: images.length ? [...images, { type: "text", text: prompt }] : prompt,
      response_format: { type: "video", aspect_ratio: ratio, duration: seconds + "s", resolution },
      ...(images.length > 1 ? { generation_config: { video_config: { task: endImageUrl ? "image_to_video" : "reference_to_video" } } } : {}),
      background: true,
    }),
    signal,
  });
  if (typeof value?.id !== "string") throw Error("Google 沒有回傳任務編號");
  return value.id;
}

/** { status: queued|running|succeeded|failed, output?, error? }; output = the finished interaction (video inline as base64). */
async function status({ id, env, fetchImpl }) {
  const value = await call(fetchImpl, env, API + "/" + encodeURIComponent(id));
  if (value.status === "in_progress") return { status: "running" };
  if (value.status !== "completed") return { status: "failed", error: "影片供應商狀態：" + value.status };
  return { status: "succeeded", output: value };
}

/** { video: Buffer, usage } from status().output. */
async function download({ output }) {
  const part = (output.steps || []).flatMap((s) => s?.content || []).find((c) => c?.type === "video" && typeof c.data === "string");
  if (!part) throw Error("Google 沒有回傳影片");
  if (part.data.length * 0.75 > MAX_VIDEO_BYTES) throw Error("影片超過 80MB");
  return { video: Buffer.from(part.data, "base64"), usage: output.usage || null };
}

/** Asks Google to stop the interaction; true only when Google accepted (2xx). */
async function cancel({ id, env, fetchImpl }) {
  if (!id || !env.GEMINI_API_KEY) return false;
  const r = await fetchImpl(API + "/" + encodeURIComponent(id) + "/cancel", {
    method: "POST", headers: { "x-goog-api-key": env.GEMINI_API_KEY }, signal: AbortSignal.timeout(10_000),
  }).catch(() => null);
  return !!r?.ok;
}

module.exports = { MODELS, token, create, status, download, cancel };

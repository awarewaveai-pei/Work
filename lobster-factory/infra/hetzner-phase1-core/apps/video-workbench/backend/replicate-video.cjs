// Replicate video models (card RV). The model list, slugs and input fields are next-admin's
// lib/ai/video-motion-models.ts, required here like cost-model.ts (Node type stripping), never copied.
// One prediction per job: create once, store its id in job.providerId, then poll/download/cancel by that id.
const path = require("node:path");
const { MOTION_MODELS } = require(path.join(require("./appearance.cjs").resolveSource(path.join(__dirname, ".."), process.env), "lib/ai/video-motion-models.ts"));

const API = "https://api.replicate.com/v1";
const MAX_VIDEO_BYTES = 80 * 1024 * 1024; // same cap as next-admin video-motion-gen.ts

// 503 = nothing was sent (shared/runtime.js treats it as a safe rejection).
function token(env) {
  if (!env.REPLICATE_API_TOKEN)
    throw Object.assign(Error("此電腦尚未設定 REPLICATE_API_TOKEN，無法使用這個影片模型。"), { status: 503 });
  return env.REPLICATE_API_TOKEN;
}

async function call(fetchImpl, env, url, init = {}) {
  const r = await fetchImpl(url, {
    ...init,
    headers: { Authorization: "Bearer " + token(env), ...(init.body ? { "Content-Type": "application/json" } : {}) },
    signal: init.signal || AbortSignal.timeout(60_000),
  });
  if (!r.ok) {
    let detail = "";
    try { detail = (await r.json()).detail || ""; } catch {}
    throw Object.assign(Error("Replicate " + r.status + (detail ? "：" + String(detail).slice(0, 300) : "")), { status: r.status >= 500 ? 502 : r.status });
  }
  return r.json();
}

/** Starts one prediction; returns its id. imageUrl = one data URL (the first frame); referenceImageUrls = two or more (subject references);
 *  endImageUrl = the last frame, beside imageUrl only (a model with lastFrame). audio false = 靜音 (read only by a model with canMute). */
async function create({ model, prompt, imageUrl, endImageUrl, referenceImageUrls, ratio, seconds, resolution = "720p", audio, env, fetchImpl, signal }) {
  const config = MOTION_MODELS[model];
  // Card I1: a resolution the schema lacks would be sent at another price than the one shown; refused before the call.
  if (!config.resolutions.includes(resolution)) throw Object.assign(Error("這個影片模型沒有 " + resolution + " 解析度。"), { status: 400 });
  // Refused, never dropped: a clip sent without its last frame would be charged and not end where the shot said.
  if (endImageUrl && !(config.lastFrame && imageUrl && !referenceImageUrls?.length))
    throw Object.assign(Error(config.lastFrame ? "尾幀只能配一張首幀（從這張畫面開始），不能和角色參考圖一起送。" : "這個影片模型不收尾幀。"), { status: 400 });
  // A picture type the vendor refuses is refused here, before anything is sent or charged (Kling: png / jpeg only).
  const types = config.imageTypes || ["png", "jpeg", "webp"];
  for (const url of [imageUrl, endImageUrl, ...(referenceImageUrls || [])].filter(Boolean)) {
    const type = /^data:image\/([a-z]+);/.exec(url)?.[1];
    if (type && !types.includes(type))
      throw Object.assign(Error("這個影片模型只接受 " + types.map((t) => t.toUpperCase()).join("、") + " 圖片；請把 " + type.toUpperCase() + " 圖片換成 PNG 或 JPEG 再送出。"), { status: 400 });
  }
  const input = config.buildInput({ imageUrl, endImageUrl, referenceImageUrls, prompt, aspectRatio: ratio, durationSec: seconds, resolution, audio });
  const prediction = await call(fetchImpl, env, API + "/models/" + config.slug + "/predictions", { method: "POST", body: JSON.stringify({ input }), signal });
  if (typeof prediction.id !== "string") throw Error("Replicate 沒有回傳任務編號");
  return prediction.id;
}

// Vendor errors a first-time user cannot read, in plain words: the one table, by model (E005 is Replicate's generic
// "flagged as sensitive" code, so the sentence is only true for the model it names). Matched on the prediction's error.
// Seedance 2.0 Mini refuses a reference picture that looks like a real person: "flagged as sensitive ... (E005)", not billed.
// Invariant: only failures the vendor does NOT bill go in this table. Its 4th field is the job's errorCode, which
// resends the shot once on another model (story-cast.js resendRow).
// E005 also covers a flagged prompt or output (no picture at all), so the sentence names the common cause, not the only one.
const PLAIN_ERRORS = Object.freeze([
  ["seedance-2-0-mini", /flagged as sensitive|\bE005\b/i, "Seedance 拒絕了這次的圖片或內容。最常見的原因：Seedance 不接受看起來像真人的角色圖，請改用 Gemini Omni 或 Kling。", "refused"],
  ["seedance-2-0-fast", /flagged as sensitive|\bE005\b/i, "Seedance 拒絕了這次的圖片或內容。最常見的原因：Seedance 不接受看起來像真人的照片，請換一張沒有真人的照片，或改用 Gemini Omni。", "refused"],
  // 2026-11-30 formal run, shot 3: "The request failed because the output audio may be related to copyright
  // restrictions" -- the sound Seedance made, not the person's input; not billed, the same button again succeeded.
  ...["seedance-2-0-mini", "seedance-2-0-fast"].map((m) => [m, /copyright/i, "Seedance 生成的聲音可能有版權疑慮，這次被拒絕了，沒有扣錢。再按一次通常就會成功；不需要聲音的話，把聲音改成「靜音」再送出。", "copyright"]),
]);
const knownError = (model, text) => PLAIN_ERRORS.find(([m, re]) => m === model && re.test(text)) || null;

/** { status: queued|running|succeeded|failed, output?, error? }; output = the result URL (gemini-video.cjs: same contract).
 *  model = the job's MOTION_MODELS id (job.video.id), for PLAIN_ERRORS. */
async function status({ id, model, env, fetchImpl }) {
  const p = await call(fetchImpl, env, API + "/predictions/" + encodeURIComponent(id));
  const s = { starting: "queued", processing: "running", succeeded: "succeeded" }[p.status] || "failed";
  if (s === "failed") {
    const known = knownError(model, String(p.error || ""));
    if (known) return { status: s, error: known[2], code: known[3] };
    return { status: s, error: "影片供應商狀態：" + p.status + (p.error ? "（" + String(p.error).slice(0, 200) + "）" : "") };
  }
  if (s !== "succeeded") return { status: s };
  const outputUrl = Array.isArray(p.output) ? p.output[0] : p.output;
  // Only a Replicate output host, https only (replicate-run.cjs isReplicateOutputUrl = next-admin lib/ai/replicate-output.ts).
  if (!require("./replicate-run.cjs").isReplicateOutputUrl(outputUrl))
    return { status: "failed", error: "影片結果網址不在允許範圍" };
  return { status: s, output: outputUrl };
}

/** { video: Buffer } from status().output. Streams and stops at the cap: Content-Length may be absent. */
async function download({ output, fetchImpl }) {
  // Every redirect hop on the Replicate output list (replicate-run.cjs fetchOutput).
  const r = await require("./replicate-run.cjs").fetchOutput(output, "影片", (u, init) => fetchImpl(u, { ...init, signal: AbortSignal.timeout(180_000) }));
  if (!r.ok) throw Error("下載影片失敗：Replicate " + r.status);
  if (Number(r.headers?.get?.("content-length")) > MAX_VIDEO_BYTES) throw Error("影片超過 80MB");
  const reader = r.body?.getReader?.();
  if (!reader) {
    const b = Buffer.from(await r.arrayBuffer());
    if (b.length > MAX_VIDEO_BYTES) throw Error("影片超過 80MB");
    return { video: b };
  }
  const parts = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_VIDEO_BYTES) { await reader.cancel().catch(() => {}); throw Error("影片超過 80MB"); }
    parts.push(Buffer.from(value));
  }
  return { video: Buffer.concat(parts) };
}

/** Asks Replicate to stop the prediction; true only when Replicate accepted (2xx), so a refusal is never shown as cancelled. */
async function cancel({ id, env, fetchImpl }) {
  if (!id || !env.REPLICATE_API_TOKEN) return false;
  const r = await fetchImpl(API + "/predictions/" + encodeURIComponent(id) + "/cancel", {
    method: "POST", headers: { Authorization: "Bearer " + env.REPLICATE_API_TOKEN }, signal: AbortSignal.timeout(10_000),
  }).catch(() => null);
  return !!r?.ok;
}

module.exports = { MOTION_MODELS, token, create, status, download, cancel };

// Card U4.4: a shot's picture drawn by one of next-admin's video scene models (public/editor-shared/image-models.js
// VIDEO_SCENE_MODELS: FLUX, Ideogram, Google, OpenAI), a vendor like quick-render.cjs. Vendor = next-admin
// /api/internal/video/workbench/scene-image (buildSceneAsset, billed there to this org); the picture is downloaded into the
// media store and settle() registers it with the origin next-admin answered (the model that actually ran), never one the
// page sent. A project-shot job without settings.imageModel is the workbench's own picture (generation-policy.cjs) and
// never comes here. Card G4: a model that draws with references (image-models.js VIDEO_SCENE_REFS) is sent the shot's
// reference pictures (shared/story-cast.js sceneReferences, as many as it takes) as data URLs; the others none.
// Invariant: next-admin's answer, once received, is kept on the job and never drawn twice. A reply lost in transit (timeout,
// VW restart) is drawn and billed again on retry, like every paid vendor call. The call is not cancellable (next-admin
// runs it to the end and bills; api.cjs refuses a cancel while it runs); its answer is kept on the job (job.finishing)
// before anything local can fail, and a retry of that job takes the kept picture instead of drawing (and paying) again.
const path = require("node:path");
const { fail, refusal, sleep, download } = require("./main-route-vendor.cjs");
const laptopVideo = require("./laptop-video.cjs");
const source = require("./appearance.cjs").resolveSource(path.join(__dirname, ".."), process.env);
const catalog = require(path.join(source, "public/editor-shared/image-models.js"));
const rates = require(path.join(source, "lib/ai/cost-model.ts"));
const { IMAGE_RUN_ESTIMATE } = require("./provider-cost.cjs");

const ROUTE = "/api/internal/video/workbench/scene-image",
  TIMEOUT_MS = 290000, // buildSceneAsset waits on the vendor (Replicate / OpenAI / Google) up to ~280 s
  MAX_DOWNLOAD = 20 * 1024 * 1024,
  CODEX_POLL_MS = 3000, // next-admin answers a Codex (owner-only, laptop) picture 202 {codexJob}; we poll scene-image/jobs/<id>
  CODEX_WAIT_MS = 12.5 * 60000; // = next-admin lib/tarot/codex-bridge.ts COMFY_JOB_MS, the longest job (queue 4 min + laptop run 8 min + 30 s; Codex 8.5 min)
const LAPTOP_OFF = "筆電沒開，Codex 免費生圖無法使用";
const LAPTOP_CODES = new Set(["codex_worker_offline", "codex_worker_timeout", "codex_timeout", "codex_worker_busy"]);
const RATIOS = { "16:9": "16x9", "9:16": "9x16", "4:5": "4x5" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// The buttons: catalog rows of each group, priced from the catalog (usd per picture; token- or megapixel-billed rows are
// an estimate). Pages read this from /capabilities sceneImage and never keep a list of their own.
// refs = how many reference pictures the model is sent (0 = text only); cast = it takes one, a person's (Ideogram Character).
// perRefUsd = what one sent reference adds where the vendor bills input tokens: OpenAI = the measured image-input tokens per
// reference (provider-cost.cjs IMAGE_RUN_ESTIMATE, same OpenAI image token rates) at OPENAI_IMAGE_TOKEN_RATES; Gemini = one
// 1K image's token count at its input rate (not measured: an estimate). Replicate rows bill per picture (0), Codex is free.
// who = the signed identity asking (req.vwIdentity): an operatorOnly row (Codex 免費生圖) is listed only when
// laptopVideo.allowed(who, env) -- the owner rule next-admin codexAllowed has, shared with the 筆電 video rows.
function capability(main, who, env = process.env) {
  const rows = new Map(catalog.IMAGE_MODELS.map((m) => [m.value, m]));
  const owner = laptopVideo.allowed(who, env);
  return {
    available: !!main,
    ratios: Object.keys(RATIOS),
    groups: Object.entries(catalog.VIDEO_SCENE_MODELS).map(([group, ids]) => ({
      group,
      models: ids.filter((id) => rows.has(id) && (owner || !rows.get(id).operatorOnly)).map((id) => {
        const m = rows.get(id);
        const refs = catalog.sceneRefLimit(id), perRefUsd = refs ? refUsd(m) : 0;
        return { id, label: m.label, note: m.note || "", usd: m.usd, refs, ...(catalog.VIDEO_SCENE_REFS[id] === "cast" ? { cast: true } : {}), ...(perRefUsd ? { perRefUsd } : {}), ...(m.operatorOnly ? { operatorOnly: true } : {}), estimate: m.vendor === "OpenAI" || !!perRefUsd || !!(m.usdPerInputMp || m.usdPerOutputMp) };
      }),
    })),
  };
}

const round = (usd) => Math.round(usd * 1e6) / 1e6;
const OPENAI_TOKENS_PER_REF = Object.values(IMAGE_RUN_ESTIMATE)[0].medium.imageTokensPerRef;
function refUsd(m) {
  if (m.vendor === "OpenAI") return round((OPENAI_TOKENS_PER_REF * rates.OPENAI_IMAGE_TOKEN_RATES.imageInPerM) / 1e6);
  const gemini = m.vendor === "Google" && Object.values(rates.GEMINI_IMAGE_TOKEN_RATES)[0];
  return gemini ? round((gemini.imageTokens["1K"] * gemini.inputPerM) / 1e6) : 0;
}

const modelOf = (input) => input?.operation === "project-shot" && typeof input?.settings?.imageModel === "string" && input.settings.imageModel ? input.settings.imageModel : null;
// A running picture can be stopped when next-admin defers it (operatorOnly = Codex, free, cancelled by DELETE); a paid one is
// drawn and billed to the end there, so api.cjs refuses its cancel.
const cancellable = (input) => !!catalog.IMAGE_MODELS.find((m) => m.value === modelOf(input))?.operatorOnly;
const known = (id) => Object.values(catalog.VIDEO_SCENE_MODELS).some((ids) => ids.includes(id));

// The answer of a Codex picture next-admin deferred (202): poll every CODEX_POLL_MS up to CODEX_WAIT_MS, as next-admin built it
// for this owner (userId in the query). A stopped job (signal) cancels the detached work there. Not tryCall: the final answer
// may be a 5xx and is taken (dropped) by the first poll that sees it, so it must be used, never asked for again.
async function pollCodex(main, id, userId, signal) {
  const route = `${ROUTE}/jobs/${encodeURIComponent(id)}?userId=${encodeURIComponent(userId)}`;
  const deadline = Date.now() + CODEX_WAIT_MS;
  try {
    for (;;) {
      await sleep(CODEX_POLL_MS, signal);
      if (Date.now() > deadline) throw fail(LAPTOP_OFF);
      let r = null;
      try { r = await main.call(route, { signal, timeoutMs: 30000 }); } catch (e) { if (signal.aborted) throw e; }
      if (r && r.status !== 202 && (r.value?.ok !== undefined || r.value?.code !== undefined)) return r; // else a proxy's own 5xx: ask again
    }
  } catch (e) {
    await main.call(route, { method: "DELETE", timeoutMs: 10000 }).catch(() => {});
    throw e;
  }
}

// Checked before the job is accepted: the body next-admin gets. main = null (local mode) refuses.
function request(input, main) {
  if (!main) throw fail("這個生圖模型需要連上主系統", 503);
  const imageModel = modelOf(input);
  if (!known(imageModel)) throw fail("生圖模型無效", 400);
  const ratio = RATIOS[input.ratio ?? input.settings?.ratio];
  if (!ratio) throw fail("這個生圖模型只支援 16:9、9:16、4:5", 400);
  const refs = input.references, images = Array.isArray(refs) ? refs : Object.values(refs || {}).flat();
  // Every reference recorded on the job is one the model is sent: nothing unused may be recorded as the picture's source.
  const limit = catalog.sceneRefLimit(imageModel);
  if (images.length > limit) throw fail(limit ? `這個生圖模型最多帶 ${limit} 張參考圖` : "這個生圖模型不使用參考圖", 400);
  if (catalog.VIDEO_SCENE_REFS[imageModel] === "cast" && images.length !== 1) throw fail("這個生圖模型要一張出場角色的參考圖", 400);
  if (images.some((r) => typeof r?.url !== "string" || !r.url)) throw fail("參考圖無效", 400);
  const prompt = String(input.prompt ?? "").trim();
  if (!prompt || prompt.length > 4000) throw fail("畫面描述要有 1 到 4000 字", 400);
  return { prompt, imageModel, ratio, references: images.map((r) => r.url) };
}

const extOf = (b) =>
  b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ? "png"
  : b[0] === 255 && b[1] === 216 && b[2] === 255 ? "jpg"
  : b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP" ? "webp"
  : null;

// A kept answer (job.finishing) of the same model, from this job or the one it retries.
const kept = (job) => (job?.finishing?.kind === "scene-image" && job.finishing.origin?.model === modelOf(job.input) ? job.finishing : null);

// onPaid(finishing): called once next-admin answered (charged), before the download; the caller persists it.
// reference(url) = that picture as a data URL (api.cjs imageReference; throws for one not in this host's library).
async function run(job, { main, fetchImpl, mediaStore, signal, onPaid = () => {}, reference }) {
  const { references, ...asked } = request(job.input, main);
  let paid = kept(job);
  if (!paid) {
    const body = { organizationId: main.organizationId(), ...asked, ...(references.length ? { references: references.map(reference) } : {}), ...(UUID.test(String(job.createdBy || "")) ? { userId: job.createdBy } : {}) };
    let r = await main.call(ROUTE, { method: "POST", body, timeoutMs: TIMEOUT_MS }); // no job signal: not cancellable
    if (r.status === 202 && r.value?.codexJob) r = await pollCodex(main, String(r.value.codexJob), body.userId, signal);
    if (LAPTOP_CODES.has(r.value?.code)) throw fail(LAPTOP_OFF);
    if (!r.ok || r.value.ok !== true) throw refusal("主系統無法生成畫面", r);
    const { url, origin, costUsd } = r.value;
    if (!/^https:\/\//.test(String(url || "")) || origin?.kind !== "ai_generated" || origin.model !== asked.imageModel) throw fail("主系統回的畫面與所選模型不符");
    paid = { kind: "scene-image", url: String(url), origin: { kind: "ai_generated", model: String(origin.model), provider: String(origin.provider || "") }, costUsd: Number.isFinite(costUsd) ? costUsd : 0 };
    onPaid(paid);
  }
  const { url, origin, costUsd } = paid;
  let buffer;
  for (let attempt = 1; ; attempt++) {
    try {
      buffer = await download(url, { fetchImpl, signal, max: MAX_DOWNLOAD, what: "生成的畫面" });
      break;
    } catch (e) {
      if (signal.aborted || attempt >= 3) throw fail(e.message + "（畫面已生成並計費；按「以相同設定重試」會直接取回，不再收費）");
    }
  }
  const ext = extOf(buffer);
  if (!ext) throw fail("生成的畫面格式不正確");
  const stored = await mediaStore.ingest({ buffer, ext, signal });
  return {
    url: stored.url, previewUrl: stored.previewUrl, thumbUrl: stored.thumbUrl,
    origin: { ...origin, costUsd, jobId: job.id },
  };
}

module.exports = { capability, cancellable, modelOf, kept, request, run, ROUTE };

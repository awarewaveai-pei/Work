const { vwEnv } = require("./env-compat.cjs");
const imageOutputs = Object.fromEntries([["1K", 1024], ["2K", 2048], ["4K", 4096]].map(([quality, size]) => [quality, { "1:1": [size, size], "16:9": [size, size * 9 / 16], "9:16": [size * 9 / 16, size], "4:5": [Math.round(size / 10) * 8, Math.round(size / 10) * 10], "4:3": [size, size * 3 / 4] }]));
// The one place that names the provider and models: capabilities shows them, backend/api.cjs calls them and
// writes them into each result's origin, so the origin always names the model that actually ran.
const provider = "OpenAI";
// USD per run shown on the button before the click and charged after it: read from next-admin's cost SSOT
// (lib/ai/cost-model.ts TOOL_RATES, Node type stripping), never copied here.
const { TOOL_RATES, VIDEO_MOTION_RATES, GEMINI_VIDEO_RATES, TWD_RATE, CREDIT_MARKUP } = require(require("node:path").join(require("./appearance.cjs").resolveSource(require("node:path").join(__dirname, ".."), process.env), "lib/ai/cost-model.ts"));
const replicateVideo = require("./replicate-video.cjs");
const geminiVideo = require("./gemini-video.cjs");
const laptopVideo = require("./laptop-video.cjs");
const providers = require("./providers.cjs");
const { videoUsd } = require("./provider-cost.cjs");
const speech = require("./speech.cjs");
const music = require("./music.cjs");
const toolCosts = Object.freeze({ removeBackground: TOOL_RATES["bg-remove"].usd });
const models = (env) => ({ image: vwEnv(env, "IMAGE_MODEL") || "gpt-image-2.5-flare", video: videoModels(env)[0].id, audio: speech.defaultModel(env).id, music: music.defaultModel(env).id });
// The quality every OpenAI image request sends (api.cjs image branch). Named, never "auto": auto lets OpenAI pick a quality
// per prompt, so no price could be shown before the click. The button price is cost-model's openai-<quality> row
// (provider-cost.cjs displayPrices), the charge is the reply's usage.
const IMAGE_QUALITY = "medium";
// Video models this app no longer runs: shut down by the vendor (OpenAI GET /v1/models/sora-2: shutdown_date 2026-09-24),
// or removed by the operator 2026-11-30 (「只要那三個」: Runway / Luma / Veo never broke out of the frame, next-admin
// tools/ai-models MeasuredRuns breakout-video). A saved setting or an old job naming one runs the replacement
// (replaceRetired); the page says so once (shared/models.js replaceRetired, the job's notice). Old jobs keep their id,
// result and charge.
const RETIRED_VIDEO_MODELS = Object.freeze({ "sora-2": "Sora 2", "sora-2-pro": "Sora 2 Pro", "runway-gen4-turbo": "Runway Gen-4 Turbo", "veo-3-1-fast": "Google Veo 3.1 Fast", "veo-3-1": "Google Veo 3.1", "luma-ray-3-2": "Luma Ray 3.2" });
// One line per video model under its button, for someone choosing for the first time (operator 2026-11-10: 「當作使用者是第一次使用」).
// The 聲音 setting: 靜音 = the model's sound switched off (canMute), else a model that can (scripts/index-0.js).
const VIDEO_NOTES = Object.freeze({
  "gemini-omni-1.2-flash": "預設。真人風最好，影片自帶現場聲音（關不掉），有聲音的模型裡最便宜。剪紙等插畫風會變得比較柔和。會自己分成幾個鏡頭；要一個鏡頭拍到底，請在描述寫「一鏡到底，不要切鏡頭」。可以放尾幀（從這張畫面開始時，最長 10 秒）。",
  "seedance-2-0-mini": "有聲音，也可以把聲音選「靜音」關掉（要配自己的旁白或音樂時用）。可以放尾幀（從這張畫面開始時）。插畫風（例如剪紙）最照角色圖的畫風，人物前後一致。最多放 9 張角色圖。不接受看起來像真人的角色圖；真人請用 Gemini Omni 或 Kling。",
  "kling-v4-flash": "有聲音（關不掉）。人物前後一致、動作最自然；畫風偏一般動畫，不照剪紙。最多放 10 張角色圖。真人可以，但開頭會照抄角色圖的姿勢。不收尾幀。",
  "laptop-wan22-i2v": "免費（NT$0），只限本人。筆電要開著，一段 5 秒約 3 分鐘。照片當第一格動起來，無聲。",
  "laptop-wan22-flf": "免費（NT$0），只限本人。筆電要開著，一段 5 秒約 3 分鐘。給第一格和最後一格，中間補動作，無聲。",
});
// R42-B 運鏡能力表: each model's MEASURED result per camera chip (shared/story-cast.js CAMERA): "ok" = it makes the move;
// any other value = what it made instead; a chip not listed = 未實測. Only paid runs fill this (tools/ai-models
// MeasuredRuns / handoffs DISPATCH): Seedance 2.0 Mini 2026-12-03, commit 551da3e0a (推 pushed in; 左右搖 and 環繞 both
// came out as a push-in). story-cast.js cameraPlan reads it: flat moves a model is not measured doing are made in post.
const CAMERA_MOVES = Object.freeze({
  "seedance-2-0-mini": Object.freeze({ 推: "ok", 左右搖: "推", 環繞: "推" }),
});
// One line per model under its 破框貼文動畫 button (operator 2026-11-30: 破框要說明特色). From the 2026-11-15/30 breakout runs
// (next-admin MeasuredRuns.tsx breakout-video). Shown instead of VIDEO_NOTES on that page only.
const BREAKOUT_NOTES = Object.freeze({
  "gemini-omni-1.2-flash": "衝出框最乾淨（實測：照片變成畫框、玻璃碎開後主角走出來）。照片不是當第一格，而是當參考，開頭會跟原照片有點不同。有聲音，關不掉。三個裡最便宜。",
  "seedance-2-0-fast": "實測唯一乾淨衝出框的（鯊魚從拿鐵照衝出來）。不收看起來像真人的照片。可以選無聲。三個裡最貴。",
  "seedance-2-0-mini": "會衝出框，但會重畫貼文介面（頭像、愛心、導覽列），完成後由工具蓋回原樣。不收看起來像真人的照片。可以選無聲。",
});
// Models whose image input is the video's first frame (input schemas in next-admin lib/ai/video-motion-models.ts header:
// Kling "start_image", Seedance "image"). Gemini Omni takes the image as a reference among its inputs, not as frame 1, so
// it is false. Which models may run 破框 is each model's own breakout flag (shared/breakout-rules.js eligible), not this.
const FIRST_FRAME_MODELS = Object.freeze(new Set(["seedance-2-0-mini", "kling-v4-flash"]));
// Video vendor modules by job.video.provider (each: token, create, status, download, cancel); null = none (an old Sora job).
const VIDEO_VENDORS = Object.freeze({ Google: geminiVideo, Replicate: replicateVideo, Laptop: laptopVideo });
const videoVendor = (provider) => (Object.hasOwn(VIDEO_VENDORS, provider) ? VIDEO_VENDORS[provider] : null);
// Video models a job can pick (card RV): Gemini (cheapest per second with audio, vendor-alternatives-20261110.md), then
// next-admin's Replicate models (lib/ai/video-motion-models.ts) in that file's order, so providers.choose falls back to the
// first of them (Seedance 2.0 Mini) when there is no Gemini key. VW_VIDEO_MODEL names the default when it can run. The
// default comes first in the list. canMute = 靜音 switches its sound off (Seedance generate_audio:false).
// usdPerSec = the button price (provider-cost.cjs videoUsd, the same function the charge uses). estimate = billed by the
// finished run's token usage (GEMINI_VIDEO_RATES), so the button price is only an estimate: pages put 約 before it.
// A row with onlyFor (Seedance 2.0 Fast: 破框) is in no list but its tool's: videoModels = every other tool's list,
// toolVideoModels(env, tool) = that list plus the tool's own rows.
// who = the signed identity of the person asking (req.vwIdentity): the 筆電（免費）rows (laptop-video.cjs) are in the
// list only for the owner (laptopVideo.allowed) on a server with LAPTOP_VIDEO_SECRET; no who = not in it.
// Card C2 尾幀, only on a row whose model takes one (any other row has none of these fields): lastFrame: true = takes a
// last frame beside one first frame (the vendor module's own flag: video-motion-models.ts / gemini-video.cjs /
// laptop-video.cjs MODELS); lastFrameDurations = the lengths allowed with one (null = any of durations);
// lastFrameRequired = cannot run without one (筆電 flf).
function videoModels(env, who) {
  return allVideoModels(env, who).filter((m) => !m.onlyFor);
}
function toolVideoModels(env, tool, who) {
  return allVideoModels(env, who).filter((m) => !m.onlyFor || m.onlyFor === tool);
}
// Card I1 草稿: the cheap run a model offers to see the motion before the full 720p one -- its lower resolution at the same
// length (seconds null), else (720p only: Kling 4.0 Flash) its shortest length at 720p. usdPerSec = videoUsd at that
// resolution, the function the charge uses, so the draft button's price is what the run is charged. 筆電 rows: none (free).
function draftOf(id, resolutions, durations) {
  const low = resolutions.find((r) => r !== "720p");
  return low ? { resolution: low, seconds: null, usdPerSec: videoUsd(id, 1, null, low) } : { resolution: "720p", seconds: Math.min(...durations), usdPerSec: videoUsd(id, 1) };
}
const lastFrameFields = (m, required = false) =>
  m.lastFrame ? { lastFrame: true, lastFrameDurations: m.lastFrameDurations ? [...m.lastFrameDurations] : null, ...(required ? { lastFrameRequired: true } : {}) } : {};
function allVideoModels(env, who) {
  // maxImages = the most pictures one run of this model takes (the vendor's own limit, next-admin video-motion-models.ts
  // and gemini-video.cjs MODELS); multiImageDurations = the lengths allowed with more than one (null = any of durations).
  // resolutions = what the vendor module sends (video-motion-models.ts / gemini-video.cjs MODELS); draft = draftOf.
  const row = (id, m, extra) => ({ id, resolutions: [...m.resolutions], draft: draftOf(id, m.resolutions, m.durations), durations: [...m.durations], defaultDurationSec: m.defaultDurationSec, ratios: [...m.ratios], requiresImage: m.requiresImage, maxImages: m.maxReferenceImages, multiImageDurations: m.multiImageDurations ? [...m.multiImageDurations] : null, firstFrame: FIRST_FRAME_MODELS.has(id), audio: m.audio, canMute: !!m.canMute, breakout: !!m.breakout, onlyFor: m.onlyFor || null, note: VIDEO_NOTES[id] || "", breakoutNote: BREAKOUT_NOTES[id] || "", cameraMoves: { ...(CAMERA_MOVES[id] || {}) }, usdPerSec: videoUsd(id, 1), estimate: Object.hasOwn(GEMINI_VIDEO_RATES, id), free: false, ...lastFrameFields(m), ...extra });
  const rows = [
    ...Object.entries(geminiVideo.MODELS).map(([id, m]) => row(id, m, { label: GEMINI_VIDEO_RATES[id].label, vendor: "Google", provider: "Google", model: id, keyName: "GEMINI_API_KEY", available: !!env.GEMINI_API_KEY })),
    ...Object.entries(replicateVideo.MOTION_MODELS).map(([id, m]) =>
      row(id, m, { label: VIDEO_MOTION_RATES[id].label, vendor: VIDEO_MOTION_RATES[id].vendor, provider: "Replicate", model: m.slug, keyName: "REPLICATE_API_TOKEN", available: !!env.REPLICATE_API_TOKEN })),
    // Not row(): no vendor price (NT$0 on our own hardware). available = the laptop asked for work in the last 60 s;
    // wake = how the page starts it (laptop-video.cjs WAKE): a row with wake stays pickable while unavailable (queued).
    ...(laptopVideo.configured(env) && laptopVideo.allowed(who, env) ? Object.entries(laptopVideo.MODELS).map(([id, m]) => ({
      id, resolutions: ["720p"], draft: null, durations: [...m.durations], defaultDurationSec: m.defaultDurationSec, ratios: [...m.ratios], requiresImage: m.requiresImage, maxImages: m.maxReferenceImages, multiImageDurations: null,
      firstFrame: true, ...lastFrameFields(m, true), audio: m.audio, canMute: m.canMute, breakout: false, onlyFor: null, note: VIDEO_NOTES[id] || "", breakoutNote: "", cameraMoves: { ...(CAMERA_MOVES[id] || {}) }, usdPerSec: 0, estimate: false, free: false,
      label: m.label, vendor: "筆電", provider: "Laptop", model: id, keyName: "LAPTOP_VIDEO_SECRET", available: laptopVideo.alive(), wake: { ...laptopVideo.WAKE } })) : []),
  ];
  const first = providers.choose(rows.filter((r) => !r.onlyFor), vwEnv(env, "VIDEO_MODEL"));
  return [first, ...rows.filter((r) => r !== first)].map(({ free, ...m }) => m);
}
// The model a video job runs: a known id, else the default (an old project's "VideoWorkbench V3", no value). A retired id
// is swapped before this by start() (replaceRetired).
function videoModelOf(input, env, who) {
  const list = input?.operation === "breakout" ? toolVideoModels(env, "breakout", who) : videoModels(env, who), id = input?.settings?.model ?? input?.model;
  return list.find((m) => m.id === id) || list[0];
}
// 靜音 on a model that always makes sound: the sentence names the models that can switch it off (from the list, not by name).
function muteError(vm, list) {
  const can = list.filter((m) => m.canMute && m.available !== false).map((m) => m.label);
  return Error(vm.label + " 一定有聲音（關不掉）；要無聲影片，請" + (can.length ? "把模型換成 " + can.join("、") + "（可以關掉聲音）" : "把聲音改成「有聲」") + "。");
}
// The one rule for what replaces a retired model (the server here, pages through capabilities.retiredReplacements):
// 破框 = the cheapest available model that may run it (the breakout page's own default, shared/breakout-rules.js), and
// of those one that can be silent for a 靜音 job (every removed model made no sound, so an old breakout draft or job is
// 無聲); 靜音 = the first available model that can switch sound off; else the default.
function retiredReplacements(env) {
  const list = videoModels(env), rules = require("../shared/breakout-rules.js"), frame = rules.byPrice(rules.eligible(toolVideoModels(env, "breakout"))), runs = (m) => m.available !== false;
  const silent = (m) => runs(m) && (!m.audio || m.canMute);
  return { default: list[0], mute: list.find(silent) || list[0], breakout: frame.find(runs) || frame[0] || null, breakoutMute: frame.find(silent) || frame.find(runs) || frame[0] || null };
}
const replacementKind = (input) => (input?.operation === "breakout" ? (input?.settings?.audio === "靜音" ? "breakoutMute" : "breakout") : input?.settings?.audio === "靜音" ? "mute" : "default");
// An input naming a retired model (an old job retried, an old saved setting), or a 破框 input naming a model that may no
// longer run it (Kling 4.0 Flash, 2026-11-30): the same input on the model that replaces it, with the length fitted to
// that model, and the one sentence the job shows (notice). null = nothing to replace.
function replaceRetired(input, env) {
  const id = input?.settings?.model ?? input?.model;
  const breakout = input?.operation === "breakout", rules = require("../shared/breakout-rules.js");
  const leftBreakout = breakout && typeof id === "string" && !rules.eligible(toolVideoModels(env, "breakout")).some((m) => m.id === id) && allVideoModels(env).find((m) => m.id === id);
  if (typeof id !== "string" || !(Object.hasOwn(RETIRED_VIDEO_MODELS, id) || leftBreakout)) return null;
  const vm = retiredReplacements(env)[replacementKind(input)];
  if (!vm) return null; // no model keeps frame 1: validation refuses the job as before
  const asked = Number(input.duration || input.settings?.duration || vm.defaultDurationSec);
  const seconds = breakout ? rules.seconds(vm) : vm.durations.includes(asked) ? asked : vm.defaultDurationSec;
  const next = { ...input, settings: { ...input.settings, model: vm.id, duration: seconds } };
  if (input.model !== undefined) next.model = vm.id;
  if (input.duration !== undefined) next.duration = seconds;
  return { input: next, notice: (leftBreakout ? leftBreakout.label + " 不再用於破框，已改用 " : RETIRED_VIDEO_MODELS[id] + " 已停止服務，已改用 ") + vm.label + (seconds !== asked ? "（" + seconds + " 秒）" : "") };
}
// The one check of how many pictures a video run may carry; validate (before the job exists) and the run itself call it.
// A first-frame run sends one picture as the frame; a second would turn every picture into a subject reference.
function checkVideoImages(vm, count, seconds, referenceMode) {
  if (referenceMode === "first" && count > 1) throw Error("首幀參考只能放 1 張圖（當第一格）；要放多張角色參考，請改用圖片參考。");
  if (count > vm.maxImages) throw Error(vm.maxImages === 1 ? vm.label + " 只能放 1 張參考圖；請移除其他圖片，或換成能放多張的模型。" : vm.label + " 最多放 " + vm.maxImages + " 張參考圖；請移除多餘圖片。");
  if (count > 1 && vm.multiImageDurations && !vm.multiImageDurations.includes(seconds)) throw Error(vm.label + " 放 2 張以上參考圖時只能做 " + vm.multiImageDurations.join("、") + " 秒；請調整影片長度。");
}
function capabilities(env, localTools, who) {
  return {
    image: !!env.OPENAI_API_KEY, text: !!env.OPENAI_API_KEY,
    audio: speech.capability(env).models.some((m) => m.available), video: videoModels(env).some((m) => m.available),
    // The live speech models with voices and prices (backend/speech.cjs); pages draw them as buttons.
    speech: speech.capability(env),
    // The live music models with what each accepts and its price (backend/music.cjs); pages draw them as buttons.
    music: music.capability(env),
    provider,
    models: models(env),
    videoModels: videoModels(env, who), retiredVideoModels: RETIRED_VIDEO_MODELS,
    // R42-A: the most one clip's person check adds to its charge (person-check.cjs, a 15 s clip); 0 = no check here.
    personCheckUsd: String(env.GEMINI_API_KEY || "").trim() ? require("./person-check.cjs").estimateUsd(15) : 0,
    // Per tool: its list including the rows only it may run (toolVideoModels); pages read it through shared/models.js list.
    toolVideoModels: { breakout: toolVideoModels(env, "breakout", who) },
    // The model id each kind of rerun of a retired model runs (replaceRetired): shared/models.js prices and names it.
    retiredReplacements: Object.fromEntries(Object.entries(retiredReplacements(env)).map(([k, m]) => [k, m?.id ?? null])),
    // Top-level video limits = the default model; per-model limits are in videoModels.
    videoDurations: videoModels(env)[0].durations, videoRatios: videoModels(env)[0].ratios, videoQualities: ["720p"],
    // Top-level = the default model, like videoDurations; pages read each model's own maxImages.
    maxVideoImages: videoModels(env)[0].maxImages, maxImageReferences: 4, multiModalReferences: false,
    imageQualities: Object.keys(imageOutputs), imageOutputs, imageExactOutput: true,
    removeBackground: !!env.REPLICATE_API_TOKEN, toolCosts,
    // Pages show prices in NT$ at next-admin's one rate (image-models.js TWD_RATE); prices stay USD everywhere else.
    twdRate: TWD_RATE,
    // Who reads the prices (shared/models.js): staff read our cost in NT$, a customer the credits a run is charged
    // (cost x creditMarkup, next-admin image-models.js CREDIT_MARKUP) and never the cost. Behind the proxy an unknown
    // caller is not staff; with no proxy identity at all this is the operator's own machine.
    viewer: who ? (who.userKind === "staff" ? "staff" : "client") : env.VW_TRUST_PROXY_IDENTITY === "1" ? "client" : "staff",
    creditMarkup: CREDIT_MARKUP,
    motionReference: false, subtitles: false, generationWatermark: false,
    spokespersonVideo: false, reshoot: false, advancedMedia: false, localTools,
  };
}
// The pictures and clips a job carries: the one list validate counts and the run sends.
const allReferences = (input) => (Array.isArray(input.references) ? input.references : Object.values(input.references || {}).flat());
const referenceList = (input) => allReferences(input).filter((v) => v && typeof v === "object" && v.url);
// The pictures a video run sends as frame / references: on a model that takes a last frame (lastFrame) the last frame is
// sent apart (create's endImageUrl), so it is neither counted nor sent here.
const sentReferences = (input, vm) =>
  vm?.lastFrame && !Array.isArray(input.references) ? referenceList({ references: { ...input.references, lastFrame: [] } }) : referenceList(input);
function validate(input, type, env = process.env, who) {
  const settings = input.settings || {};
  const refs = referenceList(input);
  if (refs.length !== allReferences(input).length) throw Error("有參考素材沒有檔案；請移除後重新加入。");
  if (type === "image" && refs.length > 4) throw Error("目前圖片服務最多接受 4 張參考圖；請移除多餘圖片。");
  if (type === "image" && settings.imageLayout) {
    if (settings.imageLayout === "region-preserve" && input.operation !== "region") throw Error("圖片編輯輸出設定無效");
    imageDimensions(settings);
  }
  if (type !== "video") return;
  if (input.referenceMode === "first" && !input.references?.firstFrame?.length) throw Error("首尾幀參考必須先選擇首幀。");
  if (input.referenceMode === "motion") throw Error("動作參考需要專用服務，尚未接入。");
  // A 筆電 id from anyone else (or with no laptop source here) is refused, never run as the default model.
  const asked = settings.model ?? input.model;
  if (typeof asked === "string" && Object.hasOwn(laptopVideo.MODELS, asked) && !videoModels(env, who).some((m) => m.id === asked))
    throw Object.assign(Error("筆電（免費）只限擁有者使用，且這台伺服器要已設定筆電來源。"), { status: 403 });
  const vm = videoModelOf(input, env, who), seconds = Number(input.duration || settings.duration || 8), ratio = settings.ratio || input.ratio || "16:9";
  if (input.references?.lastFrame?.length && !vm.lastFrame) throw Error(vm.label + " 不收尾幀；請拿掉尾幀，或換成可以放尾幀的模型。");
  if (refs.some((r) => /^(audio|video)\//.test(r?.type || "") || ["audio", "video"].includes(r?.kind))) throw Error("目前影片服務僅支援圖片參考，影片／音訊參考需要專用服務。");
  checkVideoImages(vm, sentReferences(input, vm).length, seconds, input.referenceMode);
  if (vm.lastFrame && input.references?.lastFrame?.length) {
    if (sentReferences(input, vm).length !== 1) throw Error("尾幀只能配一張首幀（從這張畫面開始），不能和角色參考圖一起送。");
    if (vm.lastFrameDurations && !vm.lastFrameDurations.includes(seconds)) throw Error(vm.label + " 有尾幀時只能做 " + vm.lastFrameDurations.join("、") + " 秒；請調整影片長度。");
  }
  if (!vm.durations.includes(seconds)) throw Error(vm.label + " 支援 " + vm.durations.join("、") + " 秒；請調整影片長度後送出。");
  if (!vm.ratios.includes(ratio)) throw Error("目前影片服務支援 16:9 或 9:16");
  if (vm.requiresImage && !refs.length) throw Error(vm.label + " 需要一張參考圖當第一格畫面；請先加入圖片。");
  const quality = settings.quality || "720p";
  if (!vm.resolutions.includes(quality)) throw Error(vm.label + " 只能做 " + vm.resolutions.join("、") + "；請改解析度後送出。");
  // Card I1: a shot's own clip (link.target shot:<id>) is always the full 720p run; a lower one is only a draft (draft:<id>).
  if (quality !== "720p" && String(input.link?.target || "").startsWith("shot:")) throw Error("低解析度只能做草稿，不能當鏡頭的正式影片。");
  if (settings.subtitle === "開") throw Error("字幕燒錄服務尚未接入，請先關閉自動字幕。");
  if (settings.audio === "靜音" && vm.audio && !vm.canMute) throw muteError(vm, videoModels(env, who));
  if (settings.watermark && settings.watermark !== "不套用") throw Error("生成服務尚未支援浮水印；請在影片完成後使用浮水印工具。");
}
function imageDimensions(settings) {
  if (settings.imageLayout === 'region-preserve') {
    const width = Number(settings.regionWidth), height = Number(settings.regionHeight), edge = { '1K': 1024, '2K': 2048, '4K': 4096 }[settings.quality];
    if (!edge || !Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || width > 16384 || height > 16384) throw Error('圖片編輯尺寸無效');
    const scale = edge / Math.max(width, height); return [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))];
  }
  const dimensions = imageOutputs[settings.quality]?.[settings.ratio];
  if (settings.imageLayout !== 'center-crop' || !Array.isArray(dimensions)) throw Error('圖片輸出設定無效'); return dimensions;
}
module.exports = { TWD_RATE, CAMERA_MOVES, provider, models, IMAGE_QUALITY, videoModels, toolVideoModels, videoVendor, checkVideoImages, referenceList, sentReferences, RETIRED_VIDEO_MODELS, replaceRetired, videoModelOf, toolCosts, capabilities, validate, imageOutputs, imageDimensions };

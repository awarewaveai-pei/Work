// USD of one provider call, priced only from next-admin lib/ai/cost-model.ts (required like generation-policy.cjs,
// never copied). Invariant: every paid success reports its real provider cost -- from the response's usage where the
// provider returns it, else the model's fixed rate; a model with no price is refused before the call (priceOf throws).
const path = require("node:path");
const rates = require(path.join(require("./appearance.cjs").resolveSource(path.join(__dirname, ".."), process.env), "lib/ai/cost-model.ts"));

const unpriced = (what) => Object.assign(Error("此模型尚無價目，暫停付費功能：" + what), { status: 503 });
const tok = (n) => Math.max(0, Number(n) || 0);
const round = (usd) => Math.round(usd * 1e6) / 1e6;

function textRate(model) {
  const rate = rates.TEXT_RATES[model] || rates.TEXT_RATES[String(model).replace(/-(\d{8}|\d{4}-\d{2}-\d{2})$/, "")];
  if (!rate) throw unpriced(model);
  return rate;
}
// OpenAI Responses usage: input_tokens (incl. cached), output_tokens. No usage = the request's upper bound
// (prompt chars / 2 as tokens + the max_output_tokens cap), never 0.
function textUsd(model, usage, bound = {}) {
  const rate = textRate(model);
  if (!usage || !Number.isFinite(Number(usage.input_tokens))) {
    return round((tok(bound.inputChars) / 2) * rate.inputPerM / 1e6 + tok(bound.maxOutputTokens) * rate.outputPerM / 1e6);
  }
  const cached = Math.min(tok(usage.input_tokens_details?.cached_tokens), tok(usage.input_tokens));
  return round(((tok(usage.input_tokens) - cached) + cached * rate.cacheReadMult) * rate.inputPerM / 1e6 + tok(usage.output_tokens) * rate.outputPerM / 1e6);
}
// A text model on Gemini's Interactions API (backend/video-describe.cjs): its usage names the counts total_input_tokens /
// total_output_tokens / total_thought_tokens (thinking bills as output), which textUsd's input_tokens would miss.
function interactionsTextUsd(model, usage, bound = {}) {
  const counted = usage && Number.isFinite(Number(usage.total_input_tokens));
  return textUsd(model, counted ? { input_tokens: tok(usage.total_input_tokens), output_tokens: tok(usage.total_output_tokens) + tok(usage.total_thought_tokens) } : null, bound);
}
// Token-billed OpenAI image models (OPENAI_TOKEN_PRICED_IMAGE_MODELS; a dated snapshot = its base id); no usage = the
// catalog's per-image estimate for the quality the request sent (openai-low/medium/high; none named = high, the
// highest). A model only priced by name resemblance is refused.
function imageUsd(model, usage, quality = "high") {
  const base = String(model).replace(/-\d{4}-\d{2}-\d{2}$/, "");
  if (!rates.OPENAI_TOKEN_PRICED_IMAGE_MODELS.includes(base)) throw unpriced(model);
  const r = rates.OPENAI_IMAGE_TOKEN_RATES;
  if (!usage || !Number.isFinite(Number(usage.output_tokens))) {
    const row = rates.IMAGE_RATES["openai-" + quality];
    if (!row) throw unpriced(model + " " + quality);
    return row.usd;
  }
  const d = usage.input_tokens_details || {},
    text = d.text_tokens ?? (d.image_tokens === undefined ? usage.input_tokens : tok(usage.input_tokens) - tok(d.image_tokens));
  return round((tok(text) * r.textInPerM + tok(d.image_tokens) * r.imageInPerM + tok(usage.output_tokens) * r.imageOutPerM) / 1e6);
}
// Gemini image (cost-model.ts GEMINI_IMAGE_TOKEN_RATES): the reply's own usage; no usage = the button estimate, the size's
// image tokens at outputPerM + the measured reply's text and thinking tokens at textOutPerM. A size without a token count
// has no price (it is not offered).
function geminiImageUsd(model, size, usage = null) {
  const rate = rates.GEMINI_IMAGE_TOKEN_RATES[model];
  if (!rate || !Object.hasOwn(rate.imageTokens, size)) throw unpriced(model + " " + size);
  if (usage && Number.isFinite(Number(usage.total_output_tokens))) return round(rates.geminiMediaUsd(rate, usage));
  return round((rate.imageTokens[size] * rate.outputPerM + rate.replyTokens * rate.textOutPerM) / 1e6);
}
// 生成填色 rows of next-admin's catalog (public/editor-shared/image-models.js modelsFor("fill"); backend/image-edit.cjs).
// A Gemini row = geminiImageUsd at that size (button: estimate; run: its usage). Otherwise, without a run (the button) the
// row's catalog usd; after a run an OpenAI row = its response usage, a per-megapixel row = imageRunUsd on the real input and
// output sizes, every other row = its per-image usd (Replicate's flat price).
const catalog = require(path.join(require("./appearance.cjs").resolveSource(path.join(__dirname, ".."), process.env), "public/editor-shared/image-models.js"));
function fillUsd(value, { size = "1K", geminiModel, openaiModel, usage, inputMp, outputMp } = {}) {
  const row = catalog.modelsFor("fill").find((m) => m.value === value);
  if (!row) throw unpriced(value);
  if (geminiModel) return geminiImageUsd(geminiModel, size, usage);
  if (openaiModel) return imageUsd(openaiModel, usage);
  if (inputMp !== undefined) return round(catalog.imageRunUsd(row, { inputMp, outputMp }));
  return row.usd;
}
// next-admin video-motion ids (seedance-2-0-mini...): per output second; a removed one (RETIRED_VIDEO_MOTION_RATES) only
// for a job sent before the removal that finishes now (priceOf refuses it for a new run). Gemini video
// (GEMINI_VIDEO_RATES): the finished interaction's usage (cost-model.ts geminiMediaUsd); no usage = seconds x the 720p
// video tokens per second.
// 筆電（免費）rows (laptop-video.cjs MODELS) run on the operator's own laptop: no vendor bill, so 0 (the ledger records 0).
// resolution (card I1 草稿): 720p = the row's own rate; the row's lowRes resolution = lowRes; any other is unpriced (refused).
function videoUsd(model, seconds, usage = null, resolution = "720p") {
  if (Object.hasOwn(require("./laptop-video.cjs").MODELS, model)) return 0;
  const at = (row, perSec) => (resolution === "720p" ? row[perSec] : row.lowRes?.resolution === resolution ? row.lowRes[perSec] : null);
  if (Object.hasOwn(rates.VIDEO_MOTION_RATES, model)) {
    const perSec = at(rates.VIDEO_MOTION_RATES[model], "usdPerSec");
    if (perSec == null) throw unpriced(model + " " + resolution);
    return round(perSec * tok(seconds));
  }
  if (Object.hasOwn(rates.RETIRED_VIDEO_MOTION_RATES, model)) return round(rates.RETIRED_VIDEO_MOTION_RATES[model].usdPerSec * tok(seconds));
  const rate = rates.GEMINI_VIDEO_RATES[model];
  if (!rate) throw unpriced(model);
  const tokensPerSec = at(rate, "videoTokensPerSec");
  if (tokensPerSec == null) throw unpriced(model + " " + resolution);
  if (usage && Number.isFinite(Number(usage.total_output_tokens))) return round(rates.geminiMediaUsd(rate, usage));
  return round(tok(seconds) * tokensPerSec * rate.outputPerM / 1e6);
}
// Gemini speech (cost-model.ts GEMINI_TTS_RATES): the reply's own token counts; no usage = the same published rules as
// below (text <= 1 token per character, audio tokens per second). Price row = the day the call was made.
function geminiSpeechUsd(rate, chars, audioSec, usage, at) {
  const day = new Date(at ?? Date.now()).toISOString().slice(0, 10),
    price = rate.prices.filter((p) => p.from <= day).at(-1) || rate.prices[0];
  const counted = usage && Number.isFinite(Number(usage.total_output_tokens)),
    seconds = Number(audioSec) > 0 ? Number(audioSec) : tok(chars) * 0.5,
    textIn = counted ? tok(usage.total_input_tokens) : tok(chars),
    audioOut = counted ? tok(usage.total_output_tokens) : seconds * rate.audioTokensPerSec;
  return round((textIn * price.textInPerM + audioOut * price.audioOutPerM) / 1e6);
}
// ElevenLabs (cost-model.ts ELEVENLABS_RATES): US$0 while the account is on the free plan (the call spends its monthly
// credits; backend/elevenlabs.cjs reads the plan), else the list price of `amount` (characters, or seconds of audio).
function elevenUsd(model, amount) {
  if (!Object.hasOwn(rates.ELEVENLABS_RATES || {}, model)) throw unpriced(model);
  return require("./elevenlabs.cjs").freePlan() ? 0 : rates.elevenlabsListUsd(model, amount);
}
const isEleven = (model) => Object.hasOwn(rates.ELEVENLABS_RATES || {}, model);
// The list price whatever the plan: 音軌分離／去配樂 rows run only on a paid plan (backend/audio-tools.cjs refuses the free
// plan, whose terms forbid commercial use), so their price and their charge are always the list price.
function elevenListUsd(model, amount) {
  if (!isEleven(model)) throw unpriced(model);
  return rates.elevenlabsListUsd(model, amount);
}
// Per-character models: chars only. Token-billed gpt-4o-mini-tts (cost-model.ts OPENAI_TTS_RATES): the published rules,
// text <= 1 token per character + audio out per second of the returned audio. No measured duration (ffprobe failed) =
// 0.5 s per character, above any normal reading pace.
function speechUsd(model, chars, audioSec, usage = null, at = undefined) {
  if ((rates.FREE_TTS_MODELS || []).includes(model)) return 0;
  if (isEleven(model)) return elevenUsd(model, chars);
  if (Object.hasOwn(rates.GEMINI_TTS_RATES, model)) return geminiSpeechUsd(rates.GEMINI_TTS_RATES[model], chars, audioSec, usage, at);
  const rate = rates.OPENAI_TTS_RATES[model];
  if (!rate) throw unpriced(model);
  if ("usdPerMChars" in rate) return round(rate.usdPerMChars * tok(chars) / 1e6);
  const seconds = Number(audioSec) > 0 ? Number(audioSec) : tok(chars) * 0.5;
  return round((tok(chars) * rate.textInPerM + seconds * rate.audioOutPerM * rate.audioTokensPerSec) / 1e6);
}
// Per audio minute (TRANSCRIBE_RATES: whisper-1, our host worker = 0), or token-billed Gemini (GEMINI_TRANSCRIBE_RATES):
// the replies' usage when given (summed over chunks), else the published estimate (audio tokens per second in, text
// tokens per minute out).
function transcribeUsd(model, seconds, usage = null) {
  if (isEleven(model)) return elevenUsd(model, seconds);
  const g = rates.GEMINI_TRANSCRIBE_RATES[model];
  if (g) {
    const counted = usage && Number.isFinite(Number(usage.total_output_tokens)),
      audioIn = counted ? tok(usage.total_input_tokens) : tok(seconds) * g.audioTokensPerSec,
      textOut = counted ? tok(usage.total_output_tokens) : (tok(seconds) / 60) * g.textTokensPerMin;
    return round((audioIn * g.audioInPerM + textOut * g.textOutPerM) / 1e6);
  }
  const rate = rates.TRANSCRIBE_RATES[model];
  if (!rate) throw unpriced(model);
  return round(rate.usdPerMin * tok(seconds) / 60);
}
// AI 畫質增強 (topazlabs/video-upscale): the one function, next-admin cost-model.ts videoEnhanceUsd -- the run's reported
// units when given (the charge), else the estimate for that many output seconds (the price before the click).
function enhanceUsd(resolution, seconds, units) {
  if (!Object.hasOwn(rates.VIDEO_ENHANCE_RATES.resolutions, resolution)) throw unpriced("video-upscale " + resolution);
  return rates.videoEnhanceUsd(resolution, seconds, units);
}
// 音樂生成 (backend/music.cjs): next-admin cost-model.ts musicUsd -- a song's flat price, or per minute x seconds.
function musicUsd(model, seconds) {
  if (!Object.hasOwn(rates.MUSIC_RATES, model)) throw unpriced(model);
  return rates.musicUsd(model, seconds);
}
// 去配樂 way A (backend/mirelo.cjs): next-admin cost-model.ts mireloUsd -- the job's reported credits, else its seconds.
function mireloUsd(model, seconds, credits) {
  if (!Object.hasOwn(rates.MIRELO_RATES || {}, model)) throw unpriced(model);
  return rates.mireloUsd(model, seconds, credits);
}
const toolUsd = (key) => {
  if (!rates.TOOL_RATES[key]) throw unpriced(key);
  return rates.TOOL_RATES[key].usd;
};

// Before a paid job starts: its model must have a price (same tables the charge reads).
function priceOf(kind, model) {
  if (kind === "text") textRate(model);
  else if (kind === "image") imageUsd(model);
  else if (kind === "fill") fillUsd(model); // the region tool's catalog row
  else if (kind === "video") {
    if (Object.hasOwn(rates.RETIRED_VIDEO_MOTION_RATES, model)) throw unpriced(model); // removed: never a new run
    videoUsd(model, 0);
  }
  else if (kind === "audio") speechUsd(model, 0);
  else if (kind === "transcribe") transcribeUsd(model, 0);
  else if (kind === "remove-bg") toolUsd("bg-remove");
  else if (kind === "enhance") enhanceUsd(model, 0); // model = the job's enhanceResolution
  else if (kind === "music") musicUsd(model, 0);
  else if (kind === "3d") toolUsd(model); // card S4b: model = the TOOL_RATES key of the image -> 3D way
  else if (kind === "audio-tools") require("./audio-tools.cjs").usdOf(model, 60); // model = "<tool>:<row id>"; throws when a rate it reads is missing
  else throw unpriced(kind);
}

const at = (f) => { try { return f(); } catch { return null; } };
// One speech / transcription model's button price (capabilities speech.models[].price, transcribe.engines[].price).
// Token-billed speech = per minute of audio out (text in, ~US$0.0006 per 1000 characters, left out), marked 約.
const speechPrice = (audio) => at(() => ("usdPerMChars" in (rates.OPENAI_TTS_RATES[audio] || {}) || isEleven(audio) ? { usd: speechUsd(audio, 1000), unit: "千字" }
  : { usd: speechUsd(audio, 0, 60), unit: "分鐘", estimate: true }));
// One music model's button price (capabilities music.models[].price): per song, or per minute.
const musicPrice = (model) => at(() => (rates.MUSIC_RATES[model]?.usdPerSong !== undefined ? { usd: musicUsd(model), unit: "首" } : { usd: musicUsd(model, 60), unit: "分鐘" }));
const transcribePrice = (model) => at(() => ({ usd: transcribeUsd(model, 60), unit: "分鐘", ...(rates.GEMINI_TRANSCRIBE_RATES[model] ? { estimate: true } : {}) }));
// An image's price before it is drawn, measured from what OpenAI charged (the run's own usage, imageUsd above): live jobs
// 2026-11-29..12-03 at medium 1536x1024 (generation-policy.cjs IMAGE_QUALITY) cost US$0.0195-0.0225 with 1 reference
// picture and US$0.04465 with 3 -- about 1550 image-input tokens (US$0.0124) per reference sent, the rest the prompt and
// the picture drawn. The catalog row (openai-medium US$0.07) was 3.5x what one image really cost (DISPATCH 批 8 F4).
// Kept as token counts and priced by imageUsd (the charge's own function and rates): base = 250 tokens at the
// image-output rate (US$0.0075; the text/output split of the base is not measured, only its total), each reference
// 1550 image-input tokens. Only for the model + quality measured; another one falls back to its catalog row.
const IMAGE_RUN_ESTIMATE = Object.freeze({ "gpt-image-2.5-flare": { medium: { outputTokens: 250, imageTokensPerRef: 1550 } } });
const estimateUsage = (m, refs) => ({ input_tokens: m.imageTokensPerRef * refs, output_tokens: m.outputTokens,
  input_tokens_details: { text_tokens: 0, image_tokens: m.imageTokensPerRef * refs } });
const imageEstimate = (model, quality) => IMAGE_RUN_ESTIMATE[String(model).replace(/-\d{4}-\d{2}-\d{2}$/, "")]?.[quality] || null;
// Unit prices the buttons show before a click (capabilities.prices -> shared/paid-price.js), from the same functions the
// charge uses. Text: one call at the 3000-token output cap plus a nominal 20000-char input. An unpriced model = null.
// Image: the measured estimate (IMAGE_RUN_ESTIMATE) with no reference picture + perRefUsd for each one sent
// (paid-price.js imageUsd); an unmeasured model or quality = the catalog row of that quality.
function displayPrices({ text, image, imageQuality, audio, transcribe, music }) {
  return {
    "video.script": at(() => ({ usd: textUsd(text, null, { inputChars: 20000, maxOutputTokens: 3000 }), unit: "次", estimate: true })),
    "video.image": at(() => {
      const m = imageEstimate(image, imageQuality);
      if (!m) return { usd: imageUsd(image, null, imageQuality), unit: "張", estimate: true };
      const usd = imageUsd(image, estimateUsage(m, 0), imageQuality);
      return { usd, perRefUsd: round(imageUsd(image, estimateUsage(m, 1), imageQuality) - usd), unit: "張", estimate: true };
    }),
    "video.tts": speechPrice(audio),
    "video.transcribe": transcribePrice(transcribe),
    "video.music": musicPrice(music),
    // The least one run costs; a run's own estimate comes from POST /generations/quote (its source length).
    "video.enhance": at(() => ({ usd: enhanceUsd("720P", 0), unit: "次起", estimate: true })),
    // 音軌分離／去配樂 paid rows: the cheapest row's minute; a row's own price is its button (capabilities audioTools).
    "video.audio-tools": at(() => require("./audio-tools.cjs").displayPrice()),
  };
}

// Replicate models billed per GPU second (TOOL_RATES usdPerSec): the one function, next-admin cost-model.ts replicateRunUsd.
const runUsd = (key, predictTimeSec) => rates.replicateRunUsd(key, predictTimeSec);

module.exports = { IMAGE_RUN_ESTIMATE, imageEstimate, estimateUsage, elevenUsd, elevenListUsd, interactionsTextUsd, mireloUsd, textUsd,imageUsd, geminiImageUsd, fillUsd, videoUsd, speechUsd, transcribeUsd, enhanceUsd, musicUsd, toolUsd, runUsd, priceOf, displayPrices, speechPrice, transcribePrice, musicPrice };

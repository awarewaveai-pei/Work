// Plan U5 快速輸出: one ratio of an episode rendered by the main system's own render service (the old draft render:
// voice per shot, burned captions, optional title card), run as the job operation "quick-render" through /generations,
// a vendor like remotion.cjs. Vendor = next-admin /api/internal/video/workbench/quick-render: submit, poll, then the
// finished mp4 is downloaded into the media store. The main system registered that video itself, so the local file is
// mapped to its row (main.adopt) and settle() finds it registered: one video, one main-system row.
// What the engine does with a shot (video-service pipeline.py): its length = the longer of its narration's voice and its
// video clip (shotLength "longer", operator 2026-12-03: a 6 s clip under 3 s of voice was cut to 3 s; a still = the voice;
// the shot's seconds field is not used); the picture is scaled and cropped to fill the ratio (no letterbox); a video clip plays
// under the voice, its own sound kept ~18 dB under it when settings.nativeSound = "keep" (card W19; missing = off = the
// voice only). settings.music = a built-in library track laid under the shots. At most 30 shots (RENDER_MAX_SCENES).
const crypto = require("node:crypto");
const { fail, refusal, tryCall, poll, download } = require("./main-route-vendor.cjs");

const ROUTE = "/api/internal/video/workbench/quick-render",
  POLL_MS = 4000,
  // The render service runs one render at a time (video-service server.py _render_lock), so a job may wait behind others:
  // poll as long as its ticket lives (next-admin job-store.ts TTL 1 h); past that the main system no longer knows it.
  POLL_LIMIT_MS = 55 * 60 * 1000,
  MAX_SHOTS = 30,
  MAX_ASSET_BYTES = 200 * 1024 * 1024, // video-service RENDER_MAX_ASSET_MB: a bigger picture or clip fails there
  MAX_DOWNLOAD = 500 * 1024 * 1024; // = the main system's asset intake default
const RATIOS = { "16:9": "16x9", "9:16": "9x16", "4:5": "4x5" };
const VOICE = /^[A-Za-z0-9:._-]{0,64}$/, REF = /^[A-Za-z0-9._:-]{1,200}$/, UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// The stop point (plan §12): a quick render a person sends ends at the cut ("video") or at drafts. Nothing else maps:
// full_auto (outward publishing) is the topic queue's alone, so no setting here can reach it (§13 C3).
const AUTONOMY = Object.freeze({ video: "guided", drafts: "auto_after_render" });
const { bookendTransition } = require("./transitions.cjs");
// Card W19: the music bed is a track of the built-in library only (free, CC0; never an arbitrary url).
const LIBRARY = require("../assets/audio-library.json");
const NATIVE_SOUND = ["keep", "off"];

// What keeps an episode's shots from rendering, one line each ([] = it can be sent): the dialog lists them before
// sending (quote) and request() refuses the job on the first. scenes = [{ narration, url }]; sizeOf(url) = bytes | null.
// toBeMade = 一鍵成片 makes the missing pictures first, so a shot without one is not a problem yet.
function problems(scenes, main, sizeOf, toBeMade = false) {
  const shots = Array.isArray(scenes) ? scenes : [];
  if (!shots.length) return ["這一集還沒有鏡頭"];
  const out = shots.length > MAX_SHOTS ? ["快速輸出最多 " + MAX_SHOTS + " 個鏡頭，這一集有 " + shots.length + " 個"] : [];
  shots.forEach((shot, i) => {
    const n = "第 " + (i + 1) + " 個鏡頭", narration = String(shot?.narration ?? "").trim(), url = String(shot?.url || "");
    if (!url) { if (!toBeMade) out.push(n + "沒有畫面"); }
    else if (!main.assetOf(url)) out.push(n + "的畫面還沒登記到主系統，請稍後再試");
    else if (sizeOf(url) > MAX_ASSET_BYTES) out.push(n + "的素材超過 200 MB");
    if (!narration) out.push(n + "沒有旁白（快速輸出的鏡頭至少要跟旁白一樣長）");
    else if (narration.length > 2000) out.push(n + "的旁白超過 2000 字");
    // Card E3: the line's character voice (StoryCast.spokenLine) goes to the route as an asset id, like the picture.
    if (shot?.voiceUrl != null && !main.assetOf(String(shot.voiceUrl))) out.push(n + "的角色配音還沒登記到主系統，請稍後再試");
  });
  return out;
}

// settings { ratio, title, scenes: [{ narration, url, voiceUrl? }], tts?: { provider, voice }, bookends?: { intro?, outro?,
// transition, transitionSeconds, cuts?: [{ transition, transitionSeconds }] one per cut between scenes (card D2) }, until?: "video" | "drafts", embedSiteId?, music?: null | { libraryId },
// nativeSound?: "keep" | "off", beatSync?: true (card D3, with music only), colorMatch?: { reference: a scene index } (card B4),
// speechCuts?: [seconds per cut between scenes, < 0 = J, > 0 = L] (card D4) }
// (EpisodeSpine.quickRenderJobs) + input.link
// (the episode it belongs to) -> the route's body. A shot's url and a template bookend's url must be files this workbench
// registered (main.assetOf): the route takes asset ids only. Checked before the job is accepted; main = null refuses.
function bookendPart(v, main, name) {
  if (v == null) return undefined;
  if (v.kind === "template") {
    const assetId = main.assetOf(String(v.url || ""));
    if (!assetId) throw fail(name + "影片還沒登記到主系統，請稍後再試", 400);
    return { kind: "template", assetId };
  }
  const title = String(v.title ?? "").trim(), seconds = Number(v.seconds);
  if (v.kind !== "title" || !title || title.length > 80 || !(seconds > 0 && seconds <= 15)) throw fail(name + "標題卡要有 1 到 80 字、0 到 15 秒", 400);
  return { kind: "title", title, seconds };
}
// Card W19: { libraryId } -> { libraryUrl: "/library/<file>" } of a music track of assets/audio-library.json whose file
// is on this host (sizeOf); run() swaps it for the main-system asset id the route takes (musicAsset).
function musicPart(v, sizeOf) {
  if (v == null) return undefined;
  const item = LIBRARY.items.find((x) => x.id === String(v?.libraryId ?? "") && x.usage === "music");
  if (!item) throw fail("配樂只能選內建音樂庫的曲目", 400);
  const libraryUrl = "/library/" + item.file;
  if (sizeOf(libraryUrl) == null) throw fail("這首配樂還沒放進伺服器的音樂庫", 400);
  return { libraryUrl };
}
// The library file registered for this org once (url -> asset id in main's index, like a shot), then reused. Rights:
// the library is CC0 (audio-library.json license), recorded as a confirmed upload.
async function musicAsset(libraryUrl, main, fileOf) {
  const known = main.assetOf(libraryUrl);
  if (known) return known;
  const file = fileOf(libraryUrl);
  if (!file) throw fail("這首配樂還沒放進伺服器的音樂庫", 400);
  const r = await main.ingest({ url: libraryUrl, file, origin: { kind: "upload", rightsConfirmed: true } });
  if (!r?.assetId) throw fail("配樂登記到主系統失敗", 502);
  return r.assetId;
}
// card R2: any stored name (old ones too) -> what video-service joins with (the FFmpeg name); an unknown one is refused
function join(name, seconds) {
  const transition = bookendTransition(name), transitionSeconds = seconds === undefined ? 0.5 : Number(seconds);
  if (transition !== "none" && !(transitionSeconds >= 0.2 && transitionSeconds <= 2)) throw fail("轉場設定無效", 400);
  return { transition, transitionSeconds };
}
function request(input, main, sizeOf) {
  if (!main) throw fail("快速輸出需要連上主系統", 503);
  const s = input?.settings || {};
  const sourceRef = String(input?.link?.projectId || "");
  if (!REF.test(sourceRef)) throw fail("快速輸出要從一集送出", 400);
  const ratio = RATIOS[s.ratio];
  if (!ratio) throw fail("快速輸出只支援 16:9、9:16、4:5", 400);
  const title = String(s.title ?? "").trim();
  if (!title || title.length > 180) throw fail("片名要有 1 到 180 字", 400);
  const bad = problems(s.scenes, main, sizeOf);
  if (bad.length) throw fail(bad[0] + (bad.length > 1 ? "（另有 " + (bad.length - 1) + " 個問題）" : ""), 400);
  // Card E3: voiceAssetId = the line already spoken (and charged) in its character's voice; the route checks it is this
  // org's audio and the render service plays it instead of the narrator. A scene without one is sent exactly as before.
  const scenes = s.scenes.map((shot) => ({ narration: String(shot.narration).trim(), assetId: main.assetOf(String(shot.url)),
    ...(shot.voiceUrl != null ? { voiceAssetId: main.assetOf(String(shot.voiceUrl)) } : {}) }));
  const tts = { provider: s.tts?.provider ?? "edge", voice: s.tts?.voice ?? "" };
  if (!["edge", "openai"].includes(tts.provider) || typeof tts.voice !== "string" || !VOICE.test(tts.voice)) throw fail("聲線無效", 400);
  const until = s.until ?? "video";
  if (!Object.hasOwn(AUTONOMY, until)) throw fail("做到哪裡停只能是成片或草稿", 400);
  let ends = {};
  if (s.bookends != null) {
    const b = s.bookends, { transition, transitionSeconds } = join(b.transition, b.transitionSeconds);
    if (b.cuts != null && (!Array.isArray(b.cuts) || b.cuts.length !== scenes.length - 1)) throw fail("每兩個鏡頭之間要有一個接法", 400);
    const cuts = b.cuts?.map((c) => join(c?.transition, c?.transitionSeconds));
    const intro = bookendPart(b.intro, main, "片頭"), outro = bookendPart(b.outro, main, "片尾");
    // The transition joins the shots too, so it is sent with or without 片頭／片尾 (operator 2026-11-30); D2: unless
    // each cut has its own.
    if (intro || outro || transition !== "none" || cuts) ends = { ...(intro ? { intro } : {}), ...(outro ? { outro } : {}), transition, transitionSeconds, ...(cuts ? { cuts } : {}) };
  }
  if (s.embedSiteId != null && (until !== "drafts" || !UUID.test(String(s.embedSiteId)))) throw fail("網站草稿文章只在「做到草稿」時能選", 400);
  const music = musicPart(s.music, sizeOf), nativeSound = s.nativeSound ?? "off";
  if (!NATIVE_SOUND.includes(nativeSound)) throw fail("鏡頭原生音只能保留或關閉", 400);
  if (s.beatSync !== undefined && typeof s.beatSync !== "boolean") throw fail("對齊節拍只能開或關", 400);
  if (s.beatSync && !music) throw fail("剪輯點對齊節拍要先選配樂", 400);
  const colorRef = s.colorMatch?.reference;
  if (s.speechCuts != null && !(Array.isArray(s.speechCuts) && s.speechCuts.length === scenes.length - 1 && s.speechCuts.every((x) => Number.isFinite(x) && Math.abs(x) <= 1)))
    throw fail("旁白接點要每兩個鏡頭之間一個（最多提早或延後 1 秒）", 400);
  if (s.colorMatch != null && !(Number.isInteger(colorRef) && colorRef >= 0 && colorRef < scenes.length)) throw fail("全片色調要對齊本集的一個鏡頭", 400);
  const autoBudget = s.autoBudget;
  if (until === "drafts" && (!autoBudget || typeof autoBudget.runId !== "string" || !Number.isFinite(autoBudget.budgetTwd) || !Number.isFinite(autoBudget.spentTwd))) throw fail("一鍵到草稿缺少執行預算", 400);
  return { sourceRef, title, ratio, scenes, tts, ...ends, autonomy: AUTONOMY[until], ...(autoBudget ? { autoBudget } : {}), ...(s.embedSiteId != null ? { embedSiteId: String(s.embedSiteId) } : {}),
    ...(music ? { music } : {}), ...(s.nativeSound !== undefined ? { nativeSound } : {}), ...(s.beatSync ? { beatSync: true } : {}),
    ...(s.colorMatch != null ? { colorMatch: { reference: colorRef } } : {}),
    ...(s.speechCuts != null ? { speechCuts: s.speechCuts } : {}), shotLength: "longer" };
}

// The dialog's numbers: { problems, voiced (lines in a character voice, E3), voices, lines, perRatioUsd, perRatioTwd, fill, totalUsd, totalTwd, sites }, priced by
// the main system (computeVideoCost, /quick-render/quote; plan §13 C4: the whole run, never summed here); this file only
// counts the narration it would speak and the pictures missing. settings { scenes, ratios, tts?, fill?: "ai" |
// "stock-video" | "stock-photo" } -- with fill, a shot without a picture is to be made, not a problem. imageModel = the
// model 一鍵成片 draws missing pictures with (generation-policy.cjs models().image).
async function quote(settings, main, sizeOf, imageModel) {
  if (!main) throw fail("快速輸出需要連上主系統", 503);
  const s = settings || {}, scenes = Array.isArray(s.scenes) ? s.scenes : [];
  const ratios = [...new Set(Array.isArray(s.ratios) ? s.ratios : [])].map((r) => RATIOS[r]);
  if (!ratios.length || ratios.some((r) => !r)) throw fail("請選 16:9、9:16、4:5 其中至少一個比例", 400);
  // Card E3: a line with its character voice was charged when that voice was made (its own audio job), so only the
  // narrator's lines are priced here -- the same lines the render speaks.
  const narrated = scenes.filter((shot) => shot?.voiceUrl == null),
    chars = narrated.reduce((n, shot) => n + Math.min(2000, String(shot?.narration ?? "").trim().length), 0);
  const r = await main.call(ROUTE + "/quote", {
    method: "POST",
    body: {
      organizationId: main.organizationId(), scenes: Math.min(MAX_SHOTS, Math.max(1, scenes.length)), ttsChars: Math.min(MAX_SHOTS * 2000, chars), ratios, ...(s.tts ? { tts: s.tts } : {}),
      until: s.until || "video", scriptText: scenes.map((x) => String(x?.narration || "")).join("\n"),
      ...(s.scriptPlan ? { scriptPlan: s.scriptPlan } : {}),
      ...(s.fill ? { fill: { mode: s.fill, pictures: Math.min(MAX_SHOTS, scenes.filter((x) => !x?.url).length), imageModel,
        shots: scenes.flatMap((x, i) => x?.url ? [] : [{ id: String(s.shotModels?.[i]?.id || i), imageModel: s.shotModels?.[i]?.imageModel || imageModel }]) } } : {}),
    },
  });
  if (!r.ok || r.value.ok !== true) throw refusal("主系統無法估價", r);
  const { voices, lines, perRatioUsd, perRatioTwd, fill, draftsUsd, scriptUpperTwd, typicalTwd, maxTwd, typicalCredits, maxCredits, runQuote, totalUsd, totalTwd, sites } = r.value;
  // 一鍵到草稿 (scriptPlan): typicalTwd / maxTwd are the only numbers shown (a customer reads typicalCredits / maxCredits,
  // each charge rounded up on its own); runQuote = the main system's signed maxTwd, which its script route checks the cap
  // against before the run starts (passed through untouched).
  return { problems: problems(scenes, main, sizeOf, !!s.fill), voiced: scenes.length - narrated.length, voices, lines, perRatioUsd, perRatioTwd, fill, draftsUsd, ...(scriptUpperTwd !== undefined ? { scriptUpperTwd, typicalTwd, maxTwd, typicalCredits, maxCredits, runQuote } : {}), totalUsd, totalTwd, sites: sites || [] };
}

// Submits, polls until the main system recorded the video, downloads it into the media store. Answers the job result.
async function run(job, { main, fetchImpl, mediaStore, signal, sizeOf, fileOf, onRemoteJob = () => {}, onRemoteReady = () => {} }) {
  const organizationId = main.organizationId();
  const body = { organizationId, ...request(job.input, main, sizeOf), ...(job.createdBy ? { userId: job.createdBy } : {}) };
  let done = job.quickRenderDone, remoteJobId = done?.jobId;
  if (!done) {
  if (body.music) body.music = { assetId: await musicAsset(body.music.libraryUrl, main, fileOf) };
  const submitted = await main.call(ROUTE, { method: "POST", body, signal, timeoutMs: 60000 });
  if (!submitted.ok || submitted.value.ok !== true || typeof submitted.value.jobId !== "string") throw refusal("主系統拒絕快速輸出", submitted);
  remoteJobId = submitted.value.jobId;
  onRemoteJob(remoteJobId);
  const query = ROUTE + "?organizationId=" + encodeURIComponent(organizationId) + "&jobId=" + encodeURIComponent(remoteJobId);
  await poll({
    signal, everyMs: POLL_MS, limitMs: POLL_LIMIT_MS, timeout: "快速輸出逾時（超過 55 分鐘）",
    step: async () => {
      const r = await tryCall(main, query, { signal, timeoutMs: 120000 });
      if (!r) return false; // transient network error: poll again
      if (!r.ok || r.value.ok !== true || r.value.status === "error") throw refusal("快速輸出失敗", r);
      if (r.value.status !== "done") return false;
      done = r.value;
      return true;
    },
  });
  done = { ...done, jobId: remoteJobId };
  onRemoteReady(done);
  }
  if (!/^https:\/\//.test(String(done.url || ""))) throw fail("快速輸出完成，但沒有可下載的網址");
  const buffer = await download(done.url, { fetchImpl, signal, max: MAX_DOWNLOAD, what: "快速輸出成片" });
  const sha = crypto.createHash("sha256").update(buffer).digest("hex");
  if (done.checksumSha256 && done.checksumSha256 !== sha) throw fail("下載的成片與主系統登記的不一致，請重試");
  const stored = await mediaStore.ingest({ buffer, ext: "mp4", signal });
  main.adopt(stored.url, { assetId: done.assetId, checksumSha256: sha, objectUrl: done.url, rightsSources: done.rightsSources });
  let mainUrl;
  if (done.mainUrl) {
    // This URL came from the org-scoped internal route's recorded render metadata, never from browser input.
    const mainBuffer = await download(done.mainUrl, { fetchImpl, signal, max: MAX_DOWNLOAD, what: "保留主片" });
    mainUrl = (await mediaStore.ingest({ buffer: mainBuffer, ext: "mp4", signal })).url;
    await main.ingest({ url: mainUrl, file: mediaStore.fileFor(mainUrl), origin: { kind: "render", engine: "quick-render-main" },
      sources: [stored.url], costUsd: 0, jobId: "main:" + job.id, ratio: job.input.settings.ratio });
  }
  return {
    url: stored.url, previewUrl: stored.previewUrl, thumbUrl: stored.thumbUrl,
    width: stored.probe?.displayWidth, height: stored.probe?.displayHeight, duration: stored.probe?.duration, // for the covers (api.cjs addCovers)
    // the main system's caption-less copy (org-scoped internal route, never browser input): the covers' frame source
    ...(/^https:\/\//.test(String(done.cleanUrl || "")) ? { cleanUrl: done.cleanUrl } : {}),
    ...(mainUrl ? { mainUrl } : {}),
    mainCaptionCues: done.mainCaptionCues?.length ? done.mainCaptionCues : done.captionCues || [], title: done.title || "", script: done.script || "",
    origin: { kind: "render", engine: "quick-render", jobId: job.id, remoteJobId, costUsd: 0 },
  };
}

/** The caption-less copy downloaded to a temporary file in `dir` (the caller removes it); used only to cut covers from. */
async function cleanCopy(url, { fetchImpl, signal, dir }) {
  const buffer = await download(url, { fetchImpl, signal, max: MAX_DOWNLOAD, what: "無字幕版" });
  const file = require("node:path").join(dir, "clean-" + crypto.randomUUID() + ".mp4");
  require("node:fs").writeFileSync(file, buffer);
  return file;
}

module.exports = { problems, request, quote, run, cleanCopy, RATIOS, POLL_LIMIT_MS };

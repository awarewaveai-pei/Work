// Card E3 每個角色固定聲線＋情緒: a shot's line spoken by its speaker (a character bound to the shot with a voice) is
// one paid audio job, made once; 快速輸出 then sends that clip (voiceAssetId) and prices only the narrator's lines. An
// episode without a speaker is sent exactly as before. Fake vendor: no speech call is made here.
const assert = require("node:assert/strict");
const C = require("../shared/story-cast.js"), spine = require("../shared/episode-spine.js");
const quick = require("../backend/quick-render.cjs"), speech = require("../backend/speech.cjs"), costs = require("../backend/provider-cost.cjs");

const ELEVEN = "eleven_multilingual_v2", GEMINI = "gemini-3.8-flash-lite-tts";
// The real rows (/capabilities speech.models), every key set: styled comes from speech.cjs itself.
const rows = speech.capability({ ELEVENLABS_API_KEY: "k", GEMINI_API_KEY: "k", OPENAI_API_KEY: "k" }).models;
assert.equal(rows.find((r) => r.id === ELEVEN).styled, false, "ElevenLabs speaks no 語氣 description");
assert.equal(rows.find((r) => r.id === GEMINI).styled, true);

const amei = { id: "c1", name: "阿美", refs: [], voice: { model: GEMINI, voice: "Sulafat", emotion: "溫柔" } },
  bo = { id: "c2", name: "阿伯", refs: [], voice: { model: ELEVEN, voice: "JBFqnCBsd6RMkjVDRZzb", emotion: "" } },
  mute = { id: "c3", name: "路人", refs: [] };
const project = (shots, steps = []) => ({ id: "p1", title: "t", assets: { character: [amei, bo, mute], scene: [], prop: [] }, episodes: [{ id: "e1", shots, steps }] });
const pic = (n) => "/generated/shot-" + n + ".png", VOICE = "/generated/voice-amei.mp3";

// ── 1. An old episode (no speaker): the scenes, the request and the quote are what they were ──
{
  const p = project([{ id: "s1", line: "旁白一", image: pic(1), characterIds: ["c1"] }, { id: "s2", line: "旁白二", image: pic(2) }]), e = p.episodes[0];
  assert.deepEqual(spine.quickScenes(e, p), spine.quickScenes(e), "with or without the project");
  assert.deepEqual(spine.quickScenes(e, p), [{ narration: "旁白一", url: pic(1) }, { narration: "旁白二", url: pic(2) }]);
  const main = { assetOf: (u) => ({ [pic(1)]: "a1", [pic(2)]: "a2" })[u] ?? null };
  const body = quick.request({ settings: spine.quickRenderJobs(p, e, { ratios: ["16:9"] })[0].settings, link: { projectId: "p1" } }, main, () => 1);
  assert.deepEqual(body.scenes, [{ narration: "旁白一", assetId: "a1" }, { narration: "旁白二", assetId: "a2" }], "no voiceAssetId key at all");
}

// ── 2. The speaker must be bound to the shot and have a voice; anyone else is the narrator ──
{
  const p = project([]), e = p.episodes[0];
  assert.equal(C.speakerOf(p, { speaker: "c1", characterIds: [] }), null, "not in the shot");
  assert.equal(C.speakerOf(p, { speaker: "c3", characterIds: ["c3"] }), null, "no voice");
  assert.equal(C.speakerOf(p, { speaker: "c1", characterIds: ["c1"] }), amei);
  assert.equal(C.lineVoiceJob(p, e, { id: "s1", line: "嗨", speaker: "c1", characterIds: [] }, rows), null, "a speaker outside the shot sends nothing");
  assert.equal(C.lineVoiceJob(p, e, { id: "s1", line: " ", speaker: "c1", characterIds: ["c1"] }, rows), null, "no line, no job");
  assert.equal(C.lineVoiceJob(p, e, { id: "s1", line: "嗨", speaker: "c1", characterIds: ["c1"] }, rows.map((r) => ({ ...r, available: false }))), null, "a row without its key sends nothing");
}

// ── 3. The job: the character's model and voice; the emotion only to a row that speaks one ──
{
  const p = project([]), e = p.episodes[0];
  const g = C.lineVoiceJob(p, e, { id: "s1", line: " 你回來了 ", speaker: "c1", characterIds: ["c1"] }, rows);
  assert.deepEqual(g, {
    type: "audio", operation: "voice", prompt: "你回來了", speechModel: GEMINI, voice: "Sulafat", instructions: "溫柔",
    settings: { voiceKey: "c1|" + GEMINI + "|Sulafat|溫柔|你回來了" },
    link: { projectId: "p1", episodeId: "e1", tool: "voice", step: "sound", target: "voice:s1", from: [{ slot: "line:s1", key: "你回來了" }] },
  });
  const x = C.lineVoiceJob({ ...p, assets: { character: [{ ...bo, voice: { ...bo.voice, emotion: "生氣" } }] } }, e, { id: "s2", line: "走吧", speaker: "c2", characterIds: ["c2"] }, rows);
  assert.equal(x.speechModel, ELEVEN);
  assert.ok(!("instructions" in x), "ElevenLabs gets no emotion, and none is claimed sent");
}

// ── 4. A settled voice is this line's while the words and the voice stay the same ──
{
  const shot = { id: "s1", line: "你回來了", image: pic(1), speaker: "c1", characterIds: ["c1"] }, p = project([shot]), e = p.episodes[0];
  const input = C.lineVoiceJob(p, e, shot, rows);
  assert.equal(C.spokenLine(p, e, shot), null);
  assert.equal(spine.settle([p], { id: "j1", type: "audio", status: "succeeded", input, result: { url: VOICE, kind: "audio" } }), true);
  assert.equal(C.spokenLine(p, e, shot), VOICE, "the settled step's url");
  assert.equal(shot.image, pic(1), "a voice never lands on the shot's picture");
  assert.equal(spine.quickScenes(e, p)[0].voiceUrl, VOICE);
  assert.equal(C.spokenLine(p, e, { ...shot, line: "你回來啦" }), null, "other words = not voiced");
  assert.equal(C.spokenLine({ ...p, assets: { character: [{ ...amei, voice: { ...amei.voice, emotion: "冷淡" } }] } }, e, shot), null, "other emotion = not voiced");
  assert.equal(C.spokenLine(p, e, { ...shot, characterIds: [] }), null, "speaker left the shot = narrator");
  // The card shows the voice job beside the picture and video jobs.
  assert.deepEqual(C.shotJobs([{ id: "j", status: "running", createdAt: "1", input: { ...input } }], ["s1"]), { s1: { voice: { busy: true } } });
}

// ── 5. A mixed episode: estimate = what is charged. The narrator's lines are priced by the main system's quote (and
// metered by the render); a voiced line was priced and charged by its own audio job; none is counted twice. ──
(async () => {
  const s1 = { id: "s1", line: "清晨的市場", image: pic(1) },
    s2 = { id: "s2", line: "你回來了", image: pic(2), speaker: "c1", characterIds: ["c1"] },
    s3 = { id: "s3", line: "走吧", image: pic(3), speaker: "c2", characterIds: ["c2"] }, // speaker, not voiced yet
    p = project([s1, s2, s3]), e = p.episodes[0];
  const job = C.lineVoiceJob(p, e, s2, rows);
  spine.settle([p], { id: "j2", type: "audio", status: "succeeded", input: job, result: { url: VOICE, kind: "audio" } });
  const assets = { [pic(1)]: "a1", [pic(2)]: "a2", [pic(3)]: "a3", [VOICE]: "v2" }, sent = [];
  const main = {
    assetOf: (u) => assets[u] ?? null, organizationId: () => "org",
    call: async (_route, { body }) => (sent.push(body), { ok: true, value: { ok: true, voices: [], lines: [], perRatioUsd: 0, perRatioTwd: 0, fill: {}, totalUsd: 0, totalTwd: 0, sites: [] } }),
  };
  const scenes = spine.quickScenes(e, p);
  assert.deepEqual(scenes.map((x) => x.voiceUrl ?? null), [null, VOICE, null], "s3's speaker has no voice yet: the narrator speaks it");
  const q = await quick.quote({ scenes, ratios: ["16:9"] }, main, () => 1);
  assert.equal(q.voiced, 1);
  assert.equal(sent[0].ttsChars, "清晨的市場".length + "走吧".length, "the quote prices the narrator's lines only");
  const body = quick.request({ settings: spine.quickRenderJobs(p, e, { ratios: ["16:9"] })[0].settings, link: { projectId: "p1" } }, main, () => 1);
  assert.deepEqual(body.scenes, [{ narration: "清晨的市場", assetId: "a1" }, { narration: "你回來了", assetId: "a2", voiceAssetId: "v2" }, { narration: "走吧", assetId: "a3" }]);
  // The voiced line's charge (api.cjs: costs.speechUsd(model, prompt.length, ...)) is for exactly that line's characters,
  // and the button's price is the same row's (paid-price.js data-paid-model -> speech.models price).
  assert.equal(job.prompt.length, "你回來了".length);
  assert.equal(rows.find((r) => r.id === job.speechModel).price.usd, costs.speechPrice(GEMINI).usd);
  // A voice that is not registered yet is listed before sending, never sent without its asset.
  delete assets[VOICE];
  assert.ok(quick.problems(scenes, main, () => 1).includes("第 2 個鏡頭的角色配音還沒登記到主系統，請稍後再試"));
  // A character's own voice is never replaced: Edge failing (5xx) fails the line instead of having Gemini speak it, since
  // spokenLine would take that clip as the character's voice (settings.voiceKey names the row asked for, not the one that spoke).
  const edgeEnv = { VW_TTS_SERVICE_URL: "http://video-service:8732", VW_TTS_SERVICE_TOKEN: "t", GEMINI_API_KEY: "k" }, called = [];
  const down = async (url) => { called.push(String(url)); return Response.json({ error: "edge_tts_failed" }, { status: 502 }); };
  const edgeRow = speech.pick("edge-tts", edgeEnv);
  await assert.rejects(speech.synthesize(edgeRow, { text: "你回來了", voice: "zh-TW-HsiaoChenNeural", env: edgeEnv, fetchImpl: down, fixed: true }));
  assert.deepEqual(called, ["http://video-service:8732/tts"], "a fixed voice never falls back to another row");
  console.log("e3-character-voice ok");
})().catch((e) => { console.error(e); process.exit(1); });

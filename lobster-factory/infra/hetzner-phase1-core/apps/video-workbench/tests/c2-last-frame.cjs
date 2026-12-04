// Card C2 尾幀 (agency-os/handoffs/2026-11-29-video-story-consistency/ROADMAP.md C2): the next shot's picture as this
// shot's last frame on the models whose schema takes one (Seedance 2.0 Mini last_frame_image, Gemini Omni image_to_video
// second picture, read 2026-12-04); Kling 4.0 Flash has no such field and says so. No vendor is called: fetch is a stub.
"use strict";
const assert = require("node:assert/strict");
const policy = require("../backend/generation-policy.cjs");
const replicate = require("../backend/replicate-video.cjs"), gemini = require("../backend/gemini-video.cjs");
const C = require("../shared/story-cast.js");

const env = { REPLICATE_API_TOKEN: "t", GEMINI_API_KEY: "g" };
const png = (n) => "data:image/png;base64,AAA" + n;
const rows = policy.videoModels(env), byId = (id) => rows.find((m) => m.id === id);
const MINI = "seedance-2-0-mini", OMNI = "gemini-omni-1.2-flash", KLING = "kling-v4-flash";

// 1. capabilities: which rows take a last frame, with which lengths; none of them requires one.
{
  assert.deepEqual(rows.filter((m) => m.lastFrame).map((m) => m.id).sort(), [OMNI, MINI].sort());
  assert.ok(!("lastFrame" in byId(KLING)), "Kling carries no lastFrame field");
  assert.deepEqual(byId(OMNI).lastFrameDurations, [4, 6, 8, 10]);
  assert.equal(byId(MINI).lastFrameDurations, null);
  assert.ok(rows.every((m) => !m.lastFrameRequired), "no vendor model needs a last frame");
  assert.match(byId(KLING).note, /不收尾幀/);
  console.log("PASS Seedance Mini + Gemini Omni take a last frame; Kling says it does not");
}

// 2. validate: first + last frame passes; Kling refuses in plain words; Gemini 15 s with one refuses; with cast pictures refuses.
{
  const input = (model, seconds = 6, images = [{ url: png(1) }]) => ({ type: "video", prompt: "x", settings: { model, ratio: "16:9", duration: seconds }, references: { images, lastFrame: [{ url: png(2) }] } });
  assert.doesNotThrow(() => policy.validate(input(MINI), "video", env));
  assert.doesNotThrow(() => policy.validate(input(OMNI, 10), "video", env));
  assert.throws(() => policy.validate(input(KLING), "video", env), /Kling 4\.0 Flash 不收尾幀/);
  assert.throws(() => policy.validate(input(OMNI, 15), "video", env), /有尾幀時只能做 4、6、8、10 秒/);
  assert.throws(() => policy.validate(input(MINI, 6, [{ url: png(1) }, { url: png(3) }]), "video", env), /尾幀只能配一張首幀/);
  assert.doesNotThrow(() => policy.validate({ ...input(OMNI, 15), references: { images: [{ url: png(1) }] } }, "video", env), "no last frame: 15 s stays");
  console.log("PASS validate: last frame only with one first frame, in the model's lengths");
}

// 3. the vendor request: Seedance sends image + last_frame_image; Gemini first, last, text with task image_to_video;
//    Kling and a last frame beside references are refused before anything is sent.
(async () => {
  const sent = [];
  const fetchImpl = async (url, init) => { sent.push({ url, body: JSON.parse(init.body) }); return { ok: true, json: async () => ({ id: "p1" }) }; };
  await replicate.create({ model: MINI, prompt: "x", imageUrl: png(1), endImageUrl: png(2), ratio: "16:9", seconds: 5, env, fetchImpl });
  assert.equal(sent[0].body.input.image, png(1));
  assert.equal(sent[0].body.input.last_frame_image, png(2));
  assert.ok(!("reference_images" in sent[0].body.input));
  await gemini.create({ model: OMNI, prompt: "x", imageUrl: png(1), endImageUrl: png(2), ratio: "16:9", seconds: 8, env, fetchImpl });
  assert.deepEqual(sent[1].body.input.map((p) => p.type), ["image", "image", "text"]);
  assert.deepEqual(sent[1].body.input.slice(0, 2).map((p) => p.data), ["AAA1", "AAA2"], "first frame, then last");
  assert.equal(sent[1].body.generation_config.video_config.task, "image_to_video");
  await gemini.create({ model: OMNI, prompt: "x", referenceImageUrls: [png(1), png(2)], ratio: "16:9", seconds: 8, env, fetchImpl });
  assert.equal(sent[2].body.generation_config.video_config.task, "reference_to_video", "references keep their task");
  await assert.rejects(replicate.create({ model: KLING, prompt: "x", imageUrl: png(1), endImageUrl: png(2), ratio: "16:9", seconds: 5, env, fetchImpl }), /不收尾幀/);
  await assert.rejects(replicate.create({ model: MINI, prompt: "x", referenceImageUrls: [png(1), png(3)], endImageUrl: png(2), ratio: "16:9", seconds: 5, env, fetchImpl }), /尾幀只能配一張首幀/);
  await assert.rejects(gemini.create({ model: OMNI, prompt: "x", referenceImageUrls: [png(1), png(3)], endImageUrl: png(2), ratio: "16:9", seconds: 8, env, fetchImpl }), /尾幀只能配一張首幀/);
  assert.equal(sent.length, 3, "refused runs sent nothing");
  console.log("PASS vendor requests carry the last frame; refusals send nothing");

  // 4. the shot card: seconds fit the last frame (the button price = what is charged), the job carries it, auto still picks.
  const p = { ratio: "16:9", assets: {} }, shot = { id: "s1", text: "走向窗", image: "/a.png", seconds: 15, endFrame: { url: "/b.png", shotId: "s2" } };
  const frame = C.frameMotion(shot, rows);
  // Gemini is not a first-frame model (generation-policy FIRST_FRAME_MODELS), so the card's 「從這張畫面開始」 has no Gemini;
  // its last frame runs from the generator page's 首尾幀. The length rule is still the one motionSeconds reads.
  assert.ok(!frame.some((r) => r.model.id === OMNI));
  assert.equal(C.motionSeconds(byId(OMNI), 15, 1, true), 10, "Gemini with a last frame: at most 10 s");
  assert.equal(C.motionSeconds(byId(OMNI), 15, 1, false), 15);
  assert.equal(frame.find((r) => r.model.id === MINI).seconds, 15);
  const job = (id) => C.motionJob(p, { id: "e", shots: [shot] }, shot, "", { ...frame.find((r) => r.model.id === id), route: "frame" });
  assert.deepEqual(job(MINI).references.lastFrame, [{ url: "/b.png" }]);
  assert.ok(!("lastFrame" in job(KLING).references), "Kling gets no last frame");
  assert.doesNotThrow(() => policy.validate(job(MINI), "video", env), "the job the card sends passes the server");
  assert.equal(C.recommendedMotion("drawn", rows, "frame").id, MINI, "taking a last frame never removes a model from the automatic pick");
  console.log("PASS shot card: lengths fit the last frame, job carries it, automatic pick unchanged");
})().catch((e) => { console.error(e); process.exit(1); });

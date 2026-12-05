// Card W2: 讓這鏡動起來 -- seconds from the shot's 時長, the 「用角色圖直接生」 row (when it shows, how many pictures it
// sends), the shot card's job state, and old shots keeping the pre-W2 first-frame row (shared/story-cast.js).
"use strict";
const assert = require("node:assert/strict");
const C = require("../shared/story-cast.js");
const models = require("../backend/generation-policy.cjs").videoModels({});
const byId = (id) => models.find((m) => m.id === id);
const kling = byId("kling-v4-flash"), gemini = byId("gemini-omni-1.2-flash"), seedance = byId("seedance-2-0-mini");
assert.ok(kling && gemini && seedance, "the three models are in videoModels");
assert.deepEqual(models.map((m) => m.id).sort(), ["gemini-omni-1.2-flash", "kling-v4-flash", "seedance-2-0-mini"], "only the three models (W12)");

// seconds: 5 s shot -> Gemini [4,6,8,10,15] 6, Kling 5; a model limiting lengths with several pictures (multiImageDurations;
// none of the three does today) -> that list; no 時長 -> the model's default
assert.equal(C.motionSeconds(gemini, 5), 6);
assert.equal(C.motionSeconds(kling, 5), 5);
const limited = { ...seedance, multiImageDurations: [8] };
assert.equal(C.motionSeconds(limited, 4, 3), 8);
assert.equal(C.motionSeconds(limited, 4, 1), 4);
for (const m of models) for (const none of [undefined, "", null, 0]) assert.equal(C.motionSeconds(m, none), m.defaultDurationSec || m.durations[0], m.id);
assert.equal(C.motionSeconds(kling, 30), 20, "longer than allowed -> the longest");

// 「用角色圖直接生」: only maxImages > 1 models; pictures never over the model's limit; a first-frame model needs 2
{
  const many = Array.from({ length: 9 }, (_, i) => "/c" + i);
  const p = { assets: { character: [{ id: "a", refs: many }], scene: [{ id: "s", refs: ["/s"] }], prop: [] } };
  const { rows, reason } = C.castMotion(p, { characterIds: ["a"], sceneId: "s", seconds: 4 }, models);
  assert.equal(reason, "");
  assert.deepEqual(rows.map((r) => r.model.id).sort(), ["gemini-omni-1.2-flash", "kling-v4-flash", "seedance-2-0-mini"]);
  for (const r of rows) assert.ok(r.refs.length <= r.model.maxImages && r.refs.length >= 1, r.model.id + " " + r.refs.length);
  assert.equal(rows.find((r) => r.model.id === "gemini-omni-1.2-flash").seconds, 4);
  // W10: Seedance (4-15 s) and Kling (3-20 / 3-15 s) take the shot's own 4 s and up to their picture limit (here 9 + 1 = 10).
  assert.deepEqual(rows.filter((r) => /seedance|kling/.test(r.model.id)).map((r) => [r.model.id, r.seconds, r.refs.length]).sort(), [["kling-v4-flash", 4, 10], ["seedance-2-0-mini", 4, 9]]);
  // one picture: Gemini takes it as a reference, Seedance / Kling would read it as a first frame -> not offered
  const one = C.castMotion({ assets: { character: [{ id: "a", refs: ["/a"] }] } }, { characterIds: ["a"] }, models);
  assert.deepEqual(one.rows.map((r) => r.model.id), ["gemini-omni-1.2-flash"]);
  // bound but no picture, or nothing bound -> no row, a reason
  for (const shot of [{ characterIds: ["b"] }, {}]) {
    const none = C.castMotion({ assets: { character: [{ id: "b", refs: [] }], scene: [{ id: "s", refs: ["/s"] }] } }, shot, models);
    assert.equal(none.rows.length, 0);
    assert.ok(none.reason);
  }
}

// old shot (no 時長, no characterIds): the first-frame row is the pre-W2 one (U4.5 motionModels + default seconds), no
// 「用角色圖直接生」 row
{
  const old = { id: "s", text: "x", image: "/generated/a.png" };
  const p = { assets: { character: [{ id: "a", name: "老王", refs: ["/a"] }], scene: [], prop: [] } };
  const before = models.filter((m) => m.firstFrame).map((m) => [m.id, m.defaultDurationSec || m.durations[0]]);
  assert.deepEqual(C.frameMotion(old, models).map((r) => [r.model.id, r.seconds]), before);
  assert.deepEqual(C.castMotion(p, old, models).rows, []);
  assert.deepEqual(C.frameMotion({ id: "n" }, models), [], "no picture -> no first-frame row");
}

// the card's job state: newest job per shot and kind; running -> busy, failed -> its reason, done -> nothing
{
  const job = (id, type, status, at, extra = {}) => ({ id, type, status, createdAt: at, input: { link: { target: "shot:" + id.split("-")[0] } }, ...extra });
  const s = C.shotJobs(
    [
      job("a-1", "image", "failed", "2026-11-29T01", { error: { message: "舊的錯" } }),
      job("a-2", "image", "running", "2026-11-29T02"),
      job("a-3", "video", "failed", "2026-11-29T03", { error: "額度不足" }),
      job("b-1", "video", "succeeded", "2026-11-29T01"),
      job("c-1", "image", "queued", "2026-11-29T01"),
    ],
    ["a", "b"],
  );
  assert.deepEqual(s, { a: { image: { busy: true }, video: { error: "額度不足" } } });
}
// Cards W8 + W9: the cast route's prompt = full-bleed line at the project's ratio, then the style (project + episode,
// once), then what the pictures are for (design AND art style, never "looks only"), then the shot lines without style;
// the frame route's prompt is the shot prompt as before, word for word; motionShot sends the route it was pressed with.
{
  const p = { ratio: "9:16", assets: { character: [{ id: "a", name: "阿明", descr: "短髮", refs: ["/a"] }], scene: [{ id: "k", name: "廚房", refs: ["/k"] }], prop: [] }, settings: { videoPrompt: "不要文字" } };
  const e = { styleOverride: "紅燈籠", videoPrompt: "慢動作" };
  const shot = { id: "s", text: "阿明推門", characterIds: ["a"], shotSize: "近景" }, body = C.shotPrompt(p, e, shot, "Paper-cut art.");
  const refsOf = (s) => C.castMotion(p, s, models).rows.find((r) => r.model.id === "gemini-omni-1.2-flash").refs;
  // the picture prompt: unchanged, word for word
  assert.equal(body, ["阿明推門", "角色：阿明，短髮", "鏡頭：" + C.SHOT_SIZES.近景, "Paper-cut art.", "紅燈籠", "不要文字", "慢動作"].join("\n"));
  // frame route (2026-11-30 formal run: style last let shots drift out of paper-cut): style first and once, then the shot lines
  const frame = C.motionPrompt(p, e, shot, "Paper-cut art.", "frame", refsOf(shot)).split("\n");
  assert.equal(frame[0], "Art style: Paper-cut art; 紅燈籠.");
  assert.match(frame[1], /keeps that picture's art style/);
  // R42: a pictured person is named only in a video prompt (the picture is the source of their looks)
  assert.deepEqual(frame.slice(2), ["阿明推門", "角色：阿明", "鏡頭：" + C.SHOT_SIZES.近景, "不要文字", "慢動作"]);
  assert.equal(frame.filter((l) => /Paper-cut art/.test(l)).length, 1, "style said twice on the frame route");
  assert.doesNotMatch(C.motionPrompt({ ...p, settings: {} }, {}, shot, "  ", "frame", []), /Art style/);
  // cast route: order full-bleed -> style -> pictures' use -> shot words -> character -> shot size -> video settings
  const lines = C.motionPrompt(p, e, shot, "Paper-cut art.", "cast", refsOf(shot)).split("\n");
  assert.match(lines[0], /^Every frame, from the first to the last, is a full-bleed 9:16 shot/);
  assert.equal(lines[1], "Art style: Paper-cut art; 紅燈籠. Every frame of the whole video is drawn in this art style.");
  assert.match(lines[2], /^The character reference images are design sheets: keep .*art style and texture/);
  assert.doesNotMatch(lines.join("\n"), /take only/);
  assert.deepEqual(lines.slice(3), ["阿明推門", "角色：阿明", "鏡頭：" + C.SHOT_SIZES.近景, "不要文字", "慢動作"]);
  // the style text is said once only
  const all = lines.join("\n");
  assert.equal(all.split("Paper-cut art").length - 1, 1);
  assert.equal(all.split("紅燈籠").length - 1, 1);
  assert.match(C.motionPrompt({ ...p, ratio: "16:9" }, e, shot, "x", "cast", refsOf(shot)), /^[^\n]*full-bleed 16:9 shot/);
  // no style at all (blank project style, no episode style): no style line, no empty line or empty sentence
  const bare = C.motionPrompt({ ...p, settings: {} }, {}, shot, "  ", "cast", refsOf(shot));
  assert.doesNotMatch(bare, /Art style|\n\n|^\n|\n$/);
  assert.equal(bare.split("\n").length, 2 + 3);
  // cast + scene sent: both lines; scene only: no design-sheet line, the scene keeps its environment
  const both = { ...shot, sceneId: "k" }, place = { id: "s", text: "空廚房", sceneId: "k" };
  const bl = C.motionPrompt(p, {}, both, "", "cast", refsOf(both)).split("\n");
  assert.match(bl[1], /design sheets/);
  assert.match(bl[2], /^The scene reference image shows this shot's location/);
  const only = C.motionPrompt(p, {}, place, "", "cast", refsOf(place));
  assert.match(only.split("\n")[1], /^The scene reference image shows this shot's location/);
  assert.doesNotMatch(only, /design sheets|with the characters in it/);
  const src = require("node:fs").readFileSync(require("node:path").join(__dirname, "../scripts/projects-0.js"), "utf8");
  // P0-G1: the page and the server runner send one job shape (StoryCast.motionJob builds the prompt with motionPrompt).
  // I1: a draft is the same job shape with row.draftRun (story-cast.js motionJob).
  assert.match(src, /StoryCast\.motionJob\(p, e, shot, styleText\(p\), \{ \.\.\.row, route: cast \? "cast" : "frame", \.\.\.\(draft \? \{ draftRun: row\.draft \} : \{\}\) \}\)/);
}
console.log("PASS w2-motion");

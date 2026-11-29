// Card W2: 讓這鏡動起來 -- seconds from the shot's 時長, the 「用角色圖直接生」 row (when it shows, how many pictures it
// sends), the shot card's job state, and old shots keeping the pre-W2 first-frame row (shared/story-cast.js).
"use strict";
const assert = require("node:assert/strict");
const C = require("../shared/story-cast.js");
const models = require("../backend/generation-policy.cjs").videoModels({});
const byId = (id) => models.find((m) => m.id === id);
const runway = byId("runway-gen4-turbo"), gemini = byId("gemini-omni-1.2-flash"), veo = byId("veo-3-1");
assert.ok(runway && gemini && veo, "the three models of the card are in videoModels");

// seconds: 4 s shot -> Runway [5,10] 5, Gemini 4, Veo 3.1 with several pictures 8; no 時長 -> the model's default
assert.equal(C.motionSeconds(runway, 4), 5);
assert.equal(C.motionSeconds(gemini, 4), 4);
assert.equal(C.motionSeconds(veo, 4, 3), 8);
assert.equal(C.motionSeconds(veo, 4, 1), 4);
for (const m of models) for (const none of [undefined, "", null, 0]) assert.equal(C.motionSeconds(m, none), m.defaultDurationSec || m.durations[0], m.id);
assert.equal(C.motionSeconds(runway, 30), 10, "longer than allowed -> the longest");

// 「用角色圖直接生」: only maxImages > 1 models; pictures never over the model's limit; a first-frame model needs 2
{
  const many = Array.from({ length: 9 }, (_, i) => "/c" + i);
  const p = { assets: { character: [{ id: "a", refs: many }], scene: [{ id: "s", refs: ["/s"] }], prop: [] } };
  const { rows, reason } = C.castMotion(p, { characterIds: ["a"], sceneId: "s", seconds: 4 }, models);
  assert.equal(reason, "");
  assert.deepEqual(rows.map((r) => r.model.id).sort(), ["gemini-omni-1.2-flash", "veo-3-1"]);
  for (const r of rows) assert.ok(r.refs.length <= r.model.maxImages && r.refs.length >= 1, r.model.id + " " + r.refs.length);
  assert.equal(rows.find((r) => r.model.id === "veo-3-1").seconds, 8);
  assert.equal(rows.find((r) => r.model.id === "gemini-omni-1.2-flash").seconds, 4);
  // one picture: Gemini takes it as a reference, Veo 3.1 would read it as a first frame -> not offered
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
// Card W8: the cast route's prompt opens with the design-sheet line at the project's ratio; the frame route's prompt is
// the shot prompt as before, word for word; motionShot sends the route it was pressed with.
{
  const p = { ratio: "9:16", assets: { character: [{ id: "a", name: "阿明", descr: "短髮", refs: ["/a"] }], scene: [{ id: "k", name: "廚房", refs: ["/k"] }], prop: [] }, settings: {} };
  const shot = { id: "s", text: "阿明推門", characterIds: ["a"] }, body = C.shotPrompt(p, {}, shot, "水彩");
  const refsOf = (s) => C.castMotion(p, s, models).rows.find((r) => r.model.id === "veo-3-1" || r.model.id === "gemini-omni-1.2-flash").refs;
  const cast = C.motionPrompt(p, {}, shot, "水彩", "cast", refsOf(shot));
  assert.equal(cast, C.castPreamble("9:16", { cast: true, scene: false }) + "\n" + body);
  assert.match(cast, /^The character reference images are design sheets[^\n]*full-bleed 9:16 shot/);
  assert.doesNotMatch(cast.split("\n")[0], /scene reference image/);
  assert.match(C.motionPrompt({ ...p, ratio: "16:9" }, {}, shot, "水彩", "cast", refsOf(shot)), /^[^\n]*full-bleed 16:9 shot/);
  // cast + scene sent: both lines; scene only: no design-sheet line, the scene keeps its environment
  const both = { ...shot, sceneId: "k" }, place = { id: "s", text: "空廚房", sceneId: "k" };
  assert.match(C.motionPrompt(p, {}, both, "", "cast", refsOf(both)).split("\n")[0], /design sheets.*scene reference image shows this shot's location/);
  const only = C.motionPrompt(p, {}, place, "", "cast", refsOf(place)).split("\n")[0];
  assert.match(only, /^The scene reference image shows this shot's location/);
  assert.doesNotMatch(only, /design sheets/);
  assert.equal(C.motionPrompt(p, {}, shot, "水彩", "frame", refsOf(shot)), body);
  const src = require("node:fs").readFileSync(require("node:path").join(__dirname, "../scripts/projects-0.js"), "utf8");
  assert.match(src, /prompt: StoryCast\.motionPrompt\(p, e, shot, styleText\(p\), cast \? "cast" : "frame", row\.refs\)/);
}
console.log("PASS w2-motion");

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
console.log("PASS w2-motion");

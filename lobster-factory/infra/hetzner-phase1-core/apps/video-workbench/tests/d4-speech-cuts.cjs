// Card D4 J-cut／L-cut: each shot after the first says how its narration meets the picture cut into it (shot.speech,
// beside D2's 接法), sent with every cut as one signed offset per join.
// - old data: an episode with no shot.speech sends the body it sent before (no speechCuts key)
// - J / L become -0.3 / +0.3 at their own join, 同步 0; 同步 clears the field; the first shot has no join
// - AI 分鏡 keeps a J / L it gave, anything else = 同步; the request refuses a wrong count or a value past 1 s
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const spine = require("../shared/episode-spine.js");
const quick = require("../backend/quick-render.cjs");

const pic = (n) => `/generated/0000000${n}-0000-4000-8000-000000000000.png`;
const project = { id: "p1", title: "深夜的塔羅牌", ratio: "16:9" };
const main = { assetOf: (u) => ({ [pic(1)]: "a1", [pic(2)]: "a2", [pic(3)]: "a3" })[u] || null, organizationId: () => "org" };
const shots = () => [{ id: "s1", line: "一", image: pic(1) }, { id: "s2", line: "二", image: pic(2) }, { id: "s3", line: "三", image: pic(3) }];
const sent = (e) => {
  const [job] = spine.quickRenderJobs(project, e, { ratios: ["16:9"], until: "video" });
  return quick.request({ ...job, link: { projectId: "p1" } }, main, () => 1);
};

// ── 1. old data ──
assert.equal("speechCuts" in sent({ id: "e1", shots: shots() }), false, "an old episode's body is the pre-D4 one");
// ── 2. set per join ──
{
  const e = { id: "e2", shots: shots() };
  assert.equal(spine.setSpeech(e, 0, "J"), false, "the first shot has no join");
  assert.equal(spine.setSpeech(e, 1, "X"), false);
  assert.equal(spine.setSpeech(e, 2, "J"), true);
  assert.deepEqual(sent(e).speechCuts, [0, -0.3]);
  assert.equal(spine.setSpeech(e, 1, "L"), true);
  assert.deepEqual(sent(e).speechCuts, [0.3, -0.3]);
  assert.equal(spine.speechOf(e, 2), "J");
  spine.setSpeech(e, 1, "同步");
  spine.setSpeech(e, 2, "同步");
  assert.equal("speech" in e.shots[1] || "speech" in e.shots[2], false, "同步 clears it");
  assert.equal("speechCuts" in sent(e), false, "all 同步 = the pre-D4 body");
}
// ── 3. AI 分鏡 ──
{
  assert.deepEqual(spine.directorSpeech({ speech: "J" }, 1), { speech: "J" });
  assert.deepEqual(spine.directorSpeech({ speech: "同步" }, 1), {});
  assert.deepEqual(spine.directorSpeech({ speech: "maybe" }, 2), {});
  assert.deepEqual(spine.directorSpeech({ speech: "L" }, 0), {}, "the first shot has no join");
  const api = fs.readFileSync(path.join(__dirname, "../backend/api.cjs"), "utf8");
  assert.match(api, /EpisodeSpine\.DIRECTOR_SPEECH/, "the 分鏡 prompt lists the choices");
  assert.match(api, /\.\.\.EpisodeSpine\.directorSpeech\(s, i\)/, "and its answer is kept");
}
// ── 4. the request ──
{
  const input = (speechCuts) => ({ settings: { ratio: "16:9", title: "第一集", scenes: [{ narration: "一", url: pic(1) }, { narration: "二", url: pic(2) }], speechCuts }, link: { projectId: "p1" } });
  for (const bad of [[], [-0.3, 0], [-1.5], ["0.3"], [null], -0.3])
    assert.throws(() => quick.request(input(bad), main, () => 1), /旁白接點/);
  assert.deepEqual(quick.request(input([-0.3]), main, () => 1).speechCuts, [-0.3]);
}
console.log("d4-speech-cuts: ok");

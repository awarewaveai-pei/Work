// Card B4 全片色調統一: one setting per episode (episode.colorMatch, step ⑤ beside 片頭片尾), sent with every cut as the
// index of the shot the others are colour-matched to.
// - old data: an episode saved before B4 (no colorMatch) sends the body it sent before (no colorMatch key)
// - a new episode starts on; the default reference = the first shot with a video clip, else the first shot
// - a chosen shot is sent by its index; a chosen shot that is gone falls back to the default
// - setBookends sets / clears it (a shot of another episode refused); a child's stale whole-list write keeps it
"use strict";
const assert = require("node:assert/strict");
const spine = require("../shared/episode-spine.js");
const quick = require("../backend/quick-render.cjs");

const pic = (n) => `/generated/0000000${n}-0000-4000-8000-000000000000.png`;
const clip = "/generated/00000009-0000-4000-8000-000000000000.mp4";
const project = { id: "p1", title: "深夜的塔羅牌", ratio: "16:9" };
const main = { assetOf: (u) => ({ [pic(1)]: "a1", [pic(2)]: "a2", [pic(3)]: "a3", [clip]: "a9" })[u] || null, organizationId: () => "org" };
const onHost = () => 1;
const shots = () => [{ id: "s1", line: "一", image: pic(1) }, { id: "s2", line: "二", image: pic(2), video: clip }, { id: "s3", line: "三", image: pic(3) }];
const sent = (e) => {
  const [job] = spine.quickRenderJobs(project, e, { ratios: ["16:9"], until: "video" });
  return quick.request({ ...job, link: { projectId: "p1" } }, main, onHost);
};

// ── 1. old data: no colorMatch, no key sent ──
{
  const body = sent({ id: "e1", shots: shots() });
  assert.equal("colorMatch" in body, false, "an old episode's body is the pre-B4 one");
}
// ── 2. a new episode starts on; the default is the first shot with a video, else the first ──
{
  const e = spine.newProject({ id: "p2", title: "新片" }).episodes[0];
  assert.deepEqual(e.colorMatch, { ref: null });
  assert.notEqual(e.colorMatch, spine.NEW_COLOR_MATCH, "each episode has its own copy");
  assert.deepEqual(sent({ ...e, id: "e2", shots: shots() }).colorMatch, { reference: 1 });
  assert.deepEqual(sent({ id: "e2", colorMatch: { ref: null }, shots: shots().map(({ video, ...s }) => s) }).colorMatch, { reference: 0 });
}
// ── 3. a chosen shot by its index; one that is gone = the default ──
{
  assert.deepEqual(sent({ id: "e3", colorMatch: { ref: "s3" }, shots: shots() }).colorMatch, { reference: 2 });
  assert.deepEqual(sent({ id: "e3", colorMatch: { ref: "gone" }, shots: shots() }).colorMatch, { reference: 1 });
}
// ── 4. setBookends: set, refuse, clear, leave ──
{
  const projects = () => [{ id: "p1", episodes: [{ id: "e4", shots: shots() }] }];
  const ps = projects(), e = ps[0].episodes[0];
  assert.equal(spine.setBookends(ps, { projectId: "p1", episodeId: "e4", colorMatch: { ref: "s3" } }), true);
  assert.deepEqual(e.colorMatch, { ref: "s3" });
  assert.equal(spine.setBookends(ps, { projectId: "p1", episodeId: "e4", colorMatch: { ref: "other-episode-shot" } }), false);
  assert.equal(spine.setBookends(ps, { projectId: "p1", episodeId: "e4", colorMatch: true }), false);
  assert.deepEqual(e.colorMatch, { ref: "s3" }, "a refused write changes nothing");
  assert.equal(spine.setBookends(ps, { projectId: "p1", episodeId: "e4", intro: { kind: "none" } }), true);
  assert.deepEqual(e.colorMatch, { ref: "s3" }, "undefined leaves it");
  assert.equal(spine.setBookends(ps, { projectId: "p1", episodeId: "e4", colorMatch: null }), true);
  assert.equal("colorMatch" in e, false);
  assert.equal("colorMatch" in sent(e), false, "off = the pre-B4 body");
  // a child page's stale copy (no colorMatch) never clears the top page's
  const top = projects();
  top[0].episodes[0].colorMatch = { ref: "s2" };
  const kept = spine.keepSpine(top, projects());
  assert.deepEqual(kept[0].episodes[0].colorMatch, { ref: "s2" });
}
// ── 5. the request: a reference outside the episode's shots is refused ──
{
  const input = (colorMatch) => ({ settings: { ratio: "16:9", title: "第一集", scenes: [{ narration: "一", url: pic(1) }, { narration: "二", url: pic(2) }], colorMatch }, link: { projectId: "p1" } });
  for (const bad of [{ reference: 2 }, { reference: -1 }, { reference: 0.5 }, { reference: "0" }, {}])
    assert.throws(() => quick.request(input(bad), main, onHost), /全片色調/);
  assert.deepEqual(quick.request(input({ reference: 1 }), main, onHost).colorMatch, { reference: 1 });
}
console.log("b4-color-match: ok");

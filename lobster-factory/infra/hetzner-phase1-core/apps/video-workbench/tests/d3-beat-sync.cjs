// Card D3 剪輯點對齊音樂節拍: one switch per episode (its run's beatSync, set in ⑤ beside 配樂), sent with the music only.
// - old data: an episode whose run has no beatSync sends the body it sent before (no beatSync key)
// - on with music: the run keeps it, the quick-render body carries beatSync: true
// - without music it is dropped from the run and refused in a request; a non-boolean is refused
"use strict";
const assert = require("node:assert/strict");
const spine = require("../shared/episode-spine.js");
const quick = require("../backend/quick-render.cjs");

const pic = "/generated/00000001-0000-4000-8000-000000000000.png";
const project = { id: "p1", title: "深夜的塔羅牌", ratio: "16:9" };
const main = { assetOf: (u) => ({ [pic]: "a1" })[u] || null, organizationId: () => "org" };
const onHost = (u) => (u === "/library/mus-m001.mp3" || u === pic ? 1 : null);
const run = (more) => spine.normalizeAutoRun({ until: "video", budgetTwd: 0, fill: "ai", ratios: ["16:9"], tts: null, embedSiteId: null,
  prices: { perPictureTwd: 0, perRatioTwd: 0 }, ...more });
const sentFor = (autoRun) => {
  const e = { id: "e1", shots: [{ id: "s1", line: "第一句", image: pic }], autoRun };
  const [job] = spine.quickRenderJobs(project, e, { ratios: ["16:9"], until: "video", music: autoRun.music, nativeSound: autoRun.nativeSound });
  return quick.request({ ...job, link: { projectId: "p1" } }, main, onHost);
};
const music = { libraryId: "m001" };

// ── 1. old data: no beatSync anywhere ──
{
  const r = run({ music });
  assert.equal("beatSync" in r, false);
  assert.equal("beatSync" in sentFor(r), false, "an old episode's body is the pre-D3 one");
}
// ── 2. on with music ──
{
  const r = run({ music, beatSync: true });
  assert.equal(r.beatSync, true);
  assert.equal(sentFor(r).beatSync, true);
}
// ── 3. no music: no beat ──
{
  const r = run({ beatSync: true });
  assert.equal("beatSync" in r, false);
  assert.equal("beatSync" in sentFor(r), false);
  const input = (settings) => ({ settings: { ratio: "16:9", title: "第一集", scenes: [{ narration: "第一句", url: pic }], ...settings }, link: { projectId: "p1" } });
  assert.throws(() => quick.request(input({ beatSync: true }), main, onHost), /要先選配樂/);
  assert.throws(() => quick.request(input({ music, beatSync: "yes" }), main, onHost), /對齊節拍/);
  assert.equal("beatSync" in quick.request(input({ music, beatSync: false }), main, onHost), false);
}
console.log("d3-beat-sync: ok");

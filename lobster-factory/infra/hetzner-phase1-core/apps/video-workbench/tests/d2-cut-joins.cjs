// Card D2 (ROADMAP D2): each cut between shots has its own join (直接切／溶解／黑場) instead of the episode's one transition.
// - old data: an episode saved before D2 (no shot.cut) sends exactly what it sent before -- no cuts, its one transition
// - choosing one cut writes the others down as they were, so only the chosen cut changes
// - AI 分鏡 gives every shot after the first a cut (a plain cut unless it picked one of Transitions.CUTS)
// - the cuts reach the quick-render body as wire names; a wrong count or an unknown name is refused
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs");
const spine = require("../shared/episode-spine.js");
const quick = require("../backend/quick-render.cjs");
const { Transitions } = require("../backend/transitions.cjs");

const [, DISSOLVE, BLACK] = Transitions.CUTS.map(([id]) => id);
const pic = (n) => "/generated/0000000" + n + "-0000-4000-8000-000000000000.png";
const project = { id: "p1", title: "深夜的塔羅牌", ratio: "16:9" };
const shots = () => [1, 2, 3].map((n) => ({ id: "s" + n, text: "鏡" + n, line: "第" + n + "句", image: pic(n) }));
const main = { assetOf: (u) => ({ [pic(1)]: "a1", [pic(2)]: "a2", [pic(3)]: "a3" })[u] || null, organizationId: () => "org" };
const sentFor = (e) => {
  e.autoRun = spine.normalizeAutoRun({ until: "video", budgetTwd: 0, fill: "ai", ratios: ["16:9"], tts: null, embedSiteId: null, prices: { perPictureTwd: 0, perRatioTwd: 0 } });
  const next = spine.autoRunNext(project, e, [], []);
  assert.equal(next.do, "render");
  const [job] = spine.quickRenderJobs(project, e, { ratios: ["16:9"], until: "video", bookends: next.bookends });
  return quick.request({ ...job, link: { projectId: "p1" } }, main, () => 1);
};

// ── 1. old data: no shot.cut -> every cut is the episode transition, sent as before (no cuts key) ──
{
  const e = { id: "e1", shots: shots(), join: { transition: DISSOLVE, transitionSeconds: 1.5 } };
  assert.equal(spine.ownCuts(e), false);
  assert.deepEqual([1, 2].map((i) => spine.cutOf(e, i)), [DISSOLVE, DISSOLVE]);
  assert.equal(spine.renderCuts(e), null);
  const sent = sentFor(e);
  assert.equal("cuts" in sent, false, "an old episode's body is the pre-D2 one");
  assert.deepEqual([sent.transition, sent.transitionSeconds], ["fade", 1.5]);
  // an old episode with no transition at all: nothing joins, as before
  assert.equal("transition" in sentFor({ id: "e1", shots: shots() }), false);
}

// ── 2. choosing one cut keeps the others as they rendered ──
{
  const e = { id: "e1", shots: shots(), join: { transition: DISSOLVE, transitionSeconds: 1.5 } };
  assert.equal(spine.setCut(e, 2, BLACK), true);
  assert.deepEqual(e.shots.map((s) => s.cut), [undefined, DISSOLVE, BLACK]);
  assert.deepEqual(sentFor(e).cuts, [{ transition: "fade", transitionSeconds: 1.5 }, { transition: "fadeblack", transitionSeconds: 1.5 }]);
  assert.equal(spine.setCut(e, 1, "無"), true);
  assert.deepEqual(sentFor(e).cuts.map((c) => c.transition), ["none", "fadeblack"]);
  // refused: the first shot has no cut before it; a name not offered; no such shot
  assert.equal(spine.setCut(e, 0, DISSOLVE), false);
  assert.equal(spine.setCut(e, 1, "nope"), false);
  assert.equal(spine.setCut(e, 9, DISSOLVE), false);
}

// ── 3. AI 分鏡: every shot after the first has a cut, a plain cut by default; all plain still overrides ⑤'s transition ──
{
  assert.deepEqual(spine.directorCut({ cut: DISSOLVE }, 0), {});
  assert.deepEqual(spine.directorCut({ cut: BLACK }, 2), { cut: BLACK });
  assert.deepEqual(spine.directorCut({ cut: "硬切" }, 1), { cut: "無" });
  assert.deepEqual(spine.directorCut({}, 1), { cut: "無" });
  const e = { id: "e1", shots: shots().map((s, i) => ({ ...s, ...spine.directorCut({}, i) })), join: { transition: DISSOLVE, transitionSeconds: 1 } };
  const sent = sentFor(e);
  assert.deepEqual([sent.transition, sent.cuts.map((c) => c.transition)], ["fade", ["none", "none"]]);
  // keepCuts before AI 分鏡 adds shots to an old episode: the shots already there keep their transition
  const old = { id: "e1", shots: shots(), join: { transition: DISSOLVE, transitionSeconds: 1 } };
  spine.keepCuts(old);
  old.shots.push({ id: "s4", text: "鏡4", line: "第4句", image: pic(1), ...spine.directorCut({ cut: BLACK }, 1) });
  assert.deepEqual([1, 2, 3].map((i) => spine.cutOf(old, i)), [DISSOLVE, DISSOLVE, BLACK]);
  const api = fs.readFileSync(require.resolve("../backend/api.cjs"), "utf8");
  assert.match(api, /EpisodeSpine\.DIRECTOR_CUTS/);
  assert.match(api, /\.\.\.EpisodeSpine\.directorCut\(s, i\)/);
}

// ── 4. the body is checked: one join per cut, known names only ──
{
  const e = { id: "e1", shots: shots() };
  spine.setCut(e, 1, DISSOLVE);
  const [job] = spine.quickRenderJobs(project, e, { ratios: ["16:9"], until: "video", bookends: { "16:9": { transition: "無", transitionSeconds: 1, cuts: spine.renderCuts(e) } } });
  const send = (cuts) => quick.request({ ...job, settings: { ...job.settings, bookends: { ...job.settings.bookends, cuts } }, link: { projectId: "p1" } }, main, () => 1);
  assert.deepEqual(send(spine.renderCuts(e)).cuts.map((c) => c.transition), ["fade", "none"]);
  assert.throws(() => send(spine.renderCuts(e).slice(1)), /每兩個鏡頭之間要有一個接法/);
  assert.throws(() => send([{ transition: "nope" }, { transition: "無" }]), /轉場設定無效/);
  assert.throws(() => send([{ transition: DISSOLVE, transitionSeconds: 3 }, { transition: "無" }]), /轉場設定無效/);
}

// ── 5. the shot card: one button per join (no dropdown), written through setCut ──
{
  const page = fs.readFileSync(require.resolve("../scripts/projects-0.js"), "utf8");
  const row = page.match(/function cutRow\(i\) \{[\s\S]*?\n\}/)[0];
  assert.match(row, /Transitions\.CUTS\.map/);
  assert.match(row, /data-action="shotCut"/);
  assert.doesNotMatch(row, /<select/);
  assert.match(page, /case "shotCut":\s+if \(!EpisodeSpine\.setCut\(ep\(\), index, button\.dataset\.value\)\) break;/);
  assert.match(page, /EpisodeSpine\.keepCuts\(target\);[^\n]*\n\s+target\.shots\.push\(/);
}
console.log("d2-cut-joins ok");

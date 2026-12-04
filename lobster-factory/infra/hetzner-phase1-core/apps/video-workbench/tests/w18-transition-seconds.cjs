// Card W18 (operator 2026-11-30: 溶解「韻律不夠滑順」): the transition length is chosen -- 0.5 / 1 / 1.5 / 2 s, a new
// setting starts at 1 s, an episode saved before keeps 0.5. Step ⑤ and 快速輸出／一鍵成片 share it (episode.join).
// - the dialog draft carries the length; old episodes read 0.5, new ones 1
// - a chosen length is kept on the episode and reaches the quick-render payload
// - a length outside 0.2-2 s is refused; a 片頭 written later from 編輯片頭／the editor keeps the chosen length
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), vm = require("node:vm");
const spine = require("../shared/episode-spine.js");
const quick = require("../backend/quick-render.cjs");
const { Transitions } = require("../backend/transitions.cjs");

const pic = (n) => "/generated/0000000" + n + "-0000-4000-8000-000000000000.png";
const project = { id: "p1", title: "深夜的塔羅牌", ratio: "16:9" };
const newEpisode = () => ({ id: "e1", shots: [{ id: "s1", text: "桌上", line: "第一句", image: pic(1) }, { id: "s2", text: "牌", line: "第二句", image: pic(2) }] });
const main = { assetOf: (u) => ({ [pic(1)]: "a1", [pic(2)]: "a2" })[u] || null, organizationId: () => "org" };
const sentFor = (e) => {
  e.autoRun = spine.normalizeAutoRun({ until: "video", budgetTwd: 0, fill: "ai", ratios: ["16:9"], tts: null, embedSiteId: null, prices: { perPictureTwd: 0, perRatioTwd: 0 } });
  const next = spine.autoRunNext(project, e, [], []);
  assert.equal(next.do, "render");
  const [job] = spine.quickRenderJobs(project, e, { ratios: ["16:9"], until: "video", bookends: next.bookends });
  return quick.request({ ...job, link: { projectId: "p1" } }, main, () => 1);
};
const page = fs.readFileSync(require.resolve("../scripts/projects-0.js"), "utf8");
const fn = (name) => page.match(new RegExp(`function ${name}\\([^)]*\\) \\{[\\s\\S]*?\\n\\}`))[0];
const ctx = vm.createContext({ EpisodeSpine: spine, Transitions, structuredClone });
vm.runInContext(fn("bookendDraft") + "\n" + page.match(/const savedBookend = [^\n]+/)[0] + "\nthis.savedBookend = savedBookend;", ctx);
const draftOf = (e) => JSON.parse(vm.runInContext("JSON.stringify(bookendDraft(e))", Object.assign(ctx, { e })));

// ── the picker: four lengths, no fixed 0.5 in the label, hidden for 無 ──
assert.deepEqual(spine.TRANSITION_SECONDS, [0.5, 1, 1.5, 2]);
assert.doesNotMatch(page, /轉場（0\.5 秒）/);
assert.match(page, /d\.transition === "無" && !EpisodeSpine\.renderCuts\(ep\(\)\)\?\.some\(\(c\) => c\.transition !== "無"\) \? "" : `<label>轉場長度<\/label>[^\n]*TRANSITION_SECONDS\.map\(\(v\) => chip\("bookendTransitionSeconds"/);
assert.match(page, /case "bookendTransitionSeconds":\s+dialog\.transitionSeconds = Number\(button\.dataset\.value\);/);

// ── 1. draft: new episode 1 s, old episode 0.5 s, a saved length its own ──
assert.equal(draftOf(newEpisode()).transitionSeconds, 1);
assert.equal(draftOf({ ...newEpisode(), intro: spine.normalizeBookend({ kind: "title", fields: { title: "舊" }, seconds: 3, transition: "crossfade" }) }).transitionSeconds, 0.5);
assert.equal(draftOf({ ...newEpisode(), join: { transition: "溶解", transitionSeconds: 1.5 } }).transitionSeconds, 1.5);

// ── 2. chosen in a dialog (no 片頭／片尾) -> kept and sent ──
{
  const projects = [{ ...project, episodes: [newEpisode()] }], e = projects[0].episodes[0];
  const d = { ...draftOf(e), transition: "溶解" };
  assert.equal(d.transitionSeconds, 1);
  assert.equal(spine.setBookends(projects, { projectId: "p1", episodeId: "e1", intro: ctx.savedBookend(d, "intro"), outro: ctx.savedBookend(d, "outro"), transition: d.transition, transitionSeconds: d.transitionSeconds }), true);
  assert.deepEqual(e.join, { transition: "溶解", transitionSeconds: 1 });
  const sent = sentFor(e);
  assert.deepEqual([sent.transition, sent.transitionSeconds], ["fade", 1]);
  // with a 片頭: the bookend's copy follows the chosen length
  const d2 = { ...draftOf(e), intro: { kind: "title", fields: { title: "片頭" }, seconds: 3 }, transitionSeconds: 2 };
  assert.equal(spine.setBookends(projects, { projectId: "p1", episodeId: "e1", intro: ctx.savedBookend(d2, "intro"), outro: ctx.savedBookend(d2, "outro"), transition: d2.transition, transitionSeconds: d2.transitionSeconds }), true);
  assert.deepEqual([e.join.transitionSeconds, e.intro.transitionSeconds, sentFor(e).transitionSeconds], [2, 2, 2]);
  // refused outside 0.2-2 s; the saved one stays
  assert.equal(spine.setBookends(projects, { projectId: "p1", episodeId: "e1", transition: "溶解", transitionSeconds: 3 }), false);
  assert.equal(e.join.transitionSeconds, 2);
}

// ── 3. a 片頭 made later (編輯片頭／editor: no transition argument) keeps the chosen length ──
{
  const projects = [{ ...project, episodes: [newEpisode()] }], e = projects[0].episodes[0];
  assert.equal(spine.setBookends(projects, { projectId: "p1", episodeId: "e1", transition: "溶解", transitionSeconds: 1.5 }), true);
  const intro = spine.normalizeBookend({ kind: "title", fields: { title: "後來的片頭" }, seconds: 3, transition: spine.bookendTransition(e), transitionSeconds: spine.bookendTransitionSeconds(e) });
  assert.equal(spine.setBookends(projects, { projectId: "p1", episodeId: "e1", intro }), true);
  assert.deepEqual(e.join, { transition: "溶解", transitionSeconds: 1.5 });
  const bookends = fs.readFileSync(require.resolve("../shared/bookends.js"), "utf8"), text = fs.readFileSync(require.resolve("../scripts/editor-panes/text.js"), "utf8");
  assert.match(bookends, /transition: S\.bookendTransition\(hit\.e\), transitionSeconds: S\.bookendTransitionSeconds\(hit\.e\)/);
  assert.match(text, /transitionSeconds: old\?\.transitionSeconds \?\? EpisodeSpine\.bookendTransitionSeconds\(edSpineHit\(p\)\?\.episode\)/);
}
// ── 4. Codex W18: a transition as long as a 片頭／片尾 is refused (video-service pipeline.py _join_bookends would fail) ──
{
  const projects = [{ ...project, episodes: [newEpisode()] }], e = projects[0].episodes[0];
  const short = { kind: "template", templateId: "t1", fields: {}, references: {}, seconds: 1, transition: "溶解", transitionSeconds: 1 };
  assert.match(spine.joinProblem({ intro: short }, "溶解", 1), /轉場 1 秒要比片頭（1 秒）短/);
  assert.equal(spine.joinProblem({ intro: short }, "溶解", 0.5), null);
  assert.equal(spine.joinProblem({ intro: short }, "無", 2), null);
  assert.equal(spine.setBookends(projects, { projectId: "p1", episodeId: "e1", intro: short, transition: "溶解", transitionSeconds: 2 }), false);
  assert.equal(e.intro, undefined, "nothing written when refused");
  assert.equal(spine.setBookends(projects, { projectId: "p1", episodeId: "e1", intro: { ...short, transitionSeconds: 0.5 }, transition: "溶解", transitionSeconds: 0.5 }), true);
  assert.equal(spine.setBookends(projects, { projectId: "p1", episodeId: "e1", transition: "溶解", transitionSeconds: 1.5 }), false, "a longer transition later is refused too");
  assert.ok(page.includes("const join = EpisodeSpine.joinProblem({ intro: d.intro, outro: d.outro }, d.transition, d.transitionSeconds);") && page.includes("if (join) out.push(join);"), "the dialogs list it before sending");
}
console.log("w18-transition-seconds ok");

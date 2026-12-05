// Card W17: step ⑤ (片頭與動畫) sets the episode's 片頭／片尾／轉場 before any output; 快速輸出 and 一鍵成片 open with the
// same setting (one store: episode.intro / outro / join, EpisodeSpine.setBookends), and what they send carries it.
// - set in ⑤ -> the 快速輸出 dialog's draft is the same choice; the quick-render payload carries the 片頭 and transition
// - a transition with no 片頭／片尾 is kept and sent (before W17 it was dropped on the page: nowhere to keep it)
// - an old episode (never set) reads 無 and sends no bookends, as before; an old bookend keeps its own transition
// - a whole-list write from a child page never drops the setting (keepSpine)
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), vm = require("node:vm");
const spine = require("../shared/episode-spine.js");
const quick = require("../backend/quick-render.cjs");
const { Transitions } = require("../backend/transitions.cjs");

const pic = (n) => "/generated/0000000" + n + "-0000-4000-8000-000000000000.png";
const project = { id: "p1", title: "深夜的塔羅牌", ratio: "16:9" };
const newEpisode = () => ({ id: "e1", shots: [{ id: "s1", text: "桌上", line: "第一句", image: pic(1) }, { id: "s2", text: "牌", line: "第二句", image: pic(2) }] });
const main = { assetOf: (u) => ({ [pic(1)]: "a1", [pic(2)]: "a2" })[u] || null, organizationId: () => "org" };
const runOf = () => spine.normalizeAutoRun({ until: "video", budgetTwd: 0, fill: "ai", ratios: ["16:9"], tts: null, embedSiteId: null, prices: { perPictureTwd: 0, perRatioTwd: 0 } });
const sentFor = (e) => {
  e.autoRun = runOf();
  const next = spine.autoRunNext(project, e, [], []);
  assert.equal(next.do, "render");
  const [job] = spine.quickRenderJobs(project, e, { ratios: ["16:9"], until: "video", bookends: next.bookends });
  return { next, sent: quick.request({ ...job, link: { projectId: "p1" } }, main, () => 1) };
};

// The page's own draft helpers (scripts/projects-0.js), run as they are: one draft for ⑤ and for 快速輸出.
const page = fs.readFileSync(require.resolve("../scripts/projects-0.js"), "utf8");
const fn = (name) => page.match(new RegExp(`function ${name}\\([^)]*\\) \\{[\\s\\S]*?\\n\\}`))[0];
const ctx = vm.createContext({ EpisodeSpine: spine, Transitions, structuredClone });
vm.runInContext(fn("bookendDraft") + "\n" + page.match(/const savedBookend = [^\n]+/)[0] + "\nthis.savedBookend = savedBookend;", ctx);
const draftOf = (e) => JSON.parse(vm.runInContext("JSON.stringify(bookendDraft(e))", Object.assign(ctx, { e }))); // (plain objects: another realm)

// ── step ⑤ is where it is set, and both dialogs read it through bookendDraft ──
assert.match(page, /STEP_NAMES = \["專案", "腳本與分鏡", "鏡頭畫面", "修圖", "片頭與動畫"/);
assert.match(page, /button\("bookendSetup", "設定片頭片尾"\)/, "step ⑤ has the button");
assert.match(page, /button\("bookendPreviewMake", "生成預覽 · 免費"\)/, "the preview is marked free");
assert.match(page, /showDialog\("quickRender", \{[\s\S]{0,200}\.\.\.bookendDraft\(e\)/, "快速輸出／一鍵成片 open with the episode's setting");
assert.match(page, /showDialog\("bookends", \{ \.\.\.bookendDraft\(ep\(\)\)/);
assert.equal((page.match(/spine\.setBookends\(\{ projectId: p\.id, episodeId: e\.id, intro: savedBookend\(d, "intro"\), outro: savedBookend\(d, "outro"\), transition: d\.transition, transitionSeconds: d\.transitionSeconds, colorMatch: d\.colorMatch \}\)/g) || []).length, 2,
  "⑤ 儲存 and 快速輸出 送出 write the same one setting");

// ── 1. old episode, never set: 無, nothing sent (as before) ──
{
  const e = newEpisode();
  assert.deepEqual(spine.episodeTransition(e), { transition: "無", transitionSeconds: 0.5 });
  assert.deepEqual(draftOf(e), { intro: { kind: "none" }, outro: { kind: "none" }, transition: "無", transitionSeconds: 1, colorMatch: null }); // B4: off for an episode saved before it
  const { next, sent } = sentFor(e);
  assert.deepEqual(next.bookends, {}, "no bookends for an old episode");
  assert.equal(sent.transition, undefined);
  assert.equal(sent.intro, undefined);
}
// an old episode with a 片頭 saved before W17 (no join): its own transition, unchanged
{
  const e = { ...newEpisode(), intro: spine.normalizeBookend({ kind: "title", fields: { title: "舊片頭" }, seconds: 3, transition: "crossfade" }) };
  assert.equal(spine.episodeTransition(e).transition, "溶解");
  assert.equal(draftOf(e).transition, "溶解");
  assert.equal(sentFor(e).sent.transition, "fade");
}

// ── 2. set in ⑤ -> 快速輸出 shows the same, and sends it ──
{
  const projects = [{ ...project, episodes: [newEpisode()] }], e = projects[0].episodes[0];
  const d = { intro: { kind: "title", fields: { title: "深夜的塔羅牌" }, seconds: 3 }, outro: { kind: "none" }, transition: "黑場" };
  assert.equal(spine.setBookends(projects, { projectId: "p1", episodeId: "e1", intro: ctx.savedBookend(d, "intro"), outro: ctx.savedBookend(d, "outro"), transition: d.transition }), true);
  assert.deepEqual(e.join, { transition: "黑場", transitionSeconds: 0.5 });
  assert.equal(e.intro.transition, "黑場");
  const quickDraft = draftOf(e);
  assert.deepEqual([quickDraft.intro.kind, quickDraft.intro.fields.title, quickDraft.outro.kind, quickDraft.transition], ["title", "深夜的塔羅牌", "none", "黑場"], "the dialog opens with ⑤'s choice");
  const { sent } = sentFor(e);
  assert.deepEqual([sent.intro, sent.transition, sent.transitionSeconds], [{ kind: "title", title: "深夜的塔羅牌", seconds: 3 }, "fadeblack", 0.5]);
  // changed in the 快速輸出 dialog -> written back to the same place, ⑤ reads it
  const changed = { ...quickDraft, intro: { kind: "none" }, transition: "溶解" };
  assert.equal(spine.setBookends(projects, { projectId: "p1", episodeId: "e1", intro: ctx.savedBookend(changed, "intro"), outro: ctx.savedBookend(changed, "outro"), transition: changed.transition }), true);
  assert.equal(e.intro, undefined);
  assert.deepEqual(draftOf(e).transition, "溶解");
}

// ── 3. a transition alone (no 片頭／片尾) is kept and joins the shots ──
{
  const projects = [{ ...project, episodes: [newEpisode()] }], e = projects[0].episodes[0];
  assert.equal(spine.setBookends(projects, { projectId: "p1", episodeId: "e1", intro: { kind: "none" }, outro: { kind: "none" }, transition: "溶解" }), true);
  assert.equal(draftOf(e).transition, "溶解", "reopening shows it (before W17 it read 溶解 but was never kept)");
  const { sent } = sentFor(e);
  assert.deepEqual([sent.transition, sent.transitionSeconds, sent.intro, sent.outro], ["fade", 0.5, undefined, undefined]);
  // 無 chosen again: nothing sent
  assert.equal(spine.setBookends(projects, { projectId: "p1", episodeId: "e1", transition: "無" }), true);
  assert.equal(sentFor(e).sent.transition, undefined);
  assert.equal(spine.setBookends(projects, { projectId: "p1", episodeId: "e1", transition: "不存在的轉場" }), false, "an unknown name is refused");
}

// ── 4. a 片頭 written elsewhere (編輯片頭, the editor's 片頭 pane) brings its transition: still one value ──
{
  const projects = [{ ...project, episodes: [newEpisode()] }], e = projects[0].episodes[0];
  spine.setBookends(projects, { projectId: "p1", episodeId: "e1", outro: { kind: "title", fields: { title: "謝謝收看" }, seconds: 3, transition: "溶解" }, transition: "溶解" });
  spine.setBookends(projects, { projectId: "p1", episodeId: "e1", intro: { kind: "title", fields: { title: "片頭" }, seconds: 3, transition: "黑場" } });
  assert.deepEqual([e.join.transition, e.intro.transition, e.outro.transition], ["黑場", "黑場", "黑場"]);
  // removing one end leaves the transition
  spine.setBookends(projects, { projectId: "p1", episodeId: "e1", intro: { kind: "none" } });
  assert.equal(spine.episodeTransition(e).transition, "黑場");
}

// ── 4b. a new 片頭 from 編輯片頭 / the editor starts with ⑤'s transition (Codex W17), old episodes with the default ──
{
  assert.equal(spine.bookendTransition({ join: { transition: "黑場", transitionSeconds: 0.5 } }), "黑場");
  assert.equal(spine.bookendTransition({ join: { transition: "無", transitionSeconds: 0.5 } }), "無");
  assert.equal(spine.bookendTransition({}), Transitions.AUTO.id);
  const src = (f) => fs.readFileSync(require.resolve(f), "utf8");
  assert.match(src("../shared/bookends.js"), /transition: S\.bookendTransition\(hit\.e\)/);
  assert.equal((src("../scripts/editor-panes/text.js").match(/EpisodeSpine\.bookendTransition\(/g) || []).length, 2);
}

// ── 5. a child page's stale whole-list write keeps the top page's setting ──
{
  const prev = [{ ...project, episodes: [{ ...newEpisode(), join: { transition: "黑場", transitionSeconds: 0.5 } }] }];
  const next = [{ ...project, episodes: [newEpisode()] }];
  const kept = spine.keepSpine(prev, next);
  assert.deepEqual(kept[0].episodes[0].join, { transition: "黑場", transitionSeconds: 0.5 });
}
console.log("w17-step-bookends ok");

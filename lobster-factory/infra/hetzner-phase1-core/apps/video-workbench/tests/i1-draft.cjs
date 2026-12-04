// Card I1 草稿 (agency-os/handoffs/2026-11-29-video-story-consistency/ROADMAP.md I1): a cheap run of a shot's motion before
// the full 720p one. Seedance 480p and Gemini Omni 360p (schemas read 2026-12-04), Kling 4.0 Flash (720p only) shorter.
// Invariants: the draft's button price = its charge; a draft never becomes the shot's clip; 一鍵成片 never uses one.
// No vendor is called: fetch is a stub.
"use strict";
const assert = require("node:assert/strict");
const policy = require("../backend/generation-policy.cjs");
const costs = require("../backend/provider-cost.cjs");
const replicate = require("../backend/replicate-video.cjs"), gemini = require("../backend/gemini-video.cjs");
const C = require("../shared/story-cast.js"), Spine = require("../shared/episode-spine.js");

const env = { REPLICATE_API_TOKEN: "t", GEMINI_API_KEY: "g" };
const png = (n) => "data:image/png;base64,AAA" + n;
const rows = policy.videoModels(env), byId = (id) => rows.find((m) => m.id === id);
const MINI = "seedance-2-0-mini", OMNI = "gemini-omni-1.2-flash", KLING = "kling-v4-flash";

// 1. Each model's draft, priced by the function the charge uses.
{
  assert.deepEqual(byId(MINI).draft, { resolution: "480p", seconds: null, usdPerSec: 0.04 });
  assert.equal(byId(OMNI).draft.resolution, "360p");
  assert.deepEqual(byId(KLING).draft, { resolution: "720p", seconds: 3, usdPerSec: byId(KLING).usdPerSec });
  for (const m of rows) {
    const d = C.motionDraft(m, 5);
    assert.equal(d.usd, costs.videoUsd(m.id, d.seconds, null, d.resolution), m.id + ": draft button price = its charge");
    assert.ok(d.usd < m.usdPerSec * 5, m.id + ": the draft costs less than the full run");
  }
  assert.equal(C.motionDraft(byId(MINI), 5).seconds, 5, "a lower resolution keeps the shot's length");
  assert.equal(C.motionDraft(byId(KLING), 3), null, "Kling at its shortest already: nothing cheaper to offer");
  assert.equal(C.motionDraft({ ...byId(MINI), draft: null }, 5), null, "筆電 rows (draft null) offer none");
  assert.throws(() => costs.videoUsd(KLING, 5, null, "480p"), /尚無價目/, "a resolution without a price is refused");
  assert.equal(costs.videoUsd(MINI, 5), costs.videoUsd(MINI, 5, null, "720p"), "an old job (no resolution) is charged at 720p");
  console.log("PASS drafts: Seedance 480p, Gemini 360p, Kling shorter; button price = charge");
}

// 2. validate: a draft passes; a low resolution as the shot's own clip, or one the model lacks, is refused.
const p = { id: "p", ratio: "16:9", assets: {} }, shot = { id: "s1", text: "走向窗", image: "/a.png", seconds: 5 };
const ep = () => ({ id: "e", shots: [{ ...shot }], steps: [] });
const draftJob = (id, e = ep()) => { const r = C.frameMotion(e.shots[0], rows).find((x) => x.model.id === id); return C.motionJob(p, e, e.shots[0], "", { ...r, route: "frame", draftRun: r.draft }); };
{
  const j = draftJob(MINI);
  assert.equal(j.link.target, "draft:s1");
  assert.equal(j.link.step, "draft");
  assert.equal(j.settings.quality, "480p");
  assert.equal(j.personCheck, false, "a draft is not person-checked (it never reaches a cut)");
  assert.equal(draftJob(KLING).duration, 3);
  assert.ok(!("quality" in C.motionJob(p, ep(), shot, "", { ...C.frameMotion(shot, rows)[0], route: "frame" }).settings), "a full run is unchanged");
  assert.doesNotThrow(() => policy.validate(j, "video", env));
  assert.doesNotThrow(() => policy.validate(draftJob(KLING), "video", env));
  assert.throws(() => policy.validate({ ...j, link: { ...j.link, target: "shot:s1" } }, "video", env), /低解析度只能做草稿/);
  assert.throws(() => policy.validate({ ...j, model: KLING, settings: { ...j.settings, model: KLING } }, "video", env), /只能做 720p/);
  console.log("PASS validate: drafts pass; a low-resolution shot clip or an unknown resolution is refused");
}

(async () => {
  // 3. The vendor request carries the resolution; a resolution the schema lacks is refused before anything is sent.
  const sent = [];
  const fetchImpl = async (url, init) => { sent.push(JSON.parse(init.body)); return { ok: true, json: async () => ({ id: "p1" }) }; };
  await replicate.create({ model: MINI, prompt: "x", imageUrl: png(1), ratio: "16:9", seconds: 5, resolution: "480p", env, fetchImpl });
  assert.equal(sent[0].input.resolution, "480p");
  await replicate.create({ model: MINI, prompt: "x", imageUrl: png(1), ratio: "16:9", seconds: 5, env, fetchImpl });
  assert.equal(sent[1].input.resolution, "720p", "no resolution = 720p as before");
  await gemini.create({ model: OMNI, prompt: "x", imageUrl: png(1), ratio: "16:9", seconds: 6, resolution: "360p", env, fetchImpl });
  assert.equal(sent[2].response_format.resolution, "360p");
  await assert.rejects(replicate.create({ model: KLING, prompt: "x", imageUrl: png(1), ratio: "16:9", seconds: 5, resolution: "480p", env, fetchImpl }), /沒有 480p/);
  await assert.rejects(gemini.create({ model: OMNI, prompt: "x", ratio: "16:9", seconds: 6, resolution: "480p", env, fetchImpl }), /沒有 480p/);
  assert.equal(sent.length, 3, "refused runs sent nothing");
  console.log("PASS vendor requests carry the draft resolution; unknown ones send nothing");

  // 4. A finished draft is a step of the episode (a version of the shot), never the shot's clip; a new picture hides it.
  const projects = [{ ...p, episodes: [ep()] }], e = projects[0].episodes[0];
  const job = { id: "d1", status: "succeeded", type: "video", result: { url: "/generated/d1.mp4", kind: "video" }, input: { ...draftJob(MINI, e), link: { ...draftJob(MINI, e).link, projectId: "p", episodeId: "e" } } };
  assert.ok(Spine.settle(projects, job));
  assert.equal(e.shots[0].video, undefined, "the draft never lands on the shot");
  const fr = (sh) => ({ frame: C.frameMotion(sh, rows) });
  assert.deepEqual(C.shotDrafts(e, e.shots[0], fr(e.shots[0])), [{ url: "/generated/d1.mp4", model: MINI, seconds: 5, resolution: "480p", route: "frame" }]);
  assert.deepEqual(C.shotJobs([{ ...job, status: "running", createdAt: "1" }], ["s1"]), { s1: { draft: { busy: true } } }, "a running draft is its own kind on the card");
  assert.deepEqual(C.shotDrafts(e, { ...e.shots[0], image: "/b.png" }, fr({ ...e.shots[0], image: "/b.png" })), [], "a draft of a replaced picture is not offered");
  // Every picture a draft was sent counts: a last frame added or swapped since hides it (Codex I1 round 2).
  { const withEnd = { ...e.shots[0], endFrame: { url: "/end1.png" } };
    assert.deepEqual(C.shotDrafts(e, withEnd, fr(withEnd)), [], "a last frame added since: the draft shows other motion");
    const ee = { id: "e", shots: [withEnd], steps: [] }, r = C.frameMotion(withEnd, rows).find((x) => x.model.id === MINI), dj = C.motionJob(p, ee, withEnd, "", { ...r, route: "frame", draftRun: r.draft });
    assert.deepEqual(dj.link.from, [{ slot: "shot:s1", key: "/a.png" }, { slot: "end", key: "/end1.png" }]);
    Spine.settle([{ ...p, episodes: [ee] }], { id: "d3", status: "succeeded", type: "video", result: { url: "/generated/d3.mp4", kind: "video" }, input: { ...dj, link: { ...dj.link, projectId: "p", episodeId: "e" } } });
    assert.equal(C.shotDrafts(ee, withEnd, fr(withEnd)).length, 1);
    const swapped = { ...withEnd, endFrame: { url: "/end2.png" } };
    assert.deepEqual(C.shotDrafts(ee, swapped, fr(swapped)), [], "a swapped last frame hides it");
    assert.deepEqual(C.motionJob(p, ee, withEnd, "", { ...r, route: "frame" }).link.from, [{ slot: "shot:s1", key: "/a.png" }], "a full clip's lineage is unchanged"); }
  // A cast draft (no shot picture) records the pictures it was sent; swapping a character picture hides it (Codex I1 F2).
  {
    const cp = { id: "p", ratio: "16:9", assets: { character: [{ id: "c1", refs: ["/c1.png", "/c2.png"] }] } }, cs = { id: "s2", text: "走", characterIds: ["c1"], seconds: 5 };
    const ce = { id: "e", shots: [cs], steps: [] }, row = C.castMotion(cp, cs, rows).rows.find((r) => r.model.id === MINI);
    const cj = C.motionJob(cp, ce, cs, "", { ...row, route: "cast", draftRun: row.draft });
    assert.deepEqual(cj.link.from, [{ slot: "ref", key: "/c1.png" }, { slot: "ref", key: "/c2.png" }]);
    Spine.settle([{ ...cp, episodes: [ce] }], { id: "d2", status: "succeeded", type: "video", result: { url: "/generated/d2.mp4", kind: "video" }, input: { ...cj, link: { ...cj.link, projectId: "p", episodeId: "e" } } });
    assert.equal(C.shotDrafts(ce, cs, { cast: C.castMotion(cp, cs, rows).rows })[0]?.route, "cast");
    cp.assets.character[0].refs = ["/c9.png", "/c2.png"];
    assert.deepEqual(C.shotDrafts(ce, cs, { cast: C.castMotion(cp, cs, rows).rows }), [], "changed character pictures hide the old cast draft");
    assert.ok(!("from" in C.motionJob(cp, ce, cs, "", { ...row, route: "cast" }).link), "a full cast clip is unchanged");
  }

  // 5. 一鍵成片 never uses a draft: a run with motion on still sends the shot's full 720p clip.
  e.autoRun = { runId: "r", attempt: 0, status: "running", until: "video", budgetTwd: 500, spentTwd: 0, fill: "ai", ratios: ["16:9"], motion: true, prices: { perPictureTwd: 2, perRatioTwd: 10, byShotTwd: {} }, jobIds: ["d1"] };
  e.shots[0].line = "旁白";
  const next = Spine.autoRunNext(projects[0], e, [{ ...job, input: { ...job.input, runId: "r" } }], [], { models: rows, kind: "drawn", twdRate: 32 });
  assert.equal(next.do, "motion");
  assert.deepEqual(next.shots.map((t) => t.shotId), ["s1"], "the draft is not counted as the shot's clip or a try");
  assert.ok(!("draftRun" in next.shots[0]));
  const full = C.motionJob(projects[0], e, e.shots[0], "", { model: byId(next.shots[0].model), route: next.shots[0].route, refs: next.shots[0].refs, seconds: next.shots[0].seconds });
  assert.equal(full.link.target, "shot:s1");
  assert.ok(!("quality" in full.settings), "the run's clip is the full 720p run");
  console.log("PASS a draft is a version of the shot, never its clip; one-click ignores drafts");
})().catch((e) => { console.error(e); process.exit(1); });

// Card P0-G1/A1/B2: 一鍵成片 on the server (backend/auto-run.cjs) with 動起來 -- a whole run with the page closed: AI
// pictures (none bought for a 接上一鏡 shot), videos by style, the joined shot started on the last frame of the shot before,
// then the render and done. Also: no owner = nothing sent; 停止 stops sending inside a step; E005 moves to the next model;
// the budget stops before a step that would pass it.
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const { createAutoRun, runSpent } = require("../backend/auto-run.cjs");
const Spine = require("../shared/episode-spine.js");
const C = require("../shared/story-cast.js");

const models = [
  { id: "gemini-omni-1.2-flash", firstFrame: false, maxImages: 3, available: true, usdPerSec: 0.072, durations: [4, 6, 8], defaultDurationSec: 6, ratios: ["16:9"] },
  { id: "seedance-2-0-mini", firstFrame: true, maxImages: 9, available: true, usdPerSec: 0.09, durations: [4, 5, 6, 8, 10], defaultDurationSec: 5, ratios: ["16:9"] },
  { id: "kling-v4-flash", firstFrame: true, maxImages: 10, available: true, usdPerSec: 0.094, durations: [5, 10], defaultDurationSec: 5, ratios: ["16:9"] },
];

function world({ owner = true, budgetTwd = 500, motion = true, speech = [], fill = "ai", until = "video", stock = {}, status = () => null } = {}) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "vw-autorun-"));
  const shots = [
    { id: "s1", text: "小夜打開窗", line: "夜深了", seconds: 5 },
    { id: "s2", text: "小夜伸手接住星星", line: "星星落下", seconds: 5, continuity: "接上一鏡" },
    { id: "s3", text: "塔羅牌在桌上發光", line: "牌亮了", seconds: 5 },
  ];
  let state = { version: 1, revision: 3, characters: [], assets: [], jobs: [], projects: [
    { id: "p1", title: "深夜的塔羅牌", ratio: "16:9", styleId: "art-d716f30d", customStyle: "", assets: { character: [], scene: [], prop: [] }, settings: {},
      episodes: [{ id: "e1", name: "EP1", shots, steps: [], outputs: [] }] },
  ] };
  Spine.setAutoRun(state.projects, { projectId: "p1", episodeId: "e1", autoRun: { runId: "run-1", until, budgetTwd, fill, ratios: ["16:9"], motion, prices: { perPictureTwd: 2, perRatioTwd: 10, byShotTwd: {} } } });
  const jobs = [], sent = [], vendor = new Map(), polls = [], searches = [], imports = [], statuses = [];
  let writes = 0;
  const api = createAutoRun({
    dataDir,
    getState: () => state,
    commit(fn) { if (!fn(state)) return false; state = { ...state, revision: state.revision + 1 }; writes++; return true; },
    jobs: () => jobs,
    // card G1b: the vendor stub answers like api.cjs refreshOnce writes a job (no answer yet = still running)
    async refresh(job) {
      polls.push(job.id);
      const a = vendor.get(job.providerId);
      if (a === "throw") throw Error("vendor down");
      if (!a) { job.status = "running"; return job; }
      job.status = a.status;
      if (a.error) job.error = a.error;
      if (a.code) job.errorCode = a.code;
      if (a.status === "succeeded") job.result = { url: "/generated/" + job.id + ".mp4", kind: "video", origin: { costUsd: 0.45 } };
      return job;
    },
    async submit(input, identity) {
      assert.equal(identity.userId, "u1", "every job is sent as the run's owner");
      const dup = jobs.find((j) => j.idempotencyKey === input.idempotencyKey);
      if (dup) return dup;
      const { idempotencyKey, retryOf, ...rest } = input;
      const job = { id: "j" + (jobs.length + 1), type: rest.type, input: rest, status: "queued", createdAt: new Date(Date.now() + jobs.length).toISOString(), idempotencyKey };
      if (rest.type === "video" && !rest.operation) job.providerId = "pv-" + job.id; // a vendor clip, polled like api.cjs refreshOnce
      jobs.push(job);
      sent.push(rest);
      return job;
    },
    async lastFrame(url) { return { id: "a-frame-" + url, kind: "image", url: "/generated/frame-of-" + url.split("/").pop() + ".png", origin: { kind: "render", engine: "last-frame", costUsd: 0 } }; },
    templates: [],
    models: () => models,
    speech: () => speech,
    // card R35: the main system's stock search and run-status routes, and the stock import, as api.cjs wires them
    async stockSearch(q, identity) { assert.equal(identity.userId, "u1", "searched as the run's owner"); searches.push(q); return (stock.search || ((x) => "https://videos.pexels.com/" + x.keyword + "-" + searches.length + ".mp4"))(q); },
    async stockImport(input) { imports.push(input); return /frozen/.test(input.url) ? { frozen: true, kind: "video" } : { id: "a-" + imports.length, kind: "video", url: "/media/stock-" + imports.length + ".mp4", name: input.name }; },
    async runStatus(p) { statuses.push(p.id); return status(); },
    twdRate: 32,
    styleRow: () => ({ id: "art-d716f30d" }), // 剪紙 = drawn
    styleText: () => "paper cut",
    sceneModel: () => null,
  });
  if (owner) api.recordOwners(state, { userId: "u1", billingOrgId: "00000000-0000-0000-0000-000000000001" });
  const finish = (pred, kind) => {
    for (const j of jobs.filter((x) => ["queued", "running"].includes(x.status) && pred(x))) {
      j.status = "succeeded";
      j.result = { url: "/generated/" + j.id + (j.type === "video" ? ".mp4" : ".png"), kind: kind || j.type, origin: { costUsd: j.type === "video" ? 0.45 : 0.04 } };
    }
  };
  return { api, jobs, sent, finish, vendor, polls, searches, imports, statuses, get state() { return state; }, get writes() { return writes; }, ep: () => state.projects[0].episodes[0] };
}

(async () => {
  // A whole run, page closed.
  {
    const w = world();
    await w.api.tick();
    assert.deepEqual(w.sent.map((j) => j.shotId), ["s1", "s3"], "pictures for s1 and s3 only: s2 joins s1 and takes its last frame");
    assert.ok(w.sent.every((j) => j.operation === "project-shot" && j.runId === "run-1"));
    w.finish((j) => j.type === "image");
    await w.api.tick();
    const motion1 = w.sent.filter((j) => j.type === "video");
    assert.deepEqual(motion1.map((j) => j.link.shotId), ["s1", "s3"], "s1 and s3 move at once; s2 waits for s1's video");
    assert.ok(motion1.every((j) => j.settings.model === "seedance-2-0-mini"), "drawn style -> Seedance 2.0 Mini (B2)");
    assert.equal(w.ep().shots[1].image, undefined, "no picture was bought for s2");
    w.finish((j) => j.input.link?.shotId === "s1");
    await w.api.tick();
    const s2 = w.ep().shots[1];
    assert.equal(s2.image, "/generated/frame-of-j3.mp4.png", "s2's picture = s1 video's last frame");
    assert.equal(w.ep().steps.at(-1).tool, "last-frame");
    assert.deepEqual(w.ep().steps.at(-1).from, [{ slot: "shot:s1", key: "/generated/j3.mp4" }]);
    const m2 = w.sent.filter((j) => j.type === "video" && j.link.shotId === "s2");
    assert.equal(m2.length, 1, "then s2 moves from that frame");
    assert.deepEqual(m2[0].references.images, [{ url: s2.image }]);
    assert.equal(m2[0].settings.model, "seedance-2-0-mini", "a joined shot uses a first-frame model");
    w.finish((j) => j.type === "video" && !j.input.operation);
    await w.api.tick();
    const render = w.sent.filter((j) => j.operation === "quick-render");
    assert.equal(render.length, 1, "every shot has its video: the cut is sent");
    assert.deepEqual(render[0].settings.scenes.map((s) => s.url), ["/generated/j3.mp4", "/generated/j5.mp4", "/generated/j4.mp4"]);
    w.finish((j) => j.input.operation === "quick-render");
    await w.api.tick();
    assert.equal(w.ep().autoRun.status, "done");
    const spent = runSpent(w.ep().autoRun, w.jobs, 32, models);
    assert.equal(spent, Math.round((2 * 0.04 * 32 + 3 * 0.45 * 32 + 10) * 100) / 100, "spend = actual costs + the render's price");
    // A second tick of a finished run sends nothing.
    const before = w.sent.length;
    await w.api.tick();
    assert.equal(w.sent.length, before);
  }
  // Card R35 素材補位在主機跑: a 圖庫 run to drafts finishes with the page closed -- each shot's clip searched and imported
  // here as the run's owner (a frozen clip skipped for the next one), then the cut, then the drafts row read here; nothing
  // is sent by the page any more.
  {
    let row = { lifecycleStage: "produce", lastError: null, autoBudget: { runId: "run-1", spentTwd: 30 } };
    const w = world({ motion: false, fill: "stock-video", until: "drafts", status: () => row,
      stock: { search: (q) => (q.excludeUrls.length ? "https://videos.pexels.com/ok-" + q.keyword + ".mp4" : "https://videos.pexels.com/frozen-" + q.keyword + ".mp4") } });
    await w.api.tick();
    assert.deepEqual(w.searches.map((q) => [q.keyword, q.kind, q.ratio, q.excludeUrls.length]),
      [["小夜打開窗", "video", "16x9", 0], ["小夜打開窗", "video", "16x9", 1], ["小夜伸手接住星星", "video", "16x9", 0], ["小夜伸手接住星星", "video", "16x9", 1], ["塔羅牌在桌上發光", "video", "16x9", 0], ["塔羅牌在桌上發光", "video", "16x9", 1]],
      "each shot: the frozen clip is skipped, the next one excluding it is taken");
    assert.ok(w.imports.every((x) => x.checkFreeze === true), "clips are checked for frozen stretches");
    assert.deepEqual(w.ep().shots.map((s) => s.video), ["/media/stock-2.mp4", "/media/stock-4.mp4", "/media/stock-6.mp4"], "the clips are on the shots");
    assert.equal(w.ep().steps.filter((x) => x.tool === "stock").length, 3);
    assert.equal(w.state.assets.length, 3, "each clip is in the library");
    assert.equal(w.sent.filter((j) => j.operation === "project-shot").length, 0, "no paid picture for a 圖庫 run");
    const render = w.sent.filter((j) => j.operation === "quick-render");
    assert.equal(render.length, 1, "then the cut");
    w.finish((j) => j.input.operation === "quick-render");
    await w.api.tick();
    assert.equal(w.ep().autoRun.status, "running", "drafts not ready yet: still running");
    assert.equal(w.statuses.length, 1, "a drafts row not ready is read once a tick, not again at once");
    row = { ...row, lifecycleStage: "measure", autoBudget: { runId: "run-1", spentTwd: 33 } };
    await w.api.tick();
    assert.deepEqual([w.ep().autoRun.status, w.ep().autoRun.spentTwd], ["done", 33], "drafts done: the run ends with the main system's spend");
    // The main system's stop reason stops the run at 草稿.
    const x = world({ motion: false, fill: "stock-photo", until: "drafts", status: () => ({ lifecycleStage: "produce", lastError: "審片沒過", autoBudget: { runId: "run-1" } }) });
    await x.api.tick();
    assert.deepEqual(x.searches.map((q) => q.kind), ["photo", "photo", "photo"], "a photo run asks pictures once each");
    x.finish((j) => j.input.operation === "quick-render");
    await x.api.tick();
    assert.deepEqual([x.ep().autoRun.status, x.ep().autoRun.stop.step], ["stopped", "drafts"]);
    assert.match(x.ep().autoRun.stop.detail, /審片沒過/, "the main system's words kept as the error text, as the page did");
    // Critic R35: a long description is cut to what the search takes; a stop while a clip is searched lands nothing on the
    // shot (the person's own picture would never be overwritten).
    let y;
    y = world({ motion: false, fill: "stock-photo", stock: { search: (q) => { y.api.stopRun({ projectId: "p1", episodeId: "e1", runId: "run-1" }); return "https://images.pexels.com/" + q.keyword.length + ".jpg"; } } });
    y.ep().shots[0].text = "長".repeat(300);
    await y.api.tick();
    assert.equal(y.searches[0].keyword.length, 200, "keyword cut to 200 characters");
    assert.deepEqual([y.ep().autoRun.status, y.ep().shots[0].image, y.state.assets.length], ["stopped", undefined, 0], "stopped during the search: nothing lands");
    // One writer per step: the page sends no step of a run any more.
    const page = fs.readFileSync(path.join(__dirname, "../scripts/projects-0.js"), "utf8"),
      drive = page.match(/async function driveAutoRuns\(\) \{[\s\S]*?\n\}/)[0];
    assert.doesNotMatch(drive, /autoRunNext|stockShot|\/api\/video\/projects/, "driveAutoRuns only wakes the host and reads state");
    assert.doesNotMatch(page, /function autoRunStep|圖庫補畫面要開著頁面/);
  }
  // Card E3b 配台詞: two lines spoken by characters are voiced by the run in their voices, once each, before the cut (the
  // render plays them); a rerun voices none; a cap too low for them stops at 配台詞 with the reason.
  {
    const speech = [
      { id: "gemini-3.8-flash-lite-tts", available: true, styled: true, price: { usd: 0.3, unit: "分鐘", estimate: true } },
      { id: "eleven_multilingual_v2", available: true, price: { usd: 0.1, unit: "千字" } },
    ];
    const cast = (w, budgetTwd) => {
      const p = w.state.projects[0], e = p.episodes[0];
      p.assets.character = [
        { id: "c1", name: "小夜", voice: { model: "gemini-3.8-flash-lite-tts", voice: "Leda", emotion: "輕聲" } },
        { id: "c2", name: "店長", voice: { model: "eleven_multilingual_v2", voice: "JBFqnCBsd6RMkjVDRZzb", emotion: "" } },
      ];
      Object.assign(e.shots[0], { image: "/s1.png", characterIds: ["c1"], speaker: "c1" });
      Object.assign(e.shots[1], { image: "/s2.png", continuity: "" });
      Object.assign(e.shots[2], { image: "/s3.png", characterIds: ["c2"], speaker: "c2" });
      if (budgetTwd !== undefined) e.autoRun.budgetTwd = budgetTwd;
    };
    const voiced = (w) => w.sent.filter((j) => j.operation === "voice");
    const w = world({ motion: false, speech });
    cast(w);
    await w.api.tick();
    const lines = voiced(w);
    assert.deepEqual(lines.map((j) => [j.link.target, j.speechModel, j.voice, j.prompt]), [["voice:s1", "gemini-3.8-flash-lite-tts", "Leda", "夜深了"], ["voice:s3", "eleven_multilingual_v2", "JBFqnCBsd6RMkjVDRZzb", "牌亮了"]],
      "both character lines voiced in their own voice; the narrator's line (s2) is not");
    assert.equal(lines[0].instructions, "輕聲", "the emotion goes to a row that speaks one");
    assert.ok(lines.every((j) => j.runId === "run-1"), "charged to the run");
    assert.equal(w.sent.filter((j) => j.operation === "quick-render").length, 0, "the cut waits for the voices");
    const voiceTwd = Math.round(((0.3 * 3) / 180) * 32 * 100) / 100 + Math.round(((0.1 * 3) / 1000) * 32 * 100) / 100;
    assert.equal(w.ep().autoRun.spentTwd, Math.round(voiceTwd * 100) / 100, "priced in the run's budget before they are made");
    for (const j of w.jobs.filter((x) => x.input.operation === "voice")) Object.assign(j, { status: "succeeded", costUsd: 0.004, result: { url: "/generated/" + j.id + ".mp3", kind: "audio" } });
    await w.api.tick();
    // Codex E3b r2: the cut sends each voice as a main-system asset id; a clip still being registered (api.cjs P6.10) is waited for.
    assert.equal(w.sent.filter((j) => j.operation === "quick-render").length, 0, "voices made but not registered yet: the cut waits");
    for (const j of w.jobs.filter((x) => x.input.operation === "voice")) j.result.assetId = "asset-" + j.id;
    await w.api.tick();
    assert.equal(voiced(w).length, 2, "each line voiced once");
    const render = w.sent.filter((j) => j.operation === "quick-render");
    assert.equal(render.length, 1);
    assert.deepEqual(render[0].settings.scenes.map((x) => x.voiceUrl ?? null), ["/generated/j1.mp3", null, "/generated/j2.mp3"], "the cut plays each line in its voice");
    w.finish((j) => j.input.operation === "quick-render");
    await w.api.tick();
    assert.equal(w.ep().autoRun.status, "done");
    assert.equal(runSpent(w.ep().autoRun, w.jobs, 32, models, speech), Math.round((2 * 0.004 * 32 + 10) * 100) / 100, "spend = what the voices really cost + the render");
    // A rerun of the same episode: the lines and voices are unchanged, so nothing is voiced (or charged) again.
    Spine.setAutoRun(w.state.projects, { projectId: "p1", episodeId: "e1", autoRun: { runId: "run-2", until: "video", budgetTwd: 500, fill: "ai", ratios: ["16:9"], prices: { perPictureTwd: 2, perRatioTwd: 10, byShotTwd: {} } } });
    w.api.recordOwners(w.state, { userId: "u1" });
    await w.api.tick();
    assert.equal(voiced(w).length, 2, "rerun voices none");
    assert.equal(w.sent.filter((j) => j.operation === "quick-render" && j.runId === "run-2").length, 1, "and goes straight to the cut");
    // A cap below the voices: stops at 配台詞 with the reason, nothing sent.
    const low = world({ motion: false, speech, budgetTwd: 0.1 });
    cast(low);
    await low.api.tick();
    assert.equal(voiced(low).length, 0);
    assert.deepEqual([low.ep().autoRun.status, low.ep().autoRun.stop.step, low.ep().autoRun.stop.reason], ["stopped", "voice", "已到上限 NT$0.1，下一步要 NT$0.17"]);
    assert.equal(Spine.AUTO_RUN_STEP.voice, "配台詞", "the banner names the step");
  }
  // Card B3: a clip the host's person check calls low (person changed, or a picture in the picture) is made once more
  // the same way, under the cap, marked with why and its price; the joined shot waits for the new clip; low again stops
  // the run for a person (never a third clip); 從這裡繼續 keeps that clip and goes on.
  {
    const w = world(), low = (shotId, check) => { for (const j of w.jobs) if (j.input.link?.shotId === shotId && j.type === "video" && j.status === "succeeded" && !j.result.personCheck) j.result.personCheck = check; };
    await w.api.tick();
    w.finish((j) => j.type === "image");
    await w.api.tick();
    w.finish((j) => j.input.link?.shotId === "s1");
    low("s1", { same: false, pip: false, changes: "髮色變了" });
    await w.api.tick();
    const s1 = () => w.jobs.filter((j) => j.type === "video" && j.input.link?.shotId === "s1");
    assert.equal(s1().length, 2, "one re-make of the low clip");
    const [first, again] = s1();
    assert.deepEqual(again.input.regen, { from: first.id, reason: "髮色變了", label: "seedance-2-0-mini", usd: 0.45, estimate: false });
    assert.match(again.idempotencyKey, /^run-1:regen:s1:/, "its own key: the first clip's key would only return the first clip");
    assert.deepEqual([again.input.settings, again.input.references], [first.input.settings, first.input.references], "same model, seconds and references");
    assert.equal(w.ep().shots[1].image, undefined, "s2 (接上一鏡) does not take the low clip's last frame");
    assert.equal(C.shotJobs(w.jobs, ["s1"]).s1.video.regen.reason, "髮色變了", "the shot card says 自動重生 1 次 and why");
    assert.equal(runSpent(w.ep().autoRun, w.jobs, 32, models), Math.round((2 * 0.04 * 32 + 2 * 0.45 * 32 + 0.45 * 32) * 100) / 100, "the re-make counts in the run's spend");
    w.finish((j) => j.id === again.id);
    low("s1", { same: true, pip: true, changes: "右上角有角色設定圖" });
    await w.api.tick();
    const stop = w.ep().autoRun;
    assert.equal(stop.status, "stopped");
    assert.match(stop.stop.reason, /第 1 個鏡頭自動重生 1 次後仍不一致：右上角有角色設定圖/);
    assert.equal(stop.stop.jobId, again.id);
    assert.equal(s1().length, 2, "never a third clip");
    Spine.setAutoRun(w.state.projects, { projectId: "p1", episodeId: "e1", autoRun: { ...stop, status: "running", attempt: (stop.attempt || 0) + 1, stop: null } });
    await w.api.tick();
    assert.equal(s1().length, 2, "從這裡繼續 keeps the clip");
    assert.equal(w.ep().shots[1].image, "/generated/frame-of-" + again.id + ".mp4.png", "s2 starts on the kept clip's last frame");
  }
  // B3: the re-make is priced against the cap before it is sent: over the cap = stop, nothing sent.
  {
    const w = world({ budgetTwd: 40 });
    await w.api.tick();
    w.finish((j) => j.type === "image");
    await w.api.tick();
    w.finish((j) => j.input.link?.shotId === "s1");
    w.jobs.find((j) => j.input.link?.shotId === "s1" && j.type === "video").result.personCheck = { same: false, pip: false, changes: "臉變了" };
    await w.api.tick();
    assert.equal(w.jobs.filter((j) => j.type === "video" && j.input.link?.shotId === "s1").length, 1, "no re-make past the cap");
    assert.equal(w.ep().autoRun.status, "stopped");
    assert.match(w.ep().autoRun.stop.reason, /已到上限 NT\$40，下一步要 NT\$14\.4/);
  }
  // No owner: the server does not move the run (the page's wake records one).
  {
    const w = world({ owner: false });
    await w.api.tick();
    assert.equal(w.sent.length, 0);
    w.api.recordOwners(w.state, { userId: "u1" });
    await w.api.tick();
    assert.equal(w.sent.length, 2);
  }
  // 停止 from the page: written on the server; later ticks send nothing.
  {
    const w = world();
    await w.api.tick();
    assert.equal(w.api.stopRun({ projectId: "p1", episodeId: "e1", runId: "run-1" }), true);
    assert.equal(w.ep().autoRun.status, "stopped");
    assert.equal(w.ep().autoRun.stop.reason, "已手動停止");
    w.finish((j) => j.type === "image");
    await w.api.tick();
    assert.equal(w.sent.filter((j) => j.type === "video").length, 0, "nothing after a stop");
    assert.equal(w.api.stopRun({ projectId: "p1", episodeId: "e1", runId: "other" }), false, "another run's stop changes nothing");
  }
  // E005: Seedance refused the shot's picture -> the next try of that shot goes to the next model, no stop.
  {
    const w = world();
    await w.api.tick();
    w.finish((j) => j.type === "image");
    await w.api.tick();
    const s3 = w.jobs.find((j) => j.type === "video" && j.input.link.shotId === "s3");
    // The stored job = what the real vendor module answers for this failure (the plain sentence and its code).
    const answer = await require("../backend/replicate-video.cjs").status({ id: "x", model: s3.input.settings.model, env: { REPLICATE_API_TOKEN: "t" },
      fetchImpl: async () => ({ ok: true, json: async () => ({ status: "failed", error: "The input or output was flagged as sensitive. (E005)" }) }) });
    s3.status = "failed";
    s3.error = answer.error;
    s3.errorCode = answer.code;
    await w.api.tick();
    const retry = w.sent.filter((j) => j.type === "video" && j.link.shotId === "s3");
    assert.equal(retry.length, 2);
    assert.equal(retry[1].settings.model, "kling-v4-flash", "refused model skipped");
    assert.equal(w.ep().autoRun.status, "running");
    assert.equal(retry[1].resend.from, "seedance-2-0-mini");
    assert.equal(retry[1].resend.usd, 0.47, "the new model's price: 0.094 x 5 s");
    // Once only: the resent clip failing with a known error stops too. Any other failure stops the run at that shot, with the job to look at.
    const k = w.jobs.find((j) => j.input.settings?.model === "kling-v4-flash");
    k.status = "failed";
    k.error = "refused again";
    k.errorCode = "refused";
    await w.api.tick();
    assert.equal(w.ep().autoRun.status, "stopped");
    assert.equal(w.ep().autoRun.stop.step, "motion");
    assert.equal(w.ep().autoRun.stop.jobId, k.id);
  }
  // G1b: page closed, nobody polls -- the server asks the vendor itself; a clip the vendor finished lands and the run goes on.
  {
    const w = world();
    await w.api.tick();
    w.finish((j) => j.type === "image");
    await w.api.tick();
    const clip = (shotId) => w.jobs.find((j) => j.providerId && j.input.link.shotId === shotId);
    await w.api.tick();
    assert.equal(clip("s1").status, "running", "no vendor answer yet: still running, asked again next round");
    assert.ok(w.polls.includes(clip("s1").id) && w.polls.includes(clip("s3").id), "every unfinished vendor clip of the run is asked");
    w.vendor.set(clip("s1").providerId, { status: "succeeded" });
    w.vendor.set(clip("s3").providerId, "throw"); // one vendor answer failing does not stop the round
    await w.api.tick();
    assert.equal(clip("s1").status, "succeeded");
    assert.equal(w.ep().shots[0].video, "/generated/" + clip("s1").id + ".mp4", "the finished clip landed on its shot with no page");
    assert.equal(w.ep().shots[1].image, "/generated/frame-of-" + clip("s1").id + ".mp4.png", "and the next step ran from it");
    assert.equal(w.ep().autoRun.status, "running");
    // only this run's episodes: a job linked to an episode with no running run is the open page's to poll
    const other = { id: "jx", type: "video", providerId: "pv-x", status: "running", input: { link: { projectId: "p9", episodeId: "e9" } } };
    w.jobs.push(other);
    await w.api.tick();
    assert.ok(!w.polls.includes("jx"));
  }
  // G1b + H2: a clip the vendor refused while nobody watched -- its failure (error + errorCode) is read by the server's own
  // poll and acted on in that same round, before the job is a terminal record any history cleanup could drop.
  {
    const w = world();
    await w.api.tick();
    w.finish((j) => j.type === "image");
    await w.api.tick();
    const s3 = w.jobs.find((j) => j.providerId && j.input.link.shotId === "s3");
    w.vendor.set(s3.providerId, { status: "failed", error: "這張圖被供應商判為敏感內容（E005）", code: "sensitive" });
    const sentBefore = w.sent.length;
    await w.api.tick();
    assert.equal(s3.status, "failed");
    assert.equal(s3.errorCode, "sensitive", "the failure was read from the vendor");
    const resend = w.sent.slice(sentBefore).filter((j) => j.type === "video" && j.link.shotId === "s3");
    assert.equal(resend.length, 1, "the same round sent the one resend (H2) from it");
    assert.equal(resend[0].resend.from, "seedance-2-0-mini");
    // history cleanup drops the failed record afterwards: the decision is already made and is not repeated
    w.jobs.splice(w.jobs.indexOf(s3), 1);
    await w.api.tick();
    assert.equal(w.sent.filter((j) => j.type === "video" && j.link.shotId === "s3").length, 2, "no second resend after cleanup");
    assert.equal(w.ep().autoRun.status, "running");
  }
  // Budget: a motion step that would pass the limit stops before sending.
  {
    const w = world({ budgetTwd: 10 });
    await w.api.tick();
    w.finish((j) => j.type === "image");
    await w.api.tick();
    assert.equal(w.ep().autoRun.status, "stopped");
    assert.match(w.ep().autoRun.stop.reason, /已到上限 NT\$10/);
    assert.equal(w.sent.filter((j) => j.type === "video").length, 0);
  }
  // Motion off: the old run (pictures, then the cut) with no video sent; s2 gets its own picture.
  {
    const w = world({ motion: false });
    await w.api.tick();
    assert.deepEqual(w.sent.map((j) => j.shotId), ["s1", "s2", "s3"]);
  }
  // B2: a photo style recommends Gemini when the shot has cast pictures, else a first-frame model.
  {
    assert.equal(C.styleKind({ id: "video-cinematic" }, ""), "photo");
    assert.equal(C.styleKind({ id: "art-d716f30d" }, ""), "drawn");
    assert.equal(C.styleKind({ id: "legacy-8" }, "寫實攝影，自然光"), "photo", "自訂 style read by its words");
    const p = { ratio: "16:9", assets: { character: [{ id: "c1", name: "小夜", refs: ["/a.png", "/b.png"] }] } },
      e = { shots: [{ id: "x", image: "/x.png", seconds: 5, characterIds: ["c1"] }, { id: "y", image: "/y.png", seconds: 5 }] };
    assert.equal(C.autoMotion(p, e, 0, models, "photo").model.id, "gemini-omni-1.2-flash");
    assert.equal(C.autoMotion(p, e, 0, models, "photo").route, "cast");
    assert.equal(C.autoMotion(p, e, 1, models, "photo").model.id, "kling-v4-flash", "no cast pictures: start from the picture");
    assert.equal(C.recommendedMotion("drawn", models, "frame").id, "seedance-2-0-mini");
    // L4 筆電 (free, needs a last frame) is never the automatic pick: the runner sets no 尾幀.
    const laptop = { id: "laptop-wan", firstFrame: true, lastFrame: true, lastFrameRequired: true, maxImages: 1, available: true, usdPerSec: 0, durations: [5], defaultDurationSec: 5 };
    assert.equal(C.recommendedMotion("drawn", [laptop, ...models], "frame").id, "seedance-2-0-mini");
    assert.equal(C.autoMotion(p, e, 1, [laptop], "drawn"), null, "only a last-frame model: nothing picked");
  }
  // C1: the camera sentence goes into the video prompt, after the style, never into the picture prompt.
  {
    const p = { ratio: "16:9", assets: {} }, shot = { id: "z", text: "小夜走向窗", camera: "推", image: "/z.png" };
    const v = C.motionPrompt(p, {}, shot, "paper cut", "frame");
    assert.ok(v.indexOf("Art style") < v.indexOf("dolly in") && v.indexOf("dolly in") < v.indexOf("小夜走向窗"));
    assert.ok(!C.shotPrompt(p, {}, shot, "paper cut").includes("dolly"));
  }
  // W19 wired: the run keeps 配樂 and 原生音效 and the server's cut carries them; a bad value is dropped, not sent.
  {
    const run = Spine.normalizeAutoRun({ until: "video", budgetTwd: 10, fill: "ai", ratios: ["16:9"], prices: { perPictureTwd: 0, perRatioTwd: 1 }, music: { libraryId: "m001" }, nativeSound: "keep" });
    assert.deepEqual(run.music, { libraryId: "m001" });
    assert.equal(run.nativeSound, "keep");
    const bad = Spine.normalizeAutoRun({ until: "video", budgetTwd: 10, fill: "ai", ratios: ["16:9"], prices: { perPictureTwd: 0, perRatioTwd: 1 }, music: { libraryId: "../x" }, nativeSound: "loud" });
    assert.equal(bad.music, undefined);
    assert.equal(bad.nativeSound, undefined);
    const w = world({ motion: false });
    w.ep().autoRun.music = { libraryId: "m002" };
    w.ep().autoRun.nativeSound = "off";
    await w.api.tick();
    w.finish((j) => j.type === "image");
    await w.api.tick();
    const r = w.sent.find((j) => j.operation === "quick-render");
    assert.deepEqual(r.settings.music, { libraryId: "m002" });
    assert.equal(r.settings.nativeSound, "off");
    const plain = Spine.quickRenderJobs({ id: "p", title: "t" }, { id: "e", shots: [] }, { ratios: ["16:9"] })[0].settings;
    assert.ok(!("music" in plain) && !("nativeSound" in plain), "an old run sends neither (server reads missing as off)");
  }
  // B1: 近景 puts the 表情表 right after the main picture, 遠景／中景 the 三視圖; other sizes keep the order.
  {
    const c = { id: "c1", refs: ["/main.png", "/turn.png", "/face.png", "/r1.png"], sheets: { turnaround: "/turn.png", expressions: "/face.png" } },
      p = { assets: { character: [c] } }, refs = (size) => C.shotReferences(p, { characterIds: ["c1"], shotSize: size }).map((r) => r.url);
    assert.deepEqual(refs("近景"), ["/main.png", "/face.png", "/turn.png", "/r1.png"]);
    assert.deepEqual(refs("遠景"), ["/main.png", "/turn.png", "/face.png", "/r1.png"]);
    assert.deepEqual(refs("中景"), ["/main.png", "/turn.png", "/face.png", "/r1.png"]);
    assert.deepEqual(refs("俯角"), c.refs);
    assert.deepEqual(C.shotReferences({ assets: { character: [{ id: "c1", refs: ["/m.png"] }] } }, { characterIds: ["c1"], shotSize: "近景" }).map((r) => r.url), ["/m.png"], "no sheets: unchanged");
  }
  // A2: AI 分鏡's 景別／運鏡／接法 are kept only when they are chips; the first shot never joins.
  {
    assert.deepEqual(C.directorPicks({ shotSize: "近景", camera: "推", continuity: "接上一鏡" }, 1), { shotSize: "近景", camera: "推", continuity: "接上一鏡" });
    assert.deepEqual(C.directorPicks({ shotSize: "特寫", camera: "zoom", continuity: "接上一鏡" }, 0), {});
    const api = require("node:fs").readFileSync(require("node:path").join(__dirname, "../backend/api.cjs"), "utf8");
    assert.match(api, /\.\.\.StoryCast\.directorPicks\(s, i\)/, "/director/shots maps every shot through directorPicks");
  }
  // Live 2026-12-03: G1 moved the runner off the page and took STOP_STEP with it; a stopped run then blanked the whole
  // projects page (ReferenceError in autoRunBanner). Every UPPER_CASE constant the page scripts index or call
  // (NAME[ / NAME. / NAME( ) is declared in them or is a known global.
  {
    const fs = require("node:fs"), path = require("node:path");
    const globals = ["JSON", "URL", "DOMPurify"];
    for (const f of ["scripts/projects-0.js", "scripts/characters-0.js"]) {
      const src = fs.readFileSync(path.join(__dirname, "..", f), "utf8").replace(/(^|[^:])\/\/.*$/gm, "$1"); // comments out
      const used = new Set([...src.matchAll(/(?<![.\w$])([A-Z][A-Z0-9_]{2,})(?=\s*[[.(])/g)].map((m) => m[1]));
      const missing = [...used].filter((n) => !globals.includes(n) && !new RegExp("(?:const|let|var|function)\\s+" + n + "\\b|(?:^|[{,\\s])" + n + "\\s*(?:[,}]|=(?!=))", "m").test(src));
      assert.deepEqual(missing, [], f + ": undeclared constants");
    }
  }
  console.log("p0 auto-run ok");
})().catch((e) => { console.error(e); process.exit(1); });

// Card I3 每集成本表 (agency-os/handoffs/2026-11-29-video-story-consistency/briefs/P2.md L3): one table per episode --
// step, shot, model, NT$ -- from the run's own job ledger (EpisodeSpine.runLedger), the rule the budget stop reads
// (backend/auto-run.cjs runSpent = its total). Fixed jobs, no vendor, no page server.
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const Spine = require("../shared/episode-spine.js");
const { runSpent, createAutoRun } = require("../backend/auto-run.cjs");
const os = require("node:os"), path = require("node:path");

const RATE = 32;
const models = [{ id: "seedance-2-0-mini", label: "Seedance 2.0 Mini", usdPerSec: 0.045 }];
const speech = [{ id: "eleven_multilingual_v2", label: "ElevenLabs 語音", available: true, price: { usd: 0.1, unit: "千字" } }];
const run = { runId: "r1", budgetTwd: 200, spentTwd: 0, baseSpentTwd: 3, prices: { perPictureTwd: 2, perRatioTwd: 10, byShotTwd: { s2: 4 } } };
const e = { id: "e1", shots: [{ id: "s1" }, { id: "s2" }, { id: "s3" }] };
const shot = (id, shotId, status, extra = {}) => ({ id, type: "image", status, input: { runId: "r1", operation: "project-shot", shotId, settings: {} }, ...extra });
const clip = (id, shotId, status, extra = {}) => ({ id, type: "video", status, input: { runId: "r1", link: { target: "shot:" + shotId }, settings: { model: "seedance-2-0-mini", duration: 5 } }, ...extra });
const render = (id, status, extra = {}) => ({ id, type: "video", status, input: { runId: "r1", operation: "quick-render", settings: { ratio: "16:9" } }, ...extra });
const jobs = [
  shot("j1", "s1", "succeeded", { result: { origin: { costUsd: 0.04, model: "gpt-image-2" } } }), // real cost 1.28
  shot("j2", "s2", "succeeded"), // no cost recorded: the shot's quote 4
  shot("j3", "s3", "failed", { error: { message: "供應商拒絕（E005）" } }), // failed before billing: 0
  clip("j4", "s1", "succeeded", { result: { origin: { costUsd: 0.45 } } }), // 14.4
  clip("j5", "s2", "failed", { error: "flagged as sensitive" }), // vendor never ran: 0
  clip("j6", "s3", "failed", { finishing: { origin: { costUsd: 0.225 } } }), // ran, then failed: 7.2
  clip("j7", "s3", "running"), // estimate 0.045 x 5 x 32 = 7.2
  render("j8", "failed", { error: "主系統拒絕快速輸出" }), // never taken: 0
  render("j9", "succeeded", { retryOf: "j8x" }), // reuses a finished render: 0
  render("j10", "failed", { quickRenderJobId: "remote-1" }), // main system took it: quote 10
  render("j11", "succeeded", { quickRenderJobId: "remote-2" }), // quote 10
  shot("j12", "s3", "failed", { input: { runId: "r1", operation: "project-shot", shotId: "s3", settings: { imageModel: "nb" } }, finishing: { kind: "scene-image", costUsd: 0.1 } }), // next-admin charged, then the download failed: 3.2
  shot("j13", "s2", "failed", { finishing: { kind: "scene-image" } }), // charged, cost unknown: the shot's quote 4
  shot("j1", "s1", "succeeded", { result: { origin: { costUsd: 0.04 } } }), // the same job listed twice: counted once
  { id: "x", type: "image", status: "succeeded", input: { runId: "other", operation: "project-shot", shotId: "s1" } }, // another run
];

// 1. Rows and total for fixed jobs.
{
  const l = Spine.runLedger(run, jobs, RATE, models, e);
  assert.deepEqual(l.rows.map((r) => [r.step, r.shot, r.twd]), [
    ["earlier", null, 3], ["fill", 1, 1.28], ["fill", 2, 4], ["fill", 3, 0], ["motion", 1, 14.4], ["motion", 2, 0], ["motion", 3, 7.2],
    ["motion", 3, 7.2], ["render", null, 0], ["render", null, 0], ["render", null, 10], ["render", null, 10], ["fill", 3, 3.2], ["fill", 2, 4]]);
  assert.equal(l.totalTwd, 3 + 1.28 + 4 + 14.4 + 7.2 + 7.2 + 10 + 10 + 3.2 + 4);
  assert.equal(l.totalTwd, Math.round(l.rows.reduce((n, r) => n + r.twd, 0) * 100) / 100, "the total is the rows' sum");
  assert.equal(runSpent(run, jobs, RATE, models), l.totalTwd, "the budget stop reads the same total");
  assert.equal(l.rows[1].model, "gpt-image-2");
  assert.equal(l.rows[4].model, "Seedance 2.0 Mini");
  console.log("PASS rows and total match for fixed jobs; runSpent = the ledger's total");
}

// 2. A failed or refunded job shows NT$0 and why; one that billed shows what it cost.
{
  const by = Object.fromEntries(Spine.runLedger(run, jobs, RATE, models, e).rows.filter((r) => r.jobId).map((r) => [r.jobId, r]));
  assert.match(by.j3.note, /^失敗，未計費：供應商拒絕（E005）/);
  assert.match(by.j5.note, /^失敗，供應商沒有執行，未計費：flagged as sensitive/);
  assert.match(by.j8.note, /^主系統沒有受理，未計費/);
  assert.equal(by.j9.note, "沿用前一次已完成的輸出，不再計費");
  assert.match(by.j6.note, /供應商已執行，照實計/);
  assert.match(by.j12.note, /供應商已執行，照實計/, "a charged-then-failed picture is never shown as free");
  assert.equal(by.j13.twd, 4);
  assert.match(by.j7.note, /進行中/);
  assert.equal(by.j1.note, "實際花費");
  console.log("PASS failed/refunded jobs are NT$0 with the reason");
}

// 3. The page's table: same rows, total = 已用 (main-system spend above the rows is one 其他 row), no hex, no dropdown.
{
  const page = fs.readFileSync(require.resolve("../scripts/projects-0.js"), "utf8");
  const fn = (name) => page.match(new RegExp(`function ${name}\\([^)]*\\) \\{[\\s\\S]*?\\n\\}`))[0];
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const ctx = vm.createContext({
    EpisodeSpine: Spine, esc, runJobsNow: jobs, VideoWorkbench: { capabilities: { twdRate: RATE } },
    VideoWorkbenchVideoModels: { list: () => models }, VideoWorkbenchProviders: { rows: () => speech }, VideoWorkbenchTwd: (n) => "NT$" + n, VideoWorkbenchMoneyText: (t) => t,
  });
  vm.runInContext("let costOpen = false;\n" + page.match(/const COST_STEP = [^\n]+/)[0] + "\n" + fn("costTable") + "\nthis.costTable = costTable;", ctx);
  const total = Spine.runLedger(run, jobs, RATE, models, e).totalTwd;
  let html = ctx.costTable({ ...e, autoRun: { ...run, spentTwd: total } });
  assert.equal((html.match(/data-cost-row=/g) || []).length, 14, "one row per ledger row");
  assert.match(html, new RegExp(`data-cost-total>NT\\$${total}<`));
  assert.ok(!/data-cost-row="other"/.test(html), "spend = rows: no 其他 row");
  html = ctx.costTable({ ...e, autoRun: { ...run, spentTwd: total + 5 } });
  assert.match(html, /data-cost-row="other"[\s\S]*?NT\$5</, "what the main system recorded itself (drafts) is one row");
  assert.match(html, new RegExp(`data-cost-total>NT\\$${Math.round((total + 5) * 100) / 100}<`), "the table's total = 已用");
  assert.doesNotMatch(html, /#[0-9a-fA-F]{3,8}\b/, "no hex colours");
  assert.doesNotMatch(html, /<select/i, "no dropdowns");
  assert.equal(ctx.costTable({ ...e }), "", "no run: no table");
  assert.match(page, /\$\{autoRunBanner\(e\)\}\$\{costTable\(e\)\}/, "drawn under the run's banner on the episode page");
  console.log("PASS the page draws the same rows; total = 已用; no hex, no dropdown");
}

// 5. Card E3b 配台詞: the run's voice jobs are rows of the same table (step "voice", shot, voice model): what api.cjs wrote
// on job.costUsd, else the row's quote; a failed one NT$0 with the reason. The page's total still equals 已用.
{
  const voice = (id, shotId, status, extra = {}) => ({ id, type: "audio", status, input: { runId: "r1", operation: "voice", speechModel: "eleven_multilingual_v2", prompt: "牌亮了", link: { target: "voice:" + shotId } }, ...extra });
  const vjobs = [voice("v1", "s1", "succeeded", { costUsd: 0.004 }), voice("v2", "s3", "running"), voice("v3", "s2", "failed", { error: "額度用完" })];
  const l = Spine.runLedger({ ...run, baseSpentTwd: 0 }, vjobs, RATE, models, e, speech);
  assert.deepEqual(l.rows.map((r) => [r.step, r.shot, r.model, r.twd]), [["voice", 1, "ElevenLabs 語音", 0.13], ["voice", 3, "ElevenLabs 語音", 0.01], ["voice", 2, "ElevenLabs 語音", 0]]);
  assert.deepEqual(l.rows.map((r) => r.note), ["實際花費", "進行中，依報價先算", "失敗，未計費：額度用完"]);
  assert.equal(runSpent({ ...run, baseSpentTwd: 0 }, vjobs, RATE, models, speech), l.totalTwd, "the budget stop reads the same total");
  const page = fs.readFileSync(require.resolve("../scripts/projects-0.js"), "utf8");
  const fn = page.match(/function costTable\([^)]*\) \{[\s\S]*?\n\}/)[0];
  const ctx = vm.createContext({ EpisodeSpine: Spine, esc: (x) => String(x ?? ""), runJobsNow: vjobs, VideoWorkbench: { capabilities: { twdRate: RATE } },
    VideoWorkbenchVideoModels: { list: () => models }, VideoWorkbenchProviders: { rows: () => speech }, VideoWorkbenchTwd: (n) => "NT$" + n, VideoWorkbenchMoneyText: (t) => t });
  vm.runInContext("let costOpen = false;\n" + page.match(/const COST_STEP = [^\n]+/)[0] + "\n" + fn + "\nthis.costTable = costTable;", ctx);
  const html = ctx.costTable({ ...e, autoRun: { ...run, baseSpentTwd: 0, spentTwd: l.totalTwd } });
  assert.equal((html.match(/data-cost-row="voice"/g) || []).length, 3, "the voice lines are in the table");
  assert.match(html, /<td>配台詞<\/td>/, "named 配台詞");
  assert.match(html, new RegExp(`data-cost-total>NT\\$${l.totalTwd}<`), "the table's total = 已用");
  assert.ok(!/data-cost-row="other"/.test(html), "no 其他 row: the voices are the spend");
  console.log("PASS E3b voice lines are ledger rows; total = 已用");
}

// 4. Codex I3 r1: a step adds its quote to spentTwd before sending; when the send fails the run stops, and a stopped run is
// not re-counted -- the stop sets spentTwd back to the ledger, so the table never shows an unsent quote as spend.
(async () => {
  let state = { version: 1, revision: 1, characters: [], assets: [], jobs: [], projects: [{ id: "p1", title: "t", ratio: "16:9", styleId: "x", assets: { character: [], scene: [], prop: [] }, settings: {},
    episodes: [{ id: "e1", name: "EP1", shots: [{ id: "s1", text: "a", line: "b", seconds: 5 }], steps: [], outputs: [] }] }] };
  Spine.setAutoRun(state.projects, { projectId: "p1", episodeId: "e1", autoRun: { runId: "run-1", until: "video", budgetTwd: 100, fill: "ai", ratios: ["16:9"], prices: { perPictureTwd: 2, perRatioTwd: 10, byShotTwd: {} } } });
  const api = createAutoRun({
    dataDir: fs.mkdtempSync(path.join(os.tmpdir(), "vw-i3-")), getState: () => state,
    commit(fn) { if (!fn(state)) return false; state = { ...state, revision: state.revision + 1 }; return true; },
    jobs: () => [], refresh: async (j) => j, submit: async () => { throw Error("主系統暫時無法受理"); },
    lastFrame: async () => null, templates: [], models: () => models, twdRate: RATE, styleRow: () => ({ id: "x" }), styleText: () => "", sceneModel: () => null,
  });
  api.recordOwners(state, { userId: "u1" });
  await api.tick();
  api.stop();
  const r = state.projects[0].episodes[0].autoRun;
  assert.equal(r.status, "stopped", "the failed send stops the run");
  assert.equal(r.spentTwd, 0, "the unsent picture's quote is not left as spend");
  console.log("PASS a step that fails to send leaves no spend behind");
})().catch((e) => { console.error(e); process.exit(1); });

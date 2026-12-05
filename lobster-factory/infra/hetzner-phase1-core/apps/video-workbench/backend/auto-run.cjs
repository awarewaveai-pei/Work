// Card P0-G1: 一鍵成片 runs on the server. Before, only the projects page moved a run (scripts/projects-0.js driveAutoRuns),
// so closing the page paused it. Now this loop does every step the server can do alone, for every running episode in the
// org's state.json: land finished jobs on their shots (EpisodeSpine.settle), count the spend, then the one next move
// (EpisodeSpine.autoRunNext -- the same pure rule the page used): AI pictures, last frames, videos, character lines (E3b),
// bookends, renders.
// Left to the page (it still does them while open): 圖庫 fill (needs the person's main-system session) and the drafts
// check (the main system's projects row is read through the person's session). The page shows progress only otherwise.
//
// Invariants:
// - One writer per step: the page no longer sends any step this loop sends (projects-0.js PAGE_STEPS); every submission
//   carries the run's idempotency key, so a step repeated by a restart returns the first job, never a second charge.
// - Who pays: a paid job needs the identity nginx put on a request (backend/main-system.cjs permit). The run's owner is
//   recorded from the request that saved the running run (recordOwners, PUT /state); a run with no owner is not moved.
// - State is changed only through commit(fn) on the newest state (a page PUT may have replaced it during an await); the
//   write bumps the revision, so a page holding an older copy gets 409 instead of overwriting the run.
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const Spine = require("../shared/episode-spine.js");
const StoryCast = require("../shared/story-cast.js");

const TICK_MS = 10000;
const FAILED = ["failed", "cancelled", "blocked"];
const OWNER_KEYS = ["userId", "orgId", "billingOrgId", "userKind", "role"];

// The run's spend = the total of its ledger (shared/episode-spine.js runLedger, card I3): the one rule the budget stop reads
// and the page's 每集成本表 draws row by row. speech = capabilities speech.models (card E3b: a voice line's quoted price).
const runSpent = (run, jobs, rate, models = [], speech = []) => Spine.runLedger(run, jobs, rate, models, null, speech).totalTwd;
const submission = (r, step) => ({ runId: r.runId, runAttempt: r.attempt, idempotencyKey: r.runId + ":" + step + ":" + r.attempt });

// deps = { dataDir, getState, commit(fn) -> bool, jobs() -> [], refresh(job) -> job (asks the vendor once, api.cjs refresh),
// submit(input, identity) -> job, lastFrame(url, parentAssetId)
// -> asset, templates, models(ratio), speech() -> capabilities speech.models (card E3b), twdRate, styleRow(p), styleText(p),
// sceneModel(p, shot), log }
function createAutoRun(deps) {
  const ownersFile = path.join(deps.dataDir, "auto-run-owners.json");
  let owners = {};
  try { owners = JSON.parse(fs.readFileSync(ownersFile, "utf8")) || {}; } catch {}
  const saveOwners = () => { const tmp = ownersFile + ".tmp"; fs.writeFileSync(tmp, JSON.stringify(owners)); fs.renameSync(tmp, ownersFile); };
  const running = (state) => (state?.projects || []).flatMap((p) => (p.episodes || []).filter((e) => e?.autoRun?.status === "running").map((e) => ({ p, e })));

  // PUT /state: the identity that saved a running run owns it (kept on a resume: same runId). Runs no longer in the state
  // are forgotten.
  function recordOwners(state, identity) {
    const live = new Set(running(state).map(({ e }) => e.autoRun.runId));
    let changed = false;
    for (const id of Object.keys(owners)) if (!live.has(id)) { delete owners[id]; changed = true; }
    if (identity?.userId) for (const id of live) if (!owners[id]) {
      owners[id] = Object.fromEntries(OWNER_KEYS.filter((k) => identity[k] != null).map((k) => [k, String(identity[k])]));
      changed = true;
    }
    if (changed) saveOwners();
  }

  // The newest copy of one episode in the newest state (commit's fn runs on it).
  const find = (state, p, e) => state?.projects?.find((x) => x.id === p.id)?.episodes?.find((x) => x.id === e.id);
  const patchRun = (p, e, patch) => deps.commit((state) => {
    const ep = find(state, p, e);
    if (!ep?.autoRun || ep.autoRun.runId !== e.autoRun.runId) return false;
    return Spine.setAutoRun(state.projects, { projectId: p.id, episodeId: e.id, autoRun: { ...ep.autoRun, ...(typeof patch === "function" ? patch(ep.autoRun) : patch) } });
  });
  const remember = (p, e, job) => job?.id && patchRun(p, e, (r) => ({ jobIds: [...(r.jobIds || []), job.id] }));

  // Is this run still the episode's running run in the newest state (a stop or a new run may have come in during an await)?
  const live = (p, e) => { const r = find(deps.getState(), p, e)?.autoRun; return r?.runId === e.autoRun.runId && r.status === "running" && r.attempt === e.autoRun.attempt; };
  const send = async (p, e, input, identity) => { if (!live(p, e)) return null; const job = await deps.submit(input, identity); await remember(p, e, job); return job; };
  function stopRun({ projectId, episodeId, runId }) {
    return deps.commit((state) => {
      const ep = state?.projects?.find((x) => x.id === projectId)?.episodes?.find((x) => x.id === episodeId);
      if (!ep?.autoRun || ep.autoRun.runId !== runId || ep.autoRun.status !== "running") return false;
      return Spine.setAutoRun(state.projects, { projectId, episodeId, autoRun: { ...ep.autoRun, status: "stopped", stop: { step: "", reason: "已手動停止", jobId: null, detail: "" } } });
    });
  }

  async function step(p, e, next, jobs, identity) {
    const run = e.autoRun,
      // A step adds its quote to spentTwd before it sends; a stopped run is no longer re-counted by tick, so the stop sets
      // spentTwd back to the ledger (what its jobs really cost): an unsent step's quote never stays as spend (card I3).
      stop = ({ step, reason, jobId, detail }) => patchRun(p, e, { status: "stopped", stop: { step, reason, jobId: jobId ?? null, detail: detail ?? "" },
        spentTwd: runSpent(run, deps.jobs(), deps.twdRate, deps.models(p.ratio), deps.speech?.() || []) });
    if (next.do === "stop") return stop(next);
    if (next.do === "done") return patchRun(p, e, { status: "done", stop: null });
    const style = deps.styleText(p);
    try {
      if (next.do === "fill") {
        if (run.fill !== "ai") return; // 圖庫: the page does it (needs the person's main-system session)
        patchRun(p, e, { spentTwd: Math.round((run.spentTwd + next.costTwd) * 100) / 100 });
        for (const id of next.shotIds) {
          const shot = e.shots.find((s) => s.id === id);
          await send(p, e, StoryCast.shotImageJob(p, e, shot, style, deps.sceneModel(p, shot), submission(run, "fill:" + id)), identity);
        }
      } else if (next.do === "frame") {
        const parent = (e.steps || []).findLast((s) => s?.output?.url === next.video)?.output?.assetId;
        const asset = await deps.lastFrame(next.video, typeof parent === "string" ? parent : undefined),
          n = e.shots.findIndex((s) => s.id === next.fromShotId) + 1;
        deps.commit((state) => {
          const ep = find(state, p, e);
          if (!ep) return false;
          state.assets.push({ ...asset, name: `鏡頭 ${String(n).padStart(2, "0")} 的最後一格`, createdAt: new Date().toISOString() });
          return Spine.setShot(state.projects, { projectId: p.id, episodeId: e.id, shotId: next.shotId, url: asset.url, assetId: asset.id ?? null, kind: "image", tool: "last-frame", from: [{ slot: "shot:" + next.fromShotId, key: next.video }] });
        });
      } else if (next.do === "motion") {
        patchRun(p, e, { spentTwd: Math.round((run.spentTwd + next.costTwd) * 100) / 100 });
        const models = deps.models(p.ratio);
        for (const t of next.shots) {
          const shot = e.shots.find((s) => s.id === t.shotId), model = models.find((m) => m.id === t.model);
          if (!shot || !model) continue;
          // Card B3: the re-make has its own key (the first clip's key would only return that clip again) and is logged.
          if (t.regen) deps.log?.("[vw] auto-run regenerate:", p.id, e.id, t.shotId, t.regen.reason, t.costTwd);
          await send(p, e, StoryCast.motionJob(p, e, shot, style, { model, route: t.route, refs: t.refs, seconds: t.seconds, resend: t.resend, regen: t.regen },
            submission(run, (t.regen ? "regen:" : "motion:") + t.shotId + ":" + t.model)), identity);
        }
      } else if (next.do === "voice") {
        // Card E3b 配台詞: the shot card's own job (StoryCast.lineVoiceJob); the key carries the voice key, so a line changed
        // within one attempt is a new job, and the same line asked again returns the first one.
        patchRun(p, e, { spentTwd: Math.round((run.spentTwd + next.costTwd) * 100) / 100 });
        for (const t of next.lines)
          await send(p, e, { ...t.job, ...submission(run, "voice:" + t.shotId + ":" + crypto.createHash("sha256").update(t.job.settings.voiceKey).digest("hex").slice(0, 16)) }, identity);
      } else if (next.do === "bookend") {
        await send(p, e, { ...next.input, ...submission(run, next.which + ":" + next.ratio) }, identity);
      } else if (next.do === "render") {
        // A ratio whose earlier job of this run failed after the main system finished (and billed) its render is resent
        // with retryOf: the server reuses that render (api.cjs keptQuick), so it costs nothing again.
        const kept = {};
        for (const ratio of next.ratios) {
          const prior = jobs.filter((j) => j.input?.runId === run.runId && j.input.operation === "quick-render" && j.input.settings?.ratio === ratio && FAILED.includes(j.status) && j.quickRenderDone && !Spine.shotsSwapped(e, j.input.link?.from)).at(-1);
          if (prior) kept[ratio] = prior.id;
        }
        const costTwd = next.costTwd - run.prices.perRatioTwd * Object.keys(kept).length;
        patchRun(p, e, { spentTwd: Math.round((run.spentTwd + costTwd) * 100) / 100 });
        for (const input of Spine.quickRenderJobs(p, e, { ratios: next.ratios, tts: run.tts, until: run.until, embedSiteId: run.embedSiteId, bookends: next.bookends, music: run.music, nativeSound: run.nativeSound }))
          await send(p, e, { ...input, ...submission(run, "render:" + input.settings.ratio), ...(kept[input.settings.ratio] ? { retryOf: kept[input.settings.ratio] } : {}),
            settings: { ...input.settings, autoBudget: { runId: run.runId, episodeId: e.id, budgetTwd: run.budgetTwd, spentTwd: run.spentTwd + costTwd, renderRatios: run.ratios.map((r) => r.replace(":", "x")) } } }, identity);
      }
      // "drafts": the page reads the main system's row through the person's session and marks the run done.
    } catch (err) {
      const which = next.do === "render" ? "render" : next.do === "bookend" ? next.which : next.do === "motion" || next.do === "frame" ? "motion" : next.do === "voice" ? "voice" : "fill";
      deps.log?.("[vw] auto-run step failed:", p.id, e.id, next.do, err?.message);
      stop(Spine.autoRunFailure(which, { ratio: next.ratio || (next.ratios?.length === 1 ? next.ratios[0] : "") }, err));
    }
  }

  let busy = false, again = false;
  async function tick() {
    if (busy) { again = true; return; }
    busy = true;
    try {
      let rounds = 0;
      do {
        again = false;
        const moving = new Set(running(deps.getState()).map(({ p, e }) => p.id + "|" + e.id));
        if (!moving.size) break;
        const linked = (j) => moving.has(j?.input?.link?.projectId + "|" + j?.input?.link?.episodeId);
        // Card G1b: a vendor clip (providerId = the vendor's id, api.cjs start) moves only when someone asks the vendor; the
        // page did that by polling, so with it closed a clip never finished. Asked here first, so its result or failure
        // (status, error, errorCode) is on the job before this round settles it and picks the next step from it.
        await Promise.all(deps.jobs().filter((j) => linked(j) && j.providerId && ["queued", "running"].includes(j.status))
          .map((j) => Promise.resolve(deps.refresh(j)).catch((err) => deps.log?.("[vw] auto-run refresh:", j.id, err?.message))));
        const jobs = deps.jobs();
        // A finished job linked to a moving episode lands on its shot (also with the page closed); idempotent per job. Only
        // those: an episode with no run is the open page's to settle (state writes stay rare, so a page's save is not refused).
        deps.commit((state) => jobs.filter(linked).reduce((changed, j) => Spine.settle(state.projects, j) || changed, false));
        for (const { p, e } of running(deps.getState())) {
          const run = e.autoRun, identity = owners[run.runId];
          if (!identity) continue; // started before this loop existed and never saved since: the page moves it (as before)
          const models = deps.models(p.ratio), speech = deps.speech?.() || [],
            spent = runSpent(run, jobs, deps.twdRate, models, speech);
          if (spent !== run.spentTwd) { patchRun(p, e, { spentTwd: spent }); run.spentTwd = spent; }
          // 從這裡繼續 (attempt + 1): this run's failed jobs of earlier attempts are not this attempt's stop (a failed bookend
          // job would stop it again: bookendState reads every job by its key).
          const fresh = jobs.filter((j) => !(FAILED.includes(j.status) && j.input?.runId === run.runId && Number.isInteger(j.input?.runAttempt) && j.input.runAttempt < (run.attempt || 0)));
          const row = deps.styleRow(p),
            next = Spine.autoRunNext(p, e, fresh, deps.templates, { models, speech, kind: StoryCast.styleKind(row, deps.styleText(p)), twdRate: deps.twdRate });
          if (!next || next.do === "wait" || next.do === "drafts" || (next.do === "fill" && run.fill !== "ai")) continue;
          await step(p, e, next, fresh, identity);
          again = true; // one step done: look again at once (the next step may be ready)
        }
      } while (again && ++rounds < 40); // a step that changes nothing never spins: next tick
    } catch (err) {
      deps.log?.("[vw] auto-run tick:", err?.message);
    } finally {
      busy = false;
    }
  }
  const timer = setInterval(() => { if (running(deps.getState()).length) tick(); }, TICK_MS);
  timer.unref?.();
  return { tick, recordOwners, stopRun, owners: () => ({ ...owners }), stop: () => clearInterval(timer) };
}

// The steps the page still sends itself (scripts/projects-0.js): everything else is this loop's.
const PAGE_STEPS = Object.freeze(["stock-fill", "drafts"]);
module.exports = { createAutoRun, runSpent, PAGE_STEPS };

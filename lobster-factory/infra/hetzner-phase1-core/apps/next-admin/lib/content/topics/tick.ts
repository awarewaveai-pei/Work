// One push of a brand's topic queue (plan §3.2, I3, I8): fail the rows whose worker was lost, review what is drafted,
// start what is due under the daily cap and make it. Each firing does what fits in its time budget and stops; the next
// firing goes on. Every move is guarded by the version read (store.ts move / startTopic), so two firings, or a firing
// and the 「立即開始」 button, never move the same row twice. A row is worked on only by the caller that started it:
// a 'generating' row found here is someone else's, until it is old enough to be a lost one.
// A topic reaching 'reviewed' goes out by itself only when both hold (plan I5): its review passed and its site is set to
// AI review auto publish. Rows already sitting in 'reviewed' are a person's: switching a site to auto later does not
// publish them. One whose day is still ahead waits as 'scheduled' with nothing sent, and a later firing publishes it
// on its day -- WordPress's own scheduler (wp-cron, runs only on visits) and a social post timed ahead of the article
// are never relied on, so a social post never links to an article that is not live yet.
// A site set to human review: its reviewed topics go out only by a person's 「發布」 (N6, requestPublish), through the
// same steps.
// Going out is in steps (N5a, publish-steps.ts): the topic moves to 'publishing', YouTube goes first, the article only
// once YouTube's link is back, the other posts last; each firing moves a 'publishing' topic as far as it can.
import type { Topic, TopicFormat, TopicStatus } from "./store";
import type { TopicReview } from "./review";
import type { PublishLog } from "./publish-steps";
import { zoned } from "@/lib/social/time";
import { expiredReason, isExpiredProposal } from "./waiting";

/** Topics a brand may start per day (its own day, brandDay) when its content_pipeline row sets no limit (plan D5; 0125 daily_limit, 1-10). */
export const DAILY_START_CAP = 2;
/** Far beyond one making (article ~2 min + social), so only a restart mid-way leaves a row this old in 'generating'. */
export const STALE_GENERATING_MS = 30 * 60 * 1000;
/** run-due runs jobs one after another; this leaves room under the host cron's 5 minutes. Checked before each topic is
 *  started; a started topic's subscription wait (K7) is sized to what is left of it after the API article's reserve
 *  (make.ts subBudgetMs), so a subscription road adds no time past it beyond what an API-only article already takes. */
export const TICK_BUDGET_MS = 200_000;
/** A video still not done this long after it was started has failed (renders take minutes; video_jobs rows live 1h). */
/** Expired proposals returned per firing (the October backlog is ~37 topics, one notice each). */
export const EXPIRE_PER_TICK = 10;
export const VIDEO_TIMEOUT_MS = 60 * 60 * 1000;

export interface Made { artifacts: Record<string, unknown>; review: TopicReview }
/** What went out (the article's link, the social post's state), kept on the row. */
export interface Published { artifacts: Record<string, unknown> }
/** A publish run: done=false = a step waits (YouTube's link not back yet); the next firing goes on. */
export interface PublishRun extends Published { done: boolean }
/** A making that failed after some parts were made: they are kept on the failed row, so a retry does not make them again. */
export class MakeError extends Error {
  constructor(message: string, readonly artifacts: Record<string, unknown>) { super(message); }
}
/** What the pipeline makes: every format (video = also posted on the brand's YouTube channels, K30). */
export const NOW_FORMATS: TopicFormat[] = ["article", "social", "video"];

/** One look at a topic's video job (finalize.ts finalizeVideoJob behind it). */
export type VideoPoll = { state: "running" } | { state: "error"; error: string } | { state: "done"; url: string };

export interface TickDeps {
  now(): Date;
  due(now: Date): Promise<Topic[]>;
  inStatus(statuses: TopicStatus[]): Promise<Topic[]>;
  /** Why the topic cannot be made now (its site is gone, say); null = it can. Asked before a start uses a daily slot. */
  blocker(t: Topic): Promise<string | null>;
  /** approved -> generating under the brand's daily cap. The day counted is the brand's (brandDay, its
   *  organizations.default_timezone) at the moment of this call: no caller passes a day, so none can pass a stale or UTC one. */
  start(t: Topic, cap: number): Promise<Topic | null>;
  move(t: Topic, to: TopicStatus, patch?: Partial<Pick<Topic, "artifacts" | "review" | "last_error">>): Promise<Topic | null>;
  /** Takes the row (version bump, same status) before an outside write; null = someone else has it (store.ts claimTopic).
   *  With artifacts: also records what an outside write just did, so a restart does not do it again. */
  claim(t: Topic, patch?: { artifacts: Record<string, unknown> }): Promise<Topic | null>;
  /** The article draft and social drafts of one started topic, and their review. Throws when anything failed.
   *  deadline (K7): when the firing's budget ends (epoch ms) -- only the subscription wait reads it; none = a person's start. */
  make(t: Topic, deadline?: number): Promise<Made>;
  /** The topic's site is set to publish without a person (brand-voice.ts autoPublishes, read now). */
  autoPublishes(t: Topic): Promise<boolean>;
  /** Moves a 'publishing' topic's drafts out as far as it can (publish-steps.ts: YouTube, then the article, then the
   *  other posts), re-reading the site's mode first. `save(artifacts)` records each step on the row before and after its
   *  outside write (false = the row was taken). `fresh` = the topic entered 'publishing' in this run. Throws when
   *  anything failed (a MakeError keeps what already went out, so a retry does not send it twice). */
  publish(t: Topic, save: (artifacts: Record<string, unknown>) => Promise<boolean>, fresh: boolean): Promise<PublishRun>;
  /** Starts the topic's video (start.ts startVideoJob): `record(jobId)` runs once the job row exists and before anything
   *  is paid for; false = another firing has the topic, nothing is prepared. Throws when no job could be started. */
  startVideo(t: Topic, record: (jobId: string) => Promise<boolean>): Promise<void>;
  pollVideo(t: Topic, jobId: string): Promise<VideoPoll>;
  /** The finished video into the article draft and onto the social draft. `save(artifacts)` records each step on the row
   *  as it is done (false = the row was taken). Throws (a MakeError keeps what was done). */
  attachVideo(t: Topic, url: string, save: (artifacts: Record<string, unknown>) => Promise<boolean>): Promise<Published>;
}

/** What content_topics.artifacts.video holds (make.ts writes the attach flags). */
export interface VideoArtifact { job_id: string; url?: string }

/** The brand's day at `now` (YYYY-MM-DD) in its zone; no zone = the UTC day. started_on holds this day. Rows started
 *  before N4 hold the UTC day: on the switch-over a brand east of UTC may start up to one cap more, once (not backfilled). */
export const brandDay = (now: Date, tz: string | null) => (tz ? zoned(now, tz).date : now.toISOString().slice(0, 10));

export const makesNow = (t: Pick<Topic, "formats">) => t.formats.some((f) => NOW_FORMATS.includes(f));
/** Video is made after the drafts (P6): such a topic stays 'drafted' until then. */
export const waitsForVideo = (t: Pick<Topic, "formats">) => t.formats.includes("video");

const failedPatch = (e: unknown) => ({ last_error: e instanceof Error ? e.message : String(e), ...(e instanceof MakeError ? { artifacts: e.artifacts } : {}) });

/** The topic's day (its scheduled_for) is still ahead: it waits as 'scheduled'. */
export const waitsForDay = (t: Pick<Topic, "scheduled_for">, now: Date) =>
  !!t.scheduled_for && Date.parse(t.scheduled_for) > now.getTime();

/** A person pressed 發布 for the topic's current run into 'publishing' (N6, artifacts.publish.requestedBy/At). */
export function personAsked(artifacts: unknown): boolean {
  const p = (artifacts as { publish?: PublishLog } | null)?.publish;
  return typeof p?.requestedBy === "string" && !!p.requestedBy && typeof p.requestedAt === "string" && !!p.requestedAt;
}

/** reviewed|scheduled -> publishing (the move takes the row: of two overlapping firings only one wins), then as far
 *  as it goes now. An auto entry drops a request left by an earlier, failed run (retry keeps the artifacts): the
 *  request belongs to the run it started, so it never carries a later switch back to human review past the gate. */
async function publishNow(deps: TickDeps, row: Topic): Promise<PublishOutcome> {
  const stale = personAsked(row.artifacts);
  const { requestedBy: _by, requestedAt: _at, ...log } = (row.artifacts as { publish?: PublishLog }).publish ?? {};
  const t = await deps.move(row, "publishing", stale ? { artifacts: { ...row.artifacts, publish: log } } : undefined);
  return t ? continuePublishing(deps, t, true) : "moved_elsewhere";
}

/** N6 「發布」: reviewed -> publishing with who pressed it and when (the move is guarded by the version the page showed:
 *  two presses move it once). null = not reviewed any more, or someone else moved it. The publishing itself is
 *  continuePublishing, the same steps auto publish runs (publish-steps.ts), every gate in make.ts publishDrafts included. */
export async function requestPublish(deps: TickDeps, row: Topic, by: string): Promise<Topic | null> {
  if (row.status !== "reviewed" || !by) return null;
  const log = (row.artifacts as { publish?: PublishLog }).publish ?? {};
  const at = deps.now().toISOString();
  // a YouTube post sent by an earlier run and still without its link gets a new hour from this press, whichever of the
  // route's run and the 5-minute schedule (fresh=false) takes the row first
  const youtube = log.youtube?.sent_at && !log.youtube.url ? { youtube: { ...log.youtube, since: at } } : {};
  return deps.move(row, "publishing", { artifacts: { ...row.artifacts, publish: { ...log, ...youtube, requestedBy: by, requestedAt: at } } });
}

type PublishOutcome = "publishing" | "published" | "failed" | "moved_elsewhere";

/** One run of a 'publishing' topic: claimed first, so two overlapping firings never both write to WordPress and the
 *  social tool for one row; each step is recorded by claiming again with it. Done -> published; a step still
 *  waiting -> stays 'publishing'; a failure -> failed with what already went out. */
export async function continuePublishing(deps: TickDeps, row: Topic, fresh: boolean): Promise<PublishOutcome> {
  const claimed = await deps.claim(row);
  if (!claimed) return "moved_elsewhere";
  const cur: { row: Topic } = { row: claimed };
  const save = async (artifacts: Record<string, unknown>) => {
    const r = await deps.claim(cur.row, { artifacts });
    if (r) cur.row = r;
    return !!r;
  };
  let out: PublishRun;
  try {
    out = await deps.publish(cur.row, save, fresh);
  } catch (e) {
    return (await deps.move(cur.row, "failed", failedPatch(e))) ? "failed" : "moved_elsewhere";
  }
  if (!out.done) return "publishing";
  try {
    return (await deps.move(cur.row, "published", { artifacts: out.artifacts })) ? "published" : "moved_elsewhere";
  } catch (e) {   // it went out but the row could not say so: keep what went out in the log, for a person to reconcile
    console.error(`[content/topics] ${cur.row.id} published but not recorded: ${JSON.stringify(out.artifacts).slice(0, 2000)}`);
    throw e;
  }
}

/** G2: an article handed in from outside (source_ref.via = "external"; make.ts ExternalSubmission). */
export const isExternal = (t: Pick<Topic, "source_ref">) => (t.source_ref as { via?: unknown } | null)?.via === "external";

/** I5: a reviewed topic goes out only with a passed review AND a site set to auto publish; otherwise it stays a draft.
 *  G2: an external topic never goes out by itself, whatever the site's mode: only a person's 「發布」 (requestPublish). */
export async function publishReviewed(deps: TickDeps, reviewed: Topic): Promise<"reviewed" | "scheduled" | PublishOutcome> {
  if ((reviewed.review as TopicReview | null)?.pass !== true || isExternal(reviewed)) return "reviewed";
  let auto: boolean;
  try {
    auto = (await deps.autoPublishes(reviewed)) === true;
  } catch (e) {   // not a silent "manual": rows left in 'reviewed' are never looked at again
    const why = `讀不到網站的發布設定：${e instanceof Error ? e.message : String(e)}`;
    return (await deps.move(reviewed, "failed", { last_error: why })) ? "failed" : "moved_elsewhere";
  }
  if (!auto) return "reviewed";
  if (waitsForDay(reviewed, deps.now())) return (await deps.move(reviewed, "scheduled")) ? "scheduled" : "moved_elsewhere";
  return publishNow(deps, reviewed);
}

type Outcome = "reviewed" | "drafted" | "scheduled" | "video_started" | PublishOutcome;

const videoOf = (t: Pick<Topic, "artifacts">) => (t.artifacts as { video?: VideoArtifact }).video;
const failRow = async (deps: TickDeps, t: Topic, e: unknown): Promise<Outcome> =>
  (await deps.move(t, "failed", failedPatch(e))) ? "failed" : "moved_elsewhere";

/** embedded -> reviewed, then the same I5 gate as a topic without video. */
async function reviewEmbedded(deps: TickDeps, embedded: Topic): Promise<Outcome> {
  const reviewed = await deps.move(embedded, "reviewed");
  return reviewed ? publishReviewed(deps, reviewed) : "moved_elsewhere";
}

/** waiting_video -> embedded with the finished video in the article and on the social draft. Claimed first: the
 *  article's placeholder is replaced once, so two firings must not both write it. */
async function attachFinished(deps: TickDeps, waiting: Topic, url: string): Promise<Outcome> {
  const claimed = await deps.claim(waiting);
  if (!claimed) return "moved_elsewhere";
  const cur: { row: Topic } = { row: claimed };
  const save = async (artifacts: Record<string, unknown>) => {
    const r = await deps.claim(cur.row, { artifacts });
    if (r) cur.row = r;
    return !!r;
  };
  let out: Published;
  try {
    out = await deps.attachVideo(cur.row, url, save);
  } catch (e) {
    return failRow(deps, cur.row, e);
  }
  const embedded = await deps.move(cur.row, "embedded", { artifacts: out.artifacts });
  return embedded ? reviewEmbedded(deps, embedded) : "moved_elsewhere";
}

/** drafted -> waiting_video. The job is recorded on the row (the move) before anything is paid for, so of two firings
 *  only the one whose move won prepares; the other's job is closed empty. A retry whose video had finished
 *  (artifacts.video.url) attaches that one instead of making another. */
async function startVideo(deps: TickDeps, drafted: Topic): Promise<Outcome> {
  const finished = videoOf(drafted)?.url;
  if (finished) {
    const waiting = await deps.move(drafted, "waiting_video");
    return waiting ? attachFinished(deps, waiting, finished) : "moved_elsewhere";
  }
  const won: { row: Topic | null } = { row: null };
  try {
    await deps.startVideo(drafted, async (jobId) => {
      won.row = await deps.move(drafted, "waiting_video", { artifacts: { ...drafted.artifacts, video: { job_id: jobId } } });
      return !!won.row;
    });
  } catch (e) {
    return failRow(deps, won.row ?? drafted, e);
  }
  return won.row ? "video_started" : "moved_elsewhere";
}

/** One look at a waiting video: still rendering = nothing; failed = the topic fails (its drafts kept); done = attach. */
async function checkVideo(deps: TickDeps, waiting: Topic, now: Date): Promise<Outcome | null> {
  const jobId = videoOf(waiting)?.job_id;
  if (!jobId) return failRow(deps, waiting, new Error("沒有影片工作編號"));
  if (now.getTime() - Date.parse(waiting.updated_at) >= VIDEO_TIMEOUT_MS) {
    return failRow(deps, waiting, new Error("影片超過一小時沒有做好，按重試會重做影片"));
  }
  let poll: VideoPoll;
  try {
    poll = await deps.pollVideo(waiting, jobId);
  } catch (e) {   // could not look (a read failed): not a failed video -- the next firing looks again, within the timeout
    console.warn(`[content/topics] ${waiting.id} video check failed: ${e instanceof Error ? e.message : e}`);
    return null;
  }
  if (poll.state === "running") return null;
  if (poll.state === "error") return failRow(deps, waiting, new Error(`影片失敗：${poll.error}`));
  return attachFinished(deps, waiting, poll.url);
}

/** Makes one started topic and moves it on. Never throws for the topic's own failure: that is the row's last_error. */
export async function makeStarted(deps: TickDeps, started: Topic, deadline?: number): Promise<Outcome> {
  let made: Made;
  try {
    made = await deps.make(started, deadline);
  } catch (e) {
    return (await deps.move(started, "failed", failedPatch(e))) ? "failed" : "moved_elsewhere";
  }
  // A DB error here throws (the drafts exist but the row says generating): the row is then failed as interrupted
  // after STALE_GENERATING_MS, and its retry makes new drafts beside the old ones -- drafts only, nothing published.
  const drafted = await deps.move(started, "drafted", { artifacts: made.artifacts, review: made.review });
  if (!drafted) return "moved_elsewhere";
  if (waitsForVideo(drafted)) return "drafted";
  const reviewed = await deps.move(drafted, "reviewed");
  return reviewed ? publishReviewed(deps, reviewed) : "drafted";
}

function count(n: Record<string, number>, r: Outcome) {
  if (r !== "moved_elsewhere") n[r]++;
}

/** Rows a firing moves on without starting anything: the topic was started already (by a person's 「核准並開始」, or by the
 *  schedule), or a person pressed 「發布」; 'scheduled' = its site's publish mode dated it (publishReviewed). */
export const STARTED_STATUSES: TopicStatus[] = ["generating", "drafted", "waiting_video", "embedded", "scheduled", "publishing"];

const newCounts = () => ({ interrupted: 0, reviewed: 0, started: 0, drafted: 0, failed: 0, returned: 0, published: 0, scheduled: 0,
  video_started: 0, expired: 0, publishing: 0 });
const summaryOf = (n: Record<string, number>) => Object.entries(n).map(([k, v]) => `${k}=${v}`).join(" ");

/** Each row in `statuses` moved on as far as it goes now: the video started, checked and attached, a publish continued. */
async function advanceRows(deps: TickDeps, n: Record<string, number>, t0: Date, budget: number, statuses: TopicStatus[]): Promise<void> {
  for (const t of await deps.inStatus(statuses)) {
    if (t.status === "generating" && t0.getTime() - Date.parse(t.updated_at) >= STALE_GENERATING_MS) {
      if (await deps.move(t, "failed", { last_error: "做到一半中斷了（伺服器重新啟動），按重試會重新製作" })) n.interrupted++;
    } else if (t.status === "drafted" && !waitsForVideo(t)) {
      const reviewed = await deps.move(t, "reviewed");
      if (reviewed) count(n, await publishReviewed(deps, reviewed));
    } else if (t.status === "drafted") {
      // a prepare takes up to ~100s: started only while the firing has time for it, else by the next firing
      if (deps.now().getTime() - t0.getTime() < budget) count(n, await startVideo(deps, t));
    } else if (t.status === "waiting_video") {
      const r = await checkVideo(deps, t, t0);
      if (r) count(n, r);
    } else if (t.status === "embedded") {   // the move to reviewed was lost (restart): same gate as above
      count(n, await reviewEmbedded(deps, t));
    } else if (t.status === "scheduled" && !waitsForDay(t, t0)) {
      // its day came: publish re-reads the site's mode, so a switch back to human review wins (the row fails, drafts kept)
      count(n, await publishNow(deps, t));
    } else if (t.status === "publishing") {   // a step was waiting (YouTube's link): go on from what the row recorded
      count(n, await continuePublishing(deps, t, false));
    }
  }
}

/** K31: one push of a brand whose content_pipeline schedule is off. What was started is finished whatever the switch
 *  (its video made and attached, a pressed 「發布」 continued), and whether it then goes out is its site's publish mode,
 *  as with the schedule on (publishReviewed: auto publish now or on its day, else 'reviewed' for a person's 「發布」).
 *  What only the schedule does is not done: nothing is started, no proposal expired. */
export async function advanceStartedTopics(deps: TickDeps, opts: { budgetMs?: number } = {}): Promise<string> {
  const n = newCounts();
  await advanceRows(deps, n, deps.now(), opts.budgetMs ?? TICK_BUDGET_MS, STARTED_STATUSES);
  return summaryOf(n);
}

export async function tickTopics(deps: TickDeps, opts: { cap?: number; budgetMs?: number } = {}): Promise<string> {
  const cap = opts.cap ?? DAILY_START_CAP;
  const budget = opts.budgetMs ?? TICK_BUDGET_MS;
  const t0 = deps.now();
  const n = newCounts();

  // A proposal nobody approved seven days after its day is returned (rejected = the 退回 button's move) with the reason;
  // a person who changes the date and approves it again starts it over. Rejected rows are not read again: once per topic.
  // At most EXPIRE_PER_TICK per firing: the first run over a backlog spreads its notices over several 5-minute firings.
  for (const t of (await deps.inStatus(["proposed"])).filter((x) => isExpiredProposal(x, t0)).slice(0, EXPIRE_PER_TICK)) {
    if (await deps.move(t, "rejected", { last_error: expiredReason(t.scheduled_for!) })) n.expired++;
  }

  await advanceRows(deps, n, t0, budget, STARTED_STATUSES);

  for (const t of (await deps.due(t0)).filter(makesNow)) {
    if (deps.now().getTime() - t0.getTime() >= budget) break;
    const blocked = await deps.blocker(t);
    if (blocked) {   // back to the person, without using a daily slot
      if (await deps.move(t, "proposed", { last_error: blocked })) n.returned++;
      continue;
    }
    const started = await deps.start(t, cap);
    if (!started) break;   // the day's cap is reached, or another firing took this row: the next firing looks again
    n.started++;
    count(n, await makeStarted(deps, started, t0.getTime() + budget));   // the article sizes its subscription wait to what is left
  }
  return summaryOf(n);
}

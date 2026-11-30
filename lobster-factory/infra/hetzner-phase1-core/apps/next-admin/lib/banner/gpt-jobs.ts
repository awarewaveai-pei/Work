// Banner 「GPT 訂閱」 (operator 2026-11-30): the owner's ChatGPT chat does the writing / drawing. The page cannot call
// ChatGPT (a subscription has no API), so the page opens a job here under a short code; in ChatGPT she says the code, the
// MCP (aw-image-probe get_banner_job / submit_banner_result) reads each step and hands the result back
// (app/api/internal/banner/gpt-job). One code = one click: its steps (the text, then the pictures) are added as the page
// gets to them, and ChatGPT asks again for the next one. Held in memory on globalThis like codex-bridge's jobs: a
// restart drops open jobs (the page says so and the click can be made again); nothing here is billed.
import { randomInt, randomUUID } from "node:crypto";

export type GptTextStep = { kind: "text"; system: string; prompt: string };
export type GptImageStep = { kind: "images"; prompts: Array<{ prompt: string; aspect: string }>; refs: string[] };
export type GptStepInput = GptTextStep | GptImageStep;
export type GptStep = GptStepInput & {
  id: string; createdAt: number;
  state: "open" | "taken" | "done" | "failed";
  text?: string; images?: string[]; error?: string;
};
export type GptJob = { code: string; actor: string; createdAt: number; touchedAt: number; steps: GptStep[]; closed: boolean };

export const JOB_TTL_MS = 60 * 60_000;
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

type Store = { jobs: Map<string, GptJob>; waiters: Map<string, Set<() => void>> };
const g = globalThis as unknown as { __bannerGptJobs?: Store };
const store = (): Store => (g.__bannerGptJobs ??= { jobs: new Map(), waiters: new Map() });

function sweep(now = Date.now()) {
  for (const [code, job] of store().jobs) if (now - job.touchedAt > JOB_TTL_MS) store().jobs.delete(code);
}
function wake(code: string) {
  const w = store().waiters.get(code);
  if (w) { store().waiters.delete(code); for (const f of w) f(); }
}
const newCode = (): string => `BN-${Array.from({ length: 5 }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join("")}`;

/** A step on the actor's job `code` (null / unknown / another actor's / closed = a new job). */
export function addStep(actor: string, code: string | null, input: GptStepInput): { code: string; step: string } {
  sweep();
  let job = code ? store().jobs.get(code) : undefined;
  if (!job || job.actor !== actor || job.closed) {
    let c = newCode();
    while (store().jobs.has(c)) c = newCode();
    job = { code: c, actor, createdAt: Date.now(), touchedAt: Date.now(), steps: [], closed: false };
    store().jobs.set(c, job);
  }
  const step: GptStep = { ...input, id: randomUUID(), createdAt: Date.now(), state: "open" };
  job.steps.push(step);
  job.touchedAt = Date.now();
  wake(job.code);
  return { code: job.code, step: step.id };
}

/** The page's read of one step (only the actor who opened it). */
export function readStep(actor: string, code: string, stepId: string): GptStep | null {
  const job = store().jobs.get(code);
  if (!job || job.actor !== actor) return null;
  return job.steps.find((s) => s.id === stepId) ?? null;
}

/** The page stops waiting (停止): the job takes no more results. */
export function closeJob(actor: string, code: string): boolean {
  const job = store().jobs.get(code);
  if (!job || job.actor !== actor) return false;
  job.closed = true;
  for (const s of job.steps) if (s.state === "open" || s.state === "taken") { s.state = "failed"; s.error = "stopped"; }
  wake(code);
  return true;
}

/** ChatGPT's read: the oldest step not yet answered, waiting up to `waitMs` for the page to add one. null = no such
 *  job; "none" = nothing to do (finished, or nothing came within the wait). */
export async function nextStep(code: string, waitMs = 0): Promise<GptStep | "none" | null> {
  sweep();
  const deadline = Date.now() + Math.max(0, Math.min(waitMs, 55_000));
  for (;;) {
    const job = store().jobs.get(code);
    if (!job) return null;
    const step = job.closed ? undefined : job.steps.find((s) => s.state === "open" || s.state === "taken");
    if (step) { step.state = "taken"; job.touchedAt = Date.now(); return step; }
    const left = deadline - Date.now();
    if (left <= 0) return "none";
    await new Promise<void>((resolve) => {
      const set = store().waiters.get(code) ?? new Set();
      const t = setTimeout(() => { set.delete(done); resolve(); }, left);
      function done() { clearTimeout(t); resolve(); }
      set.add(done);
      store().waiters.set(code, set);
    });
  }
}

/** ChatGPT's answer to one step. Returns an error code, or null when taken. */
export function answerStep(code: string, stepId: string, a: { text?: string; images?: string[] }): string | null {
  const job = store().jobs.get(code);
  if (!job) return "job_not_found";
  const step = job.steps.find((s) => s.id === stepId);
  if (!step) return "step_not_found";
  if (job.closed || step.state === "failed") return "job_stopped";
  if (step.state === "done") return null; // the same answer again (a retry): already taken
  if (step.kind === "text") {
    if (typeof a.text !== "string" || !a.text.trim()) return "text_required";
    step.text = a.text;
  } else {
    const imgs = (a.images ?? []).filter((u) => typeof u === "string" && /^https:\/\//.test(u));
    if (imgs.length !== step.prompts.length) return `images_required_${step.prompts.length}`;
    step.images = imgs;
  }
  step.state = "done";
  job.touchedAt = Date.now();
  return null;
}

/** The words ChatGPT gets for a step: what to make and how to hand it back. */
export function stepInstructions(code: string, step: GptStep): string {
  if (step.kind === "text") {
    return [
      `Banner 工作 ${code}，步驟 ${step.id}：寫文字。`,
      "照下面的「角色」與「任務」作答，只回任務要的 JSON，不要加說明。",
      "寫好後呼叫 submit_banner_result（code、step、text＝你的完整 JSON 回答），再呼叫 get_banner_job 同一個 code 拿下一步。",
      "", "【角色】", step.system, "", "【任務】", step.prompt,
    ].join("\n");
  }
  return [
    `Banner 工作 ${code}，步驟 ${step.id}：畫 ${step.prompts.length} 張圖（每張一個 prompt，照順序）。`,
    "每張都用你自己的圖片生成畫出，比例照每張寫的；不要在圖上加任何文字。附的參考圖：第 1 張是商品照（要放進畫面的就是它），其餘是風格參考。",
    `畫完 ${step.prompts.length} 張後呼叫 submit_banner_result（code、step、images＝這幾張圖片檔本身，照順序），再呼叫 get_banner_job 同一個 code 拿下一步。`,
    "", ...step.prompts.map((p, i) => `【第 ${i + 1} 張，比例 ${p.aspect}】\n${p.prompt}`),
  ].join("\n");
}

/** The job ChatGPT means when she says only 「做 banner」: the newest with a step not yet answered, else the newest
 *  touched in the last 20 minutes (its next step may still be coming). null = none. */
export function latestCode(now = Date.now()): string | null {
  sweep(now);
  const jobs = [...store().jobs.values()].filter((j) => !j.closed).sort((a, b) => b.touchedAt - a.touchedAt);
  const open = jobs.find((j) => j.steps.some((s) => s.state === "open" || s.state === "taken"));
  return (open ?? jobs.find((j) => now - j.touchedAt < 20 * 60_000))?.code ?? null;
}

/** Test hook. */
export function _resetGptJobs() { store().jobs.clear(); store().waiters.clear(); }
export const _uuid = randomUUID;

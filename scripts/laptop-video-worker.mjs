#!/usr/bin/env node
// Laptop video worker -- runs on the operator's laptop, makes the video workbench's 「筆電（免費）」 clips on her own GPU
// (WSL ComfyUI). Plan: agency-os/handoffs/2026-12-02-local-video-workbench/PLAN.md (L2; server side = L1 backend/laptop-video.cjs).
//
//   node scripts/laptop-video-worker.mjs                # loop; stops itself after 30 idle minutes
//   node scripts/laptop-video-worker.mjs --once         # one claim (smoke test)
//   node scripts/laptop-video-worker.mjs --idle-min 0   # never stop on its own
//
// Env: LAPTOP_VIDEO_SECRET (required; not the Codex image secret), VW_BASE (default https://video.aware-wave.com),
// ENGINE (the "make one clip" command, PLAN §2 L3 contract; a JSON array or a space-separated line).
// The laptop only dials out (I3). One clip at a time. The GPU lock (PLAN I7) is the engine's alone: exit 4 = it could
// not take it → the job goes back as gpu_busy and this worker claims nothing for 60 s.
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { closeSync, mkdirSync, openSync, readFileSync, rmSync, statSync, writeSync } from "node:fs";
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { childEnv as codexChildEnv } from "./codex-image-worker.mjs";

// The engine beside this file: a worker run from any checkout runs that same checkout's engine (one version, PLAN I4).
export const DEFAULT_ENGINE = ["wsl", "-d", "Ubuntu", "--", "bash",
  toWslPath(path.join(path.dirname(fileURLToPath(import.meta.url)), "local-video-engine", "clip.sh"))];
const HEARTBEAT_MS = 30_000;
const GPU_WAIT_MS = 60_000;
const BACKOFF_MAX_MS = 60_000;
const CLAIM_TIMEOUT_MS = 40_000; // the server holds a claim up to 25 s

/** ENGINE env → argv. A JSON array keeps paths with spaces intact; a plain line is split on spaces. */
export function parseEngine(value) {
  const text = value?.trim();
  if (!text) return DEFAULT_ENGINE;
  if (text.startsWith("[")) return JSON.parse(text);
  return text.split(/\s+/);
}

/** C:\Users\x\a.png → /mnt/c/Users/x/a.png, for an engine that runs inside WSL. */
export function toWslPath(p) {
  const m = /^([A-Za-z]):[\\/](.*)$/.exec(p);
  return m ? `/mnt/${m[1].toLowerCase()}/${m[2].replace(/\\/g, "/")}` : p.replace(/\\/g, "/");
}

const isWsl = (engine) => /^wsl(\.exe)?$/i.test(path.basename(engine[0] ?? ""));

/** The engine call for one clip (L3 contract); file paths translated when the engine is launched through wsl. */
export function engineCommand(engine, { start, end, promptFile, seconds, out }) {
  const p = isWsl(engine) ? toWslPath : (x) => x;
  return [...engine, "--start", p(start), ...(end ? ["--end", p(end)] : []), "--prompt-file", p(promptFile),
    "--seconds", String(seconds), "--out", p(out)];
}

/** The engine's own stop for the clip writing `out` (L3 contract `--cancel --out`, B1-fix): it ends everything it
 *  started inside WSL, which killing wsl.exe does not (measured 2026-12-02). */
export function engineCancelCommand(engine, out) {
  return [...engine, "--cancel", "--out", (isWsl(engine) ? toWslPath : (x) => x)(out)];
}

/** Engine exit code → null (success) or the error the workbench records (L1 complete). */
export function engineError(code) {
  if (code === 0) return null;
  if (code === 3) return "engine_oom";
  if (code === 4) return "gpu_busy";
  return "engine_failed";
}

/** API keys bill an API instead of a plan; the worker secret is not the engine's business. */
export function childEnv(env) {
  const out = codexChildEnv(env);
  for (const k of Object.keys(out)) if (k.toUpperCase() === "LAPTOP_VIDEO_SECRET") delete out[k];
  // wsl.exe passes only names listed in WSLENV: without this, VIDEO_ENGINE=gguf (the engine rollback) set on Windows never reaches clip.sh
  if (out.VIDEO_ENGINE) out.WSLENV = [...(out.WSLENV ?? "").split(":").filter((n) => n && n !== "VIDEO_ENGINE"), "VIDEO_ENGINE"].join(":");
  return out;
}

/** Stop the local launcher process tree (wsl.exe and below on the Windows side). */
function killTree(child) {
  if (!child.pid || child.exitCode !== null) return;
  if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore", windowsHide: true });
  else { try { process.kill(-child.pid, "SIGTERM"); } catch { child.kill("SIGTERM"); } }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tail = (s, n = 600) => (s.length > n ? s.slice(-n) : s).trim();

class AuthError extends Error {}
/** 409 stale_lease (B1-fix2): the job's lease is no longer ours -- another worker holds it now. Never retried. */
class StaleLeaseError extends Error {}

/** The worker with every outside dependency passed in (tests use a fake server, engine and lock path). */
export function createWorker({ base, secret, engine = DEFAULT_ENGINE, tmpRoot, heartbeatMs = HEARTBEAT_MS,
  log = () => {} }) {
  const BASE = base.replace(/\/+$/, "");
  const origin = new URL(BASE).origin;
  const auth = { Authorization: `Bearer ${secret}` };
  let current = null; // { child, outFile } of the running engine, stopped if the worker itself is stopped

  /** Engine's --cancel first (waits up to its 30 s), then the launcher tree. Sync: also runs from a signal handler. */
  function stopEngine({ child, outFile }) {
    const [cmd, ...args] = engineCancelCommand(engine, outFile);
    const r = spawnSync(cmd, args, { env: childEnv(process.env), stdio: "ignore", windowsHide: true, timeout: 45_000 });
    if (r.status !== 0) log(`引擎 --cancel 結束碼 ${r.status ?? r.error?.code ?? "逾時"}`);
    killTree(child);
  }

  async function post(route, { json, body, type, query = "", timeoutMs = 60_000 }) {
    const res = await fetch(`${BASE}/api/laptop-video/${route}${query}`, {
      method: "POST",
      headers: { ...auth, "Content-Type": type ?? "application/json" },
      body: json !== undefined ? JSON.stringify(json) : body,
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (res.status === 401) throw new AuthError("密鑰不對（401）");
    const data = res.status === 204 ? null : await res.json().catch(() => null);
    if (res.status === 409 && data?.error === "stale_lease") throw new StaleLeaseError("租約已不是這個工人的（409 stale_lease）");
    if (!res.ok) throw new Error(`${route} 回 ${res.status}`);
    return data;
  }

  /** Frames only from the workbench itself: the secret never goes to another host. */
  async function download(url, file) {
    const target = new URL(url, BASE + "/");
    if (target.origin !== origin) throw new Error(`首尾幀網址不在 ${origin}：${target.origin}`);
    const res = await fetch(target, { headers: auth, signal: AbortSignal.timeout(120_000) });
    if (res.status === 401) throw new AuthError("密鑰不對（401）");
    if (!res.ok) throw new Error(`下載首尾幀回 ${res.status}`);
    await writeFile(file, Buffer.from(await res.arrayBuffer()));
  }

  async function report({ id, lease }, result) {
    const query = `?id=${encodeURIComponent(id)}&lease=${encodeURIComponent(lease ?? "")}`;
    // The clip took ~9 min of GPU: a network blip must not throw it away.
    for (let attempt = 1; ; attempt++) {
      try {
        return result.mp4
          ? await post("complete", { body: result.mp4, type: "video/mp4", query, timeoutMs: 300_000 })
          : await post("complete", { json: { id, lease, error: result.error }, query });
      } catch (e) {
        if (e instanceof AuthError || e instanceof StaleLeaseError || attempt >= 3) throw e;
        log(`回報失敗，${attempt * 5} 秒後重試：`, String(e).slice(0, 120));
        await sleep(attempt * 5_000);
      }
    }
  }

  function runEngine(files, { id, lease }, startedAt) {
    return new Promise((resolve) => {
      const argv = engineCommand(engine, files);
      const child = spawn(argv[0], argv.slice(1), { env: childEnv(process.env), windowsHide: true,
        detached: process.platform !== "win32", stdio: ["ignore", "pipe", "pipe"] });
      current = { child, outFile: files.out };
      let out = "", canceled = false;
      child.stdout.on("data", (d) => { out = tail(out + d, 4000); });
      child.stderr.on("data", (d) => { out = tail(out + d, 4000); });
      const beat = setInterval(async () => {
        try {
          const r = await post("heartbeat", { json: { id, lease, progress: Math.round((Date.now() - startedAt) / 1000) }, timeoutMs: 20_000 });
          if (r?.cancel === true && !canceled) { canceled = true; log(`工作 ${id} 被取消，停止引擎`); stopEngine({ child, outFile: files.out }); }
        } catch (e) { log("心跳失敗：", String(e).slice(0, 120)); }
      }, heartbeatMs);
      const done = (code) => { clearInterval(beat); current = null; resolve({ code, out, canceled }); };
      child.on("error", (e) => { out += String(e); });
      child.on("close", (code) => done(code));
    });
  }

  /** One claim and, if a job came, the whole clip. → "idle" | "worked" | "busy" (the engine found the GPU taken).
   *  Network errors throw. */
  async function runOne() {
    const job = await post("claim", { json: {}, timeoutMs: CLAIM_TIMEOUT_MS });
    if (!job?.id) return "idle";
    if (!/^[\w-]{1,100}$/.test(String(job.id))) throw new Error(`工作 id 格式不對：${String(job.id).slice(0, 40)}`);
    const startedAt = Date.now();
    log(`領到工作 ${job.id}（${job.ratio ?? "?"}，${job.seconds ?? 5} 秒，${job.end ? "首尾幀" : "只有首幀"}）`);
    const dir = path.join(tmpRoot, job.id);
    try {
      await rm(dir, { recursive: true, force: true });
      await mkdir(dir, { recursive: true });
      const files = { start: path.join(dir, "start.png"), end: job.end ? path.join(dir, "end.png") : null,
        promptFile: path.join(dir, "prompt.txt"), out: path.join(dir, "out.mp4"), seconds: job.seconds ?? 5 };
      await download(job.start, files.start);
      if (job.end) await download(job.end, files.end);
      await writeFile(files.promptFile, String(job.prompt ?? ""), "utf8");
      const { code, out, canceled } = await runEngine(files, job, startedAt);
      if (canceled) { log(`工作 ${job.id} 已取消，不上傳`); return "worked"; }
      let error = engineError(code);
      const size = error ? 0 : await stat(files.out).then((s) => s.size, () => 0);
      if (!error && !size) error = "engine_failed";
      if (error) log(`引擎結束碼 ${code} → ${error}`, tail(out, 300));
      try {
        await report(job, error ? { error } : { mp4: await readFile(files.out) });
      } catch (e) {
        if (!(e instanceof StaleLeaseError)) throw e;
        log(`工作 ${job.id} 的租約已被收回（另一個工人在做），結果丟棄`);
        return "worked";
      }
      log(error ? `回報 ${error}` : `完成，上傳 ${Math.round(size / 1024)} KB`, `，${Math.round((Date.now() - startedAt) / 1000)} 秒`);
      return error === "gpu_busy" ? "busy" : "worked";
    } finally {
      await rm(dir, { recursive: true, force: true }).catch(() => {});
    }
  }

  /** Until idle too long (idleMs 0 = never) or the secret is refused. */
  async function loop({ idleMs, gpuWaitMs = GPU_WAIT_MS, once = false }) {
    let lastWorkAt = Date.now(), failures = 0;
    for (;;) {
      if (!once && idleMs > 0 && Date.now() - lastWorkAt >= idleMs) { log("閒置太久，自動關閉。"); return 0; }
      let r;
      try {
        r = await runOne();
        failures = 0;
      } catch (e) {
        if (e instanceof AuthError) { console.error(`${e.message}，停止`); return 2; }
        if (once) { console.error(String(e)); return 1; }
        const wait = Math.min(BACKOFF_MAX_MS, 1_000 * 2 ** failures++);
        log(`連線錯誤，${wait / 1000} 秒後重試：`, String(e).slice(0, 160));
        await sleep(wait);
        continue;
      }
      if (r === "worked") lastWorkAt = Date.now();
      if (once) return 0;
      if (r === "busy") { log(`顯示卡被別人用著，${gpuWaitMs / 1000} 秒內不領工作`); await sleep(gpuWaitMs); }
    }
  }

  return { runOne, loop, stopEngine: () => current && stopEngine(current) };
}

/** A browser-launched worker inherits the browser's environment, which may predate the secret: fall back to the
 *  user's stored environment (HKCU\Environment) on Windows, like the Codex image worker. */
function readSecret() {
  const fromEnv = process.env.LAPTOP_VIDEO_SECRET?.trim();
  if (fromEnv || process.platform !== "win32") return fromEnv;
  try {
    const out = execFileSync("reg", ["query", "HKCU\\Environment", "/v", "LAPTOP_VIDEO_SECRET"], { encoding: "utf8", windowsHide: true, stdio: ["ignore", "pipe", "ignore"] });
    return out.match(/LAPTOP_VIDEO_SECRET\s+REG_\w+\s+(\S+)/)?.[1];
  } catch { return undefined; }
}

const LOCK = path.join(process.env.LOCALAPPDATA || tmpdir(), "awarewave", "laptop-video-worker.pid");

/** One worker per laptop (the button pressed twice): a lock whose process is gone is taken over. */
function takeLock() {
  mkdirSync(path.dirname(LOCK), { recursive: true });
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const fd = openSync(LOCK, "wx");
      writeSync(fd, String(process.pid));
      closeSync(fd);
      process.on("exit", () => { try { if (readFileSync(LOCK, "utf8") === String(process.pid)) rmSync(LOCK); } catch { /* gone */ } });
      return true;
    } catch {
      let pid = 0, ageMs = Infinity;
      try { pid = Number(readFileSync(LOCK, "utf8").trim()); ageMs = Date.now() - statSync(LOCK).mtimeMs; } catch { continue; }
      if (!(pid > 0)) { if (ageMs < 10_000) return false; } // another worker is just starting
      else { try { process.kill(pid, 0); return false; } catch { /* stale */ } }
      rmSync(LOCK, { force: true });
    }
  }
  return false;
}

async function main() {
  const argv = process.argv;
  const once = argv.includes("--once");
  const i = argv.indexOf("--idle-min");
  const idleMs = (i > 0 ? Number(argv[i + 1]) : 30) * 60_000;
  const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
  const secret = readSecret();
  if (!secret) { console.log("LAPTOP_VIDEO_SECRET 沒設定（請先載入 mcp/user-env.ps1），筆電影片工人不啟動。"); return 0; }
  if (!once && !takeLock()) { log("已經有一個筆電影片工人在跑，這個結束。"); return 0; }
  const base = process.env.VW_BASE || "https://video.aware-wave.com";
  const worker = createWorker({ base, secret, engine: parseEngine(process.env.ENGINE), log,
    tmpRoot: path.join(tmpdir(), "laptop-video") });
  for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(sig, () => { worker.stopEngine(); process.exit(0); });
  log(`筆電影片工人啟動，連線 ${base}` + (idleMs > 0 ? `（${idleMs / 60_000} 分鐘沒有工作會自己關掉）` : ""));
  return worker.loop({ idleMs, once });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().then((code) => process.exit(code));

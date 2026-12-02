// 筆電（免費）video vendor: the operator's laptop draws the clip (WSL ComfyUI, Wan 2.2) and this server only queues it
// (handoff 2026-12-02-local-video-workbench PLAN §0). Same calls as gemini-video.cjs; generation-policy.cjs videoVendor()
// picks this module by job.video.provider "Laptop".
// Invariants:
// - One queue per server process, on disk (<server data dir>/laptop-video/, one <id>.json per clip, written atomically,
//   its frames and the returned mp4 beside it): a 10+ minute clip, many queued clips and a restart lose nothing. Every org's
//   api shares it (server.cjs passes the root folder); `configure` is idempotent for the same folder.
// - The laptop only dials out: POST claim / heartbeat / complete and GET frame, Bearer LAPTOP_VIDEO_SECRET (its own key).
//   No secret = the source is not offered and every internal route is a 404.
// - A lease (3 min from the last claim / heartbeat) decides a clip's life, never a total time limit: the first lapse puts
//   it back in the queue, the second fails it as 筆電離線. Lapses are checked on claim and status (no timer).
// - One live lease per clip: every claim makes a new `lease`, and only its holder may send heartbeats or return the result
//   (a worker whose lease lapsed and was claimed again gets cancel / 409 stale_lease, never overwrites the new run).
// - Only the owner (allowed: next-admin lib/tarot/codex-bridge.ts codexAllowed, the same rule as Codex 免費生圖).
const fs = require("node:fs"),
  path = require("node:path"),
  crypto = require("node:crypto"),
  { EventEmitter } = require("node:events"),
  { vwEnv } = require("./env-compat.cjs");

const MODELS = Object.freeze({
  "laptop-wan22-i2v": Object.freeze({ label: "筆電（免費）照片動", defaultDurationSec: 5, durations: Object.freeze([5]), ratios: Object.freeze(["16:9", "9:16"]), requiresImage: true, maxReferenceImages: 1, audio: false, canMute: false, lastFrame: false }),
  "laptop-wan22-flf": Object.freeze({ label: "筆電（免費）首尾幀", defaultDurationSec: 5, durations: Object.freeze([5]), ratios: Object.freeze(["16:9", "9:16"]), requiresImage: true, maxReferenceImages: 1, audio: false, canMute: false, lastFrame: true }),
});
// How the page wakes a laptop that is off (generation-policy row `wake`): the same handler as next-admin
// app/CodexLaptopButton.tsx CODEX_START_URL, whose launcher starts this worker too (L2). An offline row still takes work: it
// waits in the queue.
const WAKE = Object.freeze({ offline: "筆電離線", label: "啟動筆電", href: "awarewave-codex://start" });
const LEASE_MS = 3 * 60 * 1000,
  ALIVE_MS = 60 * 1000,
  CLAIM_WAIT_MS = 25 * 1000,
  KEEP_DONE_MS = 7 * 24 * 3600 * 1000,
  // The browser watches a job until its deadlineAt (shared/runtime.js reconcileJobs); a queued / running clip is pushed
  // this far ahead on every poll, so the watch lasts as long as the lease holds.
  WATCH_MS = 10 * 60 * 1000,
  MAX_ATTEMPTS = 2;
const ERRORS = Object.freeze({ engine_failed: "筆電生成失敗；請重試。", engine_oom: "筆電顯示卡記憶體不足；請重試。" });
const ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

let dir = null,
  lastSeenAt = 0;
const wake = new EventEmitter();
wake.setMaxListeners(0);

function configure(folder) {
  const next = path.resolve(folder);
  if (next !== dir) {
    dir = next;
    lastSeenAt = 0;
  }
  fs.mkdirSync(dir, { recursive: true });
}
const queueDir = () => {
  if (!dir) throw Error("筆電佇列尚未設定");
  return dir;
};
const file = (id, ext) => path.join(queueDir(), id + ext);
const writeRecord = (rec) => {
  const tmp = file(rec.id, ".json." + crypto.randomUUID() + ".tmp");
  fs.writeFileSync(tmp, JSON.stringify(rec));
  fs.renameSync(tmp, file(rec.id, ".json"));
};
const readRecord = (id) => {
  if (!ID_RE.test(String(id || ""))) return null;
  try { return JSON.parse(fs.readFileSync(file(id, ".json"), "utf8")); } catch { return null; }
};
const records = () => fs.readdirSync(queueDir()).filter((n) => /^[0-9a-f-]{36}\.json$/.test(n)).map((n) => readRecord(n.slice(0, 36))).filter(Boolean);
const FRAME_EXTS = ["png", "jpg", "webp"];
const removeFiles = (id) => {
  for (const ext of [".json", ".mp4", ...FRAME_EXTS.flatMap((e) => [".start." + e, ".end." + e])]) fs.rmSync(file(id, ext), { force: true });
};
const finished = (rec, fields) => Object.assign(rec, { finishedAt: Date.now(), ...fields });
// The worker holds the clip's current lease (claimNext); anything else is a stale worker.
const holds = (rec, lease) => !!rec && rec.status === "running" && typeof lease === "string" && !!lease && rec.lease === lease;

// Lapsed leases go back (first time) or fail (second); a cancelled one just ends; finished clips older than KEEP_DONE_MS
// are removed.
function sweep(now = Date.now()) {
  for (const rec of records()) {
    if (rec.status === "running" && rec.leaseUntil < now) {
      if (rec.cancel) finished(rec, { status: "canceled" });
      else {
        rec.attempts = (rec.attempts || 0) + 1;
        if (rec.attempts >= MAX_ATTEMPTS) finished(rec, { status: "failed", error: "筆電離線：連續兩次沒有回報進度，工作已停止；請開著筆電後重試。" });
        else Object.assign(rec, { status: "queued", leaseUntil: 0, lease: null });
      }
      writeRecord(rec);
    } else if (["succeeded", "failed", "canceled"].includes(rec.status) && now - (rec.finishedAt || rec.createdAt) > KEEP_DONE_MS) removeFiles(rec.id);
  }
}

// = codexAllowed: a signed staff identity whose user id is CODEX_IMAGE_OWNER_USER_ID; unset owner or no identity = nobody.
const allowed = (who, env) => {
  const owner = String(env.CODEX_IMAGE_OWNER_USER_ID || "").trim();
  return !!owner && !!who && who.userKind === "staff" && String(who.userId || "") === owner;
};
const configured = (env) => !!String(env.LAPTOP_VIDEO_SECRET || "").trim();
const alive = (now = Date.now()) => now - lastSeenAt < ALIVE_MS;

// 503 = nothing was sent (shared/runtime.js treats it as a safe rejection).
function token(env) {
  if (!configured(env)) throw Object.assign(Error("此伺服器尚未設定 LAPTOP_VIDEO_SECRET，無法使用筆電生成。"), { status: 503 });
  return env.LAPTOP_VIDEO_SECRET;
}

function writeFrame(id, which, url) {
  const m = /^data:image\/(png|jpeg|webp);base64,(.+)$/.exec(url || "");
  if (!m) throw Error("參考圖格式無效");
  const ext = m[1] === "jpeg" ? "jpg" : m[1];
  fs.writeFileSync(file(id, "." + which + "." + ext), Buffer.from(m[2], "base64"));
  return ext;
}

/** Queues one clip; returns its id. imageUrl = the first frame, endImageUrl = the last (flf model only). */
async function create({ model, prompt, imageUrl, endImageUrl, ratio, seconds }) {
  if (!Object.hasOwn(MODELS, model)) throw Error("筆電沒有這個模型：" + model);
  if (!imageUrl) throw Error("筆電生成需要一張首幀圖");
  const id = crypto.randomUUID();
  const start = writeFrame(id, "start", imageUrl),
    end = endImageUrl && MODELS[model].lastFrame ? writeFrame(id, "end", endImageUrl) : null;
  writeRecord({ id, model, prompt: String(prompt || ""), seconds, ratio, start, end, status: "queued", attempts: 0, leaseUntil: 0, elapsedSec: 0, createdAt: Date.now(), startedAt: null });
  wake.emit("queued");
  return id;
}

/** { status: queued|running|succeeded|failed, output?, error?, detail?, watchUntil? }. */
async function status({ id }) {
  const now = Date.now();
  sweep(now);
  const rec = readRecord(id);
  if (!rec) return { status: "failed", error: "筆電佇列找不到這個工作" };
  if (rec.status === "queued") {
    const ahead = records().filter((r) => r.status === "queued" && (r.createdAt < rec.createdAt || (r.createdAt === rec.createdAt && r.id < rec.id))).length;
    return { status: "queued", detail: { position: ahead + 1, online: alive(now) }, watchUntil: now + WATCH_MS };
  }
  // elapsedSec = the laptop's own count of seconds on this clip (heartbeat `progress`, L2 worker): the page shows 生成中 m 分.
  if (rec.status === "running") return { status: "running", detail: { startedAt: new Date(rec.startedAt).toISOString(), elapsedSec: rec.elapsedSec || 0, online: alive(now) }, watchUntil: now + WATCH_MS };
  if (rec.status === "succeeded") return { status: "succeeded", output: { id: rec.id } };
  return { status: "failed", error: rec.error || "已取消" };
}

/** { video: Buffer, usage: null } from status().output. */
async function download({ output }) {
  const rec = readRecord(output?.id);
  if (rec?.status !== "succeeded") throw Error("筆電沒有交回影片");
  return { video: fs.readFileSync(file(rec.id, ".mp4")), usage: null };
}

/** Marks the clip cancelled: a queued one never runs, a running one stops at the laptop's next heartbeat. Nothing is billed. */
async function cancel({ id }) {
  const rec = readRecord(id);
  if (rec && ["queued", "running"].includes(rec.status)) {
    rec.cancel = true;
    if (rec.status === "queued") finished(rec, { status: "canceled" });
    writeRecord(rec);
  }
  return true;
}

// --- the laptop's routes (server.cjs routes /api/laptop-video/* here before any org) ---
const digest = (v) => crypto.createHash("sha256").update(String(v)).digest();
function send(res, status, value) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(JSON.stringify(value));
}
async function jsonBody(req) {
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > 64 * 1024) throw Object.assign(Error("body_too_large"), { status: 413 });
    chunks.push(c);
  }
  try { return chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {}; } catch { throw Object.assign(Error("bad_json"), { status: 400 }); }
}
function claimNext(now) {
  const next = records().filter((r) => r.status === "queued").sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1))[0];
  if (!next) return null;
  Object.assign(next, { status: "running", lease: crypto.randomUUID(), leaseUntil: now + LEASE_MS, startedAt: next.startedAt || now, elapsedSec: 0 });
  writeRecord(next);
  return { id: next.id, lease: next.lease, model: next.model, prompt: next.prompt, seconds: next.seconds, ratio: next.ratio, start: "/api/laptop-video/frame/" + next.id + "/start", end: next.end ? "/api/laptop-video/frame/" + next.id + "/end" : null };
}
// Long poll: answers at once with a clip, else waits up to CLAIM_WAIT_MS for one (a create wakes it); none = null.
async function claim(req, env) {
  const asked = Number(vwEnv(env, "LAPTOP_CLAIM_WAIT_MS") ?? CLAIM_WAIT_MS);
  const until = Date.now() + Math.max(0, Math.min(CLAIM_WAIT_MS, Number.isFinite(asked) ? asked : CLAIM_WAIT_MS));
  let closed = false;
  req.once("close", () => (closed = true));
  for (;;) {
    lastSeenAt = Date.now();
    sweep(lastSeenAt);
    const job = claimNext(lastSeenAt);
    if (job || closed || Date.now() >= until) return job;
    await new Promise((resolve) => {
      const t = setTimeout(done, Math.min(until - Date.now(), 5000));
      function done() { clearTimeout(t); wake.off("queued", done); resolve(); }
      wake.once("queued", done);
    });
  }
}
async function complete(req, url, env) {
  const type = String(req.headers["content-type"] || "");
  if (/^application\/json/.test(type)) {
    const { id, lease, error } = await jsonBody(req), rec = readRecord(id);
    if (!holds(rec, lease)) return { status: 409, value: { error: "stale_lease" } };
    if (rec.cancel) finished(rec, { status: "canceled" });
    else if (error === "gpu_busy") Object.assign(rec, { status: "queued", leaseUntil: 0, lease: null }); // the GPU lock was taken: not an attempt
    else if (Object.hasOwn(ERRORS, error)) finished(rec, { status: "failed", error: ERRORS[error] });
    else return { status: 400, value: { error: "unknown_error_code" } };
    writeRecord(rec);
    if (rec.status === "queued") wake.emit("queued");
    return { status: 200, value: { ok: true } };
  }
  if (!/^video\/mp4$/.test(type)) return { status: 415, value: { error: "need_mp4_or_json" } };
  const id = url.searchParams.get("id"), lease = url.searchParams.get("lease"), rec = readRecord(id);
  if (!holds(rec, lease)) return { status: 409, value: { error: "stale_lease" } };
  if (rec.cancel) return { status: 409, value: { error: "not_running" } };
  const limit = Number(vwEnv(env, "UPLOAD_BYTES")) || 500 * 1024 * 1024; // = chunked-upload.cjs LIMITS.fileBytes
  const tmp = file(id, ".mp4." + crypto.randomUUID() + ".tmp");
  let size = 0, head = Buffer.alloc(0), out = null;
  try {
    out = fs.createWriteStream(tmp);
    for await (const c of req.iterator({ destroyOnReturn: false })) {
      size += c.length;
      if (size > limit) throw Object.assign(Error("too_large"), { status: 413 });
      if (head.length < 12) head = Buffer.concat([head, c]).subarray(0, 12);
      if (!out.write(c)) await new Promise((r) => out.once("drain", r));
    }
    await new Promise((resolve, reject) => out.end((e) => (e ? reject(e) : resolve())));
    if (head.length < 12 || head.subarray(4, 8).toString("latin1") !== "ftyp") throw Object.assign(Error("not_mp4"), { status: 400 });
    const now = readRecord(id); // a cancel, lapse or new claim during the upload wins
    if (!holds(now, lease)) throw Object.assign(Error("stale_lease"), { status: 409 });
    if (now.cancel) throw Object.assign(Error("not_running"), { status: 409 });
    fs.renameSync(tmp, file(id, ".mp4"));
    writeRecord(finished(now, { status: "succeeded" }));
    return { status: 200, value: { ok: true } };
  } catch (e) {
    out?.destroy();
    fs.rmSync(tmp, { force: true });
    if (!e.status) throw e;
    return { status: e.status, value: { error: e.message } };
  }
}

/** Answers /api/laptop-video/*; false = not this route. */
async function handle(req, res, env) {
  const url = new URL(req.url, "http://localhost");
  if (!url.pathname.startsWith("/api/laptop-video/")) return false;
  const secret = String(env.LAPTOP_VIDEO_SECRET || "").trim(),
    given = /^Bearer\s+(.+)$/i.exec(String(req.headers.authorization || ""))?.[1]?.trim() || "";
  if (!secret || !dir) return send(res, 404, { error: "not_found" }), true;
  if (!given || !crypto.timingSafeEqual(digest(given), digest(secret))) return send(res, 401, { error: "unauthorized" }), true;
  const route = url.pathname.slice("/api/laptop-video".length);
  try {
    if (req.method === "POST" && route === "/claim") {
      const job = await claim(req, env);
      if (job) send(res, 200, job);
      else { res.writeHead(204, { "Cache-Control": "no-store" }); res.end(); }
    } else if (req.method === "POST" && route === "/heartbeat") {
      const { id, lease, progress } = await jsonBody(req), rec = readRecord(id);
      lastSeenAt = Date.now();
      if (!holds(rec, lease)) return send(res, 200, { cancel: true }), true; // a stale worker stops; the lease is not extended
      if (rec.cancel) {
        writeRecord(finished(rec, { status: "canceled" }));
        return send(res, 200, { cancel: true }), true;
      }
      // progress = seconds the laptop has spent on this clip (scripts/laptop-video-worker.mjs), kept as elapsedSec.
      Object.assign(rec, { leaseUntil: lastSeenAt + LEASE_MS, ...(Number.isFinite(Number(progress)) ? { elapsedSec: Math.max(0, Math.round(Number(progress))) } : {}) });
      writeRecord(rec);
      send(res, 200, { cancel: false });
    } else if (req.method === "POST" && route === "/complete") {
      lastSeenAt = Date.now();
      const r = await complete(req, url, env);
      send(res, r.status, r.value);
    } else if (req.method === "GET" && /^\/frame\/[0-9a-f-]{36}\/(start|end)$/.test(route)) {
      const [, , id, which] = route.split("/"), rec = readRecord(id), ext = rec?.[which];
      if (!rec || !FRAME_EXTS.includes(ext)) return send(res, 404, { error: "not_found" }), true;
      const body = fs.readFileSync(file(id, "." + which + "." + ext));
      res.writeHead(200, { "Content-Type": "image/" + (ext === "jpg" ? "jpeg" : ext), "Content-Length": body.length, "Cache-Control": "no-store" });
      res.end(body);
    } else send(res, 404, { error: "not_found" });
  } catch (e) {
    if (!e.status) console.error("[vw] laptop-video:", e.message);
    if (!res.headersSent) send(res, e.status || 500, { error: e.status ? e.message : "server_error" });
  }
  return true;
}

module.exports = { MODELS, WAKE, token, create, status, download, cancel, configure, configured, allowed, alive, handle, LEASE_MS };

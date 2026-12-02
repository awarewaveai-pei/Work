// node --test scripts/__tests__/laptop-video-worker.test.mjs -- L2 of the laptop video source
// (agency-os/handoffs/2026-12-02-local-video-workbench/briefs/L2.md). Fake workbench server + fake engine; no GPU.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createWorker } from "../laptop-video-worker.mjs";

const SECRET = "made-up-laptop-secret-000";
const root = mkdtempSync(path.join(tmpdir(), "l2-worker-test-"));

// Fake engine (L3 contract): mode ok | sleep | exit:<n>. Writes its pid so the test can check it was killed.
const ENGINE_JS = path.join(root, "fake-engine.mjs");
writeFileSync(ENGINE_JS, `
import { writeFileSync, readFileSync } from "node:fs";
const [mode, pidFile, ...rest] = process.argv.slice(2);
const arg = (f) => { const i = rest.indexOf(f); return i >= 0 ? rest[i + 1] : undefined; };
writeFileSync(pidFile, String(process.pid));
if (mode === "ok") setTimeout(() => {
  writeFileSync(arg("--out"), "MP4|" + readFileSync(arg("--prompt-file"), "utf8") + "|" + (arg("--end") ? "flf" : "i2v"));
  process.exit(0);
}, 250);
else if (mode === "sleep") setTimeout(() => process.exit(0), 60_000);
else process.exit(Number(mode.split(":")[1]));
`);

/** Fake workbench: hands out one job, records every request; heartbeat answers `cancel`. */
async function fakeServer({ cancel = false, end = true } = {}) {
  const calls = [];
  let handedOut = false;
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = Buffer.concat(chunks);
    const url = new URL(req.url, "http://x");
    calls.push({ route: url.pathname, query: url.search, type: req.headers["content-type"], auth: req.headers.authorization, body });
    if (req.headers.authorization !== `Bearer ${SECRET}`) { res.writeHead(401).end(); return; }
    const json = (o) => res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(o));
    if (url.pathname === "/api/laptop-video/claim") {
      if (handedOut) { res.writeHead(204).end(); return; }
      handedOut = true;
      return json({ id: "job-1", prompt: "a cat walks", seconds: 5, ratio: "16:9",
        start: "/api/laptop-video/frame/job-1/start", end: end ? "/api/laptop-video/frame/job-1/end" : null });
    }
    if (url.pathname.startsWith("/api/laptop-video/frame/")) return res.writeHead(200, { "Content-Type": "image/png" }).end("PNG");
    if (url.pathname === "/api/laptop-video/heartbeat") return json({ cancel });
    if (url.pathname === "/api/laptop-video/complete") return json({ ok: true });
    res.writeHead(404).end();
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  return { base: `http://127.0.0.1:${server.address().port}`, calls, close: () => new Promise((r) => server.close(r)) };
}

function worker(srv, mode, extra = {}) {
  const dir = mkdtempSync(path.join(root, "w-"));
  const pidFile = path.join(dir, "engine.pid");
  const tmpRoot = path.join(dir, "tmp");
  const w = createWorker({ base: srv.base, secret: SECRET, engine: [process.execPath, ENGINE_JS, mode, pidFile],
    gpuLock: path.join(dir, "gpu.lock"), tmpRoot, heartbeatMs: 50, ...extra });
  return { w, pidFile, tmpRoot, gpuLock: path.join(dir, "gpu.lock") };
}

const routes = (calls) => calls.map((c) => c.route.replace("/api/laptop-video/", ""));
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

test("claim → frames → heartbeat → mp4 uploaded for that job; temp folder removed", async () => {
  const srv = await fakeServer();
  try {
    const { w, tmpRoot } = worker(srv, "ok", { heartbeatMs: 40 });
    assert.equal(await w.runOne(), "worked");
    const r = routes(srv.calls);
    assert.deepEqual(r.slice(0, 3), ["claim", "frame/job-1/start", "frame/job-1/end"]);
    assert.ok(r.includes("heartbeat"), "at least one heartbeat while the engine ran");
    const done = srv.calls.at(-1);
    assert.equal(done.route, "/api/laptop-video/complete");
    assert.equal(done.query, "?id=job-1");
    assert.equal(done.type, "video/mp4");
    assert.equal(done.body.toString(), "MP4|a cat walks|flf");
    assert.ok(srv.calls.every((c) => c.auth === `Bearer ${SECRET}`));
    assert.deepEqual(existsSync(tmpRoot) ? readdirSync(tmpRoot) : [], []);
  } finally { await srv.close(); }
});

test("heartbeat answers cancel → engine killed, nothing uploaded", async () => {
  const srv = await fakeServer({ cancel: true });
  try {
    const { w, pidFile } = worker(srv, "sleep");
    const t0 = Date.now();
    assert.equal(await w.runOne(), "worked");
    assert.ok(Date.now() - t0 < 20_000, "did not wait for the 60 s engine");
    assert.equal(alive(Number(readFileSync(pidFile, "utf8"))), false);
    assert.equal(routes(srv.calls).includes("complete"), false);
  } finally { await srv.close(); }
});

for (const [code, error] of [[3, "engine_oom"], [4, "gpu_busy"], [1, "engine_failed"]]) {
  test(`engine exit ${code} → complete { error: "${error}" }`, async () => {
    const srv = await fakeServer({ end: false });
    try {
      const { w } = worker(srv, `exit:${code}`);
      assert.equal(await w.runOne(), "worked");
      const done = srv.calls.at(-1);
      assert.equal(done.route, "/api/laptop-video/complete");
      assert.deepEqual(JSON.parse(done.body.toString()), { id: "job-1", error });
    } finally { await srv.close(); }
  });
}

test("gpu.lock exists → no claim", async () => {
  const srv = await fakeServer();
  try {
    const { w, gpuLock } = worker(srv, "ok");
    mkdirSync(gpuLock);
    assert.equal(await w.runOne(), "busy");
    assert.equal(srv.calls.length, 0);
  } finally { await srv.close(); }
});

// Card L1 (agency-os/handoffs/2026-12-02-local-video-workbench/briefs/L1.md): the 筆電（免費）source. A real server in
// proxy mode (signed identities, one data folder per org, no main system) and a fake laptop speaking the internal routes.
// Lease lapses are made by moving a queued clip's leaseUntil into the past on disk (the clock is not faked).
const assert = require("node:assert/strict"), fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const { createServer } = require("../server.cjs");
const { sign } = require("../backend/session-signature.cjs");

const OWNER = "11111111-1111-4111-8111-111111111111", OTHER = "22222222-2222-4222-8222-222222222222";
const ORG = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", ORG2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const SECRET = "laptop-secret", I2V = "laptop-wan22-i2v", FLF = "laptop-wan22-flf";
const png = (n) => Buffer.concat([Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jTioAAAAASUVORK5CYII=", "base64"), Buffer.from([n])]);
const dataUrl = (b) => "data:image/png;base64," + b.toString("base64");
const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from("ftypisom"), Buffer.alloc(64, 7)]);
const ENV = { OPENAI_API_KEY: "test-only", VW_TRUST_PROXY_IDENTITY: "1", VW_ALLOWED_HOSTS: "127.0.0.1:*", VW_INTERNAL_TOKEN: "internal-secret", LAPTOP_VIDEO_SECRET: SECRET, CODEX_IMAGE_OWNER_USER_ID: OWNER, VW_LAPTOP_CLAIM_WAIT_MS: "200" };

async function start(dataDir, env = ENV) {
  const server = createServer({ dataDir, env, fetchImpl: () => { throw Error("Provider calls are forbidden in tests"); } });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  server.unref();
  return { server, base: "http://127.0.0.1:" + server.address().port };
}
const identity = (userId = OWNER, { org = ORG, kind = "staff" } = {}) => {
  const f = { userId, orgId: org, billingOrgId: org, userKind: kind, role: "owner", expires: String(Math.floor(Date.now() / 1000) + 120) };
  return { "X-VW-User-Id": f.userId, "X-VW-Org-Id": f.orgId, "X-VW-Billing-Org-Id": f.billingOrgId, "X-VW-User-Kind": f.userKind, "X-VW-Role": f.role, "X-VW-Expires": f.expires, "X-VW-Signature": sign("internal-secret", f) };
};
const vw = (base, who = identity()) => async (route, body, method = body === undefined ? "GET" : "POST") => {
  const r = await fetch(base + "/api/vw" + route, { method, headers: { ...who, "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, body: await r.json() };
};
const laptop = (base, key = SECRET) => async (route, body, type = "application/json") => {
  const r = await fetch(base + "/api/laptop-video" + route, {
    method: body === undefined && route.startsWith("/frame/") ? "GET" : "POST",
    headers: { ...(key ? { Authorization: "Bearer " + key } : {}), "Content-Type": type },
    body: body === undefined ? (route.startsWith("/frame/") ? undefined : "{}") : Buffer.isBuffer(body) ? body : JSON.stringify(body),
  });
  const buf = Buffer.from(await r.arrayBuffer());
  return { status: r.status, type: r.headers.get("content-type"), bytes: buf, body: /json/.test(r.headers.get("content-type") || "") ? JSON.parse(buf.toString("utf8")) : null };
};
const job = (model, { end = false } = {}) => ({
  type: "video", mode: "reference", referenceMode: "first", prompt: "一隻貓走過窗台",
  settings: { model, ratio: "16:9", quality: "720p", duration: 5 },
  references: { firstFrame: [{ url: dataUrl(png(1)) }], ...(end ? { lastFrame: [{ url: dataUrl(png(2)) }] } : {}) },
});
const record = (dataDir, id) => path.join(dataDir, "laptop-video", id + ".json");
const lapse = (dataDir, id) => {
  const rec = JSON.parse(fs.readFileSync(record(dataDir, id), "utf8"));
  fs.writeFileSync(record(dataDir, id), JSON.stringify({ ...rec, leaseUntil: Date.now() - 1 }));
};
async function created(call, input) {
  const r = await call("/generations", input);
  assert.equal(r.status, 202, JSON.stringify(r.body));
  for (let i = 0; i < 100; i++) {
    const j = (await call("/generations/" + r.body.id)).body;
    if (j.providerId) return j;
    await new Promise((res) => setTimeout(res, 20));
  }
  throw Error("job never reached the laptop queue: " + JSON.stringify((await call("/generations/" + r.body.id)).body).slice(0, 600));
}

(async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "vw-laptop-"));
  let { server, base } = await start(dataDir);
  const owner = vw(base), other = vw(base, identity(OTHER)), clientOwner = vw(base, identity(OWNER, { kind: "client" })), lap = laptop(base);

  // 1. The laptop's routes: no key / a wrong key = 401.
  assert.equal((await laptop(base, null)("/claim")).status, 401);
  assert.equal((await laptop(base, "wrong")("/claim")).status, 401);
  console.log("PASS wrong or missing laptop key -> 401");

  // 2. Only the owner (staff, CODEX_IMAGE_OWNER_USER_ID) sees the two rows; lastFrame only on the flf row; offline until a claim.
  const caps = (await owner("/capabilities")).body;
  const rows = caps.videoModels.filter((m) => m.provider === "Laptop");
  assert.deepEqual(rows.map((m) => m.id), [I2V, FLF]);
  assert.deepEqual(rows.map((m) => [m.usdPerSec, m.firstFrame, m.audio, m.lastFrame, m.available, m.durations, m.ratios]), [[0, true, false, undefined, false, [5], ["16:9", "9:16"]], [0, true, false, true, false, [5], ["16:9", "9:16"]]]);
  assert.ok(caps.videoModels.filter((m) => m.provider !== "Laptop").every((m) => !("lastFrame" in m)), "other models carry no lastFrame field");
  assert.notEqual(caps.videoModels[0].provider, "Laptop", "never the default model");
  for (const [name, call] of [["another staff user", other], ["the owner's id as a client", clientOwner]])
    assert.ok(!(await call("/capabilities")).body.videoModels.some((m) => m.provider === "Laptop"), name + " sees no laptop row");
  console.log("PASS only the owner sees the two laptop rows (flf has lastFrame)");

  // 3. Anyone else naming a laptop model is refused before any job exists (never run as the default model).
  for (const call of [other, clientOwner]) {
    const r = await call("/generations", job(FLF, { end: true }));
    assert.equal(r.status, 403, JSON.stringify(r.body));
    assert.match(r.body.error.message, /只限擁有者/);
  }
  assert.ok(!fs.existsSync(path.join(dataDir, "orgs", ORG, "jobs.json")) || !JSON.parse(fs.readFileSync(path.join(dataDir, "orgs", ORG, "jobs.json"), "utf8")).length, "no job recorded");
  console.log("PASS a non-owner's laptop job is refused (403, no job)");

  // 4. Owner: 首尾幀 job -> queued -> claim -> frames -> heartbeat -> complete -> succeeded, NT$0, the returned file.
  const a = await created(owner, job(FLF, { end: true }));
  assert.equal(a.video.provider, "Laptop");
  let g = (await owner("/generations/" + a.id)).body;
  assert.equal(g.status, "queued");
  assert.equal(g.vendorDetail.position, 1);
  const c = await lap("/claim");
  assert.equal(c.status, 200);
  assert.equal(c.body.id, a.providerId);
  assert.deepEqual([c.body.seconds, c.body.ratio, c.body.model, c.body.prompt], [5, "16:9", FLF, "一隻貓走過窗台"]);
  assert.deepEqual((await lap(c.body.start.slice("/api/laptop-video".length))).bytes, png(1));
  assert.deepEqual((await lap(c.body.end.slice("/api/laptop-video".length))).bytes, png(2), "the last frame reaches the laptop");
  assert.ok((await owner("/capabilities")).body.videoModels.filter((m) => m.provider === "Laptop").every((m) => m.available), "online after a claim");
  // progress = seconds the laptop has run (scripts/laptop-video-worker.mjs), shown as elapsedSec, never a percent.
  assert.deepEqual((await lap("/heartbeat", { id: c.body.id, lease: c.body.lease, progress: 540 })).body, { cancel: false });
  g = (await owner("/generations/" + a.id)).body;
  assert.deepEqual([g.status, g.vendorDetail.elapsedSec, g.progress], ["running", 540, 0]);
  assert.ok(Date.parse(g.deadlineAt) > Date.now() + 9 * 60 * 1000, "the browser keeps watching while the lease holds");
  assert.equal((await lap("/complete?id=" + c.body.id + "&lease=" + c.body.lease, mp4, "video/mp4")).status, 200);
  g = (await owner("/generations/" + a.id)).body;
  assert.equal(g.status, "succeeded", JSON.stringify(g));
  assert.deepEqual(fs.readFileSync(path.join(dataDir, "orgs", ORG, g.result.url.slice(1))), mp4);
  assert.deepEqual([g.result.origin.provider, g.result.origin.costUsd], ["Laptop", 0]);
  console.log("PASS claim -> heartbeat -> complete: job succeeded with the laptop's mp4, cost 0");

  // 5. 照片動 (first frame only): the claim has no end frame. A lapsed lease goes back once, the second lapse fails it.
  const b = await created(owner, job(I2V));
  let cb = await lap("/claim");
  assert.deepEqual([cb.body.id, cb.body.end], [b.providerId, null]);
  lapse(dataDir, cb.body.id);
  g = (await owner("/generations/" + b.id)).body;
  assert.equal(g.status, "queued", "first lapse: back in the queue");
  assert.equal(JSON.parse(fs.readFileSync(record(dataDir, cb.body.id), "utf8")).attempts, 1);
  cb = await lap("/claim");
  assert.equal(cb.body.id, b.providerId);
  lapse(dataDir, cb.body.id);
  g = (await owner("/generations/" + b.id)).body;
  assert.equal(g.status, "failed");
  assert.match(g.error, /筆電離線/);
  console.log("PASS lease lapse: first back to the queue, second failed (筆電離線)");

  // 6. gpu_busy goes back without counting; engine_oom fails with a plain sentence.
  const d = await created(owner, job(I2V));
  let cd = await lap("/claim");
  assert.equal((await lap("/complete", { id: cd.body.id, lease: cd.body.lease, error: "gpu_busy" })).status, 200);
  const busy = JSON.parse(fs.readFileSync(record(dataDir, cd.body.id), "utf8"));
  assert.deepEqual([busy.status, busy.attempts, busy.lease], ["queued", 0, null], "requeued: no attempt, lease cleared");
  cd = await lap("/claim");
  assert.equal(cd.body.id, d.providerId);
  await lap("/complete", { id: cd.body.id, lease: cd.body.lease, error: "engine_oom" });
  g = (await owner("/generations/" + d.id)).body;
  assert.equal(g.status, "failed");
  assert.match(g.error, /記憶體不足/);
  console.log("PASS gpu_busy requeues without an attempt; engine_oom fails");

  // 7. Cancel while running: the next heartbeat says stop; a late upload is refused.
  const e = await created(owner, job(I2V));
  const ce = await lap("/claim");
  assert.equal((await owner("/generations/" + e.id + "/cancel", {})).body.status, "cancelled");
  assert.deepEqual((await lap("/heartbeat", { id: ce.body.id, lease: ce.body.lease, progress: 50 })).body, { cancel: true });
  assert.equal((await lap("/complete?id=" + ce.body.id + "&lease=" + ce.body.lease, mp4, "video/mp4")).status, 409);
  console.log("PASS cancel -> heartbeat answers cancel: true");

  // 8. One live lease (B1-fix2): worker A's lease lapses, worker B claims the same clip; A's return is refused (409
  // stale_lease, nothing written) and A's heartbeat says stop without extending; after a restart B still returns it.
  // The clip comes from another org: one queue for the server.
  const f = await created(vw(base, identity(OWNER, { org: ORG2 })), job(I2V));
  const ca = await lap("/claim");
  assert.equal(ca.body.id, f.providerId);
  lapse(dataDir, ca.body.id);
  const cB = await lap("/claim");
  assert.equal(cB.body.id, f.providerId);
  assert.notEqual(cB.body.lease, ca.body.lease, "every claim makes a new lease");
  const held = () => JSON.parse(fs.readFileSync(record(dataDir, f.providerId), "utf8"));
  const before = held();
  const stale = await lap("/complete?id=" + ca.body.id + "&lease=" + ca.body.lease, mp4, "video/mp4");
  assert.deepEqual([stale.status, stale.body], [409, { error: "stale_lease" }]);
  assert.equal((await lap("/complete", { id: ca.body.id, lease: ca.body.lease, error: "engine_failed" })).status, 409, "a stale error report is refused too");
  assert.deepEqual((await lap("/heartbeat", { id: ca.body.id, lease: ca.body.lease, progress: 99 })).body, { cancel: true });
  assert.deepEqual(held(), before, "nothing written for the stale worker: still B's run, lease not extended");
  assert.equal((await lap("/complete?id=" + cB.body.id, mp4, "video/mp4")).status, 409, "no lease at all = stale");
  assert.ok(!fs.existsSync(path.join(dataDir, "laptop-video", f.providerId + ".mp4")), "no file kept from a stale return");
  await new Promise((r) => server.close(r));
  ({ server, base } = await start(dataDir));
  assert.equal((await laptop(base)("/complete?id=" + cB.body.id + "&lease=" + cB.body.lease, mp4, "video/mp4")).status, 200, "B's lease survives the restart");
  g = (await vw(base, identity(OWNER, { org: ORG2 }))("/generations/" + f.id)).body;
  assert.equal(g.status, "succeeded");
  assert.equal((await laptop(base)("/claim")).status, 204, "empty queue: 204 after the wait");
  console.log("PASS stale lease: old worker refused (409 stale_lease, heartbeat cancel), new holder returns it after a restart");

  // 9. No LAPTOP_VIDEO_SECRET: every laptop route is a 404 and no row is offered.
  await new Promise((r) => server.close(r));
  const { LAPTOP_VIDEO_SECRET, ...bare } = ENV;
  ({ server, base } = await start(fs.mkdtempSync(path.join(os.tmpdir(), "vw-laptop-off-")), bare));
  assert.equal((await laptop(base)("/claim")).status, 404);
  assert.equal((await laptop(base)("/frame/" + f.providerId + "/start")).status, 404);
  assert.ok(!(await vw(base)("/capabilities")).body.videoModels.some((m) => m.provider === "Laptop"));
  console.log("PASS no secret -> 404 and no laptop row");
  await new Promise((r) => server.close(r));
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

// Card W5 接上一鏡: the last frame of this org's own video becomes a picture (backend /tools/last-frame) -- the frame is the
// video's last one, other urls / other orgs' files are refused; the shot card offers it only when the shot before has a
// video (old shots too), and a picture taken this way says which shot it came from (shared/story-cast.js).
"use strict";
const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path"),
  http = require("node:http"),
  crypto = require("node:crypto"),
  { spawnSync } = require("node:child_process"),
  ffmpeg = require("ffmpeg-static");
const C = require("../shared/story-cast.js"), Spine = require("../shared/episode-spine.js");
const { createServer } = require("../server.cjs");
const { sign } = require("../backend/session-signature.cjs");
const TOKEN = "internal-secret", A = "11111111-1111-4111-8111-111111111111", B = "22222222-2222-4222-8222-222222222222";

// Old data: two shots of the old shape (no id, no steps). Shot 1 with a video -> shot 2 offers it; without -> not.
{
  assert.deepEqual(C.prevFrame({ shots: [{ text: "a", video: "/generated/v.mp4" }, { text: "b" }] }, 1), { index: 0, video: "/generated/v.mp4" });
  assert.equal(C.prevFrame({ shots: [{ text: "a", image: "/generated/a.png" }, { text: "b" }] }, 1), null);
  assert.equal(C.prevFrame({ shots: [{ text: "a", video: "/generated/v.mp4" }] }, 0), null, "the first shot has no shot before");
  assert.equal(C.frameSource({ shots: [{ text: "b", image: "/generated/b.png" }] }, { text: "b", image: "/generated/b.png" }), null, "old shot: no label");
  console.log("PASS 舊資料：第 1 鏡有影片 → 第 2 鏡有「接上一鏡」；沒影片 → 沒有");
}
// The label: setShot remembers where the picture came from; a later 換圖 drops the label; a deleted source says so.
{
  const projects = [{ id: "p", episodes: [{ id: "e", steps: [], shots: [{ id: "s1", video: "/generated/v.mp4" }, { id: "s2", image: "/generated/old.png" }] }] }];
  const e = projects[0].episodes[0];
  assert.ok(Spine.setShot(projects, { projectId: "p", episodeId: "e", shotId: "s2", url: "/generated/f.png", kind: "image", tool: "last-frame", from: [{ slot: "shot:s1", key: "/generated/v.mp4" }] }));
  assert.equal(e.shots[1].image, "/generated/f.png");
  assert.deepEqual(C.frameSource(e, e.shots[1]), { index: 0 });
  e.shots.splice(0, 1);
  assert.deepEqual(C.frameSource(e, e.shots[0]), { index: -1 });
  Spine.setShot(projects, { projectId: "p", episodeId: "e", shotId: "s2", url: "/generated/lib.png", kind: "image", tool: "library" });
  assert.equal(C.frameSource(e, e.shots[0]), null, "a picture from 換圖 is not labelled");
  console.log("PASS 標示：取自鏡頭 01；來源鏡頭刪了說已刪除；之後換圖就不再標示");
}

function request(port, method, pathname, headers = {}, body) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port, method, path: pathname, headers: { "Content-Type": "application/json", ...headers } }, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => resolve({ status: res.statusCode, body: Buffer.concat(chunks) }));
    });
    req.on("error", reject);
    req.end(body);
  });
}
async function listen(options) {
  const server = createServer(options);
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  return { server, port: server.address().port };
}
// One frame as raw RGB (compares pictures, not encoder bytes).
const raw = (file, select) =>
  spawnSync(ffmpeg, ["-hide_banner", "-i", file, ...(select ? ["-vf", select] : []), "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { windowsHide: true, maxBuffer: 1 << 24 }).stdout;

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vw-w5-")), clip = path.join(dir, "clip.mp4");
  // 2 s at 24 fps = frames 0..47; testsrc2 changes every frame.
  const made = spawnSync(ffmpeg, ["-y", "-hide_banner", "-f", "lavfi", "-i", "testsrc2=s=320x180:r=24:d=2", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", clip], { windowsHide: true });
  assert.equal(made.status, 0, made.stderr?.toString().slice(-400));
  const put = (root) => {
    const id = crypto.randomUUID();
    fs.mkdirSync(path.join(root, "generated"), { recursive: true });
    fs.copyFileSync(clip, path.join(root, "generated", id + ".mp4"));
    return "/generated/" + id + ".mp4";
  };
  const local = await listen({ dataDir: path.join(dir, "local"), env: {} });
  const proxy = await listen({ dataDir: path.join(dir, "proxy"), env: { VW_TRUST_PROXY_IDENTITY: "1", VW_INTERNAL_TOKEN: TOKEN, VW_ALLOWED_HOSTS: "127.0.0.1:*" } });
  const signed = (org) => {
    const f = { userId: "u-" + org.slice(0, 4), orgId: org, billingOrgId: "", userKind: "staff", role: "owner", expires: String(Math.floor(Date.now() / 1000) + 120) };
    return { "X-VW-User-Id": f.userId, "X-VW-Org-Id": f.orgId, "X-VW-Billing-Org-Id": f.billingOrgId, "X-VW-User-Kind": f.userKind, "X-VW-Role": f.role, "X-VW-Expires": f.expires, "X-VW-Signature": sign(TOKEN, f) };
  };
  const take = (port, url, headers) => request(port, "POST", "/api/vw/tools/last-frame", headers, JSON.stringify({ url, parentAssetId: "job-x" }));
  try {
    // The picture is the video's last frame (frame 47), not its first.
    {
      const url = put(path.join(dir, "local")), r = await take(local.port, url);
      assert.equal(r.status, 201, r.body.toString());
      const got = JSON.parse(r.body);
      assert.match(got.url, /^\/generated\/[0-9a-f-]{36}\.png$/);
      assert.deepEqual(got.origin, { kind: "render", engine: "last-frame", sourceUrl: url, parentAssetId: "job-x", costUsd: 0 });
      const png = path.join(dir, "local", got.url.slice(1));
      assert.equal(fs.readFileSync(png).readUInt32BE(0), 0x89504e47);
      const frame = raw(png);
      assert.ok(frame.length === 320 * 180 * 3);
      assert.ok(frame.equals(raw(clip, "select=eq(n\\,47)")), "the last frame");
      assert.ok(!frame.equals(raw(clip, "select=eq(n\\,0)")), "not the first frame");
      assert.ok(!frame.equals(raw(clip, "select=eq(n\\,46)")), "not the one before the last");
      assert.deepEqual(fs.readdirSync(path.join(dir, "local", "generated")).filter((n) => n.includes(".tmp.")), [], "no temp file left");
      console.log("PASS 2 秒測試片：取出的是最後一格（第 48 格），不是第一格；PNG、origin 帶來源、不計費");
    }
    // Ownership: only this org's own /generated/ or /media/ video; another org's file, other urls, `..` -> refused.
    {
      const urlA = put(path.join(dir, "proxy", "orgs", A));
      const before = fs.readdirSync(path.join(dir, "proxy", "orgs", A, "generated")).length;
      const r = await take(proxy.port, urlA, signed(B));
      // Refused by the guard before ffmpeg runs (the server answers 400 for a failed ffmpeg too, so the message is checked).
      const refused = (res, what) => assert.ok(res.status === 400 && JSON.parse(res.body).error.message.includes("只能取本組織自己的影片"), what + ": " + res.status + " " + res.body);
      refused(r, "org B cannot take org A's frame");
      assert.equal(fs.existsSync(path.join(dir, "proxy", "orgs", B, "generated")) && fs.readdirSync(path.join(dir, "proxy", "orgs", B, "generated")).some((n) => n.endsWith(".png")), false);
      assert.equal((await take(proxy.port, urlA, signed(A))).status, 201, "org A can");
      assert.equal(fs.readdirSync(path.join(dir, "proxy", "orgs", A, "generated")).length, before + 1);
      const id = urlA.slice(11, 47);
      for (const bad of [
        "https://example.com/v.mp4", "/generated/../orgs/" + A + "/generated/" + id + ".mp4", "/generated/..%2f" + id + ".mp4",
        "/generated/" + id + ".png", "/assets/clip.mp4", "/library/x.mp3", "/media/" + "a".repeat(64) + "/original.mp4", "", "/generated/" + crypto.randomUUID() + ".mp4",
      ])
        refused(await take(proxy.port, bad, signed(A)), bad);
      console.log("PASS 擁有權：別的組織的影片、外部網址、..、不是影片、不存在的檔 一律 400，不產圖");
    }
  } finally {
    for (const s of [local, proxy]) {
      s.server.closeAllConnections();
      await new Promise((r) => s.server.close(r));
    }
    fs.rmSync(dir, { recursive: true, force: true });
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});

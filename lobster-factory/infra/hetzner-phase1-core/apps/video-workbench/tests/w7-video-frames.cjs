// Card W7 一致性比對也比影片. Zero network, no paid call (next-admin's check is a fake fetch).
// 1 backend/video-frames.cjs: a 2 s clip -> the middle and the last frame (different pictures), JPEG; asked again (also by
//   a fresh instance on the same dataDir) -> the same urls, register called twice in all.
// 2 /bible/video-frames (server, proxy mode): only this org's own videos -- another org's file, outside urls, `..`, a
//   picture, a missing file -> failed, no frame made (ownership guard).
// 3 runCheck (scripts/projects-bible.js): a shot with a video sends its two frames and not its picture, a shot without a
//   video sends its picture; 13 pairs -> 2 batches, the confirm says 13 組／7 個鏡頭／2 批 and the sum of both quotes;
//   each serial number comes back to its own shot and frame.
// 4 no approved revision: declined -> nothing saved, nothing compared; agreed + approved -> compared; agreed + 403 -> not
//   compared (consent guard).
// 5 old data: a shot of the old shape (image only, no id, no video) -> one picture pair, no frame request.
"use strict";
const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path"),
  http = require("node:http"),
  crypto = require("node:crypto"),
  vm = require("node:vm"),
  { spawnSync } = require("node:child_process"),
  ffmpeg = require("ffmpeg-static");
const { createVideoFrames } = require("../backend/video-frames.cjs");
const { createServer } = require("../server.cjs");
const { sign } = require("../backend/session-signature.cjs");
const TOKEN = "internal-secret", A = "11111111-1111-4111-8111-111111111111", B = "22222222-2222-4222-8222-222222222222";
const GENERATED_VIDEO = /^\/generated\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.(mp4|webm|mov)$/;

const raw = (file) => spawnSync(ffmpeg, ["-hide_banner", "-i", file, "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "gray", "-"], { windowsHide: true, maxBuffer: 1 << 24 }).stdout;
function request(port, pathname, headers, body) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port, method: "POST", path: pathname, headers: { "Content-Type": "application/json", ...headers } }, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => resolve({ status: res.statusCode, body: JSON.parse(Buffer.concat(chunks).toString() || "{}") }));
    });
    req.on("error", reject);
    req.end(body);
  });
}

// The projects page's script in a sandbox: fake same-origin fetch (Story Bible chain + next-admin check) and server requests.
function page({ approved = true, approveStatus = 200, confirms = [] } = {}) {
  const doc = { characters: [] };
  const state = { items: approved ? [{ series_id: "series_1", status: "approved", revision: 1, document_json: doc }] : [], posts: [], asks: [], confirms: [], notices: [], html: "" };
  const window = {
    VideoWorkbench: {
      capabilities: { mainSystem: { organizationId: A } },
      sanitize: (s) => s,
      request: async (route, body) => {
        state.asks.push({ route, body: JSON.parse(JSON.stringify(body)) });
        if (route === "/bible/apply") return { production: { character: [{ key: "char_1", refs: ["/approved.jpg"] }] } };
        if (route === "/bible/draft") return { document: doc, keys: {}, missing: [] };
        if (route === "/bible/video-frames")
          return { frames: Object.fromEntries(body.videos.map((v) => [v, [{ at: 2.5, label: "mid", url: v + ".mid.jpg" }, { at: 4.95, label: "last", url: v + ".last.jpg" }]])), failed: {} };
        if (route === "/bible/public-urls") return { urls: Object.fromEntries(body.urls.map((u) => [u, "https://ours.test" + u])) };
        throw Error("unexpected " + route);
      },
    },
    VideoWorkbenchMoney: (usd) => "NT$" + (usd * 32).toFixed(2),
    // card B3: projects-0.js rerunButton (the same model again, priced); drawn only under a 不像
    rerunButton: (p, e, shot, i) => `<button data-action="motionShot" data-index="${i}">重生這鏡 · NT$9</button>`,
    confirm: (text) => (state.confirms.push(text), confirms.length ? confirms.shift() : true),
  };
  // the spend confirm is the in-page one (F5, shared/assets-ui.js); recorded as its lines + total
  window.VideoWorkbench.confirmSpend = async (o) => (state.confirms.push([...o.lines, o.total].join("")), confirms.length ? confirms.shift() : true);
  const fetch = async (url, options) => {
    if (options?.method !== "POST") return { ok: true, status: 200, json: async () => ({ items: state.items }) };
    const body = JSON.parse(options.body);
    state.posts.push({ url, body });
    if (url === "/api/video/story-bibles") return { ok: true, status: 201, json: async () => ({ item: { id: "rev-2", revision: 2 } }) };
    if (url.endsWith("/approve")) {
      if (approveStatus === 200) state.items = [{ series_id: "series_p1", status: "approved", revision: 2, document_json: doc }];
      return { ok: approveStatus === 200, status: approveStatus, json: async () => ({}) };
    }
    // next-admin's check: quote = NT$0.71 fixed + NT$0.41 per pair (in usd at 32); a run answers every pair.
    if (body.quote) return { ok: true, status: 200, json: async () => ({ usd: (0.71 + 0.41 * body.pairs.length) / 32, pairs: body.pairs.length }) };
    return { ok: true, status: 200, json: async () => ({ results: body.pairs.map((p) => ({ sceneIndex: p.sceneIndex, consistent: p.sceneIndex !== 13, note: p.sceneIndex === 13 ? "髮色變金" : "" })) }) };
  };
  const step = { insertAdjacentHTML: (_, h) => (state.html += h) };
  const document = { getElementById: () => ({ querySelector: (sel) => (sel === '[data-step="3"]' ? step : null) }) };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../scripts/projects-bible.js"), "utf8"), { window, fetch, document });
  const ui = { save() {}, render() {}, notify: (s) => state.notices.push(s) };
  state.check = (p, e) => window.ProjectBible.act("bibleCheck", p, e, null, ui);
  state.draw = (p, e) => { state.html = ""; window.ProjectBible.mount(p, e); return state.html; };
  return state;
}
const checks = (s) => s.posts.filter((p) => p.url === "/api/video/story-bibles/visual-consistency-check");
const project = (series = "series_1") => ({ id: "p1", storyBibleSeries: series, assets: { character: [{ id: "c1", key: "char_1", refs: ["/local-edit.jpg"] }] } });

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vw-w7-")), clip = path.join(dir, "clip.mp4");
  // 2 s, first second black, second second white: the middle (1 s) and the last frame differ for sure.
  const made = spawnSync(ffmpeg, ["-y", "-hide_banner", "-f", "lavfi", "-i", "color=c=black:s=320x180:r=24:d=1", "-f", "lavfi", "-i", "color=c=white:s=320x180:r=24:d=1",
    "-filter_complex", "[0:v][1:v]concat=n=2:v=1[v]", "-map", "[v]", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", clip], { windowsHide: true });
  assert.equal(made.status, 0, made.stderr?.toString().slice(-400));
  const put = (root, ext = ".mp4", from = clip) => {
    const id = crypto.randomUUID();
    fs.mkdirSync(path.join(root, "generated"), { recursive: true });
    fs.copyFileSync(from, path.join(root, "generated", id + ext));
    return "/generated/" + id + ext;
  };
  try {
    {
      const root = path.join(dir, "module"), url = put(root), calls = [], index = {};
      const make = () => createVideoFrames({
        dataDir: root, outputs: path.join(root, "generated"), generatedVideo: GENERATED_VIDEO,
        localFile: (u) => (/^\/generated\/[a-f0-9-]+\.[a-z0-9]+$/.test(u) ? path.join(root, u.slice(1)) : null),
        run: require("../backend/media.cjs").run, inspect: require("../backend/media-inspect.cjs").inspectMedia,
        register: async (u, origin, opts) => (calls.push({ u, origin, opts }), (index[u] = { assetId: "a" + calls.length })), registered: (u) => !!index[u]?.assetId,
      });
      const first = await make().frames({ videos: [url] });
      assert.deepEqual(first.failed, {});
      const [mid, last] = first.frames[url];
      assert.deepEqual([mid.label, last.label, mid.at], ["mid", "last", 1]);
      assert.ok(last.at > 1.9 && last.at < 2, "last ~ 片長 - 0.05: " + last.at);
      const file = (u) => path.join(root, u.slice(1));
      assert.equal(fs.readFileSync(file(mid.url)).readUInt16BE(0), 0xffd8, "JPEG");
      const [m, l] = [raw(file(mid.url)), raw(file(last.url))];
      assert.ok(m.length === 1280 * 720 && l.length === 1280 * 720, "long side 1280");
      assert.ok(m[0] > 200 && l[0] > 200, "both in the white second (mid = 1 s, last = 2 s)");
      assert.notEqual(mid.url, last.url);
      assert.deepEqual(calls.map((c) => [c.u, c.opts.sources[0], c.opts.costUsd, c.origin.kind]), [[mid.url, url, 0, "render"], [last.url, url, 0, "render"]]);
      assert.match(calls[0].opts.jobId, /^frame:[0-9a-f-]{36}:mid$/);
      const again = await make().frames({ videos: [url] });
      assert.deepEqual(again.frames[url], first.frames[url], "same video -> same frames");
      assert.equal(calls.length, 2, "register only twice");
      assert.deepEqual(fs.readdirSync(path.join(root, "generated")).filter((n) => n.endsWith(".jpg")).length, 2, "no second cut");
      assert.deepEqual(fs.readdirSync(path.join(root, "generated")).filter((n) => n.includes(".tmp.")), [], "no temp file left");
      console.log("PASS 1 2 秒測試片：中段與最後一格各一張 JPEG（長邊 1280）；同一支再問（新實例也一樣）回同網址，register 只叫 2 次");
    }
    // The mid frame really is the middle: a clip whose first half is black and second half white, cut at 50 % of 4 s.
    {
      const root = path.join(dir, "mid"), half = path.join(dir, "half.mp4");
      spawnSync(ffmpeg, ["-y", "-hide_banner", "-f", "lavfi", "-i", "color=c=black:s=160x90:r=24:d=1.5", "-f", "lavfi", "-i", "color=c=white:s=160x90:r=24:d=2.5",
        "-filter_complex", "[0:v][1:v]concat=n=2:v=1[v]", "-map", "[v]", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", half], { windowsHide: true });
      const url = put(root, ".mp4", half);
      const vf = createVideoFrames({ dataDir: root, outputs: path.join(root, "generated"), generatedVideo: GENERATED_VIDEO, localFile: (u) => path.join(root, u.slice(1)),
        run: require("../backend/media.cjs").run, inspect: require("../backend/media-inspect.cjs").inspectMedia, register: null, registered: () => false });
      const [mid] = (await vf.frames({ videos: [url] })).frames[url];
      assert.equal(mid.at, 2);
      assert.ok(raw(path.join(root, mid.url.slice(1)))[0] > 200, "2 s of 4 s falls in the white part");
    }
    {
      const proxy = createServer({ dataDir: path.join(dir, "proxy"), env: { VW_TRUST_PROXY_IDENTITY: "1", VW_INTERNAL_TOKEN: TOKEN, VW_ALLOWED_HOSTS: "127.0.0.1:*" } });
      await new Promise((r) => proxy.listen(0, "127.0.0.1", r));
      const signed = (org) => {
        const f = { userId: "u-" + org.slice(0, 4), orgId: org, billingOrgId: "", userKind: "staff", role: "owner", expires: String(Math.floor(Date.now() / 1000) + 120) };
        return { "X-VW-User-Id": f.userId, "X-VW-Org-Id": f.orgId, "X-VW-Billing-Org-Id": f.billingOrgId, "X-VW-User-Kind": f.userKind, "X-VW-Role": f.role, "X-VW-Expires": f.expires, "X-VW-Signature": sign(TOKEN, f) };
      };
      const ask = (videos, org) => request(proxy.address().port, "/api/vw/bible/video-frames", signed(org), JSON.stringify({ videos }));
      try {
        const rootA = path.join(dir, "proxy", "orgs", A), urlA = put(rootA), picture = put(rootA, ".png", path.join(__dirname, "..", "assets", fs.readdirSync(path.join(__dirname, "..", "assets")).find((n) => n.endsWith(".png"))));
        const id = urlA.slice(11, 47);
        const bad = [urlA, "https://example.com/v.mp4", "/generated/../orgs/" + A + "/generated/" + id + ".mp4", "/generated/..%2f" + id + ".mp4", "/media/" + "a".repeat(64) + "/original.mp4", "/generated/" + crypto.randomUUID() + ".mp4"];
        const byB = await ask(bad, B);
        assert.equal(byB.status, 200, JSON.stringify(byB.body));
        assert.deepEqual(byB.body.frames, {}, "org B gets no frame");
        for (const u of bad) assert.match(byB.body.failed[u], /只能取本組織自己的影片/, u);
        const dirB = path.join(dir, "proxy", "orgs", B, "generated");
        assert.equal(fs.existsSync(dirB) && fs.readdirSync(dirB).some((n) => n.endsWith(".jpg")), false);
        const byA = await ask([urlA, picture], A);
        assert.equal(byA.body.frames[urlA].length, 2, "org A can");
        assert.match(byA.body.failed[picture], /只能取本組織自己的影片/, "a picture is not a video");
        assert.equal((await ask("x", A)).status, 400);
        console.log("PASS 2 擁有權：別組織的影片、外部網址、..、不存在的檔、圖片 一律不取格；本組織的影片取到 2 格");
      } finally {
        proxy.closeAllConnections();
        await new Promise((r) => proxy.close(r));
      }
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }

  // 3 frames instead of the picture; 13 pairs -> 2 batches; serial numbers back to shots.
  {
    const s = page();
    const shots = [{ image: "/s0.png", video: "/v0.mp4", characterIds: ["c1"] }, { image: "/s1.png", characterIds: ["c1"] }];
    await s.check(project(), { id: "e1", shots });
    assert.deepEqual(s.notices, []);
    assert.deepEqual(s.asks.find((a) => a.route === "/bible/video-frames").body, { videos: ["/v0.mp4"] });
    const [run] = checks(s).filter((p) => !p.body.quote);
    assert.deepEqual(run.body.pairs.map((p) => p.generatedImageUrl), ["https://ours.test/v0.mp4.mid.jpg", "https://ours.test/v0.mp4.last.jpg", "https://ours.test/s1.png"], "video shot: two frames, not its picture");
    assert.ok(run.body.pairs.every((p) => p.referenceImageUrl === "https://ours.test/approved.jpg"), "approved reference, not the local edit");
    assert.match(s.confirms[0], /比對 3 組（2 個鏡頭，分 1 批）/);
    const html = s.draw(project(), { id: "e1", shots });
    assert.match(html, /鏡頭 01　<a href="\/v0\.mp4\.mid\.jpg"[^]*影片中段 2\.5 秒：像｜[^]*影片結尾 4\.95 秒：像/);
    assert.match(html, /鏡頭 02　<a href="\/s1\.png"[^]*畫面：像/);

    const many = page();
    const e = { id: "e2", shots: [...Array.from({ length: 6 }, (_, i) => ({ video: `/v${i}.mp4`, characterIds: ["c1"] })), { image: "/s6.png", characterIds: ["c1"] }, { image: "/s7.png" }] };
    await many.check(project(), e);
    const quotes = checks(many).filter((p) => p.body.quote), runs = checks(many).filter((p) => !p.body.quote);
    assert.deepEqual([quotes.map((q) => q.body.pairs.length), runs.map((r) => r.body.pairs.length)], [[12, 1], [12, 1]], "13 pairs -> 12 + 1");
    const total = (0.71 * 2 + 0.41 * 13).toFixed(2);
    assert.match(many.confirms[0], new RegExp(`比對 13 組（7 個鏡頭，分 2 批）與核准版的角色參考圖。約 NT\\$${total.replace(".", "\\.")}`));
    assert.deepEqual(runs.flatMap((r) => r.body.pairs.map((p) => p.sceneIndex)), Array.from({ length: 13 }, (_, i) => i + 1), "one serial number per pair");
    const out = many.draw(project(), e);
    // serial 13 = the 13th pair = shot 7's picture (shots 1-6 have two frames each): the one answered 不像.
    assert.match(out, /鏡頭 07　<a href="\/s6\.png"[^]*畫面：不像（髮色變金）/);
    assert.deepEqual([...out.matchAll(/data-index="(\d+)">重生這鏡 · NT\$9/g)].map((m) => m[1]), ["6"], "card B3: 重生這鏡 under the 不像 shot only, never sent by itself");
    assert.equal(runs.length, 2, "drawing the button spends nothing");
    assert.match(out, /鏡頭 06　[^]*影片中段 2\.5 秒：像｜[^]*影片結尾 4\.95 秒：像/);
    assert.match(out, /沒比到：鏡頭 08（沒綁角色）/);
    console.log("PASS 3 有影片的鏡頭送中段＋結尾、不送畫面；13 組分 2 批，確認框寫組數／鏡頭數／批數與兩批報價相加；流水號對回鏡頭與格");
  }

  // 4 consent: no approved revision.
  {
    const shot = { id: "e", shots: [{ image: "/s0.png", characterIds: ["c1"] }] };
    const declined = page({ approved: false, confirms: [false] });
    await declined.check(project(""), shot);
    assert.deepEqual([declined.posts.length, declined.confirms.length], [0, 1], "declined: nothing saved, nothing compared");
    assert.match(declined.confirms[0], /還沒有核准版本。先把目前的角色存成核准版本，再用它比對？/);
    const agreed = page({ approved: false });
    await agreed.check(project(""), shot);
    assert.ok(agreed.posts.some((p) => p.url.endsWith("/approve")));
    assert.equal(checks(agreed).filter((p) => !p.body.quote).length, 1, "approved -> compared");
    const draftOnly = page({ approved: false, approveStatus: 403 });
    await draftOnly.check(project(""), shot);
    assert.equal(checks(draftOnly).length, 0, "403 -> not compared");
    assert.ok(draftOnly.notices.some((n) => /owner／admin 核准後才能比對/.test(n)));
    console.log("PASS 4 沒核准版：不同意 → 不存不比；同意且核准成功 → 比對；核准 403 → 停在草稿不比");
  }

  // 5 old data: image only, no id, no video.
  {
    const s = page();
    await s.check(project(), { id: "e", shots: [{ image: "/old.png", characterIds: ["c1"] }] });
    assert.equal(s.asks.some((a) => a.route === "/bible/video-frames"), false);
    assert.deepEqual(checks(s).filter((p) => !p.body.quote)[0].body.pairs, [{ sceneIndex: 1, referenceImageUrl: "https://ours.test/approved.jpg", generatedImageUrl: "https://ours.test/old.png" }]);
    console.log("PASS 5 舊資料：只有畫面的舊鏡頭照舊送一對畫面，不取格");
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});

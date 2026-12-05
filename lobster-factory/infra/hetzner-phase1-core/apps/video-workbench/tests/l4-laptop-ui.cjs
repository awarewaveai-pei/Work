// Card L4 (handoff 2026-12-02-local-video-workbench): the 筆電（免費） rows on the page -- only the owner gets them (the
// server's list; the page has no owner check of its own), an asleep row stays pickable with its wake button, the last frame
// goes to the first-and-last-frame model only, and a queued / running laptop clip reads 排隊第 n／生成中 m 分.
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const policy = require("../backend/generation-policy.cjs");
const { jobStatusLabel } = require("../shared/jobs-view.js");
const C = require("../shared/story-cast.js");

const env = { LAPTOP_VIDEO_SECRET: "s", CODEX_IMAGE_OWNER_USER_ID: "owner-1" };
const owner = { userKind: "staff", userId: "owner-1" };
const laptopRows = (who) => policy.videoModels(env, who).filter((m) => m.provider === "Laptop");

// 1. the owner gets both buttons, NT$0, each with its note and the wake link; anyone else (staff, customer, nobody) none
{
  const rows = laptopRows(owner);
  assert.deepEqual(rows.map((m) => m.id), ["laptop-wan22-i2v", "laptop-wan22-flf"]);
  for (const m of rows) {
    assert.equal(m.usdPerSec, 0, m.id);
    assert.match(m.note, /筆電要開著，一段 5 秒約 3 分鐘/);
    assert.deepEqual(m.wake, { offline: "筆電離線", label: "啟動筆電", href: "awarewave-codex://start" });
    assert.equal(m.available, false, "no heartbeat yet = asleep");
  }
  assert.equal(rows.filter((m) => m.lastFrameRequired).map((m) => m.id).join(), "laptop-wan22-flf");
  for (const who of [{ userKind: "staff", userId: "someone" }, { userKind: "customer", userId: "owner-1" }, undefined])
    assert.deepEqual(laptopRows(who), [], JSON.stringify(who));
  assert.ok(policy.videoModels(env, owner).filter((m) => m.provider !== "Laptop").every((m) => !("wake" in m)), "only laptop rows carry wake");
}

// 2. the page rule (shared/models.js): an asleep row with wake is pickable; a row with no key is not; price NT$0
{
  const page = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../shared/models.js"), "utf8"), page);
  const M = page.window.VideoWorkbenchVideoModels, [i2v] = laptopRows(owner);
  assert.equal(M.runnable(i2v), true);
  assert.equal(M.asleep(i2v), true);
  assert.equal(M.runnable({ ...i2v, available: true }), true);
  assert.equal(M.asleep({ ...i2v, available: true }), false);
  assert.equal(M.runnable({ id: "x", available: false }), false, "a model without its key stays refused");
  assert.equal(M.priceText(i2v, 5, 1, { twdRate: 32, viewer: "staff" }), "NT$0");
  assert.match(M.wakeButton(i2v, "minor", String), /data-vw-wake="laptop-wan22-i2v">啟動筆電</);
}

// 3. last frame: sent on 首尾幀 (not counted as a picture), refused on 照片動
{
  const png = "data:image/png;base64,AAAA";
  const input = (model) => ({ prompt: "x", referenceMode: "first", settings: { model, ratio: "16:9", duration: 5 }, references: { firstFrame: [{ url: png }], lastFrame: [{ url: png }] } });
  assert.doesNotThrow(() => policy.validate(input("laptop-wan22-flf"), "video", env, owner));
  assert.throws(() => policy.validate(input("laptop-wan22-i2v"), "video", env, owner), /尾幀/);
  const src = fs.readFileSync(path.join(__dirname, "../scripts/generator-controls.js"), "utf8");
  assert.doesNotMatch(src, /lastFrameReference/, "the page reads the model's lastFrame, no separate flag");
}

// 4. progress text: 排隊第 n / 生成中 m 分 (whole minutes); no detail = the plain word; the shot card carries it
{
  assert.equal(jobStatusLabel("queued", { position: 3, online: false }), "排隊第 3");
  assert.equal(jobStatusLabel("running", { elapsedSec: 119 }), "生成中 1 分");
  assert.equal(jobStatusLabel("running", { elapsedSec: 0 }), "生成中 0 分");
  assert.equal(jobStatusLabel("running"), "處理中");
  assert.equal(jobStatusLabel("queued"), "排隊中");
  const s = C.shotJobs([{ id: "j", type: "video", status: "queued", createdAt: "1", vendorDetail: { position: 2 }, input: { link: { target: "shot:a" } } }], ["a"]);
  assert.deepEqual(s, { a: { video: { busy: true, status: "queued", detail: { position: 2 } } } });
  // only what the line shows: heartbeat seconds inside the same minute give the same card state (no redraw)
  const run = (sec) => C.shotJobs([{ id: "j", type: "video", status: "running", createdAt: "1", vendorDetail: { elapsedSec: sec, online: true, startedAt: "x" }, input: { link: { target: "shot:a" } } }], ["a"]);
  assert.deepEqual(run(130), run(170));
  assert.equal(jobStatusLabel("running", run(170).a.video.detail), "生成中 2 分");
}

// 5. 用下一鏡的分鏡圖當尾幀: offered only while the next shot has a picture
{
  const e = { shots: [{ id: "a", image: "/a.png" }, { id: "b", image: "/b.png" }, { id: "c" }] };
  assert.deepEqual(C.nextFrame(e, 0), { index: 1, image: "/b.png" });
  assert.equal(C.nextFrame(e, 1), null, "next shot has no picture");
  assert.equal(C.nextFrame(e, 2), null, "last shot");
}
console.log("PASS l4-laptop-ui");

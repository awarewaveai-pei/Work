// R42 (DISPATCH 批 7 R42): (1) picture-to-video prompts name a pictured person only -- the picture is the one source of
// their looks, an old description that disagrees with it (小夜: 「黑色齊肩短髮，米白色寬鬆毛衣」 vs a red paper-cut picture)
// never reaches the video model; a text-only line (the shot picture prompt, a member with no picture sent) keeps it.
// (2) the camera capability table and how a move is made (model / post / suggest). (3) post camera moves with ffmpeg:
// size, length, first and last frame. (4) the person check's answer lands on the shot.
const assert = require("node:assert/strict"), fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const { spawnSync } = require("node:child_process");
const ffmpeg = require("ffmpeg-static");
const root = path.join(__dirname, "..");
const SC = require("../shared/story-cast.js"), Spine = require("../shared/episode-spine.js");
const postCamera = require("../backend/post-camera.cjs"), personCheck = require("../backend/person-check.cjs");
const policy = require("../backend/generation-policy.cjs");

// --- (1) old data: 小夜 as saved in the live project before R42 (description and picture disagree) ---
const LOOKS = /黑色齊肩短髮|米白色寬鬆毛衣/;
const xiao = { id: "c1", name: "小夜", descr: "深夜睡不著的年輕女生，黑色齊肩短髮，穿著米白色寬鬆毛衣，整體以紅色剪紙風格呈現。", refs: ["/generated/main.png", "/generated/turn.png"] };
const nobody = { id: "c2", name: "阿明", descr: "戴眼鏡的高個子男生", refs: [] };
const p = { id: "p", ratio: "16:9", assets: { character: [xiao, nobody], scene: [] } };
const ep = { id: "e", shots: [] };
const shot = { id: "s", text: "小夜走到窗前，阿明在門口。", image: "/generated/shot.png", characterIds: ["c1", "c2"], camera: "左右搖" };
const seed = { id: "seedance-2-0-mini", label: "Seedance 2.0 Mini", cameraMoves: policy.CAMERA_MOVES["seedance-2-0-mini"] };

const frame = SC.motionPrompt(p, ep, shot, "paper-cut", "frame");
assert.match(frame, /角色：小夜\n/, "frame route names 小夜");
assert.doesNotMatch(frame, LOOKS, "frame route: no looks of a pictured person");
const cast = SC.motionPrompt(p, ep, shot, "paper-cut", "cast", [{ url: "/generated/main.png" }]);
assert.doesNotMatch(cast, LOOKS, "cast route: no looks of a member whose pictures were sent");
assert.match(cast, /角色：阿明，戴眼鏡的高個子男生/, "cast route: a member with no picture sent keeps the text");
assert.match(SC.shotPrompt(p, ep, shot, "paper-cut"), LOOKS, "the shot picture prompt (text-only) keeps the description");

// --- (2) capability table and plans ---
assert.deepEqual([...SC.POST_CAMERA].sort(), Object.keys(postCamera.MOVES).sort(), "POST_CAMERA = post-camera.cjs MOVES");
assert.match(fs.readFileSync(path.join(root, "scripts/projects-0.js"), "utf8"), new RegExp("const POST_ZOOM = " + postCamera.MAX_ZOOM.toString().replace(".", "\\.") + ";"), "page zoom = MAX_ZOOM");
const row = policy.videoModels({ REPLICATE_API_TOKEN: "t", GEMINI_API_KEY: "g" }).find((m) => m.id === "seedance-2-0-mini");
assert.deepEqual(row.cameraMoves, { 推: "ok", 左右搖: "推", 環繞: "推" }, "measured row (551da3e0a)");
assert.deepEqual(SC.cameraSupport({ cameraMoves: {} }, "環繞"), { support: "unverified" });
assert.equal(SC.cameraPlan(seed, "推").via, "model", "measured ok: the model makes it");
assert.deepEqual(SC.cameraPlan(seed, "左右搖"), { via: "post", support: "no", became: "推", suggest: [] }, "flat move it cannot: post");
assert.equal(SC.cameraPlan({ id: "k", cameraMoves: {} }, "上下搖").via, "post", "flat move not measured: post");
assert.deepEqual(SC.cameraPlan(seed, "環繞", [seed, { id: "g", cameraMoves: {} }]).suggest, [], "depth move nobody measured: none suggested (需實測)");
const kling = { id: "kling-v4-flash", cameraMoves: { 環繞: "ok" } };
assert.deepEqual(SC.cameraPlan(seed, "環繞", [seed, kling, { id: "x", available: false, cameraMoves: { 環繞: "ok" } }]).suggest, [kling], "depth move: suggest only measured-ok, available rows");
assert.equal(SC.cameraPlan(seed, ""), null);
const job = SC.motionJob(p, ep, shot, "paper-cut", { model: seed, route: "frame", refs: [{ url: shot.image }], seconds: 5 });
assert.equal(job.postCamera, "左右搖");
assert.equal(job.personCheck, true);
assert.match(job.prompt, /locked-off static shot/, "a post move asks the model for a still camera");
assert.doesNotMatch(job.prompt, /horizontal pan/, "never both");
assert.equal(SC.motionJob(p, ep, { ...shot, camera: "推" }, "", { model: seed, route: "frame", refs: [], seconds: 5 }).postCamera, undefined, "measured ok: no post");

// --- (4) the person check's answer lands on the shot; a new picture clears it ---
assert.deepEqual(personCheck.parse('{"same": false, "pip": false, "changes": "頭髮變黑、毛衣變米白"}'), { same: false, pip: false, changes: "頭髮變黑、毛衣變米白" });
// card B3: the picture-in-picture answer comes in the same reply; a reply without it is not read as "no"
assert.deepEqual(personCheck.parse('{"same": true, "pip": true, "changes": "右上角有角色設定圖"}'), { same: true, pip: true, changes: "右上角有角色設定圖" });
assert.throws(() => personCheck.parse('{"same": true, "changes": ""}'), /pip/);
assert.match(personCheck.INSTRUCTIONS, /picture inside the picture/);
assert.throws(() => personCheck.parse("yes"), /JSON/);
const projects = [{ id: "p", episodes: [{ id: "e", shots: [{ id: "s", image: "/generated/a.png" }], steps: [] }] }];
const done = (id, url, check) => ({ id, status: "succeeded", type: "video", input: { link: { projectId: "p", episodeId: "e", target: "shot:s", from: [{ slot: "shot:s", key: "/generated/a.png" }] } }, result: { url, ...(check ? { personCheck: check } : {}) } });
Spine.settle(projects, done("j1", "/generated/v1.mp4", { same: false, changes: "髮色變了" }));
assert.deepEqual(projects[0].episodes[0].shots[0].videoCheck, { same: false, changes: "髮色變了" });
Spine.settle(projects, done("j2", "/generated/v2.mp4"));
assert.equal(projects[0].episodes[0].shots[0].videoCheck, undefined, "a clip without a check clears the old answer");

// --- (3) post camera: size, length, first/last frame (one fixture, ffmpeg-static) ---
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "r42-"));
const ff = (...a) => { const r = spawnSync(ffmpeg, ["-v", "error", "-y", ...a], { encoding: "utf8" }); assert.equal(r.status, 0, r.stderr); return r; };
const psnr = (a, b) => Number((spawnSync(ffmpeg, ["-hide_banner", "-i", a, "-i", b, "-lavfi", "psnr", "-f", "null", "-"], { encoding: "utf8" }).stderr.match(/average:([0-9.inf]+)/) || [])[1].replace("inf", "99"));
const W = 320, H = 180;
ff("-f", "lavfi", "-i", `testsrc=size=${W}x${H}:rate=1`, "-frames:v", "1", `${dir}/still.png`);
ff("-loop", "1", "-i", `${dir}/still.png`, "-f", "lavfi", "-i", "sine=f=440:d=2", "-t", "2", "-r", "30", "-c:v", "libx264", "-pix_fmt", "yuv444p", "-crf", "0", "-c:a", "aac", "-shortest", `${dir}/in.mp4`);
const run = (args) => Promise.resolve(ff(...args));
// the real probe at 30 fps: a rate read from the wrong field made a 24 fps zoompan stretch the clip (Codex 2026-12-03)
const probe = require("../backend/media-inspect.cjs").inspectMedia;
const frameAt = (file, where, out) => ff(...(where === "last" ? ["-sseof", "-0.05"] : where === "mid" ? ["-ss", "1"] : []), "-i", file, "-frames:v", "1", out);
const expected = (vf, out) => ff("-i", `${dir}/still.png`, "-vf", vf, out);
(async () => {
  const zw = Math.round((W * 1.15) / 2) * 2, zh = Math.round((H * 1.15) / 2) * 2;
  // mid = t 1 s of 2 s: eased halfway (zoom 1.075 / pan centred) -- the move runs the whole clip, not done in the first frames
  const mw = Math.round((W * 1.075) / 2) * 2, mh = Math.round((H * 1.075) / 2) * 2;
  for (const [move, first, last, mid] of [
    ["推", "null", `scale=${Math.trunc(W * 1.15 / 2) * 2}:${Math.trunc(H * 1.15 / 2) * 2},crop=${W}:${H}`, `scale=${mw}:${mh},crop=${W}:${H}`],
    ["左右搖", `scale=${zw}:${zh},crop=${W}:${H}:0:(ih-${H})/2`, `scale=${zw}:${zh},crop=${W}:${H}:iw-${W}:(ih-${H})/2`, `scale=${zw}:${zh},crop=${W}:${H}`],
  ]) {
    const out = `${dir}/${move}.mp4`;
    const done = await postCamera.apply({ src: `${dir}/in.mp4`, dst: out, move, run, probe });
    assert.deepEqual([done.width, done.height], [W, H], move + ": the clip's own size");
    const info = spawnSync(ffmpeg, ["-hide_banner", "-i", out], { encoding: "utf8" }).stderr;
    assert.match(info, new RegExp(`${W}x${H}`), move + ": output size");
    assert.match(info, /Audio: aac/, move + ": sound kept");
    const sec = Number(info.match(/Duration: 00:00:([0-9.]+)/)[1]);
    assert.ok(Math.abs(sec - 2) < 0.1, move + ": length kept " + sec);
    frameAt(out, "first", `${dir}/${move}-f.png`); expected(first, `${dir}/${move}-ef.png`);
    frameAt(out, "last", `${dir}/${move}-l.png`); expected(last, `${dir}/${move}-el.png`);
    // Position by comparison (sharp test-pattern edges and a half-pixel resample cap the absolute PSNR near 18-26 dB):
    // each end frame is far closer to where it should be than to the other end.
    const q = (a, b) => psnr(`${dir}/${move}-${a}.png`, `${dir}/${move}-${b}.png`);
    assert.ok(q("f", "ef") > q("f", "el") + 8, move + ": first frame at the start position " + [q("f", "ef"), q("f", "el")]);
    assert.ok(q("l", "el") > q("l", "ef") + 8, move + ": last frame at the end position " + [q("l", "el"), q("l", "ef")]);
    frameAt(out, "mid", `${dir}/${move}-m.png`); expected(mid, `${dir}/${move}-em.png`);
    assert.ok(q("m", "em") > Math.max(q("m", "ef"), q("m", "el")) + 3, move + ": halfway at the middle " + [q("m", "em"), q("m", "ef"), q("m", "el")]);
  }
  assert.throws(() => postCamera.filter("環繞", W, H, 2), /不認得/, "a depth move is never faked in post");
  fs.rmSync(dir, { recursive: true, force: true });
  console.log("r42-camera ok");
})().catch((e) => { console.error(e); process.exit(1); });

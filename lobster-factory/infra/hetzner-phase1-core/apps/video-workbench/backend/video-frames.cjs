// Frames cut from this org's own videos (local ffmpeg, no vendor, no charge). One ownership check and one frame cutter
// for both users:
//   W5 接上一鏡      POST /tools/last-frame   the last frame as a PNG at the video's size (api.cjs).
//   W7 一致性比對     POST /bible/video-frames  the middle (50 %) and the last frame of each video as JPEG (long side
//                    1280, cover.cjs fitLong), each registered as a render of its video so it gets a public url
//                    (story-bible.cjs publicUrls only answers registered files).
// Invariant: a url is a frame source only when it is this org's generated or stored video that exists in THIS org's
// dataDir (localFile resolves only there), so another org's file is never read.
// The W7 frames are remembered per video url + label in <dataDir>/video-frames.json: the same video asked again answers
// the same frame urls (no second cut, no second ledger row). A frame whose registration failed is retried, not recut.
const fs = require("node:fs"), path = require("node:path"), crypto = require("node:crypto");

const MAX_VIDEOS = 30;
const LABELS = ["mid", "last"];
const fail = (message, status = 400) => Object.assign(Error(message), { status });
const MEDIA_VIDEO = /^\/media\/([a-f0-9]{64})\/original\.(mp4|webm|mov)$/;

// localFile = api.cjs localFile; generatedVideo = api.cjs GENERATED_VIDEO; run = media.cjs run; inspect = media-inspect
// inspectMedia; register(url, origin, opts) = api.cjs register or null (local mode); registered(url) -> boolean;
// publicError = api.cjs publicError (no host paths in an answer).
function createVideoFrames({ dataDir, outputs, localFile, generatedVideo, run, inspect, register, registered, publicError = (m) => m }) {
  // The one ownership check: { file, id } of this org's own existing video, else null.
  function ownVideo(url) {
    const u = String(url || ""), g = generatedVideo.exec(u), m = MEDIA_VIDEO.exec(u);
    const file = (g || m) && localFile(u);
    return file && fs.existsSync(file) ? { file, id: g ? g[1] : m[1] } : null;
  }

  // The one frame cutter. at = seconds, or "last" (-sseof decodes only the last second; -update keeps overwriting one
  // picture, so the file left is the last frame). size = { width, height } to scale to, else the video's own size.
  // The output format follows out's extension (.png / .jpg).
  async function takeFrame(file, { at, out, size, signal }) {
    const last = at === "last";
    const vf = size ? ["-vf", `scale=${size.width}:${size.height}:force_original_aspect_ratio=decrease,pad=${size.width}:${size.height}:(ow-iw)/2:(oh-ih)/2,setsar=1`] : [];
    await run(["-y", "-hide_banner", ...(last ? ["-sseof", "-1"] : ["-ss", Number(at).toFixed(3)]), "-i", file, "-map", "0:v:0", "-an", ...vf,
      ...(last ? ["-update", "1"] : ["-frames:v", "1"]), ...(/\.jpg$/.test(out) ? ["-q:v", "3"] : []), "-f", "image2", out], signal || AbortSignal.timeout(60000));
    if (!fs.existsSync(out) || fs.statSync(out).size < 33) throw Error(last ? "取不到最後一格" : "取不到畫格");
  }

  const memoFile = path.join(dataDir, "video-frames.json");
  let memo = null;
  const readMemo = () => {
    if (memo) return memo;
    try { memo = JSON.parse(fs.readFileSync(memoFile, "utf8")); } catch { memo = {}; }
    if (!memo || typeof memo !== "object" || Array.isArray(memo)) memo = {};
    return memo;
  };
  const saveMemo = () => {
    fs.writeFileSync(memoFile + ".tmp", JSON.stringify(memo));
    fs.renameSync(memoFile + ".tmp", memoFile);
  };
  const exists = (url) => { const f = localFile(url); return !!f && fs.existsSync(f); };

  // One video -> its two remembered frames (cut and registered the first time only).
  async function framesOf(url, video) {
    const known = readMemo()[url] || {};
    let info = null;
    const out = [];
    for (const label of LABELS) {
      let frame = known[label];
      if (!frame || !exists(frame.url)) {
        info ||= await inspect(video.file, AbortSignal.timeout(30000));
        const w = info.displayWidth || info.width, h = info.displayHeight || info.height;
        if (!(info.duration > 0) || !(w > 0 && h > 0)) throw Error("讀不到影片長度");
        const name = crypto.randomUUID() + ".jpg", file = path.join(outputs, name), tmp = path.join(outputs, crypto.randomUUID() + ".tmp.jpg");
        try {
          await takeFrame(video.file, { at: label === "last" ? "last" : info.duration / 2, out: tmp, size: require("./cover.cjs").fitLong(w, h) });
          fs.renameSync(tmp, file);
        } finally {
          fs.rmSync(tmp, { force: true });
        }
        // last: the frame -sseof leaves is the final one; said as one frame before the end for the page.
        frame = { at: Math.round((label === "last" ? Math.max(0, info.duration - 0.05) : info.duration / 2) * 100) / 100, url: "/generated/" + name };
        readMemo()[url] = { ...(memo[url] || {}), [label]: frame };
        saveMemo();
      }
      if (register && !registered(frame.url))
        await register(frame.url, { kind: "render", engine: "video-frame", sourceUrl: url }, { sources: [url], costUsd: 0, jobId: `frame:${video.id}:${label}` });
      out.push({ at: frame.at, label, url: frame.url });
    }
    return out;
  }

  // Same video asked twice at once: one cut.
  const running = new Map();
  async function frames({ videos }) {
    const list = [...new Set((Array.isArray(videos) ? videos : []).filter((u) => typeof u === "string"))];
    if (!list.length) throw fail("缺少影片");
    if (list.length > MAX_VIDEOS) throw fail("影片太多（一次上限 " + MAX_VIDEOS + " 支）");
    const answer = { frames: {}, failed: {} };
    for (const url of list) {
      const video = ownVideo(url);
      if (!video) {
        answer.failed[url] = "找不到這支影片（只能取本組織自己的影片）";
        continue;
      }
      if (!running.has(url)) running.set(url, framesOf(url, video).finally(() => running.delete(url)));
      try {
        answer.frames[url] = await running.get(url);
      } catch (e) {
        answer.failed[url] = "取格失敗：" + publicError(String(e.message || e)).slice(0, 200);
      }
    }
    return answer;
  }

  return { ownVideo, takeFrame, frames };
}

module.exports = { createVideoFrames, MAX_VIDEOS };

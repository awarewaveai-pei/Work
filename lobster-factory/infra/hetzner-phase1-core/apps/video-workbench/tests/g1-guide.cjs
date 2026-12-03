// DISPATCH 批 9 G1 使用教學: the sidebar opens pages/guide.html (FRAMES), which holds the guide video and its 16 chapter
// buttons (ascending seconds, inside the video); the server sends the mp4 as video/mp4 with byte ranges (206), or phones
// and Safari cannot seek it. Pure node: the real server, no provider calls.
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path");
const { isolatedServer } = require("./isolated-server.cjs");
const root = path.join(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");

(async () => {
  const index = read("index.html"), nav = read("scripts/index-1.js");
  assert.match(index, /<button class="nav" id="guideNav" type="button">▶　使用教學<\/button>/);
  assert.match(index, /<section id="guideArea" hidden>\s*<iframe id="guideFrame"/);
  assert.match(nav, /guide: "pages\/guide\.html"/);
  assert.match(nav, /"schedule",\s*"guide",\s*\]/, "guide is not a page name");

  const { base, server } = await isolatedServer("vw-g1-guide-", { fetchImpl: async () => { throw Error("provider calls forbidden"); } });
  const page = await fetch(base + "/pages/guide.html");
  assert.equal(page.status, 200);
  const html = await page.text();
  const src = /<video id="guideVideo" controls preload="metadata" playsinline src="\.\.\/(assets\/guides\/[\w-]+\.mp4)">/.exec(html);
  assert.ok(src, "no guide video");
  const at = [...html.matchAll(/class="guide-chapter" data-t="([\d.]+)"/g)].map((m) => Number(m[1]));
  assert.equal(at.length, 16, "16 chapters");
  assert.equal((html.match(/class="guide-caption"/g) || []).length, 16, "one caption per chapter");
  assert.ok(at.every((t, i) => i === 0 || t > at[i - 1]), "chapters in order");

  const file = path.join(root, src[1]), size = fs.statSync(file).size;
  // the mp4's own duration (mvhd, faststart = at the front): every chapter starts inside the video
  const head = fs.readFileSync(file).subarray(0, 1 << 20), mvhd = head.indexOf("mvhd");
  assert.ok(mvhd > 0, "moov not at the front (no faststart): the browser must download the whole file to start");
  const v1 = head[mvhd + 4] === 1, scale = head.readUInt32BE(mvhd + (v1 ? 24 : 16)), dur = v1 ? Number(head.readBigUInt64BE(mvhd + 28)) : head.readUInt32BE(mvhd + 20);
  assert.ok(at.at(-1) < dur / scale, `last chapter ${at.at(-1)} s past the video's ${dur / scale} s`);

  const range = await fetch(base + "/" + src[1], { headers: { Range: "bytes=0-1" } });
  assert.equal(range.status, 206);
  assert.equal(range.headers.get("content-type"), "video/mp4");
  assert.equal(range.headers.get("content-range"), `bytes 0-1/${size}`);
  assert.equal((await range.arrayBuffer()).byteLength, 2);
  console.log(`PASS 使用教學：側欄開 pages/guide.html；影片＋16 章（依序、都在 ${Math.round(dur / scale)} 秒內）；mp4 回 video/mp4、Range 206、moov 在前`);
  server.closeAllConnections?.(); server.close();
})().catch((e) => { console.error(e); process.exit(1); });

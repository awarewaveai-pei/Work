// DISPATCH 批 9 G1／G3 使用教學: the sidebar opens pages/guide.html (FRAMES): one tab per guide video, each panel with its
// video and one chapter button per entry of its own chapter list (data-chapters, in assets/guides/; no fixed count;
// ascending seconds, inside that video). The server sends every mp4 as video/mp4 with byte ranges (206), or phones and
// Safari cannot seek it. Pure node: the real server, no provider calls.
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path");
const { isolatedServer } = require("./isolated-server.cjs");
const root = path.join(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
const unesc = (x) => x.replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const count = (text, re) => (text.match(re) || []).length;

(async () => {
  const index = read("index.html"), nav = read("scripts/index-1.js");
  assert.match(index, /<button class="nav" id="guideNav" type="button">▶　使用教學<\/button>/);
  assert.match(index, /<section id="guideArea" hidden>\s*<iframe id="guideFrame"/);
  assert.match(nav, /guide: "pages\/guide\.html"/);
  assert.match(nav, /"schedule",\s*"guide",\s*\]/, "guide is not a page name");

  const { base, server } = await isolatedServer("vw-g1-guide-", { fetchImpl: async () => { throw Error("provider calls forbidden"); } });
  const page = await fetch(base + "/pages/guide.html");
  assert.equal(page.status, 200);
  const html = await page.text(), pageCaption = JSON.parse(read("assets/guides/page-captions.json"));

  // tabs <-> panels: one tab per panel, the first open, the rest hidden
  const tabs = [...html.matchAll(/role="tab" class="guide-tab" id="guideTab-(\w+)" aria-controls="guidePanel-(\w+)" aria-selected="(true|false)" data-guide-tab="(\w+)">([^<]+)<\/button>/g)];
  const panels = html.split(/(?=<section class="guide-panel")/).slice(1).map((s) => s.slice(0, s.indexOf("</section>")));
  assert.ok(panels.length >= 2, "two guide videos");
  assert.equal(tabs.length, panels.length, "one tab per panel");
  assert.equal(count(html, /class="guide-chapter"/g), panels.reduce((n, p) => n + count(p, /class="guide-chapter"/g), 0), "a chapter outside its panel");
  assert.deepEqual(tabs.map((t) => t[3]), panels.map((_, i) => String(i === 0)), "the first tab is the open one");
  const used = new Set(), report = [];
  for (const [i, panel] of panels.entries()) {
    const [, key, chaptersFile, hidden] = /^<section class="guide-panel" id="guidePanel-(\w+)" role="tabpanel" aria-labelledby="guideTab-\1" data-guide="\1" data-chapters="\.\.\/(assets\/guides\/[\w-]+\.json)"( hidden)?>/.exec(panel) || [];
    assert.ok(key, "panel " + i + " not in the expected shape");
    assert.equal(!!hidden, i > 0, key + ": only the first panel starts open");
    assert.deepEqual([tabs[i][1], tabs[i][2], tabs[i][4]], [key, key, key], key + ": tab does not point at its panel");
    const src = /<video class="guide-video" controls preload="metadata" playsinline src="\.\.\/(assets\/guides\/[\w-]+\.mp4)"><\/video>/.exec(panel);
    assert.ok(src, key + ": no video");
    assert.equal(count(panel, /<video/g), 1, key + ": one video per panel");

    // panel == its chapter list (t, label, caption reworded through page-captions.json), every chapter in shape
    const chapters = JSON.parse(read(chaptersFile));
    chapters.forEach((c) => pageCaption[c.caption] && used.add(c.caption));
    const onPage = [...panel.matchAll(/class="guide-chapter" data-t="([\d.]+)"><span class="guide-time">[\d:]+<\/span>([^<]*)<\/button><span class="guide-caption">([^<]*)<\/span>/g)]
      .map((m) => [Number(m[1]), unesc(m[2]), unesc(m[3])]);
    assert.deepEqual(onPage, chapters.map((c) => [c.t, c.label, pageCaption[c.caption] ?? c.caption]), key + ": page chapters != " + chaptersFile + " (rerun make-page.py)");
    assert.ok(onPage.every(([, label, caption]) => caption && !/NT\$/.test(label + caption)), key + ": empty or priced caption"); // whole page: tests/paid-price.cjs
    assert.ok(count(panel, /class="guide-chapter"/g) === onPage.length && count(panel, /<li>/g) === onPage.length, key + ": a chapter not in the expected shape");
    const at = onPage.map(([t]) => t);
    assert.ok(at.length >= 2 && at[0] === 0 && at.every((t, k) => k === 0 || t > at[k - 1]), key + ": chapters start at 0 and go up");

    // the mp4's own duration (mvhd, faststart = at the front): every chapter starts inside the video; the tab says it
    const file = path.join(root, src[1]), size = fs.statSync(file).size;
    const head = fs.readFileSync(file).subarray(0, 1 << 20), mvhd = head.indexOf("mvhd");
    assert.ok(mvhd > 0, key + ": moov not at the front (no faststart): the browser must download the whole file to start");
    const v1 = head[mvhd + 4] === 1, scale = head.readUInt32BE(mvhd + (v1 ? 24 : 16)), seconds = (v1 ? Number(head.readBigUInt64BE(mvhd + 28)) : head.readUInt32BE(mvhd + 20)) / scale;
    assert.ok(at.at(-1) < seconds, `${key}: last chapter ${at.at(-1)} s past the video's ${seconds} s`);
    assert.ok(tabs[i][5].endsWith(`（${Math.round(seconds / 60)} 分鐘）`), key + ": tab length != video length");

    const range = await fetch(base + "/" + src[1], { headers: { Range: "bytes=0-1" } });
    assert.equal(range.status, 206);
    assert.equal(range.headers.get("content-type"), "video/mp4");
    assert.equal(range.headers.get("content-range"), `bytes 0-1/${size}`);
    assert.equal((await range.arrayBuffer()).byteLength, 2);
    report.push(`${tabs[i][5]} ${at.length} 章`);
  }
  assert.deepEqual(Object.keys(pageCaption).filter((k) => !used.has(k)), [], "page-captions.json has a caption no chapter uses");
  console.log(`PASS 使用教學：側欄開 pages/guide.html；${report.join("、")}（依序、都在影片內）；每支 mp4 回 video/mp4、Range 206、moov 在前`);
  server.closeAllConnections?.(); server.close();
})().catch((e) => { console.error(e); process.exit(1); });

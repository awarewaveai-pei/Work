// DISPATCH 批 8 F5: 批次生成 asked with the browser's own confirm() -- no NT$ total, not the page's look. Spending now asks
// through VideoWorkbench.confirmSpend (shared/assets-ui.js): an in-page dialog with the count, the NT$ total, 「確定生成」
// and 「取消」. Pure node: the dialog runs on a small fake DOM; the sources are scanned so no spend asks natively again.
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const root = path.join(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
const walk = (dir) => fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? walk(dir + "/" + e.name) : /\.(js|html)$/.test(e.name) ? [dir + "/" + e.name] : []);

// 1. Every native confirm() left is a free question (delete, leave unsaved work, save an approved version). A new one
//    is either one of those or must use confirmSpend.
const FREE = /刪除|移除|確定離開|核准版本/;
const left = [];
for (const f of ["index.html", ...walk("pages"), ...walk("scripts"), ...walk("shared")]) {
  const text = read(f);
  for (const m of text.matchAll(/(?<![\w.])(?:window\.)?confirm\(\s*([`"'])([^`"']*)/g))
    if (!FREE.test(m[2])) left.push(`${f}:${text.slice(0, m.index).split("\n").length} ${m[2]}`);
}
assert.deepEqual(left, [], "native confirm() before something that is not free -- use VideoWorkbench.confirmSpend");

// 2. 批次生成: the in-page confirm, priced shot by shot like each 生成畫面 button, the shots drawn only on 確定.
const p0 = read("scripts/projects-0.js"), batch = p0.slice(p0.indexOf('case "batch":'), p0.indexOf("generateShot(i)", p0.indexOf('case "batch":')));
assert.match(batch, /await VideoWorkbench\.confirmSpend\(/, "批次生成 does not use the in-page confirm");
assert.match(batch, /VideoWorkbenchPrices\.batchUsd\(VideoWorkbench\.capabilities, batchItems\(p, ep\(\)\)\)/, "批次生成's total is not batchUsd of the batch's items");
assert.match(batch, /VideoWorkbenchPrices\.batchTotal\(VideoWorkbench\.capabilities, batchItems\(p, ep\(\)\)\)/);
// F6 (2026-12-03 live walk): both 批次生成 buttons said 約 NT$0.24／張 (0 references) while the confirm summed each shot's
// own price (4 x 0.64). The buttons carry the same items (batchAttrs) and paid-price shows their batchUsd.
assert.equal((p0.match(/data-action="batch">/g) || []).length, 1);
assert.match(p0, /<button class="btn"\$\{batchAttrs\(p, e\)\} data-action="batch">/, "top 批次生成 button not priced from the batch items");
assert.match(p0, /button\("batch", "批次生成", batchAttrs\(project\(\), e\)\)/, "steps 批次生成 button not priced from the batch items");
const typing = p0.slice(p0.indexOf('document.addEventListener("input"'), p0.indexOf("save();", p0.indexOf('document.addEventListener("input"')));
assert.match(typing, /b\.dataset\.paidBatch = items;[^]*VideoWorkbenchPrices\?\.mark\(\)/, "typing a shot's description leaves the 批次生成 price stale");
{
  const window = {};
  vm.runInNewContext(read("shared/models.js") + "\n" + read("shared/paid-price.js"), { window, crypto: globalThis.crypto, document: { createElement: () => ({ style: {} }), addEventListener() {} } });
  const P = window.VideoWorkbenchPrices, caps = { twdRate: 32, viewer: "staff", creditMarkup: 3, prices: { "video.image": { usd: 0.0075, perRefUsd: 0.0124, unit: "張", estimate: true } },
    sceneImage: { groups: [{ models: [{ id: "flux", usd: 0.05 }] }] } };
  window.VideoWorkbench = { capabilities: caps };
  for (const items of [["1", "1", "1", "1"], ["0", "2", "scene:flux"]]) {
    const span = { textContent: "" }, el = { dataset: { paid: "video.image", paidBatch: items.join(",") }, textContent: "批次生成", querySelector: () => null, append: (s) => Object.assign(span, { textContent: s.textContent }) };
    P.mark({ querySelectorAll: () => [el] });
    const confirmTotal = "約 " + P.batchTotal(caps, items);
    assert.equal(span.textContent, ` · ${confirmTotal}（${items.length} 張）`, "button price ≠ the confirm's total for " + items);
  }
  assert.equal(P.batchUsd(caps, ["1", "1", "1", "1"]).toFixed(4), "0.0796", "4 shots with one reference each");
  // Who reads it: staff our cost in NT$; a customer the credits, each run charged on its own (4 x ceil(0.0199 x 32 x 3)
  // = 8, not ceil of the sum = 8 here but 4 x 1 for tiny runs), and never the cost; an unknown viewer is not staff.
  assert.match(P.batchTotal(caps, ["1", "1", "1", "1"]), /^NT\$/);
  assert.equal(P.batchTotal({ ...caps, viewer: "client" }, ["1", "1", "1", "1"]), "8 點");
  assert.equal(window.VideoWorkbenchMoney(0.001, { ...caps, viewer: "client" }), "1 點");
  assert.doesNotMatch(window.VideoWorkbenchMoney(0.05, { twdRate: 32, creditMarkup: 3 }), /NT\$/, "an unknown viewer read our cost");
  assert.equal(window.VideoWorkbenchMoneyText("已到上限 NT$10，下一步要 NT$2.5", { ...caps, viewer: "client" }), "已到上限 30 點，下一步要 8 點");
  assert.equal(window.VideoWorkbenchCap.typed("30", { ...caps, viewer: "client" }), 10);
  assert.equal(window.VideoWorkbenchCap.shown(10, { ...caps, viewer: "client" }), 30);
  // Shown then saved untouched never raises the cap (NT$0.5 -> 1 點 -> NT$0.33), and a typed whole number comes back whole.
  for (const twd of [0.5, 1, 7.77]) assert.ok(window.VideoWorkbenchCap.typed(window.VideoWorkbenchCap.shown(twd, { ...caps, viewer: "client" }), { ...caps, viewer: "client" }) <= twd + 1e-9);
  for (const n of [1, 10, 37, 100]) assert.equal(window.VideoWorkbenchCap.shown(window.VideoWorkbenchCap.typed(n, { ...caps, viewer: "client" }), { ...caps, viewer: "client" }), n);
  { // no shot to draw: no price at all (not one image's)
    let added = null;
    const el = { dataset: { paid: "video.image", paidBatch: "" }, textContent: "批次生成", querySelector: () => null, append: (s) => (added = s) };
    P.mark({ querySelectorAll: () => [el] });
    assert.equal(added, null, "an empty batch shows a price");
  }
  assert.equal(P.batchUsd(caps, ["scene:unknown"]), null, "an unknown model has no total (not a smaller one)");
}
console.log("PASS 1 花錢前不再用瀏覽器 confirm（剩下的都是刪除／離開／存核准版）；批次生成兩顆按鈕的價＝確認框總價（同一份鏡頭清單、同一個 batchUsd）");

// F7: 快速輸出 closes its dialog before it waits on the saves, and its run says 快速輸出 (autoRun.kind), not 一鍵成片.
{
  const send = p0.slice(p0.indexOf('case "quickSend": {'), p0.indexOf('case "autoRunStop":'));
  assert.ok(send.indexOf("closeDialog()") >= 0 && send.indexOf("closeDialog()") < send.indexOf("await "), "quickSend waits before closing its dialog");
  assert.ok(send.indexOf("sendingEpisodes.has(e.id)") >= 0 && send.indexOf("sendingEpisodes.has(e.id)") < send.indexOf("closeDialog()"), "a second send can start while the first is saving");
  assert.match(send, /finally \{\s*sendingEpisodes\.delete\(e\.id\);/, "the send lock is never released");
  assert.match(send, /catch \(err\) \{[^]*if \(!dialog && project\(\)\?\.id === p\.id && ep\(\)\?\.id === e\.id\) \{ dialog = d; renderDialog\(\); \}/, "a failed send brings its dialog back on another episode / over another dialog, or not at all");
  const S = require("../shared/episode-spine.js");
  const base = { until: "video", fill: "ai", budgetTwd: 5, ratios: ["16:9"], prices: { perPictureTwd: 0, perRatioTwd: 1 } };
  assert.equal(S.normalizeAutoRun({ ...base, kind: "quick" }).kind, "quick");
  assert.equal(S.normalizeAutoRun({ ...base, kind: "x" }).kind, undefined);
  assert.equal(S.normalizeAutoRun(base).kind, undefined, "an older run keeps no kind");
  const bannerSrc = p0.slice(p0.indexOf("function autoRunBanner"), p0.indexOf("// Card PJ.2: a tool opened"));
  const banner = vm.runInNewContext(bannerSrc + "; autoRunBanner", { esc: String, EpisodeSpine: { readStop: () => null, cutOutdated: () => false }, STOP_STEP: {}, VideoWorkbenchTwd: (n) => "NT$" + n, VideoWorkbenchMoneyText: String, VideoWorkbenchCap: { unit: () => "NT$", shown: (v) => v } });
  const run = { status: "running", spentTwd: 0, budgetTwd: 3, fill: "ai" };
  assert.match(banner({ autoRun: { ...run, kind: "quick" } }), /<strong>快速輸出進行中<\/strong>/);
  assert.match(banner({ autoRun: run }), /<strong>一鍵成片進行中<\/strong>/, "older run: as before");
  assert.match(banner({ autoRun: { ...run, kind: "quick", status: "stopped" } }), /<strong>快速輸出停在「/);
  console.log("PASS 1b 快速輸出：先關對話框再存（失敗把框開回來）；進行中／停住寫「快速輸出」，舊的趟照舊寫一鍵成片");
}

// 3. The dialog itself, on a fake DOM: title, lines, 總價, two buttons, 取消 focused; true only on 確定.
function fakeDom() {
  const made = [];
  const el = (tag) => {
    const e = { tag, children: [], attrs: {}, listeners: {}, removed: false, append: (...c) => e.children.push(...c),
      setAttribute: (k, v) => (e.attrs[k] = v), addEventListener: (t, fn) => (e.listeners[t] = fn), remove: () => (e.removed = true),
      showModal: () => (e.open = true), focus: () => (dom.focused = e),
      querySelector: (sel) => e.children.find((c) => sel === `[value="${c.value}"]`) };
    made.push(e);
    return e;
  };
  const dom = { made, focused: null, document: { createElement: el, body: el("body") } };
  return dom;
}
const src = read("shared/assets-ui.js"), fn = src.slice(src.indexOf("VideoWorkbench.confirmSpend ="), src.indexOf("VideoWorkbench.speak ="));
const texts = (e) => [e.textContent, ...e.children.flatMap(texts)].filter(Boolean);
(async () => {
  for (const answer of ["ok", "cancel", ""]) {
    const dom = fakeDom(), VideoWorkbench = {};
    vm.runInNewContext(fn, { VideoWorkbench, document: dom.document, Promise });
    const asked = VideoWorkbench.confirmSpend({ title: "批次生成畫面", lines: ["將生成 3 張鏡頭畫面（有描述的鏡頭）。"], total: "約 NT$1.9" });
    const d = dom.made.find((e) => e.tag === "dialog");
    assert.equal(d.className, "spend-confirm");
    assert.ok(d.open, "not shown as a modal");
    assert.deepEqual(texts(d), ["批次生成畫面", "將生成 3 張鏡頭畫面（有描述的鏡頭）。", "總價：約 NT$1.9", "取消", "確定生成"]);
    assert.equal(dom.focused.value, "cancel", "a stray Enter must not spend");
    d.returnValue = answer;
    d.listeners.close();
    assert.equal(await asked, answer === "ok", "answer " + JSON.stringify(answer));
    assert.ok(d.removed);
  }
  // text is text: a title with markup is never parsed
  const dom = fakeDom(), VideoWorkbench = {};
  vm.runInNewContext(fn, { VideoWorkbench, document: dom.document, Promise });
  VideoWorkbench.confirmSpend({ title: "<img src=x onerror=alert(1)>" });
  assert.ok(!dom.made.some((e) => "innerHTML" in e), "innerHTML used");
  console.log("PASS 2 確認框：標題、張數、總價、取消／確定生成，焦點在取消；只有按確定才回 true（取消、Esc 都是 false）；文字不當 HTML");
})().catch((e) => { console.error(e); process.exit(1); });

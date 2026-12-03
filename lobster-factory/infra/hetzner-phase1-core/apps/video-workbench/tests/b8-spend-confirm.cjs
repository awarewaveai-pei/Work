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
assert.match(batch, /shotImageUsd\(p, ep\(\)\.shots\[i\]\)/, "批次生成's total is not the sum of each shot's own price");
assert.match(batch, /VideoWorkbenchPrices\.total\(usd\)/);
console.log("PASS 1 花錢前不再用瀏覽器 confirm（剩下的都是刪除／離開／存核准版）；批次生成用頁內確認框，總價＝各鏡頭按鈕價相加");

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

// C2b: a save refused with 409 (another tab, or the server's 一鍵成片 run, saved first) used to drop this tab's change and
// reload with 「另一個分頁已更新，已載入最新資料」 -- live 12-05 a shot's 尾幀 (shot.endFrame) vanished that way. Invariant: no
// change of one tab is lost without the user being told. The tab merges its change onto the newer state (three-way, against
// the state it last had from the server); a place both tabs changed keeps the other tab's value and is named as 沒存到，請重做.
// Pure node: shared/runtime.js twice in vms over one fake server that refuses a stale revision like backend/api.cjs PUT /state.
"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm"), crypto = require("node:crypto");
const root = path.join(__dirname, ".."), code = fs.readFileSync(path.join(root, "shared/runtime.js"), "utf8");
const STORE = "awarewave-projects-screenshot-frontend-v1";
const settle = async () => { for (let i = 0; i < 20; i++) await new Promise(setImmediate); };

function server(initial) {
  let state = structuredClone(initial);
  return {
    get: () => structuredClone(state),
    onPut: null,
    async put(next) {
      if (this.onPut) await this.onPut(next);
      if (next.revision !== state.revision) throw Object.assign(new Error("另一個分頁已更新資料"), { status: 409, state: structuredClone(state) });
      state = { ...structuredClone(next), revision: state.revision + 1 };
      return { revision: state.revision };
    },
  };
}

function tab(srv, { keepPage = false } = {}) {
  const messages = [], session = new Map(), out = { reloads: 0 };
  const el = () => ({ children: [], setAttribute() {}, append(...c) { this.children.push(...c); }, get firstChild() { return this.children[0]; } });
  let box = null;
  const document = {
    documentElement: { hasAttribute: () => true, getAttribute: () => null },
    getElementById: (id) => (id === "service-error" ? box : null),
    createElement: el,
    body: { append(b) { box = b; } },
    querySelectorAll: () => [],
    addEventListener() {},
    dispatchEvent() {},
  };
  class Adapter {
    async load() { return srv.get(); }
    async save(v) { return srv.put(JSON.parse(JSON.stringify(v))); }
    async request(route) { if (route === "/state") return srv.get(); if (route === "/capabilities") return {}; throw new Error("unexpected " + route); }
    cache() {}
  }
  const window = { VW_CONFIG: { mode: "http", timeoutMs: 1000 }, addEventListener() {}, isSecureContext: false, ...(keepPage ? { VW_KEEP_PAGE_ON_CONFLICT: true } : {}) };
  const sandbox = { window, parent: window, document, navigator: {}, crypto, structuredClone,
    console: { error: (_, e) => messages.push(String(e?.message ?? e)), log() {}, warn() {} },
    VideoWorkbenchModels: { asset: (v) => v, project: (v) => structuredClone(v), legacyProject: (v) => structuredClone(v), character: (v) => v, legacyCharacter: (v) => v },
    VideoWorkbenchAdapters: { HttpAdapter: Adapter, LocalAdapter: Adapter, ServiceError: class extends Error {} },
    sessionStorage: { getItem: (k) => session.get(k) ?? null, setItem: (k, v) => session.set(k, String(v)), removeItem: (k) => session.delete(k) },
    location: { origin: "http://test", reload: () => { out.reloads++; out.atReload = srv.get(); } },
    CustomEvent: class { constructor(type, o = {}) { this.type = type; this.detail = o.detail; } },
    setTimeout: (fn, ms) => { if (!ms) fn(); return 0; }, clearTimeout() {},
  };
  Object.defineProperty(sandbox, "VideoWorkbench", { get: () => window.VideoWorkbench });
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  const api = window.VideoWorkbench;
  // A page edits the way projects-0.js save() does: read the whole store, change it, write it back (fire-and-forget).
  const edit = (fn) => { const s = JSON.parse(api.storage.getItem(STORE)); fn(s); api.storage.setItem(STORE, JSON.stringify(s)); };
  const notice = () => session.get("vw.conflict-reload") || "";
  return { api, edit, messages, out, notice };
}

const shot = (id, extra = {}) => ({ id, image: "/media/" + id + ".png", ...extra });
const initial = () => ({ version: 1, revision: 0, characters: [], assets: [], jobs: [], compositions: [], scenes3d: [], preferences: {}, selection: { current: "p1", episode: 0 },
  projects: [{ id: "p1", title: "實測｜深夜的塔羅牌", episodes: [{ id: "e1", title: "第一集", shots: [shot("s1"), shot("s2")] }] }] });
const shotOf = (s, i) => s.projects[0].episodes[0].shots[i];

(async () => {
  // 1. tab B saves first (another field); tab A then sets shot 1's 尾幀 on its older copy: both changes survive, no 沒存到.
  {
    const srv = server(initial()), a = tab(srv), b = tab(srv);
    await a.api.ready; await b.api.ready; await settle();
    b.edit((s) => { shotOf(s, 1).prompt = "她翻開第二張牌"; });
    await b.api.flush(); await settle();
    a.edit((s) => { shotOf(s, 0).endFrame = { url: shotOf(s, 1).image, shotId: "s2" }; });
    await a.api.flush().catch(() => {}); await settle();
    const saved = srv.get();
    assert.deepEqual(shotOf(saved, 0).endFrame, { url: "/media/s2.png", shotId: "s2" }, "tab A's 尾幀 was dropped by the 409");
    assert.equal(shotOf(saved, 1).prompt, "她翻開第二張牌", "tab B's change was overwritten");
    assert.doesNotMatch(a.notice() + a.messages.join("\n"), /沒存到/, "a clean merge must not tell the user to redo");
    console.log("PASS 兩分頁改不同處：409 後兩邊修改都在伺服器（尾幀＋另一分頁的提示詞），不叫使用者重做");
  }
  // 2. both tabs set the same shot's 尾幀: the other tab's value stays and this tab says, in words, what was not saved.
  {
    const srv = server(initial()), a = tab(srv), b = tab(srv);
    await a.api.ready; await b.api.ready; await settle();
    b.edit((s) => { shotOf(s, 0).endFrame = { url: "/media/b.png", shotId: "s2" }; });
    await b.api.flush(); await settle();
    a.edit((s) => { shotOf(s, 0).endFrame = { url: "/media/a.png", shotId: "s2" }; shotOf(s, 1).prompt = "A 的提示詞"; });
    await a.api.flush().catch(() => {}); await settle();
    const saved = srv.get();
    assert.equal(shotOf(saved, 0).endFrame.url, "/media/b.png", "the other tab's saved value must not be overwritten");
    assert.equal(shotOf(saved, 1).prompt, "A 的提示詞", "A's change at a place B did not touch was dropped");
    const told = a.notice() + "\n" + a.messages.join("\n");
    assert.match(told, /沒存到/, "a lost change must be named, not dropped in silence");
    assert.match(told, /請重做/);
    assert.match(told, /第一集 › 鏡頭 01 › 尾幀/, "the message names what was not saved");
    console.log("PASS 兩分頁改同一處：保留先存的那邊，另一邊明說「沒存到，請重做」並指出哪一項");
  }
  // 3. a page that keeps itself on a conflict (the engine tab): a clean merge is saved with no conflict error and no reload.
  {
    const srv = server(initial()), a = tab(srv, { keepPage: true }), b = tab(srv);
    await a.api.ready; await b.api.ready; await settle();
    b.edit((s) => { s.projects[0].title = "改名"; });
    await b.api.flush(); await settle();
    a.edit((s) => { shotOf(s, 0).endFrame = { url: "/media/s2.png", shotId: "s2" }; });
    await a.api.flush(); await settle();
    const saved = srv.get();
    assert.equal(saved.projects[0].title, "改名");
    assert.equal(shotOf(saved, 0).endFrame.url, "/media/s2.png");
    assert.equal(a.out.reloads, 0, "the engine tab must not reload");
    assert.deepEqual(a.messages, [], "nothing was lost, so nothing to report");
    console.log("PASS 不重載的分頁（引擎分頁）：合併後直接存好，不丟錯、不重載");
  }
  // 5. a reorder is a change: tab A moves shot 2 first while tab B edits shot 1 -- A's order and B's words both stay.
  {
    const srv = server(initial()), a = tab(srv), b = tab(srv);
    await a.api.ready; await b.api.ready; await settle();
    b.edit((s) => { shotOf(s, 0).prompt = "B 的提示詞"; });
    await b.api.flush(); await settle();
    a.edit((s) => { s.projects[0].episodes[0].shots.reverse(); });
    await a.api.flush().catch(() => {}); await settle();
    const saved = srv.get();
    assert.deepEqual(saved.projects[0].episodes[0].shots.map((x) => x.id), ["s2", "s1"], "tab A's new order was undone");
    assert.equal(shotOf(saved, 1).prompt, "B 的提示詞");
    assert.doesNotMatch(a.notice(), /沒存到/);
    console.log("PASS 一分頁調鏡頭順序、另一分頁改內容：順序和內容都保留");
  }
  // 6. (Codex C2b F2) the engine tab saves a whole row that the other tab changed first: the other tab's value is not
  //    overwritten by a redo, and the engine tab is told 沒存到.
  {
    const srv = server(initial()), a = tab(srv, { keepPage: true }), b = tab(srv);
    await a.api.ready; await b.api.ready; await settle();
    b.edit((s) => { s.projects[0].title = "B 的名稱"; });
    await b.api.flush(); await settle();
    const row = (await a.api.projects.list())[0];
    await assert.rejects(a.api.projects.save({ ...row, title: "A 的名稱" }), /沒存到/);
    await settle();
    assert.equal(srv.get().projects[0].title, "B 的名稱", "a redo overwrote the other tab's saved row");
    assert.ok(a.messages.some((m) => /沒存到/.test(m)), "the engine tab must say what was not saved");
    console.log("PASS 引擎分頁整列寫入撞到另一分頁：不重做蓋掉對方，明說沒存到");
  }
  // 7. (Codex C2b round 2) an edit made while the merged copy is on its way is saved before the page reloads.
  {
    const srv = server(initial()), a = tab(srv), b = tab(srv);
    await a.api.ready; await b.api.ready; await settle();
    b.edit((s) => { shotOf(s, 1).prompt = "B"; });
    await b.api.flush(); await settle();
    let puts = 0;
    srv.onPut = async () => { if (++puts === 2) a.edit((s) => { shotOf(s, 0).prompt = "A 在合併途中改的"; }); };
    a.edit((s) => { shotOf(s, 0).endFrame = { url: "/media/s2.png", shotId: "s2" }; });
    await a.api.flush().catch(() => {}); await settle();
    srv.onPut = null;
    assert.equal(a.out.reloads >= 1, true, "the page reloads after a 409");
    assert.equal(shotOf(a.out.atReload, 0).prompt, "A 在合併途中改的", "the reload ran before the edit made mid-merge was saved");
    assert.equal(shotOf(a.out.atReload, 0).endFrame.url, "/media/s2.png");
    console.log("PASS 合併存檔途中又改一處：等它存好才重載，不丟");
  }
  // 4. the 尾幀 row says when not to use it (paid + laptop checks 12-05: very different pictures drift or jump; 溶解 is free).
  {
    const src = fs.readFileSync(path.join(root, "scripts/projects-0.js"), "utf8"),
      row = src.slice(src.indexOf("function endFrameRow("), src.indexOf("function frameNote("));
    assert.match(src, /const END_FRAME_HINT = "尾幀只適合同一場景的連續動作；兩鏡畫面差很多時，請改用接法「溶解」（免費）。";/);
    assert.match(row, /\$\{END_FRAME_HINT\}/, "the 尾幀 row must show the hint");
    console.log("PASS 尾幀列有提醒：只適合同一場景的連續動作，畫面差很多改用溶解");
  }
})().catch((e) => { console.error(e); process.exit(1); });

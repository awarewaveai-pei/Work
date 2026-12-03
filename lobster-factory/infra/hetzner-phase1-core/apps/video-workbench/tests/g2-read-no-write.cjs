// G2: VideoWorkbench.generations.get is a read. It wrote the whole state and fired vw:changed on every call, even for a
// job it does not hold; the projects page reads its cuts' jobs at every draw (wireReviewLinks), so a page with a cut wrote
// state every few seconds (live: 6762 PUTs in a day, revision moving with no change), and every other tab's next save got
// 409 + a reload -- 建立剪輯檔 then landed on the tools list. A read now writes and notifies only when the job it holds
// changed. Pure node: shared/runtime.js in a vm with a fake adapter.
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm"), crypto = require("node:crypto");
const root = path.join(__dirname, ".."), settle = async () => { for (let i = 0; i < 8; i++) await new Promise(setImmediate); };

function page(jobs) {
  const handlers = new Map(), server = new Map(), counts = { saves: 0, changed: 0 };
  const document = {
    documentElement: { hasAttribute: () => true, getAttribute: () => null },
    getElementById: () => null,
    querySelectorAll: () => [],
    addEventListener: (type, handler) => { if (!handlers.has(type)) handlers.set(type, []); handlers.get(type).push(handler); },
    dispatchEvent: (event) => { if (event.type === "vw:changed") counts.changed++; for (const h of handlers.get(event.type) || []) h(event); },
  };
  const state = { version: 1, revision: 0, characters: [], projects: [], assets: [], jobs: structuredClone(jobs), preferences: {}, selection: {} };
  class Adapter {
    async load() { return structuredClone(state); }
    async save() { counts.saves++; return { revision: ++state.revision }; }
    async request(route) {
      if (route === "/capabilities") return {};
      const m = /^\/generations\/([^/]+)$/.exec(route);
      assert(m, "unexpected request " + route);
      return structuredClone(server.get(m[1]));
    }
  }
  const window = { VW_CONFIG: { mode: "http", timeoutMs: 1000 }, addEventListener() {}, isSecureContext: false };
  const sandbox = { window, parent: window, document, navigator: {}, crypto, structuredClone, console,
    VideoWorkbenchModels: { asset: (v) => v, project: structuredClone },
    VideoWorkbenchAdapters: { HttpAdapter: Adapter, LocalAdapter: Adapter, ServiceError: class extends Error {} },
    sessionStorage: { getItem: () => null }, location: { origin: "http://test" },
    CustomEvent: class { constructor(type, o = {}) { this.type = type; this.detail = o.detail; } },
    setTimeout: () => 0, clearTimeout: () => {},
  };
  Object.defineProperty(sandbox, "VideoWorkbench", { get: () => window.VideoWorkbench });
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(root, "shared/runtime.js"), "utf8"), sandbox);
  window.VideoWorkbench.reportError = (e) => { throw e; };
  return { api: window.VideoWorkbench, server, counts };
}

(async () => {
  const held = { id: "job-held", status: "running", type: "video", input: {}, deadlineAt: new Date(Date.now() + 60000).toISOString() };
  const p = page([held]);
  await p.api.ready; await settle();
  p.server.set("job-outside", { id: "job-outside", status: "succeeded", type: "video", input: {}, result: { url: "/generated/x.mp4" } });
  p.server.set("job-held", structuredClone(held));
  const base = { ...p.counts };
  const delta = () => ({ saves: p.counts.saves - base.saves, changed: p.counts.changed - base.changed });

  // a cut's job the page does not hold (the server's 快速輸出 run), read as every draw of the projects page does
  for (let i = 0; i < 5; i++) assert.equal((await p.api.generations.get("job-outside")).status, "succeeded");
  // a held job whose server copy is the same
  await p.api.generations.get("job-held");
  await settle();
  assert.deepEqual(delta(), { saves: 0, changed: 0 }, "a read with nothing new wrote state or fired vw:changed");

  // the held job moved on the server: that one read is stored and announced once
  Object.assign(p.server.get("job-held"), { status: "succeeded", result: { url: "/generated/y.mp4" } });
  await p.api.generations.get("job-held"); await settle();
  assert.deepEqual(delta(), { saves: 1, changed: 1 }, "a changed job was not stored once");
  assert.equal((await p.api.generations.list()).find((j) => j.id === "job-held").status, "succeeded");
  await p.api.generations.get("job-held"); await settle();
  assert.deepEqual(delta(), { saves: 1, changed: 1 }, "reading the stored job again wrote again");
  console.log("PASS 讀任務不寫：沒持有的任務讀 5 次、沒變的任務讀 1 次 → 0 次存檔 0 次通知；任務變了 → 存 1 次通知 1 次，再讀不再寫");
})().catch((e) => { console.error(e); process.exit(1); });

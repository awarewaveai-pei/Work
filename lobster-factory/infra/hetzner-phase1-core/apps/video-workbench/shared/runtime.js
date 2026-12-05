(function () {
  "use strict";
  const M = VideoWorkbenchModels,
    child =
      parent !== window &&
      !document.documentElement.hasAttribute("data-vw-root"),
    config = window.VW_CONFIG;
  const adapter =
    config.mode === "http"
      ? new VideoWorkbenchAdapters.HttpAdapter(config)
      : new VideoWorkbenchAdapters.LocalAdapter({ report: (e) => reportError(e) });
  let db = {
    version: 1,
    revision: 0,
    characters: [],
    projects: [],
    assets: [],
    jobs: [],
    compositions: [],
    scenes3d: [],
    preferences: {},
    selection: {},
  };
  // Card P3: compositor documents (shared/compositor.js) are a ledger collection like projects; stored as given.
  // Card P5: 3D scene documents (scripts/tools-3d.js), same rules as compositions.
  const COLLECTIONS = ["characters", "projects", "assets", "compositions", "scenes3d"];
  const composition = (v = {}) => ({ ...structuredClone(v), id: v.id || crypto.randomUUID() });
  let queue = Promise.resolve();
  const pending = new Map();
  const knownSource = (source) =>
    [...document.querySelectorAll("iframe")].some(
      (f) => f.contentWindow === source,
    );
  // The timer only detects a parent that never answers: the parent acks at once, and from then on the work's own
  // deadline (the adapter's fetch timeout) decides. A flat 15 s here failed every video upload (2026-11-06).
  const rpc = (action, payload) =>
    new Promise((resolve, reject) => {
      const id = crypto.randomUUID();
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error("頁面通訊逾時"));
      }, config.timeoutMs);
      pending.set(id, { resolve, reject, timer });
      parent.postMessage(
        { channel: "vw:v1", id, action, payload },
        location.origin,
      );
    });
  function reportError(error) {
    console.error("[VideoWorkbench]", error);
    let box = document.getElementById("service-error");
    if (!box) {
      box = document.createElement("div");
      box.id = "service-error";
      box.setAttribute("role", "alert");
      box.className = "service-error";
      const close = document.createElement("button");
      close.textContent = "關閉";
      close.onclick = () => box.remove();
      box.append(document.createElement("span"), close);
      document.body.append(box);
    }
    // A message can carry NT$ of cost (a cap refusal from the server): a customer reads it in credits (shared/models.js).
    box.firstChild.textContent = (window.VideoWorkbenchMoneyText || String)(error.message || String(error));
  }
  // Pre-M2 data has assets without origin, top-level and inside projects; normalizing adds
  // {kind:"import",legacy:true}. True = something changed.
  function normalizeAssets() {
    const bare = (a) => a && typeof a === "object" && !a.origin,
      missing =
        db.assets.some((a) => !a?.origin) ||
        db.projects.some((p) => Array.isArray(p?.assets) && p.assets.some(bare));
    db.assets = db.assets.map((a) => M.asset(a));
    db.projects = db.projects.map((p) => M.project(p));
    return missing;
  }
  // Card PJ.1: every edit file not yet in an episode becomes a project (spec §3.1); the edit files are only read.
  // Runs on load and on every write of an edit-file store, so a file saved by any engine joins at once.
  // Card PJ.2: the same pass names old shots that have no id (spec §3.2). Returns how much it changed.
  const Spine = window.EpisodeSpine || null,
    EDIT_STORES = ["tools.editor.projects", "tools.engine.projects"];
  function spineAdopt() {
    if (!Spine) return 0;
    // Card PJ.5: the edit files ever linked (EpisodeSpine.adopt `known`); stored only when it grew.
    const known = db.preferences["spine.linkedEdits"],
      r = Spine.adopt(db.projects, db.preferences["tools.editor.projects"], db.preferences["tools.engine.projects"], known);
    db.projects = r.projects.map(M.project);
    const grew = r.known.length !== (Array.isArray(known) ? known.length : 0);
    if (grew) db.preferences["spine.linkedEdits"] = r.known;
    return r.added + r.named + (grew ? 1 : 0);
  }
  async function spineChanged() {
    await persist();
    broadcast();
    document.dispatchEvent(new CustomEvent("vw:changed"));
  }
  // A stored state becomes db (on load, and on a conflict that keeps the page). True = normalizing changed it.
  function adopt(v) {
    if (v.version !== 1) throw new Error("不支援的資料版本");
    db = v;
    if (!Number.isInteger(db.revision)) db.revision = 0;
    if (!Array.isArray(db.compositions)) db.compositions = []; // state saved before card P3
    if (!Array.isArray(db.scenes3d)) db.scenes3d = []; // state saved before card P5
    const normalized = normalizeAssets();
    return spineAdopt() > 0 || normalized;
  }
  // Card P0-G1: the server's 一鍵成片 runner (backend/auto-run.cjs) writes state.json too. While a run moves, the projects
  // page asks for the newest copy; a newer revision is taken (after this page's own queued writes), so the page shows the
  // run's progress and its next write is not refused as stale. True = taken.
  async function refreshState() {
    await queue.catch(() => {});
    const v = await adapter.request("/state", "GET");
    if (!v || !Number.isInteger(v.revision) || v.revision <= (db.revision ?? 0)) return false;
    adapter.cache?.(v);
    base = structuredClone(v);
    adopt(structuredClone(v));
    broadcast();
    document.dispatchEvent(new CustomEvent("vw:changed"));
    return true;
  }
  const CONFLICT = "vw.conflict-reload";
  // Card C2b: three-way merge of this tab's change (base -> mine) onto the newer server state (theirs). Rows with an id
  // merge by id, objects by key; a place both sides changed differently keeps theirs and is listed in lost (named paths).
  const plain = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
  const same = (a, b) =>
    a === b ||
    (Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => same(x, b[i]))) ||
    (plain(a) && plain(b) && Object.keys(a).length === Object.keys(b).length && Object.keys(a).every((k) => k in b && same(a[k], b[k])));
  const byId = (v) =>
    Array.isArray(v) && v.every((x) => plain(x) && typeof x.id === "string") && new Set(v.map((x) => x.id)).size === v.length;
  // Words in the 沒存到 list for the fields a person edits; collection names are left out (the row's title says it).
  const SKIP_KEYS = new Set(["projects", "episodes", "shots", "preferences"]),
    KEY_NAMES = { endFrame: "尾幀", url: "圖", image: "分鏡圖", prompt: "提示詞", text: "內容", line: "台詞", cut: "接法", title: "名稱", motion: "動作" };
  // Not a person's edit: the view (selection) and job copies the server holds and reconcileJobs asks for again.
  const QUIET_KEYS = new Set(["selection", "jobs"]);
  const where = (at) => at.filter((k) => !SKIP_KEYS.has(k)).map((k) => KEY_NAMES[k] || k).join(" › ");
  const label = (x) => (plain(x) && (x.title || x.name)) || (plain(x) && x.id) || "";
  function merge3(base, mine, theirs, at, lost) {
    if (same(mine, base) || same(mine, theirs)) return theirs;
    if (same(theirs, base)) return mine;
    if (plain(base) && plain(mine) && plain(theirs)) {
      const out = {};
      for (const k of new Set([...Object.keys(theirs), ...Object.keys(mine)])) {
        const v = merge3(base[k], mine[k], theirs[k], [...at, k], lost);
        if (v !== undefined) out[k] = v;
      }
      return out;
    }
    if (byId(base) && byId(mine) && byId(theirs)) {
      const find = (list, id) => list.find((x) => x.id === id),
        order = (list, other) => list.map((x) => x.id).filter((id) => find(other, id)).join(" "),
        mineMoved = order(mine, base) !== order(base, mine),
        theirsMoved = order(theirs, base) !== order(base, theirs);
      // A reorder is a change too: this tab's order wins unless the other tab reordered the same rows differently.
      if (mineMoved && theirsMoved && order(mine, theirs) !== order(theirs, mine)) lost.push(where([...at, "順序"]));
      const first = mineMoved && !theirsMoved ? mine : theirs,
        ids = [...first.map((x) => x.id), ...[...theirs, ...mine].map((x) => x.id).filter((id) => !find(first, id) && (find(theirs, id) || !find(base, id)))];
      const name = (id) =>
        at[at.length - 1] === "shots"
          ? "鏡頭 " + String(ids.indexOf(id) + 1).padStart(2, "0")
          : label(find(theirs, id) || find(mine, id)) || id;
      return ids
        .map((id) => merge3(find(base, id), find(mine, id), find(theirs, id), [...at, name(id)], lost))
        .filter((v) => v !== undefined);
    }
    if (!QUIET_KEYS.has(at[0])) lost.push(where(at));
    return theirs;
  }
  // The state this tab last had from the server (load, refresh, its own saved write): the base of a merge after a 409.
  let base = null;
  async function saveDb() {
    const sent = structuredClone(db),
      saved = await adapter.save(sent);
    if (Number.isInteger(saved?.revision)) sent.revision = db.revision = saved.revision;
    base = sent;
  }
  // A 409 (another tab or the server's 一鍵成片 run saved first). Nothing is dropped in silence: this tab's change is merged
  // onto theirs and saved; what both changed keeps theirs and is named to the user as 沒存到，請重做.
  async function saveMerged(e) {
    const lost = [];
    let theirs = e.state;
    if (!base) throw Object.assign(new Error("另一個分頁已更新，這次的修改沒存到，請重做"), { lostAll: true, state: theirs });
    for (let round = 0; round < 3; round++) {
      const mine = structuredClone(db),
        { revision, ...rest } = merge3(base, mine, theirs, [], lost),
        merged = { ...rest, revision: theirs.revision };
      try {
        const saved = await adapter.save(structuredClone(merged));
        merged.revision = saved?.revision ?? merged.revision + 1;
        // Edits made to db while the merged copy was on its way are kept: they are mine against that snapshot.
        const now = merge3(mine, db, merged, [], lost);
        const normalized = adopt(structuredClone(now));
        base = merged;
        if (normalized || !same(now, merged)) persist();
        return lost;
      } catch (again) {
        if (again.status !== 409 || !again.state) throw again;
        base = theirs;
        db = merge3(mine, db, merged, [], lost);
        theirs = again.state;
      }
    }
    throw Object.assign(new Error("另一個分頁一直在更新，這次的修改沒存到，請重做"), { lostAll: true, state: theirs });
  }
  // The reload waits for every save queued before it (an edit made while the merged copy was on its way): a reload aborts them.
  function reloadWhenSaved() {
    const q = queue;
    q.catch(() => {}).then(() => (q === queue ? location.reload() : reloadWhenSaved()));
  }
  const lostText = (lost) =>
    "另一個分頁同時改了同一處，這些修改沒存到，請重做：" + lost.slice(0, 5).join("；") + (lost.length > 5 ? ` 等 ${lost.length} 處` : "");
  function persist() {
    queue = queue
      .catch(() => {})
      .then(async () => {
        try {
          await saveDb();
        } catch (e) {
          if (e.status !== 409 || !e.state) throw e;
          let lost, failed = null;
          try {
            lost = await saveMerged(e);
          } catch (m) {
            if (!m.lostAll) throw m;
            failed = m;
            adopt(structuredClone(m.state));
            base = structuredClone(m.state);
          }
          const text = failed ? failed.message : lost.length ? lostText(lost) : "";
          adapter.cache?.(structuredClone(db));
          // A page whose work lives outside db (the full-page engine tab, scripts/tools-engine-host.js) must not reload: it
          // keeps db; on a loss it rejects with .conflict (already reported below). The merge holds every change that did not
          // collide, so nothing is redone here: redoing a whole row would overwrite the other tab's saved value (Codex C2b).
          if (window.VW_KEEP_PAGE_ON_CONFLICT) {
            broadcast();
            document.dispatchEvent(new CustomEvent("vw:changed"));
            if (text) throw Object.assign(new Error(text), { conflict: true });
            return;
          }
          // Pages keep private copies (the editor's ed.projects): reload so none of them saves a copy older than the merge.
          try {
            sessionStorage.setItem(CONFLICT, text || "另一個分頁同時改了資料，兩邊的修改都已保存");
          } catch {}
          setTimeout(reloadWhenSaved, 0);
          if (text) throw new Error(text);
        }
      });
    queue.catch(reportError);
    return queue;
  }
  function read(key) {
    if (key === "vw.characters")
      return db.characters.map(M.legacyCharacter);
    if (key === "awarewave-projects-screenshot-frontend-v1")
      return { projects: db.projects.map(M.legacyProject), ...db.selection };
    return db.preferences[key] ?? null;
  }
  function write(key, value) {
    if (["__proto__", "constructor", "prototype"].includes(key))
      throw new Error("無效的資料鍵");
    if (key === "vw.characters")
      db.characters = [
        ...db.characters.filter(
          (c) =>
            c.id.startsWith("catalog-") && !value.some((v) => v.id === c.id),
        ),
        ...value.map(M.character),
      ];
    else if (key === "awarewave-projects-screenshot-frontend-v1") {
      const next = value.projects.map(M.project);
      // Card PJ.1: a child's whole-list write keeps the top page's spine fields (shared/episode-spine.js). Pages
      // opened on their own without the spine script (characters, storyboards) are their own top page: no stale copy.
      db.projects = child || !Spine ? next : Spine.keepSpine(db.projects, next);
      // `open` = the spine-open counter, changed only here on the top page (scripts/projects-0.js spineSignature).
      db.selection = { current: value.current, episode: value.episode, ...(db.selection?.open ? { open: db.selection.open } : {}) };
    } else db.preferences[key] = value;
  }
  function broadcast() {
    for (const f of document.querySelectorAll("iframe"))
      f.contentWindow?.postMessage(
        { channel: "vw:v1", action: "snapshot", payload: db },
        location.origin,
      );
  }
  function jobsChanged() {
    broadcast();
    document.dispatchEvent(new CustomEvent("vw:changed"));
  }
  async function perform(action, payload) {
    if (action === "load") {
      await ready;
      return db;
    }
    if (action === "entity-save")
      return collection(payload.name).save(payload.value);
    if (action === "entity-remove")
      return collection(payload.name).remove(payload.id);
    if (action === "generator-import")
      return VideoWorkbench.generator.import(payload);
    if (action === "job-get") return VideoWorkbench.generations.get(payload.id);
    if (action === "job-cancel") return VideoWorkbench.generations.cancel(payload.id);
    if (action === "jobs-sync") return reconcileJobs(true);
    if (action === "state-refresh") return refreshState();
    if (action === "service-request")
      return adapter.request(
        payload.path,
        payload.method || "POST",
        payload.body,
      );
    if (action === "preference-set") {
      write(payload.key, payload.value);
      if (EDIT_STORES.includes(payload.key)) spineAdopt();
      await persist();
      broadcast();
      document.dispatchEvent(new CustomEvent("vw:changed"));
      return payload.value;
    }
    if (action === "write") {
      write(payload.key, payload.value);
      await persist();
      broadcast();
      return db;
    }
    if (action === "generate") return generate(payload);
    if (action === "spine-attach-edit") {
      const hit = db.projects.find((p) => p.id === payload.projectId)?.episodes.find((e) => e.id === payload.episodeId);
      if (!hit) throw new Error("找不到這一集");
      hit.edit = { engine: payload.edit.engine, projectId: payload.edit.projectId };
      await spineChanged();
      return hit.edit;
    }
    // Card PJ.2: a finished job back to its episode (shared/episode-spine.js settle; the same job twice = no change).
    if (action === "spine-settle") {
      if (Spine?.settle(db.projects, payload)) {
        await persist();
        broadcast();
        document.dispatchEvent(new CustomEvent("vw:changed"));
      }
      return true;
    }
    // Card U4: a picture from the library or the stock search onto one shot; children never write a shot's picture.
    if (action === "spine-set-shot") {
      if (!Spine?.setShot(db.projects, payload)) throw new Error("找不到這個鏡頭");
      await persist();
      broadcast();
      document.dispatchEvent(new CustomEvent("vw:changed"));
      return true;
    }
    // Plan U5.3: an episode's intro/outro (EpisodeSpine.setBookends) and its 一鍵成片 run (setAutoRun) -- the one shape
    // of each, written here only, so 快速輸出, 一鍵成片 and the editor read the same setting.
    if (action === "spine-set-bookends" || action === "spine-set-auto-run") {
      const templates = window.VideoWorkbench.capabilities?.remotionTemplates,
        change = () => {
          const episodes = db.projects.find((p) => p.id === payload.projectId)?.episodes || [],
            old = episodes.find((e) => e.id === payload.episodeId)?.autoRun;
          if (action === "spine-set-bookends" && old?.status === "running") throw Error("這一集正在執行一鍵成片，請先停止這趟，再改片頭片尾");
          if (action === "spine-set-auto-run" && old?.status === "running" && payload.autoRun && payload.autoRun.runId !== old.runId) throw Error("這一集正在執行，請先停止這趟，再開始新的");
          // The main system keeps ONE row per workbench project, holding one run's drafts budget and stop point: a run that
          // goes to drafts never runs beside another run of the same project (either one's renders would rewrite it).
          const starting = action === "spine-set-auto-run" && payload.autoRun && !["stopped", "done"].includes(payload.autoRun.status) && old?.status !== "running";
          if (starting && episodes.some((e) => e.id !== payload.episodeId && e.autoRun?.status === "running" && (e.autoRun.until === "drafts" || payload.autoRun.until === "drafts")))
            throw Error("這個專案的另一集正在執行一鍵成片；做到草稿時一個專案一次只能跑一趟，請等它完成或先停止");
          return action === "spine-set-bookends" ? Spine?.setBookends(db.projects, payload, templates) : Spine?.setAutoRun(db.projects, payload);
        };
      if (!change()) throw new Error(action === "spine-set-bookends" ? "片頭或片尾設定無效" : "一鍵成片設定無效");
      await persist();
      broadcast();
      document.dispatchEvent(new CustomEvent("vw:changed"));
      return true;
    }
    if (action === "spine-open") {
      const index = db.projects.find((p) => p.id === payload.projectId)?.episodes.findIndex((e) => e.id === payload.episodeId) ?? -1;
      if (index < 0) throw new Error("找不到這一集");
      db.selection = { current: payload.projectId, episode: index, open: (db.selection?.open || 0) + 1, ...(payload.intent === "video" ? { intent: "video" } : {}) };
      await spineChanged();
      return perform("navigate", { target: "projects" });
    }
    // Card U3: 腳本's 「送去做影片」 -- a new project of one episode holding the script's shots and the Story Bible's cast,
    // then opened. Ids are made here; nothing the page sent becomes a picture (EpisodeSpine.newShot). A shot whose scene
    // names a cast member (shot.character = its key) is bound to it, so the shot's picture uses that one's references.
    if (action === "spine-create") {
      if (!Spine) throw new Error("影片工作台沒有載入專案主線");
      // U6.5: reopening the same scheduled movie resumes its editable copy. Never starts an automatic run.
      const sourceProjectId = typeof payload.sourceProjectId === "string" && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(payload.sourceProjectId) ? payload.sourceProjectId : null;
      if (sourceProjectId) {
        if (payload.autoRun) throw Error("接手編輯不能啟動自動排程");
        const old = db.projects.find((p) => p.importedFrom === sourceProjectId);
        if (old) { const target = { projectId: old.id, episodeId: old.episodes[0].id }; await perform("spine-open", target); return target; }
      }
      if (payload.autoRun?.runId) {
        const old = db.projects.flatMap((p) => (p.episodes || []).map((e) => ({ p, e }))).find(({ e }) => e.autoRun?.runId === payload.autoRun.runId);
        if (old) { const target = { projectId: old.p.id, episodeId: old.e.id }; await perform("spine-open", target); return target; }
      }
      // Card U9: the cast keeps its Story Bible key (EpisodeSpine.castOf), so 寫回 and 存成核准版本 pair with it later.
      const shots = Array.isArray(payload.shots) ? payload.shots : [],
        cast = Spine.castOf(payload.characters),
        id = typeof payload.autoRun?.runId === "string" && /^[A-Za-z0-9-]{1,64}$/.test(payload.autoRun.runId) ? payload.autoRun.runId : crypto.randomUUID(),
        series = typeof payload.storyBibleSeries === "string" && payload.storyBibleSeries ? { storyBibleSeries: payload.storyBibleSeries } : {};
      const p = M.project(Spine.newProject({
        id: "project-" + id, title: String(payload.title ?? "").trim() || "未命名影片",
        ratio: ["9:16", "16:9", "4:5", "1:1"].includes(payload.ratio) ? payload.ratio : "16:9",
        assets: { character: cast, scene: [], prop: [] }, ...series,
        episode: { id: "ep-" + id, shots: Spine.castShots(shots, cast) },
      }));
      // U3.6: the script handoff starts the same U5 run atomically, before the projects page can observe it.
      const target = { projectId: p.id, episodeId: p.episodes[0].id };
      if (sourceProjectId) p.importedFrom = sourceProjectId;
      if (payload.autoRun !== undefined) {
        if (payload.autoRun?.until !== "drafts" || !Spine.setAutoRun([p], { ...target, autoRun: payload.autoRun })) throw Error("一鍵到草稿的執行設定無效");
        if (!Spine.setBookends([p], { ...target, intro: payload.intro, outro: payload.outro })) throw Error("片頭／片尾設定無效");
      }
      db.projects.unshift(p);
      await perform("spine-open", { projectId: p.id, episodeId: p.episodes[0].id });
      return { projectId: p.id, episodeId: p.episodes[0].id };
    }
    // Card U3 「寫回這一集」: 腳本 opened from an episode's step 2 replaces that episode's shots, then opens it. spine-open
    // bumps the open counter, so the projects page reloads instead of writing its old shots back.
    // Card U9: the script's cast joins the project and the shots are bound to it (EpisodeSpine.setShots).
    if (action === "spine-set-shots") {
      if (!Spine?.setShots(db.projects, payload)) throw new Error("找不到這一集");
      await perform("spine-open", payload);
      return true;
    }
    if (action === "navigate") {
      window.VideoWorkbench.router?.activate(payload.target, false, payload.params);
      return true;
    }
    throw new Error("未知頁面指令");
  }
  window.addEventListener("message", async (event) => {
    if (
      event.origin !== location.origin ||
      event.data?.channel !== "vw:v1"
    )
      return;
    const m = event.data;
    if (child) {
      if (event.source !== parent) return;
      if (m.action === "snapshot") {
        db = m.payload;
        document.dispatchEvent(new CustomEvent("vw:changed"));
        return;
      }
      const p = pending.get(m.id);
      if (p && m.ack) clearTimeout(p.timer);
      else if (p) {
        clearTimeout(p.timer);
        pending.delete(m.id);
        m.error ? p.reject(new Error(m.error)) : p.resolve(m.payload);
      }
      return;
    }
    if (!knownSource(event.source)) return;
    event.source.postMessage({ channel: "vw:v1", id: m.id, ack: true }, event.origin);
    try {
      const payload = await perform(m.action, m.payload);
      event.source.postMessage(
        { channel: "vw:v1", id: m.id, payload },
        event.origin,
      );
    } catch (e) {
      event.source.postMessage(
        { channel: "vw:v1", id: m.id, error: e.message },
        event.origin,
      );
    }
  });
  async function generate(input) {
    // Card PJ.2: every job gets its episode here, the one entry point (the tools page answers, scripts/tools-0.js).
    if (!input.link && typeof window.VideoWorkbench?.spineLink === "function") {
      const link = window.VideoWorkbench.spineLink(input);
      if (link) input = { ...input, link };
    }
    if (child) return rpc("generate", input);
    const job = {
      id: crypto.randomUUID(),
      type: input.type || "video",
      status: "submitting",
      progress: 0,
      input,
      serverAccepted: false,
      createdAt: new Date().toISOString(),
    };
    db.jobs.push(job);
    try {
      // One key per submission: a resend after a network failure gets the first job back instead of a second
      // provider call (backend/api.cjs POST /generations). Only the local server is known to honour the key.
      const idempotencyKey = input.idempotencyKey || crypto.randomUUID(),
        send = () =>
          adapter.request("/generations", "POST", { ...input, idempotencyKey });
      job.idempotencyKey = idempotencyKey;
      let result;
      try {
        result = await send();
      } catch (e) {
        if (config.mode === "http" || e instanceof VideoWorkbenchAdapters.ServiceError)
          throw e;
        result = await send();
      }
      if (
        !result?.id ||
        !["queued", "running", "succeeded", "failed", "cancelled"].includes(
          result.status,
        )
      )
        throw new Error("生成服務回傳格式不正確");
      Object.assign(job, result);
      job.serverAccepted = true;
    } catch (e) {
      // A rejection proves nothing was sent to a provider, so retry is safe. Holds for POST /generations
      // only: the local server answers 202 before touching a provider (backend/api.cjs finish() runs after),
      // so 501 (unsupported) and 503 (no API key) come first. Text routes forward provider codes; do not
      // reuse this list there. 502/504, network errors and malformed 2xx stay "unconfirmed".
      const rejected =
        e instanceof VideoWorkbenchAdapters.ServiceError &&
        [400, 401, 403, 404, 405, 409, 413, 415, 422, 429, 501, 503].includes(
          e.status,
        );
      job.status = rejected ? "blocked" : "submitting";
      job.submissionRejected = rejected;
      job.submissionUnconfirmed = !rejected;
      job.error = rejected
        ? e.message
        : "未收到服務端確認，任務可能已送出；請先確認任務紀錄，避免重複計費。 " +
          e.message;
      await persist().catch(() => {});
      jobsChanged();
      throw e;
    }
    await persist().catch((e) =>
      reportError(new Error("任務已送出，但本機紀錄保存失敗：" + e.message)),
    );
    jobsChanged();
    reconcileJobs().catch(reportError);
    return job;
  }
  // Browser media copy (scripts/media-cache-sw.js): only for the served workbench, where media crosses the network.
  // Kill switch (server <dataDir>/media-cache-off -> config.mediaCache false): update() fetches the retiring worker the server
  // now serves at the same url, which deletes the copies and unregisters (server.cjs RETIRED_MEDIA_WORKER). Every page load
  // while the switch is on asks for the delete again, so the copies end up gone even if the worker's own delete was cut short.
  if (!child && config.mode === "http" && window.isSecureContext && "serviceWorker" in navigator) {
    if (config.mediaCache === false)
      navigator.serviceWorker.getRegistration("/")
        .then((r) => r && /\/scripts\/media-cache-sw\.js$/.test(r.active?.scriptURL || "") && r.update())
        .catch(() => {})
        .then(() => indexedDB.deleteDatabase("vw-media-cache"))
        .catch(() => {});
    else navigator.serviceWorker.register("/scripts/media-cache-sw.js", { scope: "/" }).catch(() => {});
  }
  const ready = child
    ? rpc("load").then((v) => {
        db = v;
      })
    : adapter.load().then((v) => {
        base = v ? structuredClone(v) : null;
        if (v && adopt(v)) persist().catch(() => {});
        try {
          // Card C2b: the reload after a 409 says what happened to this tab's change (both saved, or what to redo).
          const said = sessionStorage.getItem(CONFLICT);
          if (said) {
            sessionStorage.removeItem(CONFLICT);
            reportError(new Error(said === "1" ? "另一個分頁已更新，已載入最新資料" : said));
          }
        } catch {}
      });
  // The asset a finished job becomes. Id job-<jobId> keeps VideoWorkbench.showJob and reconcileJobs from doubling it.
  // The result's own media fields win (an alpha MOV keeps its VP9 previewUrl and video/quicktime type).
  const EXT_TYPE = { mov: "video/quicktime", mp4: "video/mp4", webm: "video/webm", glb: "model/gltf-binary", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", mp3: "audio/mpeg", wav: "audio/wav" };
  const jobAsset = (v) => {
    const r = v.result,
      media = {};
    for (const k of ["url", "previewUrl", "thumbUrl", "type", "width", "height", "duration", "frames", "origin"])
      if (r[k] !== undefined && r[k] !== null) media[k] = r[k];
    return {
      id: "job-" + v.id,
      kind: r.kind || v.type,
      name: (v.input?.operation || v.type) + "-" + v.id.slice(0, 8),
      ...media,
      type:
        media.type ||
        EXT_TYPE[/\.([a-z0-9]+)(?:[?#]|$)/i.exec(r.url)?.[1]?.toLowerCase()] ||
        (v.type === "audio" ? "audio/mpeg" : v.type === "image" ? "image/png" : v.type === "model" ? "model/gltf-binary" : "video/mp4"),
    };
  };
  // Paid output must not depend on a job panel staying open (Codex 2026-11-02): on load, every job not known to be
  // finished is asked again; succeeded ones without their asset get it. Still-running ones are re-asked every 5 s
  // until the server's own deadline for that job (job.deadlineAt, backend/api.cjs jobTimeoutMs) -- no client limit.
  // Parent page only (children share its db).
  // A succeeded copy without the server's registration outcome (result.assetId / result.ledger; backend/api.cjs settle)
  // was taken mid-registration: it is asked again, every 5 s while the server says ledgerPending or the ask failed,
  // until it has one (送審與投遞 reads result.assetId from this copy). A ledgerError copy is asked once per load, and so is a
  // registered copy whose release text or covers failed to reach the main system (the server retries those only on a GET).
  // At most 50 asks per round; more open copies = another round. Each copy is asked once per load unless its last
  // answer asked for another (`again`: still running, ledgerPending, or the ask failed), so the rounds end.
  const asked = new Set(),
    again = new Set();
  let reconcileTimer = null, reconcilePending = null, reconcileAgain = false;
  function reconcileJobs(fresh = false) {
    if (fresh) asked.clear();
    if (reconcilePending) { reconcileAgain = true; return reconcilePending; }
    clearTimeout(reconcileTimer);
    reconcileTimer = null;
    // One runner owns all rounds. A submission during a request wakes the next round, never a second loop.
    reconcilePending = (async () => {
      let running;
      do {
        reconcileAgain = false;
        running = await reconcileRound();
      } while (reconcileAgain);
      if (running) reconcileTimer = setTimeout(() => {
        reconcileTimer = null;
        reconcileJobs().catch(reportError);
      }, 5000);
    })().finally(() => { reconcilePending = null; });
    return reconcilePending;
  }
  // Card H2: the server resent a failed clip as a new job; put it in this list so it is watched and shown.
  async function adoptResend(v) {
    const id = v?.resentJobId, known = () => db.jobs.some((j) => j.id === id);
    if (!id || known()) return false;
    const next = await adapter.request("/generations/" + encodeURIComponent(id), "GET").catch(() => null);
    if (!next || known()) return false;
    db.jobs.push({ ...next, serverAccepted: true });
    return true;
  }
  async function reconcileRound() {
    const unsettled = (j) => j.status === "succeeded" && j.result && ((!j.result.assetId && !j.result.ledger) || !!(j.releaseTextError || j.coverRegisterError));
    const all = db.jobs.filter(
        (j) => j?.id && !["failed", "cancelled", "blocked"].includes(j.status) && (unsettled(j) || !db.assets.some((a) => a.id === "job-" + j.id)) && (!asked.has(j.id) || again.has(j.id)),
      ),
      open = all.slice(-50);
    let changed = false,
      running = all.length > open.length;
    for (const j of open) {
      asked.add(j.id);
      again.delete(j.id);
    }
    const watch = (x) => ["queued", "running"].includes(x?.status) && Date.now() < Date.parse(x.deadlineAt);
    for (const j of open) {
      let v;
      try {
        v = await adapter.request("/generations/" + encodeURIComponent(j.id), "GET");
      } catch {
        if ((unsettled(j) && !j.ledgerError) || watch(j)) {
          again.add(j.id);
          running = true;
        }
        continue;
      }
      // Same status and same vendor progress (vendorDetail: 筆電's queue place / minutes) = nothing new to store.
      if (!v || (v.status === j.status && JSON.stringify(v.vendorDetail) === JSON.stringify(j.vendorDetail))) {
        if (watch(v)) again.add(j.id);
        running ||= watch(v);
        if (v?.status !== "succeeded") continue;
      }
      for (const k of ["ledgerError", "releaseTextError", "coverRegisterError", "ledgerPending", "vendorDetail"]) if (!(k in v)) delete j[k];   // resolved since
      const justCompleted = ["queued", "running"].includes(j.status) && v.status === "succeeded";
      Object.assign(j, v);
      changed = true;
      if (await adoptResend(v)) running = true;
      if (v.status === "succeeded" && v.result?.url && !db.assets.some((a) => a.id === "job-" + j.id))
        db.assets.push(M.asset(jobAsset(v)));
      if (justCompleted) document.dispatchEvent(new CustomEvent("vw:job-completed", { detail: v }));
      if (watch(v) || v.ledgerPending === true) {
        again.add(j.id);
        running = true;
      }
    }
    // Card PJ.2: every succeeded job linked to an episode lands there (spec §0 F5) -- also one whose asset already
    // exists (the panel saved it, then its own settle failed); the asset is not proof the episode has it.
    for (const j of db.jobs) if (Spine?.settle(db.projects, j)) changed = true;
    if (changed) {
      await persist().catch(reportError);
      jobsChanged();
    }
    return running;
  }
  if (!child) ready.then(() => reconcileJobs()).catch(reportError);
  const storage = {
    getItem: (key) => {
      const v = read(key);
      return v === null ? null : JSON.stringify(v);
    },
    setItem: (key, value) => {
      const parsed = JSON.parse(value);
      write(key, parsed);
      if (child) {
        queue = rpc("write", { key, value: parsed })
          .then((v) => {
            db = v;
          })
          .catch(reportError);
      } else {
        persist();
        broadcast();
      }
    },
  };
  const collection = (name) => ({
    remove: async (id) => {
      if (!COLLECTIONS.includes(name))
        throw new Error("未知資源");
      await ready;
      if (child) return rpc("entity-remove", { name, id });
      const drop = () => (db[name] = db[name].filter((x) => x.id !== id));
      drop();
      await persist();
      broadcast();
    },
    list: async () => {
      await ready;
      return structuredClone(db[name] || []);
    },
    save: async (value) => {
      if (!COLLECTIONS.includes(name))
        throw new Error("未知資源");
      await ready;
      if (child) return rpc("entity-save", { name, value });
      const normalize =
        name === "compositions" || name === "scenes3d"
          ? composition
          : M[
              name === "characters"
                ? "character"
                : name === "projects"
                  ? "project"
                  : "asset"
            ];
      const v = normalize(value);
      const put = () => {
        const items = db[name],
          i = items.findIndex((x) => x.id === v.id);
        i < 0 ? items.push(v) : items.splice(i, 1, v);
      };
      put();
      await persist();
      broadcast();
      return v;
    },
  });
  // Page boot scripts: all <script> tags go in at once so the downloads overlap (page load = one round trip + the biggest
  // file, not one round trip per file); async = false makes the browser still run them in list order. A failed file rejects.
  // ?v=<build> (server-injected data-vw-build, backend/static-version.cjs) lets the edge cache keep these files; absent = no-store as before.
  // Each file goes in once per page: asking again (a tool opened twice, tools-0.js TOOLS[].scripts) returns the same promise,
  // so its top-level const/let is never declared twice. A failed file stays failed: the files after it have already run
  // without it, so only a page reload repairs them (as with a failed page boot).
  const scriptLoads = new Map();
  function loadScripts(files, base) {
    const build = document.documentElement.getAttribute("data-vw-build");
    return Promise.all(
      files.map((file) => {
        const key = base + file;
        if (!scriptLoads.has(key))
          scriptLoads.set(
            key,
            new Promise((resolve, reject) => {
              const s = document.createElement("script");
              s.async = false;
              s.src = key + (build ? "?v=" + encodeURIComponent(build) : "");
              s.onload = resolve;
              // With a build, the usual cause is a deploy since this page loaded: the server refuses older-build files.
              s.onerror = () => reject(Error((build ? "工作台已更新或連線中斷，請重新整理頁面。" : "") + "無法載入 " + file));
              document.body.append(s);
            }),
          );
        return scriptLoads.get(key);
      }),
    );
  }
  // The /capabilities answer, asked once per page and sent at page start next to the state load (ready), not after it.
  // Every reader (boot files, shared/*.js) awaits this one promise; VideoWorkbench.capabilities is set before it resolves.
  // A failed request is asked again by the next caller.
  let capabilitiesLoad;
  function loadCapabilities() {
    return (capabilitiesLoad ||= window.VideoWorkbench.request("/capabilities", undefined, "GET").then(
      (c) => (window.VideoWorkbench.capabilities = c),
      (error) => {
        capabilitiesLoad = null;
        throw error;
      },
    ));
  }
  window.VideoWorkbench = {
    request: (path, body, method = "POST") =>
      child
        ? rpc("service-request", { path, body, method })
        : adapter.request(path, method, body),
    generator: { import: (payload) => rpc("generator-import", payload) },
    ready,
    loadScripts,
    loadCapabilities,
    storage,
    reportError,
    models: M,
    jobAsset,
    characters: collection("characters"),
    projects: collection("projects"),
    compositions: collection("compositions"),
    scenes3d: collection("scenes3d"),
    assets: {
      save: collection("assets").save,
      // 加入素材庫 for a character. Invariant: one file = one library entry. When the character's picture is already an
      // asset (same url, or same checksumSha256 when both carry one -- e.g. its generated job-<id> asset), that entry is
      // named after the character instead of the character joining as a second entry. Answers the entry that holds it.
      // Another character already in the library with this picture = that entry (nothing added).
      addCharacter: async (c) => {
        const sameFile = (x, file) => (c.image && file === c.image) || (c.checksumSha256 && x.checksumSha256 === c.checksumSha256);
        const same = (await collection("assets").list()).find((a) => sameFile(a, a.url));
        if (same) return collection("assets").save({ ...same, name: c.name || same.name, characterId: c.id });
        const other = (await collection("characters").list()).find((x) => x.id !== c.id && x.inLibrary && sameFile(x, x.image));
        if (other) return other;
        return collection("characters").save({ ...c, inLibrary: true });
      },
      // A finished job's asset (jobs-view.js showJob, every time the panel shows it): the media fields come from the job,
      // a name or character given since (addCharacter, a rename) stays.
      saveJob: async (v) => {
        const fresh = jobAsset(v),
          old = (await collection("assets").list()).find((a) => a.id === fresh.id);
        return collection("assets").save(old ? { ...fresh, name: old.name || fresh.name, ...(old.characterId ? { characterId: old.characterId } : {}) } : fresh);
      },
      remove: async (id) => {
        const c = (await collection("characters").list()).find(
          (c) => c.id === id && c.inLibrary,
        );
        if (c) await collection("characters").save({ ...c, inLibrary: false });
        return collection("assets").remove(id);
      },
      list: async () => {
        await ready;
        return [
          ...db.assets,
          ...db.characters
            .filter((x) => x.inLibrary)
            .map((x) => M.asset({ ...x, kind: "character", url: x.image })),
        ];
      },
    },
    generations: {
      list: async () => {
        await ready;
        return structuredClone(db.jobs);
      },
      quote: (input) =>
        child
          ? rpc("service-request", { path: "/generations/quote", body: input })
          : adapter.request("/generations/quote", "POST", input),
      create: generate,
      sync: () => child ? rpc("jobs-sync") : reconcileJobs(true),
      refresh: (job) =>
        job.serverAccepted === false ||
        (!job.serverAccepted && ["blocked", "submitting"].includes(job.status))
          ? Promise.resolve(job)
          : window.VideoWorkbench.generations.get(job.id),
      retry: async (job) => {
        const current = await window.VideoWorkbench.generations.refresh(job);
        if (
          current.submissionUnconfirmed ||
          (current.status === "blocked" &&
            !current.serverAccepted &&
            !current.submissionRejected)
        )
          throw Error(
            "上次送出狀態未確認，不會自動重送；請先確認服務端任務紀錄。",
          );
        if (["queued", "running", "submitting"].includes(current.status))
          throw Error("任務仍在執行，請先檢視任務，不會重複送出。");
        if (["queued", "running", "submitting"].includes(job.status))
          return current;
        // A quick render the main system already finished and billed (quickRenderDone) is sent as its retry: the server
        // reuses that render (backend/api.cjs retryOf -> keptQuick) instead of rendering and billing it again.
        if (current.quickRenderDone) {
          const { idempotencyKey: _old, ...input } = current.input;
          return generate({ ...input, retryOf: current.id });
        }
        const sourceUrl = current.result?.sourceUrl;
        return generate(
          current.status === "failed" &&
            current.type === "image" &&
            sourceUrl &&
            ["center-crop", "region-preserve"].includes(
              current.input?.settings?.imageLayout,
            )
            ? {
                type: "image",
                operation: "image-output",
                references: { src: { url: sourceUrl } },
                settings: current.input.settings,
              }
            : current.input,
        );
      },
      get: async (id) => {
        if (child) return rpc("job-get", { id });
        const cached = db.jobs.find((j) => j.id === id);
        if (
          config.mode === "local" &&
          cached &&
          !(cached.status === "blocked" && cached.serverAccepted) &&
          ["blocked", "failed", "succeeded", "cancelled"].includes(
            cached.status,
          )
        )
          return structuredClone(cached);
        const job = await adapter.request(
          "/generations/" + encodeURIComponent(id),
          "GET",
        );
        // A read writes only what it changed (G2): the projects page reads its cuts' jobs at every draw and a write fires
        // vw:changed, which drew again -- a state PUT every few seconds that sent every other tab a 409 and a reload.
        const before = cached && JSON.stringify(cached);
        if (cached) Object.assign(cached, job);
        const resent = await adoptResend(job);
        if (resent || (cached && JSON.stringify(cached) !== before)) {
          await persist().catch(reportError);
          jobsChanged();
          if (resent) reconcileJobs().catch(reportError);
        }
        return job;
      },
      cancel: async (id) => {
        if (child) return rpc("job-cancel", { id });
        const job = await adapter.request(
          "/generations/" + encodeURIComponent(id) + "/cancel",
          "POST",
        );
        const cached = db.jobs.find((j) => j.id === id);
        if (cached) Object.assign(cached, job);
        await persist().catch(reportError);
        jobsChanged();
        return job;
      },
    },
    flush: () => queue,
    refreshState: () => (child ? rpc("state-refresh") : refreshState()),
    preferences: {
      get: async (key, fallback = null) => {
        await ready;
        return structuredClone(read(key) ?? fallback);
      },
      set: async (key, value) => {
        await ready;
        return child
          ? rpc("preference-set", { key, value })
          : perform("preference-set", { key, value });
      },
    },
    backup: {
      export: async () => {
        await ready;
        await queue.catch(() => {});
        // The server copy is the backup source; null = nothing saved yet, so this tab's state is all there is.
        return (await adapter.request("/state", "GET")) ?? structuredClone(db);
      },
      import: async (value) => {
        await ready;
        if (child) throw Error("請從主頁匯入");
        if (
          value?.version !== 1 ||
          !["characters", "projects", "assets", "jobs"].every((k) =>
            Array.isArray(value[k]),
          )
        )
          throw Error("備份格式不正確");
        for (const [name, normalize] of [
          ["characters", M.character],
          ["projects", M.project],
          ["assets", M.asset],
          ["jobs", (v) => v],
          ["compositions", composition],
          ["scenes3d", composition],
        ])
          for (const item of value[name] || []) {
            if (!item || typeof item !== "object" || !item.id) continue;
            if (!db[name].some((v) => v.id === item.id))
              db[name].push(normalize(item));
          }
        db.preferences = { ...value.preferences, ...db.preferences };
        await persist();
        broadcast();
        document.dispatchEvent(new CustomEvent("vw:changed"));
      },
    },
    // params: the query string of a framed next-admin page (plan U6: review-release names its video that way).
    navigate: (target, params) =>
      child ? rpc("navigate", { target, params }) : perform("navigate", { target, params }),
    // Card PJ.1: the episode spine's actions; children ask the top page, which alone changes spine fields.
    // Card PJ.2 adds settle(job); card U4 setShot; card U3 create and setShots.
    spine: Object.fromEntries(
      [["attachEdit", "spine-attach-edit"], ["open", "spine-open"], ["settle", "spine-settle"], ["setShot", "spine-set-shot"], ["create", "spine-create"], ["setShots", "spine-set-shots"], ["setBookends", "spine-set-bookends"], ["setAutoRun", "spine-set-auto-run"]].map(([name, action]) => [
        name,
        async (payload = {}) => {
          await ready;
          return child ? rpc(action, payload) : perform(action, payload);
        },
      ]),
    ),
  };
  // storyboards-0.js is hash-protected and still calls the old global name.
  window.SeedStar = window.VideoWorkbench;
  loadCapabilities().catch(() => {}); // in flight with the state load; the boot file asks again (and reports) if it failed
  ready.catch(reportError);
})();

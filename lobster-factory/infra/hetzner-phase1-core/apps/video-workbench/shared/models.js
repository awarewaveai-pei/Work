// The one way a page shows money. Prices travel in USD (cost-model.ts); the text depends on who is looking
// (capabilities.viewer): staff read our cost in NT$ at capabilities.twdRate (next-admin image-models.js TWD_RATE); anyone
// else reads the credits a run is charged = cost x capabilities.creditMarkup, rounded up, at least 1 (image-models.js
// creditsForTwd) -- never the cost. No rate yet (capabilities not loaded) = "" like an unknown price.
const vwStaff = (c) => c?.viewer === "staff";
const vwCredits = (twd, c) => {
  const m = Number(c?.creditMarkup);
  if (!(m > 0) || !Number.isFinite(Number(twd))) return null;
  return twd > 0 ? Math.max(1, Math.ceil(Number((twd * m).toFixed(6)))) : 0;
};
window.VideoWorkbenchMoney = (usd, c = window.VideoWorkbench?.capabilities) => {
  const rate = Number(c?.twdRate), n = Number(usd) * rate;
  if (!(rate > 0) || !Number.isFinite(n)) return "";
  if (!vwStaff(c)) { const k = vwCredits(n, c); return k === null ? "" : k + " 點"; }
  return "NT$" + (n >= 10 ? n.toFixed(1) : n >= 0.1 ? n.toFixed(2) : String(Number(n.toPrecision(2))));
};
// Several runs, each charged on its own: staff read the summed cost, a customer the sum of each run's credits.
window.VideoWorkbenchMoneyEach = (usds, c = window.VideoWorkbench?.capabilities) => {
  const rate = Number(c?.twdRate);
  if (!(rate > 0) || !usds.length || !usds.every(Number.isFinite)) return "";
  if (vwStaff(c)) return window.VideoWorkbenchMoney(usds.reduce((a, b) => a + b, 0), c);
  const each = usds.map((u) => vwCredits(u * rate, c));
  return each.includes(null) ? "" : each.reduce((a, b) => a + b, 0) + " 點";
};
// A figure already in NT$ of cost (a quote total, a run's spend or cap).
window.VideoWorkbenchTwd = (twd, c = window.VideoWorkbench?.capabilities) => {
  if (vwStaff(c)) return "NT$" + twd;
  const k = vwCredits(Number(twd), c);
  return k === null ? "" : k + " 點";
};
// A stored sentence that carries NT$ figures (a run's stop reason is written before anyone looks at it).
window.VideoWorkbenchMoneyText = (text, c = window.VideoWorkbench?.capabilities) => (vwStaff(c) ? String(text ?? "")
  : String(text ?? "").replace(/NT\$\s?(\d+(?:\.\d+)?)/g, (_all, n) => window.VideoWorkbenchTwd(Number(n), c) || "—"));
// The cap box: staff type NT$ of cost, a customer credits. unit / shown(twd) / typed(value) -> twd.
window.VideoWorkbenchCap = {
  unit: (c = window.VideoWorkbench?.capabilities) => (vwStaff(c) ? "NT$" : "點"),
  shown: (twd, c = window.VideoWorkbench?.capabilities) => (twd === null || twd === undefined || twd === "" ? "" : vwStaff(c) ? twd
    // Rounded DOWN (a price rounds up): reading a cap back and saving it untouched must never raise it.
    : Number(c?.creditMarkup) > 0 && Number.isFinite(Number(twd)) ? Math.floor(Number(twd) * Number(c.creditMarkup) + 1e-9) : ""),
  typed: (value, c = window.VideoWorkbench?.capabilities) => (vwStaff(c) ? Number(value) : Number(value) / (Number(c?.creditMarkup) || NaN)),
};
// Speech / music models and transcription engines (capabilities speech.models, music.models, transcribe.engines: the
// server's one list, which already drops retired rows and marks rows without a key available:false). The one rule for
// which row a page shows as chosen: the saved id (or a name the row lists in aliases: what older drafts saved) while its
// row is listed AND available, else the server's default (itself the first available row). A row without a key is shown
// 未啟用 and can never be the chosen one, so it is never sent.
// kind: speech | music | transcribe | separate | sfx (the last two: capabilities audioTools, backend/audio-tools.cjs).
const vwProviderList = (kind, c) => (kind === "speech" || kind === "music" ? c?.[kind] && { rows: c[kind].models, fallback: c[kind].defaultModel }
  : kind === "transcribe" ? c?.transcribe && { rows: c.transcribe.engines, fallback: c.transcribe.defaultEngine }
  : c?.audioTools?.[kind] && { rows: c.audioTools[kind].engines, fallback: c.audioTools[kind].defaultEngine }) || { rows: [], fallback: undefined };
window.VideoWorkbenchProviders = {
  rows: (kind, c = window.VideoWorkbench?.capabilities) => vwProviderList(kind, c).rows || [],
  current(kind, saved, c = window.VideoWorkbench?.capabilities) {
    const rows = this.rows(kind, c), fallback = vwProviderList(kind, c).fallback;
    const row = rows.find((r) => r.id === saved || (r.aliases || []).includes(saved));
    return row?.available ? row.id : fallback;
  },
};
(function () {
  const id = () => crypto.randomUUID();
  const asset = (v = {}, kind = "image") =>
    typeof v === "string"
      ? { id: id(), kind, url: v, name: "", origin: { kind: "import", legacy: true } }
      : {
          ...v,
          id: v.id || id(),
          kind: v.kind || kind,
          name: v.name || "",
          url: v.url || v.image || "",
          references: v.refs || v.references || [],
          // Every asset carries where it came from (contracts.d.ts AssetOrigin); one without = saved before M2.
          origin: v.origin || { kind: "import", legacy: true },
        };
  const character = (v = {}) => {
    const { fav, garments, ...rest } = v;
    return {
      ...rest,
      id: v.id || id(),
      name: String(v.name || ""),
      description: String(v.description || v.descr || ""),
      tags: Array.isArray(v.tags)
        ? v.tags
        : String(v.tags || "")
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
      references: v.references || v.refs || [],
      wardrobe: garments || v.wardrobe || [],
      accessories: v.accessories || [],
      favorite: !!(fav ?? v.favorite),
      inLibrary: !!v.inLibrary,
      voice: v.voice || null,
    };
  };
  const project = (v = {}) => ({
    ...v,
    id: v.id || id(),
    title: String(v.title || v.name || ""),
    assets: Array.isArray(v.assets)
      ? v.assets.map((x) => asset(x))
      : Object.entries(v.assets || {}).flatMap(([kind, items]) =>
          items.map((x) => asset(x, kind)),
        ),
    episodes: v.episodes || [],
  });
  const legacyCharacter = (v) => ({
    ...v,
    fav: v.favorite,
    garments: v.wardrobe,
  });
  const legacyProject = (v) => ({
    ...v,
    assets: Object.fromEntries(
      [
        ...new Set([
          "character",
          "scene",
          "prop",
          ...v.assets.map((a) => a.kind),
        ]),
      ].map((k) => [
        k,
        v.assets
          .filter((a) => a.kind === k)
          .map(({ references, ...a }) => ({ ...a, refs: references })),
      ]),
    ),
  });
  window.VideoWorkbenchModels = {
    asset,
    character,
    project,
    legacyCharacter,
    legacyProject,
  };
})();
// Card RV: the video models a job can pick, from /capabilities videoModels (backend/generation-policy.cjs). A host or
// older server without that list = one model with the top-level limits, as before. list(caps, tool) = that tool's list
// (capabilities.toolVideoModels: also the rows only it may run, Seedance 2.0 Fast for 破框).
(function () {
  const list = (caps, tool) =>
    tool && Array.isArray(caps?.toolVideoModels?.[tool])
      ? caps.toolVideoModels[tool]
      : Array.isArray(caps?.videoModels) && caps.videoModels.length
      ? caps.videoModels
      : [{ id: caps?.models?.video || "", label: caps?.models?.video || "影片模型", provider: "", durations: caps?.videoDurations || [4, 6, 8], ratios: caps?.videoRatios || ["16:9", "9:16"], requiresImage: false, usdPerSec: null, defaultDurationSec: 8, available: caps?.video !== false }];
  // Unknown or old values (a shut-down sora-2, no value) = the default, like the server (generation-policy videoModelOf).
  const get = (caps, id) => list(caps).find((m) => m.id === id) || list(caps)[0];
  // A saved setting naming a model this app no longer runs (capabilities.retiredVideoModels) is moved to the default (a
  // 靜音 setting: the first model that can switch sound off), like the server (generation-policy replaceRetired);
  // returns the one sentence the page shows, or null when nothing changed.
  const replaceRetired = (caps, settings) => {
    const name = settings && caps?.retiredVideoModels?.[settings.model];
    if (!name) return null;
    const next = get(caps, caps?.retiredReplacements?.[settings.audio === "靜音" ? "mute" : "default"]);
    settings.model = next.id;
    return name + " 已停止服務，已改用 " + next.label;
  };
  // The model id a rerun of this job input runs (the retry button's price): a retired id -> the server's replacement for
  // that kind of job (capabilities.retiredReplacements; backend/generation-policy.cjs replaceRetired), else the id itself.
  const rerunModel = (caps, input) => {
    const id = input?.settings?.model ?? input?.model;
    if (!caps?.retiredVideoModels?.[id] && !(input?.operation === "breakout" && leftTool(caps, id, "breakout"))) return id;
    const mute = input?.settings?.audio === "靜音", kind = input?.operation === "breakout" ? (mute ? "breakoutMute" : "breakout") : mute ? "mute" : "default";
    return caps.retiredReplacements?.[kind] ?? id;
  };
  // The row a saved id runs (get), saying once on the page when the id was a retired model (replaceRetired).
  // settings = the saved settings it came with (their 聲音), if any.
  const told = new Set(); // one sentence once per page load, however many saved modes named the same retired model
  const pick = (caps, id, settings = {}) => {
    const swapped = { audio: settings?.audio, model: id }, note = replaceRetired(caps, swapped);
    if (note && !told.has(note)) { told.add(note); window.VideoWorkbench?.notify?.(note); }
    return get(caps, swapped.model);
  };
  const usd = (m, seconds, count = 1) => (Number.isFinite(m?.usdPerSec) ? m.usdPerSec * seconds * count : null);
  const priceText = (m, seconds, count = 1, caps = window.VideoWorkbench?.capabilities) => {
    const v = usd(m, seconds, count);
    const t = v === null ? "" : window.VideoWorkbenchMoney(v, caps);
    return v === null ? "依實際用量" : t && m.estimate ? "約 " + t : t;
  };
  // A live model that may not run this tool (a 破框 draft or job on Kling 4.0 Flash): its row, else null (the server's
  // rule: generation-policy.cjs replaceRetired; breakout = its own flag, shared/breakout-rules.js eligible).
  const leftTool = (caps, id, tool) => {
    const rows = list(caps, tool);
    return tool === "breakout" && !rows.some((m) => m.id === id && m.breakout === true) ? rows.find((m) => m.id === id) || null : null;
  };
  // A row the page may pick and send: available, or one the server says can be woken (wake: 筆電（免費）, backend
  // generation-policy.cjs) -- that one, while asleep, queues the work and the page says so (asleep) with a wake button.
  const runnable = (m) => !!m && (m.available !== false || !!m.wake);
  const asleep = (m) => !!m?.wake && m.available === false;
  // The wake button's one look per page (cls) and its one click (any page): opens the laptop's registered handler. Only an
  // awarewave-*:// link is followed; DOMPurify would drop it from an <a>, so it is a button.
  const wakeButton = (m, cls, esc) => `<button type="button" class="${cls}" data-vw-wake="${esc(m.id)}">${esc(m.wake.label)}</button>`;
  if (typeof document === "object") document.addEventListener("click", (event) => {
    const b = event.target.closest?.("[data-vw-wake]");
    const href = b && list(window.VideoWorkbench?.capabilities).find((m) => m.id === b.dataset.vwWake)?.wake?.href;
    if (typeof href === "string" && /^awarewave-[a-z-]+:\/\/[a-z]*$/.test(href)) window.location.href = href;
  });
  window.VideoWorkbenchVideoModels = { list, get, pick, usd, priceText, replaceRetired, rerunModel, leftTool, runnable, asleep, wakeButton };
})();

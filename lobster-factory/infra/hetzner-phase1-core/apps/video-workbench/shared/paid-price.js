// Every paid action shows its price before the click (operator 2026-11-10). The price comes only from /capabilities
// (prices, toolCosts, videoModels, imageTo3d: all read from next-admin lib/ai/cost-model.ts on the server), never a
// number written here. A button names its feature(s) in data-paid="video.script video.transcribe"; this fills the
// price in when its own label has none. tests/paid-price.cjs holds paid call sites against these declarations.
(function () {
  const caps = () => window.VideoWorkbench?.capabilities;
  // shared/models.js VideoWorkbenchMoney (NT$) at the rate of the capabilities the price came from.
  let from = null;
  const money = (usd) => window.VideoWorkbenchMoney(usd, from);
  // usd 0 = no vendor bill (our own whisper worker): said as 免費, not NT$0.
  const unitText = (p) => (p && p.usd === 0 ? "免費" : p && Number.isFinite(p.usd) && money(p.usd) ? `${p.estimate ? "約 " : ""}${money(p.usd)}／${p.unit}` : "");
  // One image of the workbench's own model with `refs` reference pictures sent (data-paid-refs): capabilities
  // prices["video.image"] = the measured price with none + perRefUsd each (backend/provider-cost.cjs IMAGE_RUN_ESTIMATE).
  // The one sum every image price, total and batch total uses. null = no price known.
  const imageUsd = (c, refs = 0) => {
    const p = c?.prices?.["video.image"];
    return p && Number.isFinite(p.usd) ? p.usd + Math.max(0, Number(refs) || 0) * (Number(p.perRefUsd) || 0) : null;
  };
  // One picture of main-system scene model `id` sent `refs` reference pictures (card G4: capabilities sceneImage usd +
  // perRefUsd each, where the vendor bills input tokens). Returns the row's { usd, estimate } or null when unknown.
  const sceneUsd = (c, id, refs = 0) => {
    const m = (c?.sceneImage?.groups || []).flatMap((g) => g.models).find((x) => x.id === id);
    return m && Number.isFinite(m.usd) ? { usd: m.usd + Math.max(0, Number(refs) || 0) * (Number(m.perRefUsd) || 0), estimate: m.estimate } : null;
  };
  // One shot's picture in a batch: "scene:<id>:<refs>" (a main-system scene model, capabilities sceneImage) or its number of
  // reference pictures. batchUsd = the sum -- the one number the 批次生成 buttons (data-paid-batch) and its confirm show
  // (DISPATCH 批 8 F6: the button said NT$0.24／張 at 0 references while the confirm summed each shot's own price).
  const itemUsd = (c, item) => {
    const s = String(item);
    if (!s.startsWith("scene:")) return imageUsd(c, Number(s));
    const [, id, refs] = s.split(":");
    return sceneUsd(c, id, refs)?.usd ?? null;
  };
  const batchUsd = (c, items) => {
    const each = items.map((item) => itemUsd(c, item));
    return each.length && each.every(Number.isFinite) ? each.reduce((a, b) => a + b, 0) : null;
  };
  // model = the video model / 3D way / image-edit row the action runs (data-paid-model; a rerun uses its job's), else the
  // default. size = an image-edit row's resolution (data-paid-size); none = the row's default. refs = data-paid-refs.
  function one(feature, c, model, size, refs) {
    if (!c) return "";
    from = c;
    if (feature === "video.bg-remove") return unitText({ usd: c.toolCosts?.removeBackground, unit: "張", estimate: true });
    if (feature === "video.motion") { const m = window.VideoWorkbenchVideoModels?.get(c, model); return unitText({ usd: m.usdPerSec, unit: "秒", estimate: m.estimate }); }
    if (feature === "video.3d") {
      const way = model && (c.imageTo3d?.methods || []).find((m) => m.id === model);
      if (way) return Number.isFinite(way.usd) && way.usd > 0 ? `${way.estimate ? "約 " : ""}${money(way.usd)}／個` : "";
      const paid = (c.imageTo3d?.methods || []).map((m) => m.usd).filter((usd) => Number.isFinite(usd) && usd > 0);
      return paid.length ? money(Math.min(...paid)) + " 起／個" : "";
    }
    // Card U4.4: a main-system scene model (capabilities sceneImage, data-paid-model "scene:<id>"): its NT$／張 with the
    // shot's references it is sent (data-paid-refs, card G4).
    if (feature === "video.image" && String(model || "").startsWith("scene:")) {
      const m = sceneUsd(c, model.slice(6), refs);
      return m ? unitText({ ...m, unit: "張" }) : "";
    }
    // An image-edit row (capabilities imageEdit.models, backend/image-edit.cjs): its price at that resolution.
    const edit = feature === "video.image" && model && c.imageEdit?.models?.find((m) => m.id === model);
    if (edit) return unitText(edit.prices?.[edit.sizes.includes(size) ? size : edit.defaultSize]);
    // A chosen speech model / transcription engine (data-paid-model = its id): that row's own price from the list.
    if (model && feature === "video.tts") return unitText(c.speech?.models?.find((m) => m.id === model)?.price);
    if (model && feature === "video.transcribe") return unitText(c.transcribe?.engines?.find((e) => e.id === model)?.price);
    if (model && feature === "video.music") return unitText(c.music?.models?.find((m) => m.id === model)?.price);
    // 音軌分離／去配樂 (data-paid-model "<tool>:<row id>", capabilities audioTools): that row's price; the local row = 免費.
    if (model && feature === "video.audio-tools") { const [tool, id] = String(model).split(":"); return unitText(c.audioTools?.[tool]?.engines?.find((e) => e.id === id)?.price); }
    if (feature === "video.image" && !model) return unitText({ ...c.prices?.[feature], usd: imageUsd(c, refs) });
    return unitText(c.prices?.[feature]);
  }
  // "" = no price known yet (capabilities not loaded) or a feature without a price.
  const text = (features, c = caps(), model, size, refs) => String(features || "").split(/\s+/).filter(Boolean).map((f) => one(f, c, model, size, refs)).filter(Boolean).join(" + ");
  function mark(root = document) {
    for (const el of root.querySelectorAll("[data-paid]")) {
      const own = el.querySelector(":scope > .paid-price");
      // A label that already states its price (a quote's NT$ amount, or 免費 for usd 0) gets none added.
      if (/NT\$|\d 點|免費/.test(String(el.textContent).replace(own?.textContent || "", ""))) { own?.remove(); continue; }
      // A batch button: its items' total; no items (nothing to draw) = no price (Codex 2026-12-03), never one image's.
      const items = el.dataset.paidBatch === undefined ? null : el.dataset.paidBatch.split(",").filter(Boolean), usd = items?.length ? batchUsd(caps(), items) : null;
      const each = items ? batchTotal(caps(), items) : "";
      const t = items ? (Number.isFinite(usd) && each ? `約 ${each}（${items.length} 張）` : "")
        : text(el.dataset.paid, caps(), el.dataset.paidModel, el.dataset.paidSize, el.dataset.paidRefs);
      if (!t) { own?.remove(); continue; }
      if (own?.textContent === " · " + t) continue;
      // pointer-events none: a click still lands on the button itself (handlers test e.target.id).
      const span = own || Object.assign(document.createElement("span"), { className: "paid-price" });
      span.style.pointerEvents = "none";
      span.textContent = " · " + t;
      if (!own) el.append(span);
    }
  }
  // One vendor row's own price (a /capabilities row's `price`): the provider buttons (scripts/tools-workflows.js).
  const unit = (price, c = caps()) => { from = c; return c ? unitText(price) : ""; };
  // money(usd) at the capabilities' rate (the batch / sheets totals): "" when unknown.
  const total = (usd, c = caps()) => { from = c; return c && Number.isFinite(usd) ? money(usd) || "" : ""; };
  // A batch's total as the viewer reads it: each item is its own run (shared/models.js VideoWorkbenchMoneyEach), so a
  // customer's credits are summed run by run. The batch button and its confirm both show this one text.
  function batchTotal(c, items) { from = c; return c ? window.VideoWorkbenchMoneyEach(items.map((item) => itemUsd(c, item)), c) : ""; }
  // `count` runs of one price (the character sheets).
  function times(usd, count, c = caps()) { from = c; return c && Number.isFinite(usd) ? window.VideoWorkbenchMoneyEach(Array.from({ length: count }, () => usd), c) : ""; }
  window.VideoWorkbenchPrices = { text, mark, unit, imageUsd, batchUsd, batchTotal, times, total };
  if (typeof document === "undefined" || typeof MutationObserver === "undefined") return;
  let queued = false;
  const later = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      mark();
      if (!caps() && document.querySelector("[data-paid]")) load();
    });
  };
  let loading;
  const load = () =>
    (loading ||= window.VideoWorkbench?.loadCapabilities?.()
      .then(() => later())
      .catch(() => {}));
  new MutationObserver(later).observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  later();
})();

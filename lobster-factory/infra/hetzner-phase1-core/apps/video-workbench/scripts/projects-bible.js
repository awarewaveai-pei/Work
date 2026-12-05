"use strict";
// Card U9 (docs/video-unify-plan-20261116.md §4 U9, D12): the 製作聖經 of a project and the Story Bible chain of the
// main system (next-admin /api/video/story-bibles, the same chain 腳本's Story Bible reads) are one record.
//   存成核准版本  the project's characters / scenes / props -> the series' next revision, then approved (owner/admin;
//                otherwise it stays a draft and says so). Never sends a projectId: that path takes short-drama projects only.
//   套用核准版本  the series' latest approved revision -> the project's items (reference pictures imported here once).
//   一致性比對    step 3: each shot (its video's middle and last frame, else its picture) against its character's approved
//                reference, in batches of 12, priced before it runs; results live in memory only (not the project).
// The mapping both ways is next-admin lib/content/video/story-bible-production.ts, run by this server (backend/story-bible.cjs).
// Only the projects page's own fields change here (assets, storyBibleSeries); no shot picture is written.
window.ProjectBible = (() => {
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (k) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[k]);
  const org = () => window.VideoWorkbench?.capabilities?.mainSystem?.organizationId || "";
  let chain = { org: "", items: null, loading: null };
  const checks = new Map(); // episode id -> { results | error | busy }

  // GET answers series_id asc, revision desc: the first row of a series is its newest.
  async function load(force = false) {
    const o = org();
    if (!o) return [];
    if (!force && chain.org === o && chain.items) return chain.items;
    if (!force && chain.org === o && chain.loading) return chain.loading;
    chain = { org: o, items: null, loading: null };
    chain.loading = fetch("/api/video/story-bibles?organizationId=" + encodeURIComponent(o), { credentials: "same-origin", cache: "no-store" })
      .then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw Error(j.error || "讀不到 Story Bible 版本");
        return (chain.items = j.items || []);
      })
      .finally(() => (chain.loading = null));
    return chain.loading;
  }
  const newest = (items, series, status) => (items || []).find((r) => r.series_id === series && (!status || r.status === status));
  const approvedSeries = (items) => [...new Set((items || []).filter((r) => r.status === "approved").map((r) => r.series_id))];

  function section(p) {
    const items = chain.org === org() ? chain.items : null,
      series = p.storyBibleSeries || "",
      approved = series && newest(items, series, "approved"),
      line = !items ? "讀取版本中…" : series ? `系列 ${esc(series)} · ${approved ? "核准版 r" + approved.revision : "還沒有核准版"}` : "還沒連到腳本頁的 Story Bible。存成核准版本會建立一個新系列。",
      apply = series
        ? `<button class="btn small outline" data-action="bibleApply" data-value="${esc(series)}">套用核准版本</button>`
        : approvedSeries(items).map((s) => `<button class="btn small outline" data-action="bibleApply" data-value="${esc(s)}">套用 ${esc(s)}</button>`).join("");
    return `<div class="entity-group" data-bible-chain><div class="entity-header">▤　核准版本</div><p class="tiny">${line}</p><div class="row"><button class="btn small outline" data-action="bibleSave">存成核准版本</button>${apply}</div><p class="tiny">跟腳本頁的 Story Bible 是同一份；雙方各自不認得的欄位會原樣保留。</p></div>`;
  }
  // Card W7: one line per shot -- each compared frame (thumbnail, which frame, its second, the verdict) -- then the shots
  // or frames that were not compared and why, then any batch that failed.
  const VERDICT = (r) => (!r ? "沒有結果" : r.error ? r.error : r.consistent === true ? "像" : r.consistent === false ? "不像" : "無法判斷");
  const FRAME = { image: () => "畫面", mid: (at) => `影片中段 ${at} 秒`, last: (at) => `影片結尾 ${at} 秒` };
  const shotNo = (i) => "鏡頭 " + String(i + 1).padStart(2, "0");
  // Card B3: a shot the check calls 不像 offers 重生這鏡 with its price (scripts/projects-0.js rerunButton, the same button as
  // under a low person check); never sent by itself.
  function checkLines(p, e) {
    const c = checks.get(e.id);
    if (!c) return "";
    if (c.busy) return `<p class="tiny">比對中…</p>`;
    if (c.error) return `<p class="tiny">${esc(c.error)}</p>`;
    const byShot = new Map(), rerun = (i) => { const b = e.shots[i] && window.rerunButton?.(p, e, e.shots[i], i); return b ? `<div class="row">${b}</div>` : ""; };
    for (const row of c.rows || []) byShot.set(row.shot, [...(byShot.get(row.shot) || []), row]);
    const lines = [...byShot].sort((a, b) => a[0] - b[0]).map(([shot, rows]) => `<p class="tiny">${shotNo(shot)}　` + rows.map((row) => {
      const r = row.result, thumb = `<a href="${esc(row.local)}" target="_blank"><img src="${esc(row.local)}" alt="" style="height:28px;vertical-align:middle;border-radius:3px"></a> `;
      return thumb + esc(FRAME[row.kind](row.at)) + "：" + esc(VERDICT(r)) + (r?.note ? "（" + esc(r.note) + "）" : "");
    }).join("｜") + "</p>" + (rows.some((row) => row.result?.consistent === false) ? rerun(shot) : ""));
    if (c.skipped?.length) lines.push(`<p class="tiny">沒比到：${c.skipped.map((k) => esc(shotNo(k.shot) + (k.kind ? " " + FRAME[k.kind](k.at) : "") + "（" + k.reason + "）")).join("、")}</p>`);
    for (const err of c.errors || []) lines.push(`<p class="tiny">${esc(err)}</p>`);
    return lines.join("");
  }
  // After each draw of the workbench: the chain block in the 製作聖經 column, the check results in step 3.
  function mount(p, e) {
    const root = document.getElementById("workbench");
    if (!org() || !p || !root) return;
    const aside = root.querySelector("aside.bible"), step = root.querySelector('[data-step="3"]');
    if (aside && !aside.querySelector("[data-bible-chain]")) aside.querySelector('[data-action="settings"]')?.insertAdjacentHTML("beforebegin", window.VideoWorkbench.sanitize(section(p)));
    if (step && e) step.insertAdjacentHTML("beforeend", window.VideoWorkbench.sanitize(checkLines(p, e)));
    if (chain.org !== org() || !chain.items) load().then(() => { const a = root.querySelector("[data-bible-chain]"); if (a) a.outerHTML = window.VideoWorkbench.sanitize(section(p)); }, () => {});
  }

  const post = async (url, body) => {
    const r = await fetch(url, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    return { ok: r.ok, status: r.status, j };
  };
  const assetsOf = (p) => ({ character: p.assets?.character || [], scene: p.assets?.scene || [], prop: p.assets?.prop || [] });
  const seriesFor = (p) => p.storyBibleSeries || "series_" + String(p.id).replace(/[^A-Za-z0-9_-]/g, "").slice(0, 48);

  async function saveApproved(p, ui) {
    const seriesId = seriesFor(p), items = await load(true),
      base = newest(items, seriesId)?.document_json || null;
    const made = await window.VideoWorkbench.request("/bible/draft", { base, production: assetsOf(p), seriesId, title: p.title });
    if (made.missing?.length) return ui.notify(`有 ${made.missing.length} 張參考圖還沒登記到主系統，請稍後再存。`);
    const saved = await post("/api/video/story-bibles", { organizationId: org(), storyBible: made.document });
    if (!saved.ok) return ui.notify("存不進 Story Bible：" + ((saved.j.findings || []).map((f) => f.path + " " + f.message).join("；") || saved.j.error || saved.status));
    // The item ids now pair with these Bible ids (the next save and 套用 match by them).
    for (const kind of ["character", "scene", "prop"]) for (const item of p.assets?.[kind] || []) if (made.keys[item.id]) item.key = made.keys[item.id];
    p.storyBibleSeries = seriesId;
    ui.save();
    const approved = await post("/api/video/story-bibles/" + encodeURIComponent(saved.j.item.id) + "/approve", {});
    await load(true).catch(() => {});
    ui.render();
    ui.notify(approved.ok ? `已存成核准版本 r${saved.j.item.revision}，腳本頁可以選用。` : `已存成草稿 r${saved.j.item.revision}；${approved.status === 403 ? "要由 owner／admin 核准後腳本頁才看得到。" : "核准失敗：" + (approved.j.error || approved.status)}`);
  }

  async function applyApproved(p, series, ui) {
    const row = newest(await load(true), series, "approved");
    if (!row) return ui.notify("這個系列還沒有核准版本。");
    const got = await window.VideoWorkbench.request("/bible/apply", { document: row.document_json, production: assetsOf(p) });
    p.assets = { ...(p.assets || {}), character: got.production.character, scene: got.production.scene, prop: got.production.prop };
    p.storyBibleSeries = series;
    ui.save();
    ui.render();
    ui.notify(`已套用 ${series} r${row.revision}` + (got.skipped ? `；${got.skipped} 張參考圖讀不到，沒有帶入。` : "。"));
  }

  // next-admin answers at most this many pairs per call (lib/content/video/video-cost.ts); more go in further batches.
  // A video's first ask cuts two frames (a few seconds each): a few videos per request keeps each answer short.
  const BATCH = 12, URLS_PER_ASK = 60, VIDEOS_PER_ASK = 6;
  const chunks = (list, n) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, i * n + n));
  // The baseline: the series' approved revision. None yet -> offered once to save the project's characters as one;
  // only an approval that went through (owner/admin) becomes the baseline. null = stop.
  async function baseline(p, ui) {
    const approved = p.storyBibleSeries && newest(await load(true), p.storyBibleSeries, "approved");
    if (approved) return approved;
    if (!window.confirm("還沒有核准版本。先把目前的角色存成核准版本，再用它比對？")) return null;
    await saveApproved(p, ui);
    const now = p.storyBibleSeries && newest(await load(true), p.storyBibleSeries, "approved");
    if (!now) ui.notify("要由 owner／admin 核准後才能比對。");
    return now || null;
  }

  // Resolve references from the approved document; local edits must never become the approved comparison baseline.
  // Card W7: a shot with a video is compared by the video's middle and last frame (not its picture: the frame-route video
  // starts on that picture); a shot without a video by its picture. Every compared frame gets its own number (the
  // sceneIndex next-admin answers by), the pairs go in batches of BATCH, all batches are priced and confirmed once.
  async function runCheck(p, e, ui) {
    const approved = await baseline(p, ui);
    if (!approved) return;
    const { production } = await window.VideoWorkbench.request("/bible/apply", { document: approved.document_json, production: {} });
    const references = new Map((production.character || []).map((c) => [c.key, c.refs?.[0]]));
    const cast = new Map((p.assets?.character || []).map((c) => [c.id, c]));
    const skipped = [], wanted = [];
    e.shots.forEach((s, i) => {
      const bound = s.characterIds || [], ref = bound.map((id) => references.get(cast.get(id)?.key)).find(Boolean);
      if (!bound.length) return skipped.push({ shot: i, reason: "沒綁角色" });
      if (!ref) return skipped.push({ shot: i, reason: "角色在核准版沒有參考圖" });
      if (s.video) wanted.push({ shot: i, ref, video: s.video });
      else if (s.image) wanted.push({ shot: i, ref, kind: "image", local: s.image });
      else skipped.push({ shot: i, reason: "沒有畫面也沒有影片" });
    });
    const videos = [...new Set(wanted.filter((w) => w.video).map((w) => w.video))], cut = { frames: {}, failed: {} };
    for (const part of chunks(videos, VIDEOS_PER_ASK)) {
      const got = await window.VideoWorkbench.request("/bible/video-frames", { videos: part });
      Object.assign(cut.frames, got.frames || {});
      Object.assign(cut.failed, got.failed || {});
    }
    const rows = wanted.flatMap((w) => {
      if (!w.video) return [w];
      const frames = cut.frames[w.video];
      if (!frames?.length) return skipped.push({ shot: w.shot, reason: cut.failed[w.video] || "影片取不到畫格" }), [];
      return frames.map((f) => ({ shot: w.shot, ref: w.ref, kind: f.label, at: f.at, local: f.url }));
    });
    const locals = [...new Set(rows.flatMap((r) => [r.ref, r.local]))], urls = {};
    for (const part of chunks(locals, URLS_PER_ASK)) Object.assign(urls, (await window.VideoWorkbench.request("/bible/public-urls", { urls: part })).urls || {});
    const compared = rows.filter((r) => {
      if (urls[r.ref] && urls[r.local]) return true;
      skipped.push({ shot: r.shot, kind: r.kind, at: r.at, reason: !urls[r.ref] ? "參考圖沒登記成功" : r.kind === "image" ? "畫面沒登記成功" : "格沒登記成功" });
      return false;
    });
    compared.forEach((r, n) => (r.sceneIndex = n + 1));
    skipped.sort((a, b) => a.shot - b.shot);
    if (!compared.length) return ui.notify("沒有可比對的鏡頭：要有畫面或影片，並綁定有參考圖的角色。" + (skipped.length ? `（${skipped.map((k) => shotNo(k.shot) + "：" + k.reason).join("；")}）` : ""));
    const batches = chunks(compared, BATCH).map((part) => part.map((r) => ({ sceneIndex: r.sceneIndex, referenceImageUrl: urls[r.ref], generatedImageUrl: urls[r.local] })));
    let usd = 0;
    for (const pairs of batches) {
      const quote = await post("/api/video/story-bibles/visual-consistency-check", { pairs, quote: true });
      if (!quote.ok) return ui.notify("比對報價失敗：" + (quote.j.error || quote.status));
      // next-admin drops pairs past its own limit silently: a smaller count than sent means that limit moved -- stop, never compare part of a batch.
      if (quote.j.pairs !== pairs.length) return ui.notify(`主系統這次只收 ${quote.j.pairs} 組（送出 ${pairs.length} 組），沒有比對；請回報管理員。`);
      usd += Number(quote.j.usd) || 0;
    }
    const shots = new Set(compared.map((r) => r.shot)).size, price = window.VideoWorkbenchMoney?.(usd) || "";
    // F5: the in-page 花錢前確認 (shared/assets-ui.js), not the browser's confirm
    if (!(await window.VideoWorkbench.confirmSpend({ title: "一致性比對", ok: "確定比對",
      lines: [`比對 ${compared.length} 組（${shots} 個鏡頭，分 ${batches.length} 批）與核准版的角色參考圖。`],
      total: price ? "約 " + price : "會產生費用" }))) return;
    ui.render();
    const byIndex = new Map(compared.map((r) => [r.sceneIndex, r])), errors = [];
    for (const [k, pairs] of batches.entries()) {
      const run = await post("/api/video/story-bibles/visual-consistency-check", { pairs });
      if (!run.ok) {
        const message = "比對失敗：" + (run.j.error || run.status);
        errors.push(`第 ${k + 1} 批${message}`);
        for (const pair of pairs) byIndex.get(pair.sceneIndex).result = { error: message };
        continue;
      }
      for (const r of run.j.results || []) if (pairs.some((x) => x.sceneIndex === r.sceneIndex)) byIndex.get(r.sceneIndex).result = r;
    }
    checks.set(e.id, { rows: compared, skipped, errors });
    ui.render();
  }

  async function check(p, e, ui) {
    if (checks.get(e.id)?.busy) return;
    const prior = checks.get(e.id);
    checks.set(e.id, { busy: true });
    try { await runCheck(p, e, ui); }
    finally { if (checks.get(e.id)?.busy) { prior ? checks.set(e.id, prior) : checks.delete(e.id); ui.render(); } }
  }

  // ui = { save, render, notify } of the projects page.
  function act(action, p, e, value, ui) {
    const run = action === "bibleSave" ? saveApproved(p, ui) : action === "bibleApply" ? applyApproved(p, value, ui) : check(p, e, ui);
    return run.catch((error) => ui.notify(error.message || String(error)));
  }
  return { section, mount, act };
})();

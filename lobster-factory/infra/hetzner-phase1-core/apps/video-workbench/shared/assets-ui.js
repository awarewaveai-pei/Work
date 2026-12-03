(function () {
  // shared/paid-price.js (prices on paid buttons) loads from here, the one shared file every page loads
  // (pages/storyboards.html is a protected file and cannot list it).
  const pricesReady = new Promise((resolve) => {
    if (window.VideoWorkbenchPrices) return resolve();
    const s = Object.assign(document.createElement("script"), { src: new URL("paid-price.js", document.currentScript.src).href });
    s.onload = s.onerror = resolve;
    document.head.append(s);
  });
  // styles/asset-card.css (VideoWorkbench.assetCard below) loads from here for the same reason.
  document.head.append(Object.assign(document.createElement("link"), { rel: "stylesheet", href: new URL("../styles/asset-card.css", document.currentScript.src).href }));
  document.head.append(Object.assign(document.createElement("link"), { rel: "stylesheet", href: new URL("../styles/spend-confirm.css", document.currentScript.src).href }));
  // 花錢前確認 (DISPATCH 批 8 F5: the browser's own confirm() named no total and broke the page's look): an in-page dialog
  // with the lines given (count, what it does), the NT$ total, 「ok」 and 取消. Resolves true only on ok; Esc / 取消 / closing
  // = false. Text is set as text, never parsed as HTML.
  VideoWorkbench.confirmSpend = ({ title, lines = [], total = "", ok = "確定生成" }) =>
    new Promise((resolve) => {
      const d = document.createElement("dialog"), body = document.createElement("div"), foot = document.createElement("form");
      d.className = "spend-confirm";
      d.setAttribute("aria-label", title);
      body.className = "spend-confirm-body";
      body.append(Object.assign(document.createElement("h2"), { textContent: title }),
        ...lines.map((t) => Object.assign(document.createElement("p"), { textContent: t })),
        ...(total ? [Object.assign(document.createElement("p"), { className: "spend-confirm-total", textContent: "總價：" + total })] : []));
      foot.method = "dialog";
      foot.className = "spend-confirm-foot";
      foot.append(Object.assign(document.createElement("button"), { value: "cancel", textContent: "取消" }),
        Object.assign(document.createElement("button"), { value: "ok", textContent: ok }));
      d.append(body, foot);
      d.addEventListener("close", () => { resolve(d.returnValue === "ok"); d.remove(); }, { once: true });
      document.body.append(d);
      d.showModal();
      foot.querySelector('[value="cancel"]').focus(); // a stray Enter never spends
    });
  VideoWorkbench.speak = (text) => {
    if (!("speechSynthesis" in window))
      throw Error("此瀏覽器不支援系統語音試聽");
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "zh-TW";
    speechSynthesis.speak(u);
  };
  VideoWorkbench.notify = (message) => {
    const box = document.createElement("div");
    box.className = "service-error";
    box.setAttribute("role", "status");
    box.textContent = message;
    document.body.append(box);
    setTimeout(() => box.remove(), 3000);
  };
  // Copy that works where the Clipboard API is refused (a frame without clipboard-write, plain http): the API, else
  // execCommand on a selected textarea, else the text shown selected for the person to copy -- never a raw error.
  // The prompt a result was made from, shown in full under it with one 複製 (operator 2026-11-30: 以後回來看就能直接複製).
  // The text stays in the job (input.prompt); nothing is stored twice.
  VideoWorkbench.promptBlock = (text) => {
    const box = document.createElement("div"), label = document.createElement("strong"), body = document.createElement("p"), copy = document.createElement("button");
    box.className = "job-prompt"; label.textContent = "提示詞"; body.textContent = text; copy.type = "button"; copy.textContent = "複製";
    copy.onclick = () => VideoWorkbench.copyText(text, "已複製提示詞");
    box.append(label, copy, body);
    return box;
  };
  // The job a library asset came from: a finished job's asset is "job-<id>" (runtime.js jobAsset). The job is read through
  // this organization's own /generations route, so another organization's job is never reached.
  VideoWorkbench.assetJobId = (a) => (/^job-([0-9a-f-]{8,})$/i.exec(String(a?.id || ""))?.[1]) || (typeof a?.origin?.jobId === "string" ? a.origin.jobId : null);
  VideoWorkbench.copyText = async (text, done = "已複製") => {
    try {
      await navigator.clipboard.writeText(text);
      return VideoWorkbench.notify(done);
    } catch {}
    const hidden = Object.assign(document.createElement("textarea"), { value: text, readOnly: true });
    hidden.style.cssText = "position:fixed;top:0;left:0;opacity:0";
    document.body.append(hidden);
    hidden.select();
    let copied = false;
    try { copied = document.execCommand("copy"); } catch {}
    hidden.remove();
    if (copied) return VideoWorkbench.notify(done);
    const dialog = document.createElement("dialog"), note = document.createElement("p"), box = document.createElement("textarea"), close = document.createElement("button");
    dialog.className = "vw-copy-dialog";
    dialog.dataset.copyFallback = "";
    note.textContent = "這個瀏覽器不讓網頁直接複製；文字已選取，請按 Ctrl+C（Mac：⌘+C）複製。";
    Object.assign(box, { value: text, readOnly: true, rows: 4 });
    box.setAttribute("aria-label", "要複製的文字");
    close.type = "button";
    close.textContent = "關閉";
    close.onclick = () => dialog.close();
    dialog.addEventListener("close", () => dialog.remove());
    dialog.append(note, box, close);
    document.body.append(dialog);
    dialog.showModal();
    box.select();
  };
  const escape = (s) =>
    String(s ?? "").replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
  const kind = (a) =>
    a.kind === "character" ? "image" : a.kind || a.type?.split("/")[0];
  VideoWorkbench.mediaKind = kind;
  // Media made by backend/media-store.cjs keep thumb.jpg and waveform.json beside the original; assets saved before
  // those fields existed still find them from the /media/<sha256>/ url. An AI video (/generated/<uuid>.mp4|webm|mov) has
  // its thumbnail at /generated/<uuid>.thumb.jpg, made by the server the first time it is asked for (R26).
  VideoWorkbench.mediaFile = (a, name) => {
    const field = name === "thumb.jpg" ? a?.thumbUrl : a?.waveformUrl;
    if (field) return field;
    const m = /^(\/media\/[a-f0-9]{64}\/)[^/]+$/.exec(a?.url || "");
    if (m) return m[1] + name;
    const g = name === "thumb.jpg" && /^\/generated\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.(mp4|webm|mov)$/.exec(a?.url || "");
    return g ? "/generated/" + g[1] + ".thumb.jpg" : null;
  };
  const clock = (seconds) => {
    const s = Math.round(Math.max(0, seconds)), pad = (n) => String(n).padStart(2, "0");
    return `${pad(Math.floor(s / 60))}:${pad(s % 60)}`;
  };
  // The one 素材卡 (選擇素材 below, 素材庫 in workspaces.js, the editor's 素材 pane). A video shows the server's 360px
  // thumbnail (mediaFile) and loads no video bytes until the pointer rests on it; one with no server thumbnail (not stored
  // by us) shows ▣. main = the card button's attributes (already escaped); attrs = the article's; badges sit on the
  // picture, aside next to it, actions in the row under the name.
  VideoWorkbench.assetCard = (a, { main = "", attrs = "", selected = false, badges = "", aside = "", actions = "" } = {}) => {
    const k = kind(a),
      seconds = Number.isFinite(a.duration) ? a.duration : a.probe?.duration,
      length = k === "image" ? "靜圖" : Number.isFinite(seconds) ? clock(seconds) : "",
      play = k === "video" ? VideoWorkbench.safeUrl(a.previewUrl || a.url) : "",
      thumb = VideoWorkbench.safeUrl((k === "image" ? a.previewUrl || a.url : k === "video" ? VideoWorkbench.mediaFile(a, "thumb.jpg") : "") || ""),
      picture = thumb
        ? `<img class="asset-card-${k}" src="${escape(thumb)}" alt="" loading="lazy" decoding="async">`
        : `<span aria-hidden="true">${k === "audio" ? "♪" : "▣"}</span>`;
    return `<article class="asset-card"${attrs ? " " + attrs : ""}><button type="button" class="asset-card-main${selected ? " selected" : ""}" ${main}><span class="asset-card-thumb"${play ? ` data-asset-play="${escape(play)}"` : ""}>${picture}${badges}${length ? `<i class="asset-card-length">${length}</i>` : ""}</span><b class="asset-card-name">${escape(a.name || "素材")}</b></button>${aside}${actions ? `<div class="asset-card-actions">${actions}</div>` : ""}</article>`;
  };
  // A thumbnail still queued on the server answers 404 (backend/api.cjs THUMB_WAIT_MS): the card asks again, 20 s apart,
  // three times.
  document.addEventListener("error", (e) => {
    const img = e.target;
    if (!(img instanceof HTMLImageElement) || !img.parentElement?.matches(".asset-card-thumb")) return;
    const n = Number(img.dataset.retry || 0);
    if (n >= 3) return;
    img.dataset.retry = String(n + 1);
    setTimeout(() => {
      if (img.isConnected) img.src = img.src.replace(/[?#].*$/, "") + "?retry=" + (n + 1);
    }, 20000);
  }, true);
  // A video card plays its preview file, muted, while the pointer rests on it; leaving stops the download.
  document.addEventListener("pointerover", (e) => {
    const box = e.target.closest?.("[data-asset-play]");
    if (!box || box.querySelector(".asset-card-play")) return;
    const video = Object.assign(document.createElement("video"), { className: "asset-card-play", src: box.dataset.assetPlay, muted: true, loop: true, playsInline: true });
    box.append(video);
    video.play().catch(() => {});
    box.addEventListener("pointerleave", () => {
      video.removeAttribute("src");
      video.load();
      video.remove();
    }, { once: true });
  });
  // The full-size player shown by 預覽 (選擇素材) and by a 素材庫 card: plays with sound and controls.
  VideoWorkbench.assetPreviewHtml = (a) => {
    const url = escape(VideoWorkbench.safeUrl(a.url)), src = escape(VideoWorkbench.safeUrl(a.previewUrl || a.url)), k = kind(a);
    return `<h3>${escape(a.name)}</h3>${k === "image" ? `<img src="${url}" alt="${escape(a.name)}">` : k === "video" ? `<video src="${src}" controls></video>` : `<audio src="${src}" controls></audio>`}`;
  };
  // Background removal (backend/bg-remove.cjs): the price comes from /capabilities (generation-policy.cjs toolCosts)
  // and is on the button before the click. The result is saved as a new library asset by showJob (jobs-view.js).
  let caps;
  VideoWorkbench.removeBgLabel = async () => {
    // The whole capabilities (toolCosts + twdRate): the price and the rate it is shown at come from one answer.
    caps ||= VideoWorkbench.capabilities?.toolCosts ? VideoWorkbench.capabilities : await VideoWorkbench.loadCapabilities().catch(() => null);
    await pricesReady;
    const price = caps && window.VideoWorkbenchPrices?.text("video.bg-remove", caps);
    return price ? "去背 · " + price : null;
  };
  VideoWorkbench.removeBackground = async (asset) => {
    const job = await VideoWorkbench.generations.create({ type: "image", operation: "remove-bg", prompt: "去背", references: { src: { id: asset.id, url: asset.url } } });
    VideoWorkbench.showJob(job);
    return job;
  };
  // "I have the right to use this": the uploader's own declaration, sent as rightsConfirmed on /uploads. One state per
  // page, every checkbox on the page shows it, default off. A file the program derives itself ({ derived: true }) never uses it.
  VideoWorkbench.rightsConfirmed = false;
  VideoWorkbench.rightsCheckbox = () =>
    `<label class="rights-confirm"><input type="checkbox" data-rights-confirmed${VideoWorkbench.rightsConfirmed ? " checked" : ""}>我有權使用這些素材（自己拍攝、自己擁有或已取得授權）</label>`;
  document.addEventListener("change", (e) => {
    if (!e.target.matches?.("[data-rights-confirmed]")) return;
    VideoWorkbench.rightsConfirmed = e.target.checked;
    for (const box of document.querySelectorAll("[data-rights-confirmed]")) box.checked = e.target.checked;
  });
  // Card P6.20: a file sent in raw chunks (backend/chunked-upload.cjs), so no request nears the 100 MB cap in front of
  // video.aware-wave.com. open = { type } | { render: <engine meta> }; finish = the complete body. A failed chunk is tried
  // three times; sending the same key again resumes its session and skips a chunk only when the server holds the same
  // bytes (sha256), so a different file with the same name, size and date is never mixed in.
  const openUploads = new Map();
  const uploadChunked = async (blob, open, finish = {}, key = null) => {
    let session = key && openUploads.has(key)
      ? await VideoWorkbench.request("/uploads/sessions/" + openUploads.get(key), undefined, "GET").catch(() => null)
      : null;
    session ||= await VideoWorkbench.request("/uploads/sessions", { size: blob.size, ...open });
    if (key) openUploads.set(key, session.id);
    const api = String(window.VW_CONFIG?.apiBaseUrl || "/api/vw").replace(/\/$/, ""),
      have = new Map(session.received.map((index, i) => [index, session.hashes[i]]));
    for (let i = 0; i < session.chunks; i++) {
      const bytes = await blob.slice(i * session.chunkBytes, (i + 1) * session.chunkBytes).arrayBuffer(),
        hash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map((b) => b.toString(16).padStart(2, "0")).join("");
      if (have.get(i) === hash) continue;
      for (let attempt = 1; ; attempt++) {
        try {
          const response = await VideoWorkbenchAdapters.fetchApi(`${api}/uploads/sessions/${session.id}/chunks/${i}`, {
            method: "POST",
            credentials: "same-origin",
            headers: { "Content-Type": "application/octet-stream", "X-VW-Chunk-Sha256": hash },
            body: bytes,
          });
          if (response.ok) break;
          if (response.status === 401) VideoWorkbenchAdapters.signedOut();
          const value = await response.json().catch(() => ({}));
          throw Object.assign(Error(value.error?.message || "分段上傳失敗（" + response.status + "）"), { status: response.status });
        } catch (error) {
          if (attempt >= 3 || error.status === 404) throw error; // 404 = the session is gone; retrying cannot help
          await new Promise((resolve) => setTimeout(resolve, 1000 * attempt));
        }
      }
    }
    const done = await VideoWorkbench.request(`/uploads/sessions/${session.id}/complete`, finish);
    if (key) openUploads.delete(key);
    return done;
  };
  VideoWorkbench.uploadChunked = (...args) => VideoWorkbenchAdapters.context.run(() => uploadChunked(...args));
  // Video, audio and engine renders above one chunk (= the server's 16 MiB) go up in chunks; base64 JSON would pass
  // 100 MB near 75 MB. Smaller files keep their one request.
  const CHUNKED_ABOVE = (VideoWorkbench.chunkedAbove = 16 * 1024 * 1024);
  const uploadAsset = async (file, { derived = false } = {}) => {
    const videoTypes = { mov: 'video/quicktime', mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm' };
    const extension = String(file.name || '').split('.').at(-1).toLowerCase();
    const type = /^(image|video|audio)\//.test(file.type) ? file.type : Object.hasOwn(videoTypes, extension) ? videoTypes[extension] : file.type;
    if (!/^(image|video|audio)\//.test(type))
      throw Error("請選擇圖片、影片或音訊");
    const rightsConfirmed = !derived && VideoWorkbench.rightsConfirmed === true;
    if (!type.startsWith("image/") && file.size > CHUNKED_ABOVE)
      return VideoWorkbench.assets.save({
        ...(await VideoWorkbench.uploadChunked(file, { type }, { name: file.name, rightsConfirmed }, [file.name, file.size, file.lastModified].join("|"))),
        createdAt: new Date().toISOString(),
      });
    const data = await new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = () => reject(r.error);
      r.readAsDataURL(file);
    });
    const normalizedData = `data:${type};base64,${String(data).slice(String(data).indexOf(',') + 1)}`;
    const asset = await VideoWorkbench.request("/uploads", { name: file.name, data: normalizedData, rightsConfirmed });
    return VideoWorkbench.assets.save({
      ...asset,
      createdAt: new Date().toISOString(),
    });
  };
  VideoWorkbench.uploadAsset = (...args) => VideoWorkbenchAdapters.context.run(() => uploadAsset(...args));
  VideoWorkbench.download = (name, data, type = "application/json") => {
    const blob =
        data instanceof Blob
          ? data
          : new Blob(
              [typeof data === "string" ? data : JSON.stringify(data, null, 2)],
              { type },
            ),
      url = URL.createObjectURL(blob),
      a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 15000);
  };
  VideoWorkbench.pickAssets = ({
    kind: filter = "image",
    multiple = false,
    limit = 1,
    sources = false,
    immediate = false,
    parityControls = false,
  } = {}) =>
    new Promise((resolve) => {
      const panel = document.createElement("section");
      panel.className = "asset-workspace";
      panel.setAttribute("role", "dialog");
      panel.setAttribute("aria-label", "選擇素材");
      let items = [],
        selected = new Set(),
        query = "", source = "assets", durationFilter = "all";
      panel.innerHTML = VideoWorkbench.sanitize(
        '<header><h2>選擇素材</h2><button data-picker-close>返回</button></header><div class="asset-controls"><input data-picker-search placeholder="搜尋素材名稱" aria-label="搜尋素材"><label class="asset-upload-btn">上傳素材<input data-picker-upload type="file" multiple></label>' + VideoWorkbench.rightsCheckbox() + '</div><div data-picker-items class="asset-grid"></div><footer><span data-picker-count>已選 0 個</span><button data-picker-confirm>加入選取素材</button></footer>',
      );
      document.body.append(panel);
      if (parityControls) {
        const clear = document.createElement("button");
        clear.dataset.pickerClear = "";
        clear.textContent = "清除選取";
        panel.querySelector("footer").prepend(clear);
      }
      if (immediate) panel.querySelector("footer").hidden = true;
      if (sources && filter === "image") {
        const tabs = document.createElement("div");
        tabs.className = "chips";
        tabs.setAttribute("role", "tablist");
        tabs.setAttribute("aria-label", "素材來源");
        tabs.innerHTML = VideoWorkbench.sanitize([["assets", "我的素材"], ["characters", "我的角色"], ["platform", "平台角色庫"], ["licensed", "授權角色"]].map(([key, label]) => `<button role="tab" aria-selected="${key === source}" data-picker-source="${key}">${label}</button>`).join(""));
        panel.querySelector("header").after(tabs);
      }
      if (filter === "video") {
        const filters = document.createElement("div");
        filters.className = "chips";
        filters.setAttribute("aria-label", "依長度篩選");
        filters.innerHTML = VideoWorkbench.sanitize([["all", "全部長度"], ["10", "10 秒內"], ["15", "15 秒內"], ["30", "30 秒內"], ["long", "30 秒以上"]].map(([key, label]) => `<button data-picker-duration="${key}" aria-pressed="${key === durationFilter}">${label}</button>`).join(""));
        panel.querySelector(".asset-controls").after(filters);
      }
      panel.querySelector("[data-picker-upload]").accept =
        filter === "all" ? ".mov,.mp4,.m4v,.webm,image/*,video/*,audio/*" : filter === 'video' ? '.mov,.mp4,.m4v,.webm,video/*' : filter + "/*";
      const render = () => {
        const shown = items.filter(
          (a) =>
            (filter === "all" || kind(a) === filter) &&
            (!sources || filter !== "image" || (a.pickerSource || "assets") === source) &&
            (durationFilter === "all" || Number.isFinite(a.duration) && (durationFilter === "long" ? a.duration > 30 : a.duration <= Number(durationFilter))) &&
            String(a.name || "").toLowerCase().includes(query),
        );
        panel.querySelector("[data-picker-items]").innerHTML =
          VideoWorkbench.sanitize(
            shown.length
              ? shown
                  .map(
                    (a) =>
                      VideoWorkbench.assetCard(a, {
                        main: `data-picker-id="${escape(a.id)}" aria-pressed="${selected.has(a.id)}"`,
                        selected: selected.has(a.id),
                        actions: `<button type="button" data-picker-preview="${escape(a.id)}">預覽</button>`,
                      }),
                  )
                  .join("")
              : `<p>${["platform", "licensed"].includes(source) ? "尚未接入此角色來源。外部平台的角色與授權不會轉入本機工作台。" : "目前沒有符合條件的素材，可直接上傳；影片長度未知時只會列在全部長度。"}</p>`,
          );
        panel.querySelector("[data-picker-count]").textContent =
          "已選 " + selected.size + " / " + limit;
        panel.querySelector("[data-picker-confirm]").disabled =
          selected.size === 0;
        const clear = panel.querySelector("[data-picker-clear]");
        if (clear) clear.disabled = selected.size === 0;
        panel.querySelector(".asset-controls").hidden = sources && filter === "image" && source !== "assets";
        panel.querySelectorAll("[data-picker-source]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.pickerSource === source)));
        panel.querySelectorAll("[data-picker-duration]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.pickerDuration === durationFilter)));
      };
      const refresh = async () => {
        items = await VideoWorkbench.assets.list();
        if (sources && filter === "image") {
          const characters = await VideoWorkbench.characters.list();
          items.push(...characters.filter((c) => !c.id.startsWith("catalog-") && VideoWorkbench.safeUrl(c.image || "")).map((c) => ({ id: "character:" + c.id, name: c.name, url: c.image, kind: "image", type: "image/", pickerSource: "characters" })));
        }
        render();
      };
      const done = (value) => {
        document.removeEventListener("keydown", onEscape);
        panel.remove();
        resolve(value);
      };
      const onEscape = (event) => {
        if (event.key !== "Escape" || !panel.isConnected) return;
        const preview = panel.querySelector("[data-picker-preview-panel]");
        if (preview) preview.remove(); else done([]);
      };
      document.addEventListener("keydown", onEscape);
      panel.onclick = async (e) => {
        const b = e.target.closest("button");
        if (!b) return;
        if (b.hasAttribute("data-picker-close")) done([]);
        else if (b.hasAttribute("data-picker-clear")) { selected.clear(); render(); }
        else if (b.dataset.pickerSource) { source = b.dataset.pickerSource; query = ""; panel.querySelector("[data-picker-search]").value = ""; render(); }
        else if (b.dataset.pickerDuration) { durationFilter = b.dataset.pickerDuration; render(); }
        else if (b.hasAttribute("data-picker-preview-close")) panel.querySelector("[data-picker-preview-panel]")?.remove();
        else if (b.dataset.pickerRemoveBg) {
          const asset = items.find((a) => a.id === b.dataset.pickerRemoveBg);
          b.disabled = true;
          if (asset) VideoWorkbench.removeBackground(asset).then(() => refresh(), VideoWorkbench.reportError).finally(() => { b.disabled = false; });
        }
        else if (b.dataset.pickerPreview) {
          const asset = items.find((a) => a.id === b.dataset.pickerPreview);
          if (!asset) return;
          panel.querySelector("[data-picker-preview-panel]")?.remove();
          const preview = document.createElement("section");
          preview.dataset.pickerPreviewPanel = "";
          preview.className = "picker-preview";
          const removeBg = kind(asset) === "image" ? await VideoWorkbench.removeBgLabel() : null;
          if (!panel.isConnected) return;
          const url = escape(VideoWorkbench.safeUrl(asset.url));
          preview.innerHTML = VideoWorkbench.sanitize(`<button data-picker-preview-close>返回素材選擇</button>${parityControls && url ? `<a href="${url}" download="${escape(asset.name)}" target="_blank" rel="noopener noreferrer">下載／開新分頁</a>` : ""}${removeBg ? `<button data-picker-remove-bg="${escape(asset.id)}">${escape(removeBg)}</button>` : ""}${VideoWorkbench.assetPreviewHtml(asset)}`);
          panel.append(preview);
        }
        else if (b.hasAttribute("data-picker-confirm"))
          done(items.filter((a) => selected.has(a.id)));
        else if (b.dataset.pickerId) {
          const id = b.dataset.pickerId;
          if (immediate) { done(items.filter((a) => a.id === id)); return; }
          if (selected.has(id)) selected.delete(id);
          else {
            if (!multiple) selected.clear();
            if (selected.size < limit) selected.add(id);
          }
          render();
        }
      };
      panel.querySelector("[data-picker-search]").oninput = (e) => {
        query = e.target.value.toLowerCase();
        render();
      };
      panel.querySelector("[data-picker-upload]").onchange = async (e) => {
        const input = e.target;
        input.disabled = true;
        try {
          for (const file of input.files) {
            const a = await VideoWorkbench.uploadAsset(file);
            if (immediate && (filter === "all" || kind(a) === filter)) { done([a]); return; }
            if (
              (filter === "all" || kind(a) === filter) &&
              selected.size < limit
            ) {
              if (!multiple) selected.clear();
              selected.add(a.id);
            }
          }
          await refresh();
        } catch (e) {
          VideoWorkbench.reportError(e);
        } finally {
          input.disabled = false;
          input.value = "";
        }
      };
      refresh().catch(VideoWorkbench.reportError);
    });
})();

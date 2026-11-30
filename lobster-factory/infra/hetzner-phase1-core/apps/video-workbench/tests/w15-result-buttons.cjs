// Card W15: a finished job's panel (shared/jobs-view.js showJob) shows a button only when it can do what it says for
// that result -- decided by the result's own data -- and every shown button does it. Real jobs from the host
// (fixtures/w15-result-jobs.json: 破框 607bf4fa, 專案鏡頭 3005a6ed, a generator video, a 快速輸出), no paid call:
// subtitles, delivery and the main system are answered by routes here. Browser test (not in tests/gate.cjs).
const assert = require("node:assert/strict");
const { isolatedServer } = require("./isolated-server.cjs");
const jobs = require("./fixtures/w15-result-jobs.json");
const { restoreRoute, finishedCut } = require("../shared/jobs-view.js");
const ORG = "39ad4149-5044-4077-8d9a-b6b916de0e21";
const SRT = "1\n00:00:00,000 --> 00:00:01,500\n第一句\n";

(async () => {
  // The rule itself: where each kind goes back to, and which results are a finished cut (片頭 buttons).
  assert.equal(restoreRoute(jobs.breakout), "breakout");
  assert.equal(restoreRoute(jobs.shot), "generator");
  assert.equal(restoreRoute(jobs.generator), "generator");
  assert.equal(restoreRoute(jobs.quickRender), null, "快速輸出沒有表單可還原");
  assert.equal(restoreRoute({ input: { operation: "engine-render" } }), null);
  assert.equal(restoreRoute({ input: { operation: "subtitle-burn" } }), "subtitle");
  assert.equal(restoreRoute({ type: "image", input: { operation: "project-shot" } }), "generator");
  assert.equal(finishedCut(jobs.breakout), true);
  assert.equal(finishedCut(jobs.shot), false, "鏡頭不是成片");
  assert.equal(finishedCut(jobs.quickRender), true);

  const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
  const { base } = await isolatedServer("vw-w15-");
  const browser = await chromium.launch({ channel: "msedge", headless: true });
  try {
    const p = await browser.newPage(), errors = [];
    p.setDefaultTimeout(15000);
    p.on("pageerror", (e) => errors.push(e.message));
    await p.route("**/*", (r) => (r.request().url().startsWith(base + "/") ? r.continue() : r.abort()));
    // Only the generator video has subtitle files in the main system.
    const withSubs = jobs.generator.result.assetId;
    await p.route("**/api/video/subtitles?*", (r) => {
      const q = new URL(r.request().url()).searchParams;
      return q.get("assetId") === withSubs ? r.fulfill({ status: 200, contentType: "text/plain", body: SRT }) : r.fulfill({ status: 404, contentType: "application/json", body: '{"ok":false,"error":"no_subtitles"}' });
    });
    await p.route("**/api/video/assets?*", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, items: [{ id: withSubs, created_at: "2026-11-29T00:00:00Z", metadata: { title: "生成器成片", captionSrt: SRT } }] }) }));
    await p.goto(base);
    await p.waitForFunction(() => window.VideoWorkbench?.generator?.controlsReady && VideoWorkbench.capabilities);
    await p.evaluate((org) => {
      VideoWorkbench.capabilities.mainSystem = { ...(VideoWorkbench.capabilities.mainSystem || {}), organizationId: org };
      window.__w15 = { navigated: [], downloads: [] };
      VideoWorkbench.navigate = async (target, params) => void window.__w15.navigated.push([target, params]);
      VideoWorkbench.download = (name, body) => void window.__w15.downloads.push([name, body]);
    }, ORG);

    const open = async (job) => {
      await p.evaluate(() => document.querySelectorAll(".job-view").forEach((el) => el.remove()));
      const probes = job.result?.assetId ? Promise.all(["srt", "vtt"].map((f) => p.waitForResponse((r) => r.url().includes("/api/video/subtitles?") && r.url().includes("format=" + f)))) : null;
      await p.evaluate((j) => VideoWorkbench.showJob(structuredClone(j)), job);
      await p.waitForSelector(".job-view .job-result-actions");
      // settled: the 片頭 note read (or no 片頭 group), the subtitle probes and the delivery check answered
      await p.waitForFunction(() => !document.querySelector('.job-view [data-bookend-state="loading"]'));
      await probes;
      await p.waitForTimeout(500);
      // the next-step button (renderJobNext, an episode's cut only) is checked on its own
      return p.evaluate(() => [...document.querySelectorAll(".job-view .job-result-actions button")].filter((b) => b.offsetParent !== null && !b.closest("[data-vw-next-surface]")).map((b) => b.textContent));
    };
    const click = (name) => p.locator(".job-view .job-result-actions button", { hasText: name }).first().click();

    // 1. 破框: no episode (no 片頭 group), no subtitles.
    {
      const shown = await open(jobs.breakout);
      assert.deepEqual(shown, ["重新生成（先還原設定）", "複製連結", "送審與投遞"], "破框按鈕：" + shown);
      assert.equal(await p.locator(".job-view .job-result-notes", { hasText: "片頭" }).count(), 0, "沒有集數的成片出現片頭說明");
      // The panel is in view and focused (歷史紀錄 is a long page).
      const where = await p.evaluate(() => { const el = document.querySelector(".job-view"), r = el.getBoundingClientRect(); return { top: r.top, inView: r.top >= 0 && r.top < innerHeight, focused: document.activeElement === el }; });
      assert(where.inView && where.focused, "結果視窗不在畫面上：" + JSON.stringify(where));
      // 複製: the Clipboard API refused (as in the shell's frame) -> execCommand; that refused too -> the text shown selected.
      await p.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(new DOMException("denied", "NotAllowedError")); });
      // W16: the prompt is shown in full under the result, with its own 複製 (no 複製提示詞 in the row).
      const promptText = await p.locator(".job-view .job-prompt p").innerText();
      assert.equal(promptText, jobs.breakout.input.prompt, "成品下方的提示詞不是這支的");
      await p.locator(".job-view .job-prompt button", { hasText: "複製" }).click();
      await p.waitForFunction(() => [...document.querySelectorAll(".service-error")].some((b) => b.textContent === "已複製提示詞"));
      await p.evaluate(() => { document.execCommand = () => false; });
      await click("複製連結");
      const fallback = p.locator("dialog[data-copy-fallback]");
      await fallback.waitFor();
      assert.match(await fallback.locator("textarea").inputValue(), /\/generated\/0cb7d62d-7560-4dcf-801e-e02f555ad62e\.mp4$/);
      await fallback.getByRole("button", { name: "關閉" }).click();
      await fallback.waitFor({ state: "detached" });
      // 送審與投遞 opens the 審片與發布 page for this asset (no project row: the video has no project).
      await click("送審與投遞");
      await p.waitForFunction(() => window.__w15.navigated.length === 1);
      assert.deepEqual(await p.evaluate(() => window.__w15.navigated[0]), ["review-release", new URLSearchParams({ organizationId: ORG, asset: jobs.breakout.result.assetId, section: "qa" }).toString()]);
      // 重新生成（先還原設定）: back to the 破框 tool with this job's form and photo, not the generator.
      await click("重新生成（先還原設定）");
      await p.waitForFunction(() => !document.querySelector(".job-view"));
      const frame = p.frame({ name: "toolsFrame" }) || p.frames().find((f) => /tools\.html/.test(f.url()));
      await frame.waitForFunction(() => typeof tool !== "undefined" && tool === "breakout" && document.querySelector("[data-breakout-preview]"));
      const restored = await frame.evaluate(() => ({ subject: values.breakoutSubject, ratio: values.breakoutRatio, layout: values.breakoutLayout, account: values.breakoutAccount, caption: values.breakoutCaption, likes: values.breakoutLikes, model: values.breakoutModel, image: files.image?.url }));
      const s = jobs.breakout.input.settings;
      assert.deepEqual(restored, { subject: jobs.breakout.input.prompt, ratio: s.outputRatio, layout: "從圖片衝出", account: s.post.account, caption: s.post.caption, likes: s.post.likes, model: s.model, image: s.sourceImage });
    }

    // 2. 專案鏡頭: a shot, not a cut -> no 片頭; no subtitles; restores in the generator.
    {
      const shown = await open(jobs.shot);
      assert.deepEqual(shown, ["重新生成（先還原設定）", "複製連結", "送審與投遞"], "鏡頭按鈕：" + shown);
      assert.equal(await p.locator(".job-view .job-result-notes", { hasText: "片頭" }).count(), 0);
      await click("重新生成（先還原設定）");
      await p.waitForFunction(() => !document.querySelector(".job-view"));
      assert.deepEqual(await p.evaluate(() => ({ mode: state.mode, prompt: state.data.reference, refs: state.refs.reference.images.length })), { mode: "reference", prompt: jobs.shot.input.prompt, refs: 2 });
    }

    // 3. Generator video with subtitle files: SRT / VTT download, 改字幕 opens the 字幕 tool on this video.
    {
      const shown = await open(jobs.generator);
      assert.deepEqual(shown, ["重新生成（先還原設定）", "複製連結", "送審與投遞", "下載 SRT", "下載 VTT", "改字幕"], "生成器按鈕：" + shown);
      await click("下載 SRT");
      await click("下載 VTT");
      await p.waitForFunction(() => window.__w15.downloads.length === 2);
      assert.deepEqual(await p.evaluate(() => window.__w15.downloads.map(([name, body]) => [name, body])), [["subtitles.srt", SRT], ["subtitles.vtt", SRT]]);
      // the 字幕 tool's own page reads the main system as on the host (this server runs without one)
      const frame = p.frames().find((f) => /tools\.html/.test(f.url()));
      await frame.evaluate((org) => { VideoWorkbench.capabilities.mainSystem = { ...(VideoWorkbench.capabilities.mainSystem || {}), organizationId: org }; }, ORG);
      await click("改字幕");
      await frame.waitForFunction((id) => tool === "subtitle" && values.subtitleMain?.assetId === id && values.subtitleCues?.length === 1, withSubs);
    }

    // 4. 快速輸出 whose episode is not here: no form to restore, no 片頭 (its episode is not found), no subtitles.
    {
      await p.evaluate(() => VideoWorkbench.router.activate("generator"));
      const shown = await open(jobs.quickRender);
      // its free covers make it a cover target: the AI cover buttons are paid (data-paid) and not pressed here
      assert.deepEqual(shown.slice(0, 2), ["複製連結", "送審與投遞"], "快速輸出按鈕：" + shown);
      assert(shown.length > 2 && shown.slice(2).every((t) => t.startsWith("AI 設計封面 · ")), "快速輸出按鈕：" + shown);
      assert.equal(await p.locator('.job-view .job-cover-actions button:not([data-paid="video.image"])').count(), 0);
    }

    // 6. W16: 素材庫 preview of a finished job's asset shows that job's prompt with 複製; an upload (no job) shows none.
    {
      const job = jobs.breakout;
      await p.route("**/generations/" + job.id, (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(job) }));
      const preview = async (asset) => {
        await p.evaluate((a) => {
          document.querySelectorAll("[data-asset-preview-panel]").forEach((el) => el.remove());
          VideoWorkbench.assets.list = async () => [a];
          let area = document.getElementById("workspaceArea");
          if (!area) { area = Object.assign(document.createElement("div"), { id: "workspaceArea" }); document.body.append(area); }
          const b = Object.assign(document.createElement("button"), { type: "button", textContent: "預覽" });
          b.dataset.assetPreview = a.id; area.append(b); b.click(); b.remove();
        }, asset);
        await p.waitForSelector("[data-asset-preview-panel]", { state: "attached" });
        await p.waitForTimeout(800);
      };
      await preview({ id: "job-" + job.id, kind: "video", name: "破框", type: "video/mp4", url: job.result.url });
      assert.equal(await p.locator("[data-asset-preview-panel] .job-prompt p").textContent(), job.input.prompt, "素材庫看不到這支的提示詞");
      await preview({ id: "upload-1", kind: "image", name: "上傳的圖", type: "image/png", url: "/uploads/x.png" });
      assert.equal(await p.locator("[data-asset-preview-panel] .job-prompt").count(), 0, "沒有任務的素材出現提示詞框");
      await p.evaluate(() => document.querySelectorAll("[data-asset-preview-panel]").forEach((el) => el.remove()));
    }

    // 5. The same 破框 video as an episode's cut whose 片頭 is set: the 片頭 group shows all three; 編輯片頭 opens the
    // dialog on that episode and the panel stays open. (重新生成片頭／加入這支影片 render locally: not run here.)
    {
      const link = await p.evaluate(async () => {
        const at = await VideoWorkbench.spine.create({ title: "W15 測試集", shots: [] });
        const intro = EpisodeSpine.normalizeBookend({ kind: "title", fields: { title: "W15" }, seconds: 3, transition: Transitions.AUTO.id, transitionSeconds: 0.5 }, []);
        await VideoWorkbench.spine.setBookends({ ...at, intro });
        VideoWorkbench.router.activate("generator");
        return at;
      });
      const job = { ...jobs.breakout, id: "w15-episode-cut", input: { ...jobs.breakout.input, link: { ...link, step: "finish", tool: "bookends", target: "output" } } };
      const shown = await open(job);
      assert.deepEqual(shown, ["重新生成（先還原設定）", "複製連結", "編輯片頭", "重新生成片頭 · 免費", "加入這支影片 · 免費", "送審與投遞"], "一集成片按鈕：" + shown);
      assert.match(await p.locator(".job-view .job-result-notes").innerText(), /本集片頭：標題卡/);
      await click("編輯片頭");
      const dialog = p.locator("dialog", { hasText: "編輯片頭" });
      await dialog.waitFor();
      await dialog.locator("[data-cancel]").click();
      await dialog.waitFor({ state: "detached" });
      assert.equal(await p.locator(".job-view").count(), 1, "編輯片頭關掉了結果視窗");
      // 下一步 leads the row for an episode's cut and does what it says (here: the episode has no script yet).
      const next = p.locator(".job-view [data-vw-next-surface] button");
      await next.waitFor();
      const before = await p.evaluate(() => window.__w15.navigated.length);
      await next.click();
      await p.waitForFunction((n) => window.__w15.navigated.length > n || document.querySelectorAll(".job-view").length === 0, before);
    }

    assert.deepEqual(errors, [], "頁面錯誤：" + errors.join(" | "));
    console.log("w15-result-buttons: ok");
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});

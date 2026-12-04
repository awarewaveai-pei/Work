# codex-oracle review -- 2026-12-03 18:59:17 +08:00

- mode: `review`
- scope: -Path lobster-factory/infra/hetzner-phase1-core/apps/video-workbench  <-- PARTIAL: does not satisfy the ORACLE gate
- target: `working tree (staged + unstaged + untracked)`
- context: R42 video workbench: (1) picture-to-video prompts drop appearance text of pictured characters (shared/story-cast.js motionPrompt named set); (2) characters page hint + paid rewrite-look button (POST /characters/look, video.script price, scripts/characters-0.js); (3) camera capability table cameraMoves in backend/generation-policy.cjs, cameraPlan in story-cast.js: flat moves made in post with ffmpeg (NEW backend/post-camera.cjs, eased zoompan/crop, output = input size), depth moves suggest a measured model or say needs testing; (4) automatic Gemini person check after each picture-to-video job (NEW backend/person-check.cjs, backend/api.cjs finishShot), result lands on shot.videoCheck via shared/episode-spine.js, scripts/projects-0.js shows warning + rerun. NEW test tests/r42-camera.cjs. Look for: job lifecycle bugs in finishShot (failure keeping the original, restart resume, cost accounting), ffmpeg filter correctness, validation holes in jobInput, old-data compatibility, XSS in new page strings. Report findings with file:line and list which files you reviewed.
- exit: 0 | elapsed: 55716ms | answer: 1986B
- files-reviewed: lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/backend/api.cjs, lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/backend/generation-policy.cjs, lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/backend/main-system.cjs, lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/backend/person-check.cjs, lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/backend/post-camera.cjs, lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/scripts/characters-0.js, lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/scripts/projects-0.js, lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/shared/episode-spine.js, lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/shared/story-cast.js, lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/tests/gate.cjs, lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/tests/r42-camera.cjs, lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/tests/w2-motion.cjs
- deletions-reviewed: (none)

> Codex output, NOT verified truth. R0 requires the caller to confirm every
> `file:line` before acting on it. Archived so that SKIPPING the oracle is
> visible -- not so that its findings are trusted.

---

FINDING 1: 縮放運鏡在影片開頭就完成，沒有持續整段影片。
  file:line   -> lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/backend/post-camera.cjs:28
  confidence  -> CONFIRMED
  scenario    -> 5 秒、24 fps 的影片使用「推」時，`it` 是輸入影格序號，卻除以秒數 `d=5`；第 5 格已達最大縮放，後面約 115 格維持不動。
  why missed  -> 新測試只比較首格與末格，沒有檢查中間的運鏡進度。

FINDING 2: 後製運鏡會改變非 24 fps 影片的長度與聲畫同步。
  file:line   -> lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/backend/post-camera.cjs:40
  confidence  -> CONFIRMED
  scenario    -> 輸入為 30 fps、5 秒且有聲音時，`inspectMedia` 將影格率放在 `probe.frameRate`（backend/media-inspect.cjs:80），`apply` 卻傳入不存在的 `info.fps`。`zoompan` 因此輸出 24 fps；150 格影片變成約 6.25 秒，複製的音軌仍約 5 秒。
  why missed  -> 測試的 probe 沒有影格率，而且測試素材恰好是 24 fps。

FINDING 3: 收尾期間取消的工作會被改回成功。
  file:line   -> lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/backend/api.cjs:1178
  confidence  -> CONFIRMED
  scenario    -> 使用者在 `finishShot` 的 ffmpeg 或人物檢查執行期間取消工作；取消路徑把狀態設為 `cancelled` 並中止 controller（backend/api.cjs:1975–1979），但 `finally` 無條件設為 `succeeded`，隨後結算並交付影片。
  why missed  -> 新收尾流程沒有沿用 `finishBreakout` 對取消狀態的處理。

已審閱：`backend/api.cjs`、`generation-policy.cjs`、`main-system.cjs`、`person-check.cjs`、`post-camera.cjs`、`media-inspect.cjs`、`media.cjs`、`scripts/characters-0.js`、`scripts/projects-0.js`、`shared/episode-spine.js`、`shared/story-cast.js`、`shared/runtime.js`、`tests/gate.cjs`、`tests/r42-camera.cjs`、`tests/w2-motion.cjs`。

TOTAL: 3 findings
# codex-oracle review -- 2026-12-03 00:49:26 +08:00

- mode: `review`
- scope: -Path lobster-factory/infra/hetzner-phase1-core/apps/video-workbench, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/api/internal/video/workbench, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/public/editor-shared/image-models.js, scripts/local-video-engine, lobster-factory/infra/hetzner-phase1-core/nginx/default.conf, lobster-factory/infra/hetzner-phase1-core/docker-compose.yml  <-- PARTIAL: does not satisfy the ORACLE gate
- target: `dab66b883..HEAD`
- context: B2 of laptop free video: L4 page (two owner-only laptop buttons, offline+wake link, next shot picture as last frame, queue/minutes progress); L5 scene pictures may use Codex free image (owner only via codexAllowed; next-admin 202 + workbench polls up to CODEX_JOB_MS, cancel = DELETE); L6 engine drops last frame of first-last-frame clips (80 frames); L7 compose env + nginx /api/laptop-video/ location. Not a bug fix.
- exit: 0 | elapsed: 50954ms | answer: 656B
- files-reviewed: lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/api/internal/video/workbench/scene-image/jobs/[id]/route.ts, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/api/internal/video/workbench/scene-image/route.test.ts, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/api/internal/video/workbench/scene-image/route.ts, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/public/editor-shared/image-models.js, lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/backend/api.cjs, lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/backend/generation-policy.cjs, lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/backend/laptop-video.cjs, lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/backend/scene-image.cjs, lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/scripts/generator-controls.js, lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/scripts/index-0.js, lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/scripts/projects-0.js, lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/scripts/workspaces.js, lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/shared/jobs-view.js, lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/shared/models.js, lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/shared/runtime.js, lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/shared/story-cast.js, lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/tests/gate.cjs, lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/tests/l4-laptop-ui.cjs, lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/tests/u4-scene-image.cjs, lobster-factory/infra/hetzner-phase1-core/docker-compose.yml, lobster-factory/infra/hetzner-phase1-core/nginx/default.conf, scripts/local-video-engine/README.md, scripts/local-video-engine/clip.sh, scripts/local-video-engine/flf.py
- deletions-reviewed: (none)

> Codex output, NOT verified truth. R0 requires the caller to confirm every
> `file:line` before acting on it. Archived so that SKIPPING the oracle is
> visible -- not so that its findings are trusted.

---

FINDING 1: 取消 Codex 圖片任務時，可能留下仍在執行的背景生圖
  file:line   -> lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/backend/scene-image.cjs:102
  confidence  -> CONFIRMED
  scenario    -> Codex 圖片任務已收到 202、正在輪詢；使用者取消 workbench 任務。`pollCodex` 嘗試 DELETE，但在處理第一個錯誤後會吞掉 DELETE 失敗；若這次請求因暫時性網路故障失敗，workbench 任務已取消，next-admin 的生圖仍繼續執行，結果無人領取。
  why missed  -> 測試只驗證 DELETE 被呼叫，沒有驗證 DELETE 失敗後的實際結果。

TOTAL: 1 findings
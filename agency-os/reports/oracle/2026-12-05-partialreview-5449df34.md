# codex-oracle review -- 2026-12-05 14:03:23 +08:00

- mode: `review`
- scope: whole repo
- target: `1f01d266a`
- context: (none given)
- exit: 0 | elapsed: 78115ms | answer: 1039B
- files-reviewed: lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/api/internal/video/workbench/quick-render/route.test.ts, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/api/internal/video/workbench/quick-render/route.ts, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/lib/content/video/__tests__/render-client-sound.test.ts, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/lib/content/video/render-client.ts, lobster-factory/infra/hetzner-phase1-core/apps/video-service/pipeline.py, lobster-factory/infra/hetzner-phase1-core/apps/video-service/server.py, lobster-factory/infra/hetzner-phase1-core/apps/video-service/tests/test_beat_sync.py, lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/backend/quick-render.cjs, lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/scripts/projects-0.js, lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/shared/episode-spine.js, lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/tests/d3-beat-sync.cjs, lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/tests/gate.cjs
- deletions-reviewed: (none)

> Codex output, NOT verified truth. R0 requires the caller to confirm every
> `file:line` before acting on it. Archived so that SKIPPING the oracle is
> visible -- not so that its findings are trusted.

---

FINDING 1: 後段換鏡可能找不到實際存在的拍點
  file:line   -> lobster-factory/infra/hetzner-phase1-core/apps/video-service/pipeline.py:1356
  confidence  -> CONFIRMED
  scenario    -> 多個前段鏡頭各向後移約 0.25 秒、最後鏡頭很短時，後段換鏡會落在原片長加 0.3 秒之後；拍點清單只產生到原片長加 0.3 秒，該換鏡便維持原位，即使配樂在附近有拍點。
  why missed  -> 測試只涵蓋三個鏡頭，沒有涵蓋逐鏡累積的時間位移。

FINDING 2: 短鏡頭的轉場長度會被裁成非整拍
  file:line   -> lobster-factory/infra/hetzner-phase1-core/apps/video-service/pipeline.py:944
  confidence  -> CONFIRMED
  scenario    -> 拍長 0.6 秒、最短鏡頭 0.8 秒且使用 fade 時，程式先選 0.6 秒，再按半鏡頭上限裁成 0.4 秒；轉場結束點因此不在拍點上，違反「轉場長度取 1 或 2 拍」的功能承諾。
  why missed  -> 測試中的最短鏡頭為 2 秒，半鏡頭上限仍容得下一整拍。

TOTAL: 2 findings
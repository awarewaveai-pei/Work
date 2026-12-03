# codex-oracle review -- 2026-12-03 10:59:06 +08:00

- mode: `review`
- scope: -Path lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/ai-models/MeasuredRuns.tsx, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/ai-models/bakeoff-pages.ts, scripts/sync-model-bakeoff-pages.mjs, agency-os/reports/model-bakeoff/2026-12-local-image/build_local_image_page.cjs, agency-os/reports/model-bakeoff/2026-12-local-image/runs.json  <-- PARTIAL: does not satisfy the ORACLE gate
- target: `working tree (staged + unstaged + untracked)`
- context: not a fix: add the 2026-12-03 laptop free image bake-off (3 modes x 4 models, 27 images) as a 4th staff-only bake-off page + a MeasuredRuns group. Check: numbers in the MeasuredRuns rows match runs.json seconds; page built HTML is self-contained (data URIs) for the sandboxed route; the sync --check test covers the new slug; mobile CSS table->card rule. The generated content/model-bakeoff/local-image/index.html is a byte copy of the built page (skipped: base64 images).
- exit: 0 | elapsed: 100889ms | answer: 1047B
- files-reviewed: agency-os/reports/model-bakeoff/2026-12-local-image/build_local_image_page.cjs, agency-os/reports/model-bakeoff/2026-12-local-image/runs.json, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/ai-models/MeasuredRuns.tsx, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/ai-models/bakeoff-pages.ts, scripts/sync-model-bakeoff-pages.mjs
- deletions-reviewed: (none)

> Codex output, NOT verified truth. R0 requires the caller to confirm every
> `file:line` before acting on it. Archived so that SKIPPING the oracle is
> visible -- not so that its findings are trusted.

---

FINDING 1: 修改測試資料後，同步檢查仍可能通過，頁面卻顯示舊結果  
  file:line   -> `agency-os/reports/model-bakeoff/2026-12-local-image/build_local_image_page.cjs:11`、`scripts/sync-model-bakeoff-pages.mjs:35`  
  confidence  -> CONFIRMED  
  scenario    -> 將 `runs.json` 某筆秒數由 17.1 改為 25，未重跑建頁腳本；`sync --check` 只比較已產生的 HTML 與部署副本，仍回報四頁一致，但員工看到的仍是 17 秒。  
  why missed  -> 新 slug 已納入同步檢查，但檢查沒有從 `runs.json` 重建頁面。

FINDING 2: 重建頁面時，已存在的圖片不會隨原圖更新  
  file:line   -> `agency-os/reports/model-bakeoff/2026-12-local-image/build_local_image_page.cjs:16`  
  confidence  -> CONFIRMED  
  scenario    -> 替換某張 `src` 原圖後重跑建頁腳本；同名 WebP 已存在，腳本直接嵌入舊檔，頁面仍展示替換前的圖片。  
  why missed  -> 產圖快取只判斷檔案是否存在，沒有檢查來源是否改變。

TOTAL: 2 findings
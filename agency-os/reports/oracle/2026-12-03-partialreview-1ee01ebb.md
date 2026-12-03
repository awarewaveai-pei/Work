# codex-oracle review -- 2026-12-03 11:24:39 +08:00

- mode: `review`
- scope: -Path agency-os/reports/model-bakeoff/2026-12-local-image/build_local_image_page.cjs, agency-os/reports/model-bakeoff/2026-12-local-image/runs.json, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/ai-models/MeasuredRuns.tsx, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/ai-models/__tests__/bakeoff-pages.test.ts  <-- PARTIAL: does not satisfy the ORACLE gate
- target: `working tree (staged + unstaged + untracked)`
- context: not a fix: operator asked that the test show the COMPLETE prompts. Page now shows per mode the exact text sent per scene (local models: scene+mode sentence verbatim; Codex: the ask() wrapper from D:\AI\bench\U1\codex.mjs lines 20-23, reproduced from runs.json sent.codexHead/codexRefLine/codexTail) plus the prompts of the two given images (style_ref from prompts.json, face from D:\AI\bench\I4\run.py:22-24). MeasuredRuns rebuilds the same 20 texts in TSX; a test asserts both lists are equal. Check the Codex wrapper reproduction matches the ask() join exactly (refLine + newline merged into the 'Do not run' line).
- exit: 0 | elapsed: 76786ms | answer: 614B
- files-reviewed: agency-os/reports/model-bakeoff/2026-12-local-image/build_local_image_page.cjs, agency-os/reports/model-bakeoff/2026-12-local-image/runs.json, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/ai-models/MeasuredRuns.tsx, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/ai-models/__tests__/bakeoff-pages.test.ts
- deletions-reviewed: (none)

> Codex output, NOT verified truth. R0 requires the caller to confirm every
> `file:line` before acting on it. Archived so that SKIPPING the oracle is
> visible -- not so that its findings are trusted.

---

FINDING 1: 測試無法驗證 prompt 是否與實際執行腳本逐字相同
  file:line   -> lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/ai-models/__tests__/bakeoff-pages.test.ts:98
  confidence  -> CONFIRMED
  scenario    -> `D:\AI\bench\U1\prompts.json` 或 `codex.mjs` 的送出文字改變，但 `runs.json`、頁面和 `MeasuredRuns.tsx` 保持相同舊文字；兩份 `<pre>` 仍相等，測試通過，頁面卻把舊文字稱為「實際送出」。
  why missed  -> 測試只比較兩份展示內容，沒有讀取它聲稱作為依據的執行腳本。

TOTAL: 1 findings
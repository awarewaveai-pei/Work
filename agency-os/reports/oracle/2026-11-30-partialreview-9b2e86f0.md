# codex-oracle review -- 2026-11-30 01:13:39 +08:00

- mode: `review`
- scope: whole repo
- target: `8c9562579..HEAD`
- context: R4-F1+F2 combined, round 2: fixed round-1 (candidate thumbnail objectFit contain shows the whole outpainted master; AI 一鍵設計 disabled before its paid design call when product scenes would be refused). Known, not in scope: promoting a separately drawn size to main makes other wide sizes inherit it (pre-existing R4-E banner-state rule). Not a bug fix.
- exit: 0 | elapsed: 184497ms | answer: 1260B
- files-reviewed: lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/BannerStudio.tsx, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/banner-layout.test.ts, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/banner-layout.ts, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/master-crop.test.ts, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/master-crop.ts, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/scene-flow.test.ts, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/scene-flow.ts, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/steps/SceneFlow.tsx, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/steps/StepAi.tsx, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/steps/StepCanvas.tsx
- deletions-reviewed: (none)

> Codex output, NOT verified truth. R0 requires the caller to confirm every
> `file:line` before acting on it. Archived so that SKIPPING the oracle is
> visible -- not so that its findings are trusted.

---

FINDING 1: 前置檢查拒絕生成時，既有候選圖仍被清掉  
  file:line   -> lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/scene-flow.ts:249  
  confidence  -> CONFIRMED  
  scenario    -> 帳號缺少 `studio.fill` 權限，已有可選的候選圖；使用者在「畫面」按生成（按鈕未依此權限停用），流程先清空候選與已付費成果紀錄，才在第 253–254 行拒絕生成。使用者沒有得到新圖，舊候選也消失。  
  why missed  -> 修正聚焦於阻止付費呼叫，未檢查拒絕前已發生的狀態變更。

FINDING 2: 重點同一候選圖時，只要任一尺寸仍顯示它，就無法重新套用到其他尺寸  
  file:line   -> lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/scene-flow.ts:284  
  confidence  -> CONFIRMED  
  scenario    -> 候選 A 已套用，主尺寸仍顯示 A；使用者在單獨微調的尺寸中改了背景，再點 A 想重新套用到所有尺寸。`some(stillShows)` 直接回傳成功，該尺寸仍顯示另一張圖。  
  why missed  -> 防止重點候選時覆蓋拖曳位置的判斷，只檢查「至少一個尺寸」，未檢查所有選取尺寸的背景。

TOTAL: 2 findings
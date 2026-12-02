# codex-oracle review -- 2026-11-30 03:22:23 +08:00

- mode: `review`
- scope: whole repo
- target: `f84107d47..HEAD`
- context: Card R4-I banner, round 2: a direct element edit on the size shown changes only that size (editShown pins changed SIZE_KEYS into other picked sizes); design-wide layouts (applyLayout: templates, AI design) reach every size by clearing the patch's fields from every size override except type (OWN_TYPE, each size owns its type). Round 1 finding (template after a main edit blocked by pinned fields) was fixed in dd4b7a024. Look for remaining element-edit paths that write the main design without editShown, design-wide paths wrongly routed, and old states with partial sizeOverrides rendering differently.
- exit: 0 | elapsed: 134681ms | answer: 1298B
- files-reviewed: lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/BannerStudio.tsx, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/banner-layout.test.ts, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/banner-sizes.test.ts, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/banner-state.ts, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/steps/StepCanvas.tsx, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/steps/StepMarketing.tsx, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/steps/StepStyle.tsx, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/steps/StepText.tsx
- deletions-reviewed: (none)

> Codex output, NOT verified truth. R0 requires the caller to confirm every
> `file:line` before acting on it. Archived so that SKIPPING the oracle is
> visible -- not so that its findings are trusted.

---

FINDING 1: 跨版型群組套用範本時，其他尺寸可能退回群組預設排版。
  file:line   -> lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/banner-state.ts:686
  confidence  -> CONFIRMED
  scenario    -> 主尺寸為 `r4x5`，另選 `r16x9hero`，後者原有 `textAlignH: "center"`；套用要求置中的 `luxury-min` 範本後，`applyLayout` 刪除後者的覆寫值，`variantOf` 在第 359 行改用 web 群組預設的 `"left"`。範本因此沒有套到該尺寸。
  why missed  -> 測試只檢查 `badgePos` 等不受群組預設覆蓋的欄位，未檢查 `textPos`、`textAlignH`、`productPos`。

FINDING 2: 微調副尺寸時點選範本，範本只套到副尺寸。
  file:line   -> lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/banner-state.ts:680
  confidence  -> CONFIRMED
  scenario    -> 選取主尺寸與一張副尺寸，點副尺寸縮圖進入微調，再點「促銷爆款」；`StepTemplate.tsx:8` 直接呼叫 `applyLayout`，此處因 `editingSize` 提早返回。副尺寸改成範本排版，主尺寸及其他尺寸維持舊排版。
  why missed  -> 設計範本的測試從主尺寸狀態呼叫 `applyLayout`，未從正在微調副尺寸的狀態呼叫。

TOTAL: 2 findings
# codex-oracle review -- 2026-11-30 01:08:45 +08:00

- mode: `review`
- scope: whole repo
- target: `8c9562579..HEAD`
- context: R4-F1+F2 combined (operator 2026-11-30 screenshots): every candidate is a finished 16:9 master (generate+locate+outpaint in one paid candidate, phone sizes cut from an outpainted phone band) so a click is the result; size strip thumbnails stay in their card; titles break at word/phrase boundaries and the auto title size prefers breaks after strong marks; product thumbnail in 畫面. Known, not in scope: promoting a separately drawn size to main makes other wide sizes inherit it (pre-existing R4-E rule in banner-state). Not a bug fix.
- exit: 0 | elapsed: 152848ms | answer: 1387B
- files-reviewed: lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/BannerStudio.tsx, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/banner-layout.test.ts, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/banner-layout.ts, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/master-crop.test.ts, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/master-crop.ts, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/scene-flow.test.ts, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/scene-flow.ts, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/steps/SceneFlow.tsx, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/steps/StepAi.tsx, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/steps/StepCanvas.tsx
- deletions-reviewed: (none)

> Codex output, NOT verified truth. R0 requires the caller to confirm every
> `file:line` before acting on it. Archived so that SKIPPING the oracle is
> visible -- not so that its findings are trusted.

---

FINDING 1: 候選縮圖裁掉已付費補出的直式畫面，無法如宣稱預覽完成結果  
  file:line   -> `lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/steps/SceneFlow.tsx:65`  
  confidence  -> CONFIRMED  
  scenario    -> 測試所用的 2752×1536 圖、商品框 x1800 y225 w360 h1280，經 `masterCanvas` 會成為 5058×4267；縮圖強制 16:9 並使用 `objectFit: cover`，上下各約 711 px 被裁掉。操作者看到的候選圖不是點擊後使用的完整 master。  
  why missed  -> 測試確認了生成圖與各尺寸套用，沒有檢查候選卡片如何顯示非 16:9 的 master。

FINDING 2: 缺少擴圖權限時，「AI 一鍵設計整張」仍先收取設計呼叫費，場景候選才被拒絕  
  file:line   -> `lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/steps/StepAi.tsx:206`  
  confidence  -> CONFIRMED  
  scenario    -> 帳號有 `video.script`、沒有 `studio.fill`，且已上傳商品圖。按鈕仍可按，`scriptForge` 設計呼叫在第 81 行送出；之後 `drawHere` 才呼叫場景流程，而 `scene-flow.ts:253-254` 拒絕全部候選。使用者付了設計費，卻拿不到按鈕標示的場景候選。  
  why missed  -> 新權限檢查放在候選生成流程內；一鍵設計的付費前置步驟沒有套用同一檢查。

TOTAL: 2 findings
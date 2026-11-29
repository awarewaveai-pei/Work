# codex-oracle review -- 2026-11-30 01:52:01 +08:00

- mode: `review`
- scope: whole repo
- target: `541b86586..HEAD`
- context: Banner R4-G round 2 (round 1 found: placeAdded reset other sizes' placement -> now withMasterOnSizes writes only added sizes; leaveSize dropped held placement equal to main's -> held groups kept). Invariant: a background write aimed at size X never changes what any other size shows (bgImage, bgImageHasProduct, bgProductArea, bgCanvasEdited, bgImgScale/X/Y). Inheriting sizes take main's bg fields (variantOf). pinInherited before withSizeBackgrounds gives main its own picture and in promoteMain. Shared writes (withSharedBackground, withMasterBackground, canvas return) intentionally NOT pinned. Look for remaining concrete state sequences that break it.
- exit: 0 | elapsed: 200110ms | answer: 1314B
- files-reviewed: lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/banner-state.ts, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/scene-flow.test.ts, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/scene-flow.ts
- deletions-reviewed: (none)

> Codex output, NOT verified truth. R0 requires the caller to confirm every
> `file:line` before acting on it. Archived so that SKIPPING the oracle is
> visible -- not so that its findings are trusted.

---

FINDING 1: 單一尺寸生成會讓其他尺寸從純色背景跳回 AI 圖片
  file:line   -> lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/banner-state.ts:446
  confidence  -> CONFIRMED
  scenario    -> 套用含商品的候選圖後，把背景類型切成「純色」，再為裁不進的直式尺寸按「另外畫這個尺寸」。`stillShows` 未檢查背景類型（scene-flow.ts:209-212），因此仍允許生成；`withSizeBackgrounds` 把共用的 `bgMode` 改回 `ai`，主尺寸也從純色跳回候選圖。
  why missed  -> 審查聚焦七個尺寸背景欄位，但實際顯示還取決於共用的 `bgMode`。

FINDING 2: 「新加的尺寸也套用這張」回報成功，畫面卻仍顯示純色
  file:line   -> lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/banner-state.ts:455
  confidence  -> CONFIRMED
  scenario    -> 套用含商品的候選圖、切成「純色」、新增尺寸，再按「新加的尺寸也套用這張」。`addedOf` 因未檢查背景類型而提供按鈕（scene-flow.ts:317-322）；新函式只寫圖片與位置，保留 `bgMode: "color"`，操作回報成功但新尺寸仍顯示純色。
  why missed  -> 新測試只在 `bgMode: "ai"` 的狀態驗證新增尺寸。

TOTAL: 2 findings
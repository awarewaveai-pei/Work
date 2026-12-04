# codex-oracle review -- 2026-11-30 01:47:02 +08:00

- mode: `review`
- scope: whole repo
- target: `541b86586..HEAD`
- context: Banner R4-G. Invariant: a background write aimed at size X never changes what any other size shows (bgImage, bgImageHasProduct, bgProductArea, bgCanvasEdited, bgImgScale/X/Y). A size without its own bg fields inherits the main size's (variantOf). pinInherited pins inherited fields into picked non-main overrides before withSizeBackgrounds gives main its own picture and in promoteMain. Shared writes (withSharedBackground, withMasterBackground, canvas return) intentionally NOT pinned. addedOf: candidate still on design + size has no own picture/placement. leaveSize keeps bg fields by group. Look for state sequences that still break the invariant or wrong addedOf results.
- exit: 0 | elapsed: 131984ms | answer: 1385B
- files-reviewed: lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/banner-state.ts, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/scene-flow.test.ts, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/scene-flow.ts
- deletions-reviewed: (none)

> Codex output, NOT verified truth. R0 requires the caller to confirm every
> `file:line` before acting on it. Archived so that SKIPPING the oracle is
> visible -- not so that its findings are trusted.

---

FINDING 1: 套用新尺寸會重設既有尺寸的背景位置
  file:line   -> lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/scene-flow.ts:340
  confidence  -> CONFIRMED
  scenario    -> 候選底圖仍顯示在一個尺寸，主尺寸已有自己的圖片並拖到 `bgImgX=0.2`；新增尺寸後按「也套用這張」。`placeAdded` 把所有尺寸交給 `withMasterBackground`，後者在 `banner-state.ts:458,471` 以 `backgroundFields` 重設主尺寸位置為 `1/0/0`。有自己圖片的其他尺寸也會被重設。
  why missed  -> 新測試只確認既有尺寸的圖片與產品區域，未先拖動再比對位置。

FINDING 2: 離開尺寸編輯時，與主尺寸數值相同的獨立背景位置會遺失
  file:line   -> lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/banner-state.ts:378
  confidence  -> CONFIRMED
  scenario    -> 另一尺寸已有明確的 `bgImgScale=1, bgImgX=0, bgImgY=0` 覆寫，當下恰好與主尺寸相同；進入再離開該尺寸後，`diff` 沒有背景欄位，產生空覆寫。之後只拖動主尺寸背景，另一尺寸也跟著移動，違反尺寸隔離。
  why missed  -> 分組保留只在至少一個背景欄位出現差異時啟動；測試中的獨立圖片與主尺寸不同，因此沒有覆蓋「位置相同」的情況。

TOTAL: 2 findings
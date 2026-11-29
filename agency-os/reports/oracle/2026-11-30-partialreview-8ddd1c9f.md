# codex-oracle review -- 2026-11-30 02:01:35 +08:00

- mode: `review`
- scope: whole repo
- target: `541b86586..HEAD`
- context: Banner R4-G round 4 review (latest commit: canvas-editor bg return to the main size now pins inheriting sizes via pinInherited; a tweaked size's edit goes to its own override through leaveSize). Invariant: a background write aimed at size X never changes what any other size shows (bgImage, bgImageHasProduct, bgProductArea, bgCanvasEdited, bgImgScale/X/Y). Shared writes = withSharedBackground, withMasterBackground only. Known, not to fix: addedOf offering a size whose tweak was cleared (clearSizeTweak). Look for remaining concrete state sequences that break the invariant.
- exit: 0 | elapsed: 143545ms | answer: 606B
- files-reviewed: lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/banner-canvas-return.ts, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/banner-state.ts, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/scene-flow.test.ts, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/scene-flow.ts
- deletions-reviewed: (none)

> Codex output, NOT verified truth. R0 requires the caller to confirm every
> `file:line` before acting on it. Archived so that SKIPPING the oracle is
> visible -- not so that its findings are trusted.

---

FINDING 1: 拖動主尺寸背景會連動其他尺寸的位置
  file:line   -> lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/BannerStudio.tsx:344
  confidence  -> CONFIRMED
  scenario    -> 已選 r4x5 與 r1x1，並上傳共用背景後，r1x1 沒有自己的背景位置覆寫。拖動主尺寸 r4x5 時，這行直接改主狀態的 bgImgX/Y；r1x1 隨之顯示新位置，違反單一尺寸寫入不影響其他尺寸的不變量。
  why missed  -> 新增的 pinInherited 只涵蓋部分圖片寫入；預覽圖的拖動更新沒有經過它。

TOTAL: 1 findings
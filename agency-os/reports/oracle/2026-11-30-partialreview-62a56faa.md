# codex-oracle review -- 2026-11-30 01:57:19 +08:00

- mode: `review`
- scope: whole repo
- target: `541b86586..HEAD`
- context: R4-G round 3: invariant = a background write aimed at size X never changes what another size shows (pinInherited before main's picture changes in withSizeBackgrounds / promoteMain; leaveSize keeps background fields as a whole group; free placement of newly picked sizes writes only those sizes; a candidate counts as on the design only while bgMode is ai). Known, accepted: a pinned size shows 已微調 and 清除這張的微調 returns it to inheriting the main picture. Not a bug fix.
- exit: 0 | elapsed: 177738ms | answer: 1277B
- files-reviewed: lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/banner-state.ts, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/scene-flow.test.ts, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/scene-flow.ts
- deletions-reviewed: (none)

> Codex output, NOT verified truth. R0 requires the caller to confirm every
> `file:line` before acting on it. Archived so that SKIPPING the oracle is
> visible -- not so that its findings are trusted.

---

FINDING 1: 畫布傳回的主尺寸背景仍會改變其他尺寸
  file:line   -> lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/banner-canvas-return.ts:22
  confidence  -> CONFIRMED
  scenario    -> 主尺寸與另一尺寸共用圖片 A、另一尺寸只存自己的擺放位置時，從畫布把主尺寸背景改成 B；此處直接改寫主尺寸圖片，另一尺寸隨即顯示 B，違反本輪不變量。
  why missed  -> `pinInherited` 只接到 `withSizeBackgrounds` 和 `promoteMain`，漏查畫布傳回這條背景寫入路徑。

FINDING 2: 已選尺寸清除微調後，被誤判為「新加的尺寸」
  file:line   -> lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/scene-flow.ts:321
  confidence  -> CONFIRMED
  scenario    -> 候選圖 A 仍顯示在一個尺寸，主尺寸後來有自己的圖 B；使用者對另一個已選尺寸按「清除這張的微調」，使它繼承 B。`addedOf` 只要求某個尺寸顯示 A，便把這個已選尺寸列入「新加的尺寸」；按免費套用後，它的背景從 B 被改回 A。
  why missed  -> 測試只涵蓋真正新選入的尺寸，沒有涵蓋清除微調後同樣缺少背景 override 的已選尺寸。

TOTAL: 2 findings
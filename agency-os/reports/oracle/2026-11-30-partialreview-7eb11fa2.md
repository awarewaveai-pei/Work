# codex-oracle review -- 2026-11-30 03:18:01 +08:00

- mode: `review`
- scope: whole repo
- target: `f84107d47..HEAD`
- context: Card R4-I banner: a direct element edit on the size shown changes only that size; design-wide actions (templates via applyLayout, AI design, shared background, words/colours) still reach every size. Check editShown/pinInherited in banner-state.ts and every call site routed through it; look for element-edit paths still writing the main design without pinning, design-wide paths wrongly routed through editShown, and old saved states with partial sizeOverrides rendering differently.
- exit: 0 | elapsed: 149235ms | answer: 733B
- files-reviewed: lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/BannerStudio.tsx, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/banner-sizes.test.ts, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/banner-state.ts, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/steps/StepCanvas.tsx, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/steps/StepMarketing.tsx, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/steps/StepStyle.tsx, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/steps/StepText.tsx
- deletions-reviewed: (none)

> Codex output, NOT verified truth. R0 requires the caller to confirm every
> `file:line` before acting on it. Archived so that SKIPPING the oracle is
> visible -- not so that its findings are trusted.

---

FINDING 1: 主尺寸的單張編輯會使後續範本無法套用到其他尺寸
  file:line   -> lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/banner-state.ts:416
  confidence  -> CONFIRMED
  scenario    -> 選取 r4x5 與另一尺寸後，在主尺寸把徽章位置從 `tr` 改成 `tl`；`editShown` 會將另一尺寸原本的 `tr` 固定在 override。接著套用 `urgency` 範本（指定 `badgePos: "tl"`）；`applyLayout` 保留該 override，另一尺寸仍顯示 `tr`，範本沒有套到每張。
  why missed  -> 新測試在尚未執行單張編輯的狀態下套範本（banner-sizes.test.ts:159），沒有測試「先單張編輯、再套範本」的流程。

TOTAL: 1 findings
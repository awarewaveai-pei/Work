# codex-oracle review -- 2026-11-30 03:07:00 +08:00

- mode: `review`
- scope: whole repo
- target: `41811907e..HEAD`
- context: Card R4-H banner: operator wants NO outpaint, candidates are plain 16:9 pictures + one product measure; pick crops every size inside the picture; sizes that cannot hold the product go to the existing priced own drawing. Look for: crops outside the picture or cutting the product, R4-D one-paid-run and R4-G invariants broken, leftover outpaint/expandTo paths, error text leaking provider codes.
- exit: 0 | elapsed: 99500ms | answer: 11B
- files-reviewed: lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/banner-state.ts, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/master-crop.test.ts, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/master-crop.ts, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/scene-flow.test.ts, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/scene-flow.ts, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/steps/SceneFlow.tsx, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/steps/StepAi.tsx, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/steps/StepCanvas.tsx, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/api/tools/studio/genfill/route.ts, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/lib/studio/__tests__/r4e-expand-locate.test.ts, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/lib/studio/generative-fill.ts
- deletions-reviewed: (none)

> Codex output, NOT verified truth. R0 requires the caller to confirm every
> `file:line` before acting on it. Archived so that SKIPPING the oracle is
> visible -- not so that its findings are trusted.

---

NO FINDINGS
# codex-oracle review -- 2026-12-04 14:56:01 +08:00

- mode: `review`
- scope: -Path lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/BannerStudioStaff.tsx, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/TextRouteButtons.tsx, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/steps/StepAi.tsx, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/scene-flow.test.ts  <-- PARTIAL: does not satisfy the ORACLE gate
- target: `working tree (staged + unstaged + untracked)`
- context: Banner 文字 AI 走法: operator asked that the 文案模型/設計模型 pickers show only on API, since subscriptions write on a fixed model. SUB_ROUTES in TextRouteButtons is now the single table for chain+model per subscription route; BannerStudioStaff sends it; the note under the buttons is derived from it; StepAi shows the two picker rows only for route api, a one-line API-fallback note for claude/codex, nothing for gpt. Check: the request body sent per route is unchanged in behavior vs before (claude route previously sent claudeModel=sub-claude-opus AND codexModel=sub-codex-sol; now only claudeModel -- verify script-forge chain claude+api never uses codexModel), customer door page unaffected, no stale state.
- exit: 0 | elapsed: 65636ms | answer: 11B
- files-reviewed: lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/BannerStudioStaff.tsx, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/TextRouteButtons.tsx, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/scene-flow.test.ts, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/steps/StepAi.tsx
- deletions-reviewed: (none)

> Codex output, NOT verified truth. R0 requires the caller to confirm every
> `file:line` before acting on it. Archived so that SKIPPING the oracle is
> visible -- not so that its findings are trusted.

---

NO FINDINGS
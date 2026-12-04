# codex-oracle review -- 2026-12-04 10:53:59 +08:00

- mode: `review`
- scope: -Path .github/workflows/auto-repair-claude.yml, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/lib/repair-center/github.ts, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/lib/repair-center/__tests__/workflow-trigger-contract.test.ts, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/ops/repairs/RepairActions.tsx  <-- PARTIAL: does not satisfy the ORACLE gate
- target: `working tree (staged + unstaged + untracked)`
- context: Round 2 after fixing both round-1 findings: (1) the auto_repair label now counts only on the issues(opened) event; (2) the route test compares the whole whitespace-stripped mode expression.
Invariant: repair job <=> (issues event AND auto_repair label) OR (issue_comment AND marker AND author_association in OWNER/MEMBER/COLLABORATOR). Otherwise contents:read.
Report only a path where an analysis_only issue still reaches the repair job, or a test that passes with the gate removed. No new features.
- exit: 0 | elapsed: 75697ms | answer: 535B
- files-reviewed: .github/workflows/auto-repair-claude.yml, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/ops/repairs/RepairActions.tsx, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/lib/repair-center/__tests__/workflow-trigger-contract.test.ts, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/lib/repair-center/github.ts
- deletions-reviewed: (none)

> Codex output, NOT verified truth. R0 requires the caller to confirm every
> `file:line` before acting on it. Archived so that SKIPPING the oracle is
> visible -- not so that its findings are trusted.

---

FINDING 1: 測試可在修復工作繞過模式閘時通過
  file:line   -> lobster-factory/infra/hetzner-phase1-core/apps/next-admin/lib/repair-center/__tests__/workflow-trigger-contract.test.ts:121
  confidence  -> CONFIRMED
  scenario    -> 若工作條件被改成 `if: needs.route.outputs.mode == 'repair' || true`，`toContain` 仍通過；`analysis_only` Issue 也會啟動持有寫入權限的修復工作。
  why missed  -> 模式輸出採完整比對，但工作條件只檢查是否包含預期文字。

TOTAL: 1 findings
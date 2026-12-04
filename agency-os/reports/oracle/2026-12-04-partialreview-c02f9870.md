# codex-oracle review -- 2026-12-04 10:50:26 +08:00

- mode: `review`
- scope: -Path .github/workflows/auto-repair-claude.yml, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/lib/repair-center/github.ts, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/lib/repair-center/__tests__/workflow-trigger-contract.test.ts, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/ops/repairs/RepairActions.tsx  <-- PARTIAL: does not satisfy the ORACLE gate
- target: `working tree (staged + unstaged + untracked)`
- context: Change: auto-repair GitHub workflow gets a real analysis-only gate.
Invariant: a PR can be produced only if (a) the issue was opened with policy label auto_repair, or (b) the triggering comment contains /auto-repair-escalate AND its author_association is OWNER/MEMBER/COLLABORATOR. Otherwise the job token is contents:read, so no branch can be pushed.
Escalation = one GitHub write (a comment carrying both @claude and the marker). DB policy flip + revert-on-comment-failure in service.ts is unchanged.
Known/accepted: claude_args --allowedTools is not a gate (claude-code-action tag mode appends its own allowed tools). Issue labels can only be set by users with triage+ permission.
Review for: any path where an analysis_only issue still reaches the repair job; expression bugs in route.outputs.mode; test assertions that would pass with the gate removed. Do not propose new features.
- exit: 0 | elapsed: 89342ms | answer: 1196B
- files-reviewed: .github/workflows/auto-repair-claude.yml, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/ops/repairs/RepairActions.tsx, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/lib/repair-center/__tests__/workflow-trigger-contract.test.ts, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/lib/repair-center/github.ts
- deletions-reviewed: (none)

> Codex output, NOT verified truth. R0 requires the caller to confirm every
> `file:line` before acting on it. Archived so that SKIPPING the oracle is
> visible -- not so that its findings are trusted.

---

FINDING 1: 修復路由檢查的是留言當下的標籤，無法保證 Issue 建立時已有 `auto_repair`
  file:line   -> .github/workflows/auto-repair-claude.yml:36
  confidence  -> CONFIRMED
  scenario    -> Issue 建立時是 `analysis_only`；之後有人加上 `auto_repair` 標籤，再留言 `@claude`（沒有升級標記）→ `route` 仍輸出 `repair`，授予可推送分支的 token，違反「建立時有標籤或合格升級留言」的條件。
  why missed  -> `issue_comment` 事件提供的是當時的 Issue 標籤；程式把目前標籤當成建立時的政策證據。

FINDING 2: 路由測試無法偵測升級條件被放寬
  file:line   -> lobster-factory/infra/hetzner-phase1-core/apps/next-admin/lib/repair-center/__tests__/workflow-trigger-contract.test.ts:99
  confidence  -> CONFIRMED
  scenario    -> 把工作流程第 39–40 行的「標記 **且** 合格身分」改成「標記 **或** 合格身分」→ 第 99–104 行的斷言仍會通過，但無權限留言者只要貼上標記，就能讓分析 Issue 進入修復工作。
  why missed  -> 測試只查字串是否存在，沒有驗證運算子及整個布林條件的行為。

TOTAL: 2 findings
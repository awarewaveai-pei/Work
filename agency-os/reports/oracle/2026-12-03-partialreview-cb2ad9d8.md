# codex-oracle review -- 2026-12-03 01:10:38 +08:00

- mode: `review`
- scope: -Path lobster-factory/infra/hetzner-phase1-core/scripts/check-ci-green.sh  <-- PARTIAL: does not satisfy the ORACLE gate
- target: `working tree (staged + unstaged + untracked)`
- context: Fix: deploy CI gate waited 15 min and refused a commit whose CI was green. Root cause: GitHub runs list filtered by ?branch=main lagged a finished run by 30+ min while the unfiltered list had it (verified with curl both ways, 2026-12-03, f13c23fc0 run 46929135187). Change: drop the query filter, keep main runs by head_branch in node.
- exit: 0 | elapsed: 62956ms | answer: 756B
- files-reviewed: lobster-factory/infra/hetzner-phase1-core/scripts/check-ci-green.sh
- deletions-reviewed: (none)

> Codex output, NOT verified truth. R0 requires the caller to confirm every
> `file:line` before acting on it. Archived so that SKIPPING the oracle is
> visible -- not so that its findings are trusted.

---

FINDING 1: 非 main 執行紀錄可佔滿唯一查詢頁，讓已通過 CI 的 main commit 被拒絕部署  
  file:line   -> lobster-factory/infra/hetzner-phase1-core/scripts/check-ci-green.sh:68  
  confidence  -> CONFIRMED  
  scenario    -> 某工作流程的 main 執行已成功，但其後有 30 次符合該流程路徑的 PR 執行。查詢只取最新 30 筆；第 74 行再篩 `head_branch === "main"` 會得到空清單，第 85 行回報 `none`，第 101、117 行立即拒絕部署，不會在 15 分鐘內重查。四個受檢流程都啟用了 PR 觸發，例如 `.github/workflows/next-admin-test.yml:19`。  
  why missed  -> 修正聚焦於移除延遲的分支查詢，但 `per_page=30` 仍限制篩選前的結果。

TOTAL: 1 findings
# codex-oracle review -- 2026-12-04 18:57:00 +08:00

- mode: `review`
- scope: -Path mcp/claude-userlevel/hooks/rules/worktree-reparse-guard.js, tests/hooks/worktree-reparse-guard.test.mjs, mcp/claude-userlevel/hooks/runner.js  <-- PARTIAL: does not satisfy the ORACLE gate
- target: `working tree (staged + unstaged + untracked)`
- context: Incident 2026-12-04: 'for w in ...; do git worktree remove /d/Worktrees/Work/$w; done' passed the guard (segment 'do git ...' not recognised; $w target treated as missing) and git deleted through a node_modules junction, emptying D:\Work next-admin node_modules. Fix: (1) skip do/then/else before git; (2) any target containing $ % backtick glob chars or leading ~, or unresolvable (resolveTarget null), is blocked instead of passed. Invariant: the guard only lets through a literal path it actually inspected. Check: bypasses still possible (e.g. xargs, git -C, eval, quoting), false positives on normal literal paths, heredoc lines.
- exit: 0 | elapsed: 65616ms | answer: 473B
- files-reviewed: mcp/claude-userlevel/hooks/rules/worktree-reparse-guard.js, tests/hooks/worktree-reparse-guard.test.mjs
- deletions-reviewed: (none)

> Codex output, NOT verified truth. R0 requires the caller to confirm every
> `file:line` before acting on it. Archived so that SKIPPING the oracle is
> visible -- not so that its findings are trusted.

---

FINDING 1: 合法的字面路徑會被誤擋
  file:line   -> mcp/claude-userlevel/hooks/rules/worktree-reparse-guard.js:86
  confidence  -> CONFIRMED
  scenario    -> 工作樹目錄名為 `release$2026`，執行 `git worktree remove 'release$2026'`；單引號使 `$` 成為字面字元，但 `UNSEEN` 仍回傳封鎖，沒有檢查該目錄。
  why missed  -> 測試只涵蓋需要展開的變數，沒有涵蓋含特殊字元的合法字面路徑。

TOTAL: 1 findings
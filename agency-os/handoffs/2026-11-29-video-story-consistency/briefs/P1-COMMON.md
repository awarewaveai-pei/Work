# P1 worker common brief (batch 13). Card spec = ROADMAP.md line given in the card message.
Apps: VW=`lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/`, VS=`.../apps/video-service/`, NA=`.../apps/next-admin/`.

## Rules
- Read the existing logic first (`git log` on touched files); extend the existing module; no parallel module; no patch over a symptom. One invariant per card, stated in the commit.
- Own only your line's files (DISPATCH 批 13 table). Need another line's file → stop, report to supervisor.
- NO paid generation / paid API call. Need one → stop and report the cost; supervisor asks operator.
- Tests: only tests the card names or the code you change; gate-style like the neighbours (`tests/*.cjs`, VS pytest, NA `npm test` full suite if NA touched, `npx tsc --noEmit` for .ts). 不做無效益測試：只寫卡片／finding 點名的測試；突變只做在隱私／可見範圍／擦除／同意／擁有權的守衛，一個守衛一次。
- Review: `/codex-review` on your diff once; fix real findings; one more round max.
- Commit on your worktree branch (pathspec, message = root cause + verification, trailers `Next:` 繁中 / `System: video` / Co-Authored-By). Before reporting: `git fetch && git rebase origin/main`, tests green. Do NOT push to main, do NOT deploy (supervisor merges + deploys the batch).
- No WORKLOG/TASKS/DISPATCH edits (supervisor owns them).
- Comments: only traps a future reader hits, 1–3 lines.

## Report (the only output; 回報一律繁體中文, minimal)
CARD <id> | COMMIT <sha> | FILES <paths> | TESTS <cmd → result> | CODEX <verdict, fixed n> | RISKS <id-less bullets, each with what you did / why left> | PAID 0

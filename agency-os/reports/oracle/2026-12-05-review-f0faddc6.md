# codex-oracle review -- 2026-12-05 18:20:59 +08:00

- mode: `review`
- scope: whole repo
- target: `working tree (staged + unstaged + untracked)`
- context: Card I3 per-episode cost table: runSpent becomes the total of shared EpisodeSpine.runLedger rows (one spend rule for the budget stop and the page table); failed jobs that never billed now count zero (project-shot without finishing, quick-render never accepted by the main system) instead of the start quote
- exit: 0 | elapsed: 94003ms | answer: 816B
- files-reviewed: lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/backend/auto-run.cjs, lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/scripts/projects-0.js, lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/shared/episode-spine.js, lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/tests/gate.cjs, lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/tests/i3-cost-table.cjs
- deletions-reviewed: (none)

> Codex output, NOT verified truth. R0 requires the caller to confirm every
> `file:line` before acting on it. Archived so that SKIPPING the oracle is
> visible -- not so that its findings are trusted.

---

FINDING 1: A submission failure leaves its upfront quote in the cost table as “other spend.”
  file:line   -> lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/scripts/projects-0.js:1380
  confidence  -> CONFIRMED
  scenario    -> A fill step adds its quoted cost to `spentTwd` before submitting jobs (`backend/auto-run.cjs:81`). If submission throws, the run stops (`backend/auto-run.cjs:124-127`). The ledger has no billable job, but the stopped run is skipped by the recalculation loop (`backend/auto-run.cjs:151-156`). The table turns the stale quote into a positive “other” row, so a failed, unbilled attempt still appears to cost money.
  why missed  -> The tests give the table an already reconciled `spentTwd`; they do not exercise a step that stops during submission.

TOTAL: 1 findings
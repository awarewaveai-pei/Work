# codex-oracle review -- 2026-12-05 19:09:26 +08:00

- mode: `review`
- scope: -Path lobster-factory/sites/aware-wave-com/public-pages/apply-theme.php  <-- PARTIAL: does not satisfy the ORACLE gate
- target: `working tree (staged + unstaged + untracked)`
- context: (none given)
- exit: 0 | elapsed: 138080ms | answer: 1251B
- files-reviewed: lobster-factory/sites/aware-wave-com/public-pages/apply-theme.php
- deletions-reviewed: (none)

> Codex output, NOT verified truth. R0 requires the caller to confirm every
> `file:line` before acting on it. Archived so that SKIPPING the oracle is
> visible -- not so that its findings are trusted.

---

FINDING 1: The planned production cutover is blocked while both translation plugins are active.
  file:line   -> `lobster-factory/sites/aware-wave-com/public-pages/apply-theme.php:35`
  confidence  -> CONFIRMED
  scenario    -> The [cutover plan](</D:/Worktrees/aw-brand-site/agency-os/handoffs/2026-12-04-aware-wave-site-redesign/FALANG-PLAN.md:18>) installs Falang and runs `apply-theme.php` before deactivating TranslatePress. With both active, this guard exits before applying the Falang setup.
  why missed  -> The guard was checked in isolation from the deployment order it must support.

FINDING 2: Rollback leaves the WordPress site language changed.
  file:line   -> `lobster-factory/sites/aware-wave-com/public-pages/apply-theme.php:586`
  confidence  -> CONFIRMED
  scenario    -> Falang activation has set `WPLANG` to English, as the code records at line 560. Applying the script sets the default to `zh_TW`; rollback restores the backed-up options at lines 149–151, but `WPLANG` was never backed up. The site therefore remains in Chinese after a rollback meant to restore its pre-run state.
  why missed  -> The code assumes the intended site language is also the value that existed immediately before the script ran.

TOTAL: 2 findings
# codex-oracle review -- 2026-12-05 19:02:07 +08:00

- mode: `review`
- scope: -Path lobster-factory/sites/aware-wave-com/public-pages/apply-theme.php, lobster-factory/sites/aware-wave-com/public-pages/build-specs.mjs, lobster-factory/sites/aware-wave-com/public-pages/copy.json  <-- PARTIAL: does not satisfy the ORACLE gate
- target: `working tree (staged + unstaged + untracked)`
- context: (none given)
- exit: 0 | elapsed: 52647ms | answer: 643B
- files-reviewed: lobster-factory/sites/aware-wave-com/public-pages/apply-theme.php, lobster-factory/sites/aware-wave-com/public-pages/build-specs.mjs, lobster-factory/sites/aware-wave-com/public-pages/copy.json
- deletions-reviewed: (none)

> Codex output, NOT verified truth. R0 requires the caller to confirm every
> `file:line` before acting on it. Archived so that SKIPPING the oracle is
> visible -- not so that its findings are trusted.

---

FINDING 1: Rollback leaves translated WooCommerce page titles behind.
  file:line   -> lobster-factory/sites/aware-wave-com/public-pages/apply-theme.php:739
  confidence  -> CONFIRMED
  scenario    -> Falang is active and a WooCommerce page has an existing English title translation. Applying the theme overwrites its `_en_US_post_title` meta; rollback restores only the base `post_title` and does not restore or remove the translation, so the English page keeps the new title.
  why missed  -> The existing title backup covers `post_title`, while the newly added Falang meta writes have no matching backup or rollback path.

TOTAL: 1 findings
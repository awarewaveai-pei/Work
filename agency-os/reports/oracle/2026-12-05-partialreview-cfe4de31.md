# codex-oracle review -- 2026-12-05 12:23:19 +08:00

- mode: `review`
- scope: -Path lobster-factory/sites/aware-wave-com, lobster-factory/infra/hetzner-phase1-core/apps/wordpress/mu-plugins/aw-trp-document-title.php  <-- PARTIAL: does not satisfy the ORACLE gate
- target: `b6e49b06c..384a9f8d9`
- context: aware-wave.com (WordPress) My Account page redesign + English tab titles. write-pages.php adopts the WooCommerce account page (wc_get_page_id) into the managed pages: backup, marker, rollback. build-specs account() emits guests-only intro, members-only title, then [woocommerce_my_account]. apply-theme: Kadence account nav 'above' + mobile CSS. mu-plugin aw-trp-document-title.php loads the oracle plugin's existing Seo/TranslatedTitles.php copied beside it. Both are already LIVE. Look for: data loss on the account page (login/dashboard vanishing), rollback not restoring it, retire step drafting it, the mu-plugin fatal-erroring the site.
- exit: 0 | elapsed: 193394ms | answer: 631B
- files-reviewed: lobster-factory/infra/hetzner-phase1-core/apps/wordpress/mu-plugins/aw-trp-document-title.php, lobster-factory/sites/aware-wave-com/public-pages/HOW-TO-RUN.md, lobster-factory/sites/aware-wave-com/public-pages/apply-theme.php, lobster-factory/sites/aware-wave-com/public-pages/build-specs.mjs, lobster-factory/sites/aware-wave-com/public-pages/build-specs.test.mjs, lobster-factory/sites/aware-wave-com/public-pages/copy.json, lobster-factory/sites/aware-wave-com/public-pages/en.json, lobster-factory/sites/aware-wave-com/public-pages/pages.json, lobster-factory/sites/aware-wave-com/public-pages/translate-en.php, lobster-factory/sites/aware-wave-com/public-pages/write-pages.php
- deletions-reviewed: (none)

> Codex output, NOT verified truth. R0 requires the caller to confirm every
> `file:line` before acting on it. Archived so that SKIPPING the oracle is
> visible -- not so that its findings are trusted.

---

FINDING 1: `pending` can report no missing English while a page still displays Chinese.
  file:line   -> lobster-factory/sites/aware-wave-com/public-pages/translate-en.php:39
  confidence  -> CONFIRMED
  scenario    -> A Chinese string exists in `en.json`, but its TranslatePress database row is still untranslated because `apply` has not run after the entry was added. `pending` excludes the string solely because the key exists and prints `[]`, even though the English page still shows Chinese.
  why missed  -> The check compares collected strings with dictionary keys; it never checks the stored translation.

TOTAL: 1 findings
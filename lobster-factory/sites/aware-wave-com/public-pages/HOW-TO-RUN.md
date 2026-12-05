# aware-wave.com public pages

Sources: `copy.json` (every sentence, written by the copy model), next-admin `lib/portal/catalog.json` (tools),
`build-specs.mjs` (layout) -> `pages.json`. Pictures and logo: `../brand-assets/` (`make_logo.py` redraws the logo).

1. `node build-specs.mjs` then `node --test build-specs.test.mjs`.
2. Copy `public-pages/` and `brand-assets/` side by side into the `lobster-wordpress` container, then in `public-pages/`:
   `wp eval-file import-assets.php --user=<admin>` -> `wp eval-file apply-theme.php --user=<admin>` ->
   `wp eval-file write-pages.php publish --user=<admin>` -> `wp eval-file apply-theme.php --user=<admin>`
   (the second run fills the menus and sets the front page once the pages exist).
3. English (needs the TranslatePress plugin active; `apply-theme.php` sets its languages and the menu link):
   `wp eval-file translate-en.php apply --user=<admin>` writes `en.json`. Then open every `/en/...` page once and run
   `wp eval-file translate-en.php pending --user=<admin>`: it must print `[]`; anything it lists goes into `en.json`
   and `apply` runs again. A changed Chinese sentence is a new string, so rerun both after every `copy.json` change.
   `pending` also lists en.json strings the site does not show yet (run `apply`) and ones a person changed in
   TranslatePress' editor: `apply` keeps those, `pull` prints them, copy them into `en.json` (the site's wording wins).
   `pending` covers page text only; plugin text (WooCommerce buttons...) is English at source. The final check is the
   rendered `/en/` pages themselves: no Chinese characters outside proper names.
   Tab titles (`<title>`): free TranslatePress skips them; the mu-plugin `aw-trp-document-title.php` translates each
   part through the same dictionary (deploy two files: `lobster-factory/infra/hetzner-phase1-core/apps/wordpress/mu-plugins/aw-trp-document-title.php`
   and `lobster-factory/packages/oracle-wp-plugin/includes/Seo/TranslatedTitles.php` as `mu-plugins/aw-trp-document-title/TranslatedTitles.php`).
   A page name shown only in the tab title (e.g. 工具分類) shows up in `pending` too.
4. Undo: `wp eval-file write-pages.php rollback --user=<admin>` and `wp eval-file apply-theme.php rollback --user=<admin>`
   (English: deactivate TranslatePress; the Chinese site does not depend on it; tab titles: delete the mu-plugin's two files).

Needs wp-bridge >= 0.25.1 (bricks: new tab, section pictures, phone background). Every link opens in a new tab
through Kadence's / WordPress' own switches. Two exceptions: the site logo link (Kadence has no switch for it) and the
language link (English / 繁體中文), which swaps the same page to the other language in place.

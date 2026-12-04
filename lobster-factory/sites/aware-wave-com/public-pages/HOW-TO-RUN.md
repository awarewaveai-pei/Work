# aware-wave.com public pages

Sources: `copy.json` (every sentence, written by the copy model), next-admin `lib/portal/catalog.json` (tools),
`build-specs.mjs` (layout) -> `pages.json`. Pictures and logo: `../brand-assets/` (`make_logo.py` redraws the logo).

1. `node build-specs.mjs` then `node --test build-specs.test.mjs`.
2. Copy `public-pages/` and `brand-assets/` side by side into the `lobster-wordpress` container, then in `public-pages/`:
   `wp eval-file import-assets.php --user=<admin>` -> `wp eval-file apply-theme.php --user=<admin>` ->
   `wp eval-file write-pages.php publish --user=<admin>` -> `wp eval-file apply-theme.php --user=<admin>`
   (the second run fills the menus and sets the front page once the pages exist).
3. Undo: `wp eval-file write-pages.php rollback --user=<admin>` and `wp eval-file apply-theme.php rollback --user=<admin>`.

Needs wp-bridge >= 0.25.1 (bricks: new tab, section pictures, phone background). Every link opens in a new tab
through Kadence's / WordPress' own switches; the site logo link is the one exception (Kadence has no switch for it).

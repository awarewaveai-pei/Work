# Card 12 — U29 aware-wave.com public tool pages from catalog.json

回報操作者一律繁體中文。App N = `lobster-factory/infra/hetzner-phase1-core/apps/next-admin`. New folder S = `lobster-factory/sites/aware-wave-com/public-pages`.

## Decision
- Pages (aware-wave.com, theme Kadence): `/tools/` (all public tools, card grid), `/tools/<category>/` (one per category present), `/tools/<product-key>/` (intro page per public product). The front page is NOT touched (operator decides later).
- Data source only `N/lib/portal/catalog.json` (U26 export, `N/scripts/export-catalog.mjs`); only products where `isPublicProduct` holds (`N/lib/portal/catalog-index.ts:55`; the JSON already carries only what the export emits — reuse its rule, never re-implement it). No prices (prices live only in WooCommerce). Category display names from the existing vocabulary file used by the portal (`N/lib/portal/catalog-vocab.ts`), not retyped.
- Two pieces, same split as the proven oracle pattern (`agency-os/handoffs/2026-11-20-oracle-skills-supervisor/site-content/pages.php:1-10` data / `apply.php:1-60` writer):
  1. `S/build-specs.mjs`: catalog.json → `S/pages.json` = `{ pages: [{ path, title, blocks: [...] }] }`, where `blocks` are BlockLibrary specs (`lobster-factory/packages/wp-bridge-plugin/includes/Content/BlockLibrary.php:848` composePage input; brick names from `manifest()` :863-931: use `section`, `heading`, `paragraph`, `card`, `buttons`). Deterministic (sorted, no timestamps). Links: intro page → `/tools/<key>/`; "開始使用" button → `/my-account/`.
  2. `S/write-pages.php` (run `wp eval-file write-pages.php --user=<admin>` from S): reads pages.json; refuses unless theme is kadence and `BlockLibrary::composePage` + `KadenceValidator::validate` (`lobster-factory/packages/wp-bridge-plugin/includes/Validation/KadenceValidator.php:36`) exist; for each page: composePage → validate (any unknown brick or validator error → abort whole run, nothing written) → find page by path (`get_page_by_path`) → update (old content kept as revision) or create as **draft**; marks pages it manages with post meta `_aw_public_pages=1` and never touches pages without it; `rollback` arg trashes pages it created and restores updated ones from a backup option `aw_public_pages_backup` (same idea as oracle apply.php).
- Parent pages: `/tools/` is parent of category and intro pages (create in order).

## Constraints
- No block markup hand-written anywhere (operator rule: BlockLibrary bricks only, palette tokens for colours). Missing brick → stop and report; do not add one in this card.
- New pages are created as draft; publishing is the operator's step.
- Do not edit the oracle files, the bridge plugin, or next-admin source.

## Files
- `S/build-specs.mjs`, `S/build-specs.test.mjs`, `S/pages.json` (generated, committed), `S/write-pages.php`, `S/HOW-TO-RUN.md` (5 lines: how to run, rollback).

## Acceptance
- `S/build-specs.test.mjs` (node:test): (1) running twice gives byte-identical pages.json; (2) a product failing isPublicProduct in a fixture catalog never appears on any page; (3) every brick `type` used is in the BlockLibrary manifest list (parse the names from BlockLibrary.php manifest()).
- `node --test lobster-factory/sites/aware-wave-com/public-pages/build-specs.test.mjs` green.
- Report: commit hash + FILES/TESTS/RISKS lines only.

## Decision made
- Category and product keys can collide under `/tools/<x>/`. Keep product intro pages at `/tools/<product-key>/`; category pages move to `/tools/category/<category>/` (parent `/tools/`; `/tools/category/` itself is not a page). Supervisor 2026-12-03.
- WordPress nested paths need a real parent: create `/tools/category/` as a managed page too (draft like the rest, `_aw_public_pages=1`), content = a list of the category pages (same bricks). Supervisor 2026-12-03.
- Filenames changed: the writer is `S/write-pages.php`, the notes `S/HOW-TO-RUN.md` (the session-edit guard flagged the generic names apply.php/README.md as held elsewhere). Supervisor 2026-12-03.

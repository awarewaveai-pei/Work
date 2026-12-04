# codex-oracle review -- 2026-12-04 11:03:11 +08:00

- mode: `review`
- scope: -Path lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/ai-models/MeasuredRuns.tsx, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/ai-models/LocalImageModes.tsx, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/ai-models/__tests__/bakeoff-pages.test.ts, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/ai-models/bakeoff-pages.ts, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/lib/tarot/model-specs.ts, scripts/sync-model-bakeoff-pages.mjs, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/globals.css  <-- PARTIAL: does not satisfy the ORACLE gate
- target: `working tree (staged + unstaged + untracked)`
- context: not a fix: measured page local-image redesigned -- the iframe page is gone (build_local_image_page.cjs, local-image-bakeoff.html, content/model-bakeoff/local-image/index.html deleted); runs.json + img copied into the app by sync-model-bakeoff-pages.mjs and drawn natively (LocalImageModes.tsx) with each scene prompt above its pictures, collapsible per mode; banner laptop runs moved to their own sub-tab banner-local as picture cards with the prompt each run was sent
- exit: 0 | elapsed: 97410ms | answer: 613B
- files-reviewed: lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/ai-models/LocalImageModes.tsx, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/ai-models/MeasuredRuns.tsx, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/ai-models/__tests__/bakeoff-pages.test.ts, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/ai-models/bakeoff-pages.ts, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/globals.css, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/lib/tarot/model-specs.ts, scripts/sync-model-bakeoff-pages.mjs
- deletions-reviewed: (none)

> Codex output, NOT verified truth. R0 requires the caller to confirm every
> `file:line` before acting on it. Archived so that SKIPPING the oracle is
> visible -- not so that its findings are trusted.

---

FINDING 1: Required data and picture files are absent from the tracked change.
  file:line   -> lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/ai-models/LocalImageModes.tsx:4
  confidence  -> CONFIRMED
  scenario    -> Commit the change as currently tracked: `runs.json` and the new `public/guides/` pictures are untracked. The next-admin build cannot resolve the JSON import; the picture URLs also have no deployed files. `git ls-files` confirms these paths are not tracked.
  why missed  -> The files exist locally, so the sync check and local rendering can pass.

TOTAL: 1 findings
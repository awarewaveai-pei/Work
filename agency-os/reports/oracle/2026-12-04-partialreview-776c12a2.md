# codex-oracle review -- 2026-12-04 01:09:11 +08:00

- mode: `review`
- scope: -Path lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/api/internal/video/workbench/scene-image/route.ts, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/api/internal/video/workbench/scene-image/route.test.ts, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/lib/content/blocks/video-pipeline.ts  <-- PARTIAL: does not satisfy the ORACLE gate
- target: `working tree (staged + unstaged + untracked)`
- context: Round 3 of G4 (scene-image references). Invariants: (1) nothing reaches a paid model unless every reference is a real PNG/JPEG/WebP (signature checked) within count limit for that model -- 400 before upload; (2) every R2 key stored for a call is deleted on every exit path (finally), and a delete that fails is logged (cleanupVideoInputKeys now warns on {ok:false} or throw) -- shared helper, so the staff video pipeline gains the log too; (3) the chosen model is never swapped. Round 2 findings fixed: delete failure logged; non-image bytes refused. Report only real remaining bugs.
- exit: 0 | elapsed: 50085ms | answer: 755B
- files-reviewed: lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/api/internal/video/workbench/scene-image/route.test.ts, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/api/internal/video/workbench/scene-image/route.ts, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/lib/content/blocks/video-pipeline.ts
- deletions-reviewed: (none)

> Codex output, NOT verified truth. R0 requires the caller to confirm every
> `file:line` before acting on it. Archived so that SKIPPING the oracle is
> visible -- not so that its findings are trusted.

---

FINDING 1: A file containing only an image signature passes validation and can reach a paid model.
  file:line   -> `lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/api/internal/video/workbench/scene-image/route.ts:37`
  confidence  -> CONFIRMED
  scenario    -> Send `nano-banana-2` an eight-byte PNG signature as a data URL. `isImage` accepts it, the route uploads it, and `generateTarotImage` can place a credit hold before sending the reference to the provider (`lib/tarot/image-gen.ts:713–715`). The bytes are not a decodable PNG, so the stated “real image before paid model” check fails.
  why missed  -> The new test uses that same eight-byte signature as its successful PNG fixture, so it reinforces the gap.

TOTAL: 1 findings
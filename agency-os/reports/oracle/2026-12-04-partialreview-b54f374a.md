# codex-oracle review -- 2026-12-04 19:36:41 +08:00

- mode: `review`
- scope: -Path lobster-factory/infra/hetzner-phase1-core/apps/next-admin/lib/crm/low-points.ts, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/lib/crm/__tests__/low-points.test.ts, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/api/internal/crm, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/lib/schedules/host-jobs.ts, lobster-factory/infra/hetzner-phase1-core/scripts/cron.d/awarewave-schedules, lobster-factory/packages/aware-wave-store-plugin, lobster-factory/packages/wp-bridge-plugin/includes/Content/BlockLibrary.php, lobster-factory/sites/aware-wave-com/public-pages/apply-theme.php, lobster-factory/sites/aware-wave-com/public-pages/build-specs.mjs, lobster-factory/sites/aware-wave-com/public-pages/write-pages.php, lobster-factory/sites/aware-wave-com/public-pages/import-assets.php  <-- PARTIAL: does not satisfy the ORACLE gate
- target: `working tree (staged + unstaged + untracked)`
- context: aware-wave.com post-trial-application flow: Fluent trial form redirects to /start/; FluentCRM automations (trial 3 emails, day-5 reminder only without tag aw-verified-member; low-points email on tag add) imported as drafts by apply-theme.php; store plugin 1.6.4 CrmMemberTag tags verified members; next-admin hourly sweep tags/untags 点数快用完 below 20 credits via wp-bridge managed_tag_prefix. Also fixes root cause: Fluent CRM feeds were written to an option FluentCRM never reads (_fluentform_fluentcrm_feeds) so contact forms never reached FluentCRM.
- exit: 0 | elapsed: 65819ms | answer: 11B
- files-reviewed: lobster-factory/infra/hetzner-phase1-core/apps/next-admin/lib/schedules/host-jobs.ts, lobster-factory/infra/hetzner-phase1-core/scripts/cron.d/awarewave-schedules, lobster-factory/packages/aware-wave-store-plugin/aware-wave-store.php, lobster-factory/packages/aware-wave-store-plugin/includes/StoreModule.php, lobster-factory/packages/wp-bridge-plugin/includes/Content/BlockLibrary.php, lobster-factory/sites/aware-wave-com/public-pages/apply-theme.php, lobster-factory/sites/aware-wave-com/public-pages/build-specs.mjs, lobster-factory/sites/aware-wave-com/public-pages/import-assets.php, lobster-factory/sites/aware-wave-com/public-pages/write-pages.php, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/api/internal/crm/low-points/route.ts, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/lib/crm/__tests__/low-points.test.ts, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/lib/crm/low-points.ts, lobster-factory/packages/aware-wave-store-plugin/includes/CrmMemberTag.php, lobster-factory/packages/aware-wave-store-plugin/tests/CrmMemberTagTest.php
- deletions-reviewed: (none)

> Codex output, NOT verified truth. R0 requires the caller to confirm every
> `file:line` before acting on it. Archived so that SKIPPING the oracle is
> visible -- not so that its findings are trusted.

---

NO FINDINGS
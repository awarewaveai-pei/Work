# WordPress Managed Plugin Updates

> **Owner file** — managed WordPress plugin update policy and runbook.
> **Last updated**: 2026-12-05 (U2, soulful content program: one engine = the host gate; local script retired)
> **Engine**: `lobster-factory/infra/hetzner-phase1-core/scripts/aw-hosting-gate.sh` `site-wp <slug> plugin-update <plugin> [license-gated]`
> **Caller**: next-admin `POST /api/ops/clients/<org>/wp-update?wave=wave1|wave2|wave3` (client page 維護 tab, Wave buttons)
> **Lists**: DB `organizations.metadata.client_config` — `host_slug`, `waves`, `license_gated` (the only copy)

---

## 1. Purpose

Update WordPress plugins on managed sites without a staging copy: every plugin is backed up, updated, health-checked and
rolled back on failure, one at a time, by one engine on the host.

## 2. Architecture

```
client page Wave button
  └── next-admin wp-update route (SSE log; reads client_config.waves / license_gated / host_slug)
        └── one SSH call per plugin, forced command aw-hosting-gate.sh (I3: next-admin holds no host shell)
              site-wp <host_slug> plugin-update <plugin> [license-gated]
              health before → DB export → plugin-dir snapshot → wp plugin update → health after
              → on failure: plugin dir + DB restored, object cache flushed → state rolled_back
Tier 2: MainWP (mainwp.aware-wave.com) + WPvivid — inventory and off-site backup only (§7)
```

Retired 2026-12-05: `scripts/update-client-wp-plugins.ps1` and the wave/licence lists in
`tenants/*/core/wp-update-config.json`. The gate's key is accepted only from the container network
(`from="172.16.0.0/12"`, gate header), so a laptop script could only run with a second host-shell key — the exact thing I3 forbids.
Old reports stay in `agency-os/reports/wp-updates/`.

## 3. Running a wave

Client page → 維護 → Wave 1 / 2 / 3 (shown when `client_config.platform = wordpress` and `host_slug` is set).
Server-to-server: `POST /api/ops/clients/<org-slug>/wp-update?wave=wave1` with `X-Ops-Sync-Key`.
The result lands in `organizations.metadata.wp_update_latest` and `ops_action_runs` (`ops.maintenance.wp-plugin-update`).

## 4. Wave rules

| Wave | Risk | Typical plugins |
|------|------|-----------------|
| wave1 | High | Auth cores, ecommerce, plugins with CVE history |
| wave2 | Medium | Cache, URL structure, form/email cores |
| wave3 | Low | SEO, analytics, minor utilities |

Every wave: plugins in list order, one gate call each.

| Gate answer | Recorded as | Wave |
|---|---|---|
| `updated` | updated | continues |
| `unchanged` (no update, or wp-cli installed nothing) | unchanged | continues |
| `refused` (in `license_gated`, or a new version with no download package) | skipped_license — update it in wp-admin | continues |
| `rolled_back` | failed | **stops** |
| gate failure / timeout (10 min, `PLUGIN_UPDATE_TIMEOUT_MS`) | failed | **stops** — exit 3 can mean the restore itself failed; a timeout leaves the host still working |
| operator presses stop | — (the plugin at the gate finishes) | **stops** — no further plugin sent; recorded `aborted` |

**Never in a wave** (manual, with client notice): `fluent-smtp` (transactional email), `fluent-crm` (email marketing core),
any plugin with a pending DB schema migration.

## 5. Per-site setup

1. The site is on ks-aw-01 and known to the gate:
   - built by the site flow → already in `/etc/awarewave/sites.d/<slug>.json`;
   - hand-built (e.g. soulful) → on the host, as root: `register-existing-site.sh --slug <slug> --domain <domain> --compose-dir <dir> --db-name <db> --port <port>` (dry run), then the same with `--apply` → `/etc/awarewave/sites-adopted.d/<slug>.json` (format: `scripts/templates/client-wp/render.sh` "Adopted sites").
2. Host switch `/etc/default/aw-hosting-gate.local` has `AW_SITE_WP_SUBVERBS=plugin-update` (opens only this sub-verb; `AW_SITE_VERBS=on` would open every site-* verb) — `lobster-factory/docs/hosting/CLIENT_SITE_FLOW.md` §2-1.
3. `client_config.host_slug = <slug>`, `waves.wave1|2|3 = [...]`, `license_gated = [...]` (edit the org's metadata; no repo copy).

## 6. What the gate does (rollback details)

`aw-hosting-gate.sh` `plugin-update` branch (comments there are the spec):
- refuses without touching anything: plugin not installed, update lookup failed, site unhealthy before, `license-gated`, no package;
- DB export `<site dir>/pre-plugin-update.sql.gz` and plugin snapshot `pre-plugin-update.tgz` (0600, latest only; site dir = `/root/sites/<slug>` or the adopted `compose_dir`);
- health = `/` and `/wp-json/` on the site's loopback port with its Host header (200/301/302; `/` may stay 503 only if it was the under-construction page before);
- an update that failed without changing the plugin's files leaves the DB alone (exit 3); any other failure restores files, DB and object cache — writes made after the export are lost, the detail says so.
Behaviour tests: `lobster-factory/infra/hetzner-phase1-core/tests/host-scripts/hosting-gate-site.test.sh`.

## 7. Tier 2: MainWP Dashboard + WPvivid

Primary dashboard: `https://mainwp.aware-wave.com/wp-admin/admin.php?page=Extensions-Wpvivid-Backup-Mainwp`.
MainWP = site inventory, plugin visibility, client-site sync; WPvivid = off-site backup proof. No update automation runs
through MainWP (no API code in the repo, no per-plugin health check or rollback). Backup gate owner:
`agency-os/docs/operations/MAINWP_WPVIVID_CLIENT_BACKUP_RUNBOOK.md`.

## 8. Related Documents

- `agency-os/handoffs/2026-12-05-soulful-content-program/DESIGN.md` §5 D1/D2 — why one engine, why the lists live in DB
- `tenants/company-soulful-expression/core/ENVIRONMENT_REGISTRY.md` — environment SSOT
- `tenants/company-soulful-expression/core/BACKUP_RESTORE_PROOF.md` — backup records
- `tenants/company-soulful-expression/projects/2026-011-existing-site-handover-soulful/10_DISCOVERY.md` — plugin risk baseline
- `agency-os/docs/operations/MAINWP_WPVIVID_CLIENT_BACKUP_RUNBOOK.md` — MainWP + WPvivid backup gate

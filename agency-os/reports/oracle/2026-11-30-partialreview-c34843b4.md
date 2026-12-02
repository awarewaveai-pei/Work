# codex-oracle review -- 2026-11-30 08:53:48 +08:00

- mode: `review`
- scope: whole repo
- target: `9fec11dbf..edb1c1cf0`
- context: Billing fix: video workbench usage reported by a client member must be enforced (real debit), not shadowed. service-usage billingActor looks up the signed user id's account; client of the same org -> actor client:<org>:<user> (modeFor enforces); staff/unknown -> video:<user>; other org client -> 403; lookup failure -> 503 no debit. Check: user id truly signed by next-admin (cannot be spoofed by the service), no double debit vs issuer (issuer.ts) that already enforces at license time, idempotency by jobId, staff unaffected.
- exit: 0 | elapsed: 239976ms | answer: 11B
- files-reviewed: lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/api/internal/video/workbench/usage/route.test.ts, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/lib/entitlements/can.ts, lobster-factory/infra/hetzner-phase1-core/apps/next-admin/lib/entitlements/service-usage.ts
- deletions-reviewed: (none)

> Codex output, NOT verified truth. R0 requires the caller to confirm every
> `file:line` before acting on it. Archived so that SKIPPING the oracle is
> visible -- not so that its findings are trusted.

---

NO FINDINGS
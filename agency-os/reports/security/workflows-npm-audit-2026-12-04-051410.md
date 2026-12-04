# Workflows npm audit report

- Generated UTC: 2026-12-04T05:14:10.986Z
- Path: `lobster-factory/packages/workflows`
- Total: 7
- Critical: 0
- High: 3
- Moderate: 4
- Low: 0

## Findings

- `@hono/node-server`: severity=`moderate`, direct=`false`, fixAvailable=`true`, via=@hono/node-server (1243661), @hono/node-server (1246358), @hono/node-server (1250777)
- `giget`: severity=`high`, direct=`false`, fixAvailable=`true`, via=tar
- `hono`: severity=`moderate`, direct=`false`, fixAvailable=`true`, via=hono (1246368), hono (1246369), hono (1246373), hono (1246374), hono (1250776)
- `minimatch`: severity=`moderate`, direct=`false`, fixAvailable=`true`, via=minimatch (1244623), minimatch (1251034)
- `qs`: severity=`moderate`, direct=`false`, fixAvailable=`true`, via=qs (1243687)
- `tar`: severity=`high`, direct=`false`, fixAvailable=`true`, via=tar (1251052), tar (1251100), tar (1251101), tar (1251102), tar (1251103), tar (1251104), tar (1251105), tar (1251106), tar (1251107), tar (1251110), tar (1251111), tar (1251112), tar (1251113), tar (1251114), tar (1251115), tar (1251116), tar (1251117), tar (1251118), tar (1251319), tar (1251320)
- `trigger.dev`: severity=`high`, direct=`true`, fixAvailable=`true`, via=minimatch, tar

## Override health

- STALE OVERRIDE `@hono/node-server`: pinned `^2.1.0` but advisory covers `1.19.10 - 2.1.5` — raise the floor above that range.
- STALE OVERRIDE `hono`: pinned `^4.13.7` but advisory covers `<=4.13.15` — raise the floor above that range.
- STALE OVERRIDE `qs`: pinned `^6.15.4` but advisory covers `6.7.0 - 6.16.0` — raise the floor above that range.
- STALE OVERRIDE `tar`: pinned `^7.5.22` but advisory covers `<=8.0.1` — raise the floor above that range.
- NOT OVERRIDDEN `minimatch`: advisory covers `7.0.0 - 11.0.7` — add an override if upstream has not bumped it.

## Exposure split

- Shipped dependencies (`npm audit --omit=dev`) high+critical: **0**
- High/critical advisories with their own CVE: **19** (tar, tar, tar, tar, tar, tar, tar, tar, tar, tar, tar, tar, tar, tar, tar, tar, tar, tar, tar)

- UNACKNOWLEDGED `tar` GHSA-25mm-r35j-6hgm (advisory 1251052, range `>=7.5.22 <8.0.0`): fix it, or record a dated acceptance in security-acknowledgements.json.
- UNACKNOWLEDGED `tar` GHSA-mhqm-9wj8-w7r4 (advisory 1251100, range `<8.0.0`): fix it, or record a dated acceptance in security-acknowledgements.json.
- UNACKNOWLEDGED `tar` GHSA-jmj2-9c5q-vw73 (advisory 1251101, range `>=7.5.5 <8.0.0`): fix it, or record a dated acceptance in security-acknowledgements.json.
- UNACKNOWLEDGED `tar` GHSA-hqgx-p3r3-2cfg (advisory 1251102, range `<8.0.0`): fix it, or record a dated acceptance in security-acknowledgements.json.
- UNACKNOWLEDGED `tar` GHSA-gvrf-jx37-rjv5 (advisory 1251103, range `<8.0.0`): fix it, or record a dated acceptance in security-acknowledgements.json.
- UNACKNOWLEDGED `tar` GHSA-6wwr-g865-f46r (advisory 1251104, range `>=7.5.22 <8.0.0`): fix it, or record a dated acceptance in security-acknowledgements.json.
- UNACKNOWLEDGED `tar` GHSA-4pf9-5fpx-xmr6 (advisory 1251105, range `>=7.5.5 <8.0.0`): fix it, or record a dated acceptance in security-acknowledgements.json.
- UNACKNOWLEDGED `tar` GHSA-3wwj-8j6r-q339 (advisory 1251106, range `>=7.5.5 <8.0.0`): fix it, or record a dated acceptance in security-acknowledgements.json.
- UNACKNOWLEDGED `tar` GHSA-98v3-7xjr-fg83 (advisory 1251107, range `>=7.5.22 <8.0.0`): fix it, or record a dated acceptance in security-acknowledgements.json.
- UNACKNOWLEDGED `tar` GHSA-wpwg-r92p-fjjh (advisory 1251110, range `<8.0.0`): fix it, or record a dated acceptance in security-acknowledgements.json.
- UNACKNOWLEDGED `tar` GHSA-rgjp-p5j7-w36x (advisory 1251111, range `>=7.5.0 <8.0.0`): fix it, or record a dated acceptance in security-acknowledgements.json.
- UNACKNOWLEDGED `tar` GHSA-qv2w-fc3h-pm27 (advisory 1251112, range `<8.0.0`): fix it, or record a dated acceptance in security-acknowledgements.json.
- UNACKNOWLEDGED `tar` GHSA-mpg7-vg3p-wc3m (advisory 1251114, range `<8.0.0`): fix it, or record a dated acceptance in security-acknowledgements.json.
- UNACKNOWLEDGED `tar` GHSA-ffhw-4r4q-5cwv (advisory 1251115, range `<8.0.0`): fix it, or record a dated acceptance in security-acknowledgements.json.
- UNACKNOWLEDGED `tar` GHSA-7c32-79xj-j3jp (advisory 1251116, range `<8.0.2`): fix it, or record a dated acceptance in security-acknowledgements.json.
- UNACKNOWLEDGED `tar` GHSA-72fp-85cc-g945 (advisory 1251117, range `>=7.5.22 <8.0.0`): fix it, or record a dated acceptance in security-acknowledgements.json.
- UNACKNOWLEDGED `tar` GHSA-ph3c-p786-j4rp (advisory 1251118, range `>=7.0.0 <7.5.24`): fix it, or record a dated acceptance in security-acknowledgements.json.
- UNACKNOWLEDGED `tar` GHSA-xm6h-2993-3ch9 (advisory 1251319, range `<8.0.0`): fix it, or record a dated acceptance in security-acknowledgements.json.
- UNACKNOWLEDGED `tar` GHSA-9hmx-4f52-v64x (advisory 1251320, range `<8.0.0`): fix it, or record a dated acceptance in security-acknowledgements.json.

- Gate verdict: **toolchain** (shipped = hard fail; toolchain = unacknowledged or expired; pass = nothing outstanding)

## Remediation playbook

1. Bump the direct deps first: `npm install @trigger.dev/sdk@<latest> @trigger.dev/build@<latest> trigger.dev@<latest> --save-exact` (keep all three in lockstep). Re-audit — some transitives clear natively.
2. For whatever remains, raise the `overrides` floor to a patched version **inside the same major** (`npm view <pkg> versions`). Same-major keeps the override semver-safe.
3. `npm install && npm audit` — target `high=0`. Then `npm test`.
4. Never take npm's `--force` suggestion here: it 'fixes' the tree by downgrading trigger.dev 4.x to 1.0.8, which destroys the SDK generation this package is built on.
5. Repo-only fixes do not protect production — the workflows must be redeployed to the EU Trigger.dev instance for the new tree to take effect.

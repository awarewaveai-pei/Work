# Card 13 — U35 buyout installs: the data behind the 「買斷」 label

回報操作者一律繁體中文。App = `lobster-factory/infra/hetzner-phase1-core/apps/next-admin`（below: N）。

## Decision
- Spec: blueprint `agency-os/handoffs/2026-11-22-platform-membership-ux/PLATFORM-UX-BLUEPRINT-20261122.md:474` (card row 「買斷 | 買斷 | 前往我的網站（連到客戶自己的網域） | 網域」) and `:522` (「已購買 → 買斷授權…目前沒有資料表」); ADR `agency-os/docs/architecture/decisions/017-entitlements-and-self-hosted-modules.md:108` §5.
- Scope = a staff-kept record of an install that exists on a customer's own host. It does NOT install anything, sign licence files or touch provisioning (ADR 017 §5 順序 5 is later work).
- **Copy the shape of the operations axis exactly** (0178 + `N/lib/entitlements/operations.ts` + `N/app/api/ops/clients/[slug]/operations/route.ts` + `N/app/(shell)/ops/clients/[slug]/OperationsCard.tsx`). Read those four first; same auth, same root-account rule, same products.ts validation, same audit style.
- Migration `lobster-factory/packages/db/migrations/0187_buyout_installs.sql` + `.down.sql` (last applied 0186):
  - `buyout_installs(organization_id uuid not null references organizations(id) on delete restrict, product_key text not null check(length(btrim)>0), domain text not null, installed_on date not null, updates_until date null, retired_at timestamptz null, created_at timestamptz not null default now(), created_by text not null check(length(btrim)>0), updated_by text …)`; primary key `(organization_id, product_key)` — one record per root account and product; retiring sets `retired_at`, re-registering clears it (upsert). No delete from the app.
  - `domain` check: lowercase bare hostname only, regex `^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$`, no scheme, path, port or spaces. The app builds the link as `https://<domain>/` — never stores or renders a stored URL.
  - Same root customer/test account trigger as 0178 (own function name). RLS on, service_role only, same grants/revokes as 0178. No data written.
- `N/lib/entitlements/buyouts.ts`: `liveBuyouts(rootOrgId)` (retired_at is null), `setBuyout(...)`, `retireBuyout(...)`; product_key checked against `N/lib/portal/products.ts`; domain normalised (trim, lowercase, strip one trailing dot) then checked with the same regex as the SQL (one exported constant, test asserts it equals the migration's).
- Staff API `N/app/api/ops/clients/[slug]/buyouts/route.ts` (GET / PUT / DELETE=retire), same guards as the operations route; a client caller → 403.
- Staff UI: `N/app/(shell)/ops/clients/[slug]/BuyoutsCard.tsx` on the 帳務 tab next to OperationsCard (`BillingTab.tsx`): list of live records (產品、網域、安裝日、可更新到), add form (product = visible buttons, no dropdown; domain; dates), 「停用」 per row. Theme: globals classes + tokens only, zero hex.
- Label: `N/lib/entitlements/right-label.ts` — new optional input `buyout?: { domain: string } | null`; checked **before** the `door === "not_held"` branch (a buyout product is not held online): `L("S19", "買斷", "裝在你自己的主機：<domain>", "gray", "前往我的網站")`. Add S19 to the right-label tests. No other state changes.
- Launcher `N/app/portal/launcher/page.tsx`: read `liveBuyouts` for the billing account once; a product with a live buyout shows the S19 card, its action links to `https://<domain>/` (new tab, `rel="noopener noreferrer"`). A failed read = no buyout cards and the rest of the page as today (never a 500).
- Member tags `N/lib/entitlements/member-tags.ts`: add Way `"buyout"` with label 「買斷」 from a live buyout record (read in `member-tags-reads.ts` next to operations); remove the 「買斷 is not computed here (U35)」 comment.

## Constraints
- No change to auth, middleware, tenant-guard, can(), wallet, payments.
- Do not apply the migration anywhere (operator applies it: High).
- No licence, install_id, signing or registry fields: they belong to the install phase.

## Files
- `lobster-factory/packages/db/migrations/0187_buyout_installs.sql`, `0187_buyout_installs.down.sql`
- `N/lib/entitlements/buyouts.ts`, `N/lib/entitlements/__tests__/buyouts.test.ts`
- `N/app/api/ops/clients/[slug]/buyouts/route.ts`, `route.test.ts`
- `N/app/(shell)/ops/clients/[slug]/BuyoutsCard.tsx`, `BillingTab.tsx`, `page.tsx` (only if the data must be passed like OperationsCard)
- `N/lib/entitlements/right-label.ts` (+ its test), `N/app/portal/launcher/page.tsx`
- `N/lib/entitlements/member-tags.ts`, `member-tags-reads.ts` (+ their tests)
- `N/lib/entitlements/__tests__/import-boundary.test.ts` only if the new module must be listed there

## Acceptance
- Tests only these: (1) client caller → 403 on PUT/DELETE; (2) unknown product_key → 400; (3) domain `https://x.com`, `x.com/a`, `javascript:alert(1)`, `X.COM.` → first three 400, last stored as `x.com`; (4) retire then re-register → one live row; (5) right-label: buyout input → S19 even when `door: "not_held"`; (6) member-tags: live buyout → way 「買斷」; retired → not; (7) regex constant equals the one in the migration.
- One mutation: drop the client-403 guard → test (1) red, restore → green; say so in the report.
- `npx tsc --noEmit` green; the touched test files green.
- Report: commit hash + FILES/TESTS/RISKS lines only.

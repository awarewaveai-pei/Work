# Card 14 — U30 search with no result: the 「告訴我們你想做什麼」 form, a record, a monthly list for staff

回報操作者一律繁體中文。App = `lobster-factory/infra/hetzner-phase1-core/apps/next-admin`（below: N）。

## Decision
- Spec: blueprint `agency-os/handoffs/2026-11-22-platform-membership-ux/PLATFORM-UX-BLUEPRINT-20261122.md:310-311` (§3.6 ④ form, event `search_no_result`, monthly list 「新增同義詞或新工具」) and `:783` (`q` without personal data, truncated). ①②③ of §3.6 already exist in `N/app/SearchBox.tsx` (`noResultHelp`). ⑤ 聯絡 is dropped: aware-wave.com has no contact page; the form is the way to reach us.
- Storage is our own database, NOT PostHog: the query is typed by a person and `N/lib/analytics.ts:26-27` forbids query strings in analytics. Copy the shape of U20 favorites exactly (0186 + `N/lib/portal/favorites.ts` + `N/app/portal/api/favorites/route.ts` + its test): same owner rule (`requireClientOrg`, `x-ops-user-id`), same service client, same 401/403/503 answers.
- Migration `lobster-factory/packages/db/migrations/0188_search_gaps.sql` + `.down.sql` (header comment + rollback line like 0186):
  - `search_gaps(id bigint generated always as identity primary key, kind text not null check (kind in ('no_result','request')), user_id uuid not null references profiles(id) on delete cascade, organization_id uuid not null references organizations(id) on delete cascade, product_key text null, query text not null check (length(query) between 1 and 60), message text null check (message is null or length(message) between 1 and 500), day date not null default current_date, created_at timestamptz not null default now())`; check `(kind = 'request') = (message is not null)`.
  - Partial unique index `(user_id, query, day) where kind = 'no_result'` (one row per person, query and day). Index on `(day)`.
  - RLS on; same revokes/grants as 0186 (service_role: select, insert only). No data written.
- `N/lib/portal/search-gaps.ts`:
  - `normalizeGapQuery(raw)`: trim, collapse spaces, lowercase, cut to 60 chars; returns `null` when empty or when it looks like personal data (`@`, `http`, or 6+ digits in a row). A `null` query is never stored.
  - `recordNoResult(db, owner, { query, productKey })`: insert, on conflict do nothing.
  - `addRequest(db, owner, { query, message, productKey })`: message trimmed, 1–500 chars; at most 5 requests per person per day (count first) → `"too_many"`.
  - `gapsReport(db, monthStart)`: for one calendar month (Taiwan time): no-result queries with the number of distinct people, most first, top 50; and every request (date, product, query, message). No user ids, names or emails in the report.
  - `productKey` must be a key in `N/lib/portal/products.ts` or null.
- Member API `N/app/api/search-gaps/route.ts` (NOT under /portal/api: the search box lives only in the staff frame and on product doors (`N/app/PlatformFrame.tsx:129,180`), and a product door 404s `/portal/api/*` (`N/lib/portal/doors.ts:115`)). Add `"/api/search-gaps"` to `PLATFORM_APIS` (`N/lib/portal/doors.ts:66`) with a one-line reason in the comment above it — that list is the existing way to serve one API on every door; middleware itself is not edited. Owner = `requireClientOrg` + `x-ops-user-id` as favorites; `productKey` = the door's product from the `x-forwarded-host`/door (not trusted from the body; body value ignored): `POST { kind: "no_result" | "request", query, message?, productKey? }`. 400 on bad input, 429 on `too_many`, 204/200 on success.
- `N/app/SearchBox.tsx`: new optional prop `report?: { productKey: string | null }`; `N/app/PlatformFrame.tsx` passes it only on a product door AND only when `tenant.userKind === "client"` (staff on a door get no form, nothing recorded); never in the staff frame.
  - With `report`: when the no-result help has been on screen for 1.5 s for the same normalized query, send one `no_result` (once per query per page load; nothing when `normalizeGapQuery` is null).
  - Under 「瀏覽全部分類」 add 「告訴我們你想做什麼」: one textarea (prefilled empty, placeholder 「例如：把會議錄音變成簡報」) + 「送出」; after success 「收到了，我們會看」; on 429 「今天已經送很多次了，明天再試」; on other errors 「送不出去，請再試一次」. Visible controls only, globals classes + tokens, zero hex.
- Staff page `N/app/(shell)/ops/search-gaps/page.tsx` 「搜尋缺口」: month buttons (this month and the previous 5, visible buttons, no dropdown) → `gapsReport`; two tables 「找不到的詞」(詞、人數) and 「客人的需求」(日期、產品、詞、內容); empty state 「這個月沒有」. Register the page in `N/lib/portal/products.ts` like `ops/billing` (`:164`), staff-only, same guard as the other ops pages.

## Constraints
- No change to auth, `middleware.ts`, tenant-guard, can(), wallet, payments, the analytics module.
- Do not apply the migration anywhere (the supervisor applies it).
- Do not change `searchCatalog` / `noResultHelp` behaviour.

## Files
- `lobster-factory/packages/db/migrations/0188_search_gaps.sql`, `0188_search_gaps.down.sql`
- `N/lib/portal/search-gaps.ts`, `N/lib/portal/__tests__/search-gaps.test.ts`
- `N/app/api/search-gaps/route.ts`, `N/app/api/search-gaps/__tests__/route.test.ts`, `N/lib/portal/doors.ts` (PLATFORM_APIS line only)
- `N/app/SearchBox.tsx`, `N/app/PlatformFrame.tsx`
- `N/app/(shell)/ops/search-gaps/page.tsx`, `N/lib/portal/products.ts`

## Acceptance
- Tests only these: (1) `normalizeGapQuery`: `"  做  簡報 "` → `"做 簡報"`; `"a@b.com"`, `"http://x"`, `"0912345678"` → null; 80 chars → 60; (2) route: no `x-ops-user-kind` → 401; a staff caller (requireClientOrg throws) → 403; (3) request with empty or 501-char message → 400; 6th request the same day → 429; (4) the same no-result query twice the same day → one row (unique index honoured: second insert does not throw); (5) `gapsReport` returns no `user_id` / `organization_id` field anywhere.
- One mutation: drop the 403 guard → test (2) red, restore → green; say so in the report.
- `npx tsc --noEmit` green; the touched test files green, plus `N/lib/portal/__tests__/staff-tools.test.ts`, `N/lib/portal/__tests__/registry-code.test.ts` and `N/lib/portal/__tests__/doors.test.ts` if it exists.
- Report: commit hash + FILES/TESTS/RISKS lines only.

## Note from the supervisor
- Every decision above is final and every file is named; nothing here needs a person. Work in this order and commit once at the end: migration → `search-gaps.ts` + test → route + test → SearchBox/PlatformFrame → staff page + products.ts → tsc. Do not stop with BLOCKED for size.

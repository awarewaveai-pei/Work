# Card 11 — U20 member favorites (★) in the member portal

回報操作者一律繁體中文。App = `lobster-factory/infra/hetzner-phase1-core/apps/next-admin`（below: N）。

## Decision
- New table `member_favorites(user_id uuid, organization_id uuid, item_key text, created_at timestamptz default now())`, unique `(user_id, item_key)`; `organization_id` FK to organizations `on delete cascade`. RLS on, no policies (service role only; reads/writes only through the API). Spec: `agency-os/handoffs/2026-11-22-platform-membership-ux/PLATFORM-UX-BLUEPRINT-20261122.md:507`.
- Migration `lobster-factory/packages/db/migrations/0186_member_favorites.sql` + `.down.sql` (last applied is 0185).
- API `N/app/portal/api/favorites/route.ts`: GET (my favorites), POST `{item_key}` (add, idempotent), DELETE `?item_key=` (remove). Only the signed-in client's own rows (`requireClientOrg`, as `N/app/portal/launcher/page.tsx:2`). `item_key` must be a product key or feature_key present in `N/lib/portal/products.ts` (PRODUCTS) else 400 `unknown_item`.
- UI: `N/components/portal/FavoriteStar.tsx` (client component, toggles via the API); `N/components/portal/ToolCard.tsx:49` gets an optional `favorite` prop rendering the star in all three densities (`:9`). Launcher `N/app/portal/launcher/page.tsx` adds a 「收藏」 section (same section style as the existing ones; hidden when empty). Theme: globals classes + tokens only, zero hex.
- A draft of these files already exists (uncommitted) in `D:\Worktrees\Work\u20` at the same paths (migration, `lib/portal/favorites.ts`, `components/portal/FavoriteStar.tsx`, `app/portal/api/favorites/route.ts`). Read it first; keep what fits this card, fix what does not.

## Constraints
- Client users may only reach `/portal/*` (`N/middleware.ts:230-233`): the API lives under `app/portal/api/`.
- No change to auth, middleware, tenant-guard, entitlements.
- Do not apply the migration anywhere (operator applies it: High).

## Files
- `lobster-factory/packages/db/migrations/0186_member_favorites.sql`, `0186_member_favorites.down.sql`
- `N/lib/portal/favorites.ts`, `N/app/portal/api/favorites/route.ts`, `N/app/portal/api/favorites/__tests__/route.test.ts`
- `N/components/portal/FavoriteStar.tsx`, `N/components/portal/ToolCard.tsx`, `N/app/portal/launcher/page.tsx`

## Acceptance
- `N/app/portal/api/favorites/__tests__/route.test.ts` (follow `N/app/portal/api/people/__tests__/route.test.ts` mocking style): (1) another user's favorites are never returned nor deleted — ownership guard; mutate it once (drop the user_id filter → test red, restore → green, say so in the report); (2) unknown item_key → 400; (3) adding twice keeps one row.
- `npx tsc --noEmit` green; the new test file green.
- Report: commit hash + FILES/TESTS/RISKS lines only.

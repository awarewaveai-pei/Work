# Card 15 — W7 aware-wave.com「我的帳號」六項修正＋點數紀錄頁

回報操作者一律繁體中文。Line: platform membership (`agency-os/handoffs/2026-11-22-platform-membership-ux/DISPATCH.md`). Operator 2026-12-04: 「全修，而且要有點數使用紀錄，放在右邊欄」.

## Decision

Six defects found in the W7 walkthrough on aware-wave.com My Account (block drawn by `lobster-factory/packages/aware-wave-store-plugin/includes/MyAccountDoors.php:129-169` from the app's summary `lib/auth/sources/awarewave-wp.ts:160-196`), plus one new page.

1. **「方案內」 lies when some features charge points.**
   - Today `product-right.ts:48-49` picks contract whenever any feature is covered. S3 is worded 「方案內，不另外扣點」 (`right-label.ts:89`).
   - The TEST unit's 塔羅 showed 「方案內」, yet each `tarot.image` debited 1 point.
   - Add `productBadge(label: string | null, counts: RightCounts): string | null` in `lib/entitlements/right-label.ts`. It stays the one place that words rights.
   - When `counts.credits > 0` and the label is the contract or gift badge, return `` `${label}（${counts.credits} 項功能扣點）` ``. Otherwise return the label unchanged.
   - Use it in `heldProductRight` (`product-right.ts:66`) and on the portal launcher (`app/portal/launcher/page.tsx:52`). Both badges must read the same.
2. **No 「購買點數」 beside the balance.**
   - The summary gains two fields:
     - `role: "manager" | "member"`, from `isAccountManager(deps.db, orgId, v.account.userId)` (`lib/entitlements/account-manager.ts:10`; inject it through `SummaryDeps` like the others).
     - `buy_url: string | null`, set to `buyCreditsUrl(env)` (`lib/portal/hosts.ts`) when `canTopUp()` (`lib/portal/can-top-up.ts:7`) is true, else null. Inject canTopUp as a dep.
   - The plugin draws the line as 「單位：<name>　點數 45」.
     - Manager with a buy_url: a link button 「購買點數」 → buy_url.
     - Member: the text 「點數不夠時，請通知單位管理者購買」.
3. **「未開通」 is a dead end.**
   - Each not-held product gains `opens_by_credits: boolean`: true when a `plans` row has this `product_key` and `kind = 'addon'` with every `limits[feature].pay = "credits"`.
     - On prod today: content / social / studio / tarot / video are true; design editor and outbound are false.
     - Read `plans` once per summary through a new injected dep.
   - The plugin shows:
     - Manager, buy_url and opens_by_credits: a link 「購買點數開通」 → buy_url.
     - opens_by_credits false: the text 「尚未開放購買」.
     - Member: no link.
4. **WooCommerce leftovers that a points shop does not use.**
   - A new `includes/AccountMenu.php` (registered in `StoreModule.php` next to `MyAccountDoors`, while the switch is on).
   - `woocommerce_account_menu_items`: remove `downloads` and `edit-address`, and add `awarewave-credits` => 「點數紀錄」 right after `dashboard`.
   - The dashboard intro (「…管理運送與帳單地址…」) comes from WooCommerce's `myaccount/dashboard.php`. Override it through `woocommerce_locate_template` with the plugin's own `templates/myaccount/dashboard.php`.
     - Keep: the greeting line with the logout link, `do_action( 'woocommerce_account_dashboard' )`, and the two deprecated hooks WooCommerce's template fires.
     - Drop the sentence about orders and addresses.
5. **Two kinds of 「進入」.** Draw 「進入我的工作台」 above the product list, with one line under it: 「所有產品、作品和點數都在這裡」. Row buttons stay 「進入」.
6. **Unit name has no label.** Covered by item 2 (「單位：」).
7. **New page 點數紀錄** (`/my-account/awarewave-credits/`).
   - Register the endpoint with the `woocommerce_get_query_vars` filter.
   - Flush rewrite rules once when the stored plugin version differs (an option). Never flush on every request.
   - Data comes from the same summary (one fetch, same 60 s cache). The summary gains `ledger` with the billing_account's last 20 rows (`lib/entitlements/tables.ts:160,167`), each worded by the app as `{ at, units, label }`:
     - `entry_type grant` with `reference_type payment`: 「購買點數」.
     - Other grant: 「贈送點數」.
     - `debit` with `reference_type entitlement`: `<product name>・<feature name>` from `lib/portal/products.ts` (e.g. 塔羅製圖・<tarot.image's name>). Unknown key: 「使用點數」.
     - Anything else: 「點數調整」.
   - **Privacy: `ledger` is sent only when role is manager.** A member's summary has no `ledger` key. The app decides this, not WordPress, the same as the app wallet's manager-only 紀錄 tab (`app/portal/wallet/WalletView.tsx:100`).
   - Page:
     - A table with 日期（台灣時間 YYYY-MM-DD HH:mm）／項目／點數（+50 or −1）, newest first.
     - Above it: 「目前點數 N」 and the 購買點數 link from item 2.
     - Member: 「點數紀錄只有單位管理者看得到」.
     - Summary unreadable: the same fallback wording `html()` uses.

## Constraints

- **Do not touch** these; another change is landing in them now (direct entry into doors):
  - `MyAccountDoors::handle()`, `MyAccountDoors::body()`, `pressForm()`.
  - `wpHandoff()` (`awarewave-wp.ts:111-126`).
  - `lib/auth/door-link.ts`, `app/login/wp/*`, `app/portal/api/door/route.ts`.
  - Only `html()`, `CSS` and the new files change in MyAccountDoors.php.
- Every new summary field is optional on the plugin side. `Summary::normalize` (`Summary.php:111`) accepts an answer without them, so an older app keeps working; the cache shape check stays.
- Every word comes from the app except the page frame (labels listed above). Escape every value (`self::e`).
- Theme: use the existing `.awbridge-*` classes and `:where()` zero-specificity styles (`MyAccountDoors.php:107-109`). No hex colors.
- Do not bump the plugin version (the supervisor releases).
- No unhelpful tests (AGENTS.md §1): only the tests named below. Mutations only on the privacy guard, once.

## Files

- next-admin (`lobster-factory/infra/hetzner-phase1-core/apps/next-admin/`):
  - `lib/entitlements/right-label.ts`, `lib/entitlements/product-right.ts`, `app/portal/launcher/page.tsx`.
  - `lib/auth/sources/awarewave-wp.ts` (the wpSummary part only), `app/api/auth/wp-summary/route.ts` (wire the new deps).
  - Tests: `lib/entitlements/__tests__/right-label.test.ts`, `lib/auth/__tests__/awarewave-wp.test.ts`.
- Plugin (`lobster-factory/packages/aware-wave-store-plugin/`):
  - `includes/MyAccountDoors.php` (`html()` and `CSS` only), `includes/Summary.php`.
  - New: `includes/AccountMenu.php`, `includes/CreditsPage.php`, `templates/myaccount/dashboard.php`.
  - `includes/StoreModule.php` (register).
  - Tests: `tests/SummaryTest.php`, `tests/MyAccountDoorsTest.php`, new `tests/AccountMenuTest.php`.

## Acceptance

- vitest:
  - `right-label.test.ts`: productBadge returns 「方案內（2 項功能扣點）」 for contract with credits 2, and the label unchanged when credits 0.
  - `awarewave-wp.test.ts`:
    1. A manager's summary has role manager, buy_url, ledger rows worded 「購買點數」 and 「塔羅製圖・…」.
    2. A member's summary has role member and **no ledger key**.
    3. opens_by_credits true for a product with a credits addon plan, false without.
    4. A held product with covered and credits features reads 「方案內（N 項功能扣點）」.
- Mutation (privacy, once): drop the manager check on ledger → test 2 red → restore → green. Write the result in the commit message.
- phpunit (plugin; run with `bash C:/Users/user1115/AppData/Local/Temp/claude/bf0cecbd3cd9607d/cda03537-7853-40df-b6f7-cb8041c23582/scratchpad/plugin-test.sh <plugin dir>` if Docker is reachable, else say so and the supervisor runs it):
  - SummaryTest: normalize keeps the new fields and accepts an answer without them.
  - MyAccountDoorsTest: manager html has 「單位：」, 「購買點數」 → buy_url, 「購買點數開通」 only on opens_by_credits rows, 「尚未開放購買」 on the others, the workspace button before the list; member html has no buy link.
  - AccountMenuTest: the menu drops downloads/edit-address and adds 點數紀錄 after dashboard; the credits page draws ledger rows newest first, and a member sees the manager-only sentence.
- `npx tsc --noEmit` green; full `npx vitest run` in next-admin green (feedback: full suite before push).
- Commit message: root cause + verification. End with `Next: <繁中一句>`.

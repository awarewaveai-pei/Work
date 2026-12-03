# S7 `get_daily_report`：今天每站交了幾篇、卡在哪

先讀：
- `briefs/COMMON.md`
- `PLAN-GPT-INTAKE.md`
- S1＋S2 的兩條內部路由：`app/api/internal/content/intake-sites`、`intake-brief`，以及共用的 `lib/content/topics/intake-sites.ts`
- `lib/content/topics/overview-load.ts`

路徑相對於 next-admin；probe 的路徑是 `lobster-factory/infra/hetzner-phase1-core/apps/aw-image-probe/`。

## 要的結果
1. next-admin 新增唯讀內部路由 `GET /api/internal/content/intake-report?date=YYYY-MM-DD`。
   - 不帶 date 時，以各組織自己的「今天」為準（沿用 SM 的時區規則）。
   - Bearer 驗證和站點範圍都沿用 S1 的共用函式，只列出 `externalIntake` 打開的自家網站。
   - 每站回傳：
     - 今天交了幾篇（只算 MCP），以及還剩幾篇
     - 每篇的題目標題、狀態（排隊、製作中、已審核、已發布、失敗）、失敗原因
     - WP 草稿編輯網址
     - 有沒有不通過的檢查，用一行文字列出
   - 「已審核」的稿要寫明「等你按發布」。
   - 數字和題目頁一致：讀法沿用 `overview-load.ts`，不要另寫一套。
2. probe 新增 MCP 工具 `get_daily_report(date?)`，直接轉呼叫上面的路由。工具說明要寫清楚：每天交完稿之後呼叫，回報給操作者。
3. probe 的 README 補上這個工具。

## 測試（只寫這些）
- 路由：沒帶密鑰回 401；沒開交稿的網站不會出現；數字跟題目頁的讀法一致；網頁交的稿不算在 MCP 篇數裡。
- probe：轉呼叫正確（用 mock）。
- 驗收：
  - next-admin：`npx tsc --noEmit` 加**全套** `npm test`
  - probe：`npm run typecheck` 加 `npm test`
  - 都在前景跑完

## 邊界
- 不改 `external-submission.ts`（S4＋S5 正在改）。
- 不加 migration、不部署、不 push。
- 等全套測試跑完並 commit 之後才結束。commit 用 pathspec。

回報（繁體中文）：FILES／TESTS（全套數字）／COMMITS／RISKS／一句結論。

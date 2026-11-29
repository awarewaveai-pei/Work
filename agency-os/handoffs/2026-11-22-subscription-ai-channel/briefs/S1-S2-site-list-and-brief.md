# S1＋S2 站點清單合一＋`get_brief`

先讀 `briefs/COMMON.md` 與 `PLAN-GPT-INTAKE.md`（S 卡那段）。G0–G6 都已上線：收件處、內部路由，以及 probe 0.4.0 的 `submit_article`。路徑都相對於 repo 根目錄。

## 為什麼
現在站點清單有兩份：probe 的 `PROBE_SITES_JSON`（裡面有每站的 Bridge 私鑰），另一份是 next-admin 的 `wp_sites`。十站時兩份一定會漂移，而且 probe 沒有理由持有私鑰，因為 `submit_article` 不直接碰 WordPress。

## 欄位（跟 S3 共用，S3 會加到網站設定頁）
存在 `wp_sites.content_defaults`：
- `externalIntake`：布林，預設 false
- `externalDailyCount`：整數 1–10，預設 1

這張卡只讀這兩個欄位，不加 UI。

## S1 站點清單合一
1. next-admin 新增唯讀內部路由 `GET /api/internal/content/intake-sites`：
   - Bearer 用 `CONTENT_INTAKE_SECRET`，比照 `app/api/internal/content/external-submission/route.ts` 的驗證寫法
   - 回傳同時符合三個條件的站：`externalIntake = true`、組織通過 `subscriptionOrgAllowed`（`lib/content/text-road-guard.ts:35`）、在 `CONTENT_INTAKE_SITE_MAP` 裡有對照
   - 每站回傳：probe 的 `site_id`、`name`、`url`、已連頻道（writer key）、`externalDailyCount`
   - 不回任何金鑰
2. probe 的 `get_sites` 改成呼叫這條路由，`submit_article` 的站點檢查也改用它，不再讀 `PROBE_SITES_JSON`。
3. `create_test_post` 與 `get_article_history` 仍然要私鑰，維持原樣，用舊的 `PROBE_SITES_JSON`。另外在 README 註明：G6 通過後 `create_test_post` 會停用，之後要再清掉私鑰（不在這張卡做）。

## S2 `get_brief`
1. next-admin 新增唯讀內部路由 `GET /api/internal/content/intake-brief?site_id=`，回傳：
   - 網站策略：語言、目標國家、語氣、文章類型、易讀度、人稱、品牌語氣、行銷簡報、讀者輪廓、必附段落、禁用詞、圖片風格（都從 `lib/content/brand-voice.ts` 現有的讀取函式取，不要自己重寫）
   - 已連頻道（writer key），以及各頻道的字數上限（`lib/social` 現有的表）
   - 近 90 天的題目標題與關鍵字，給 GPT 避免重複
   - 本月題目管線裡「已核准或提案中、還沒做」的題目，GPT 優先寫這些
   - 今天這個站還可以交幾篇：`externalDailyCount` 減掉今天已交的外部題目數
   - 交稿格式說明：meta 區塊欄位、`IMAGE_PLACEHOLDER_N`、內文圖 3:2、封面底圖 16:9 不放字、正方形選填
2. probe 新增 MCP 工具 `get_brief(site_id)`，轉呼叫上面的路由。工具描述寫清楚：寫稿前先呼叫。

## 測試（只寫這些）
- 兩條路由：沒帶密鑰回 401；`externalIntake = false` 的站不出現；客戶組織不出現；回傳內容不含任何金鑰。
- `get_brief` 的「今天還可交幾篇」計算正確。
- probe：`get_sites` 與 `submit_article` 的站點檢查改走路由（用 mock 測）。
- probe：`npm run typecheck`、`npm test`。next-admin：`npx tsc --noEmit`，加**全套** `npm test`。

## 邊界
- 不改 `wp_sites` 的資料，不加 migration。
- 不部署、不 push。
- 改到 `lib/storage/r2.ts` 或 `lib/studio/wp-web-image.ts` 時，要跑 `npm run build:shared`。
- 等測試時不要結束：要等全套跑完、commit 之後才回報。

回報（繁體中文）：FILES／TESTS（全套數字）／COMMITS／RISKS／一句結論。

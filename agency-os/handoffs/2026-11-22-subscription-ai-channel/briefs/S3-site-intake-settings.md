# S3 網站設定加「接受外部交稿」與「每天幾篇」

先讀：
- `briefs/COMMON.md`
- `PLAN-GPT-INTAKE.md`
- `lib/content/brand-voice.ts`（`SiteContentDefaults`）
- 網站設定頁（`app/(shell)/tools/content/sites/`）

路徑都相對於 next-admin。

## 欄位
跟 S1／S2 共用，寫進 `wp_sites.content_defaults`：
- `externalIntake`：布林，預設 false。開了這個網站才接受 GPT 交稿（MCP 入口）。
- `externalDailyCount`：整數 1–10，預設 1。這個網站每天接受幾篇外部稿。

## 要做
1. 在 `SiteContentDefaults` 加這兩個欄位：
   - 照現有欄位的寫法：型別、預設值、正規化、存檔驗證。
   - 舊資料沒有這兩個欄位時，讀出來就是預設值。
2. 網站設定頁加一個區塊「GPT 訂閱交稿」：
   - 「接受外部交稿」用開關，或兩個看得到的按鈕（開／關）。
   - 「每天幾篇」用 1–10 的數字按鈕，**不可以用下拉選單**。
   - 說明文字一行：「開了之後，ChatGPT 可以用 MCP 交稿到這個網站；交進來的稿停在已審核，要你按發布。」
3. 網頁表單入口（`/api/content/topics/submit`）**不受這個開關影響**，人在網頁上一律可以交。這個開關只管 MCP 入口。收件處（`lib/content/topics/external-submission.ts`）在 `via = "mcp"` 時要多檢查兩件事：
   - `externalIntake` 必須是 true，不是的話回 `forbidden`，訊息寫「這個網站沒有開啟 GPT 交稿」。
   - 今天已交的外部題目數要小於 `externalDailyCount`，超過的話回 `blocked`，訊息寫「今天的外部交稿已達上限 N 篇」。
4. UI 規則：
   - 沿用 `globals.css` 的 class 和 token，零色碼。
   - 繁體中文。
   - 用 `.claude/launch.json` 的預覽看一次。本機沒有 DB 的話，單獨渲染元件截圖，並在 RISKS 寫明。

## 測試（只寫這些）
- 舊資料讀出預設值（false、1）。
- 存檔驗證：數字超出 1–10 被拒。
- 收件處（MCP）：開關關著回 forbidden；當天已滿回 blocked；網頁入口不受影響。
- 元件：按鈕會切換，送出的值正確。
- 跑 `npx tsc --noEmit`，再跑**全套** `npm test`。

## 邊界
- 不動 S1／S2 的檔案：新的 internal 路由、probe。
- 不加 migration。
- 不部署、不 push。
- 要等全套測試跑完、commit 之後才回報，不要中途結束。

回報（繁體中文）：FILES／TESTS（全套數字）／COMMITS／RISKS／一句結論，附截圖路徑。

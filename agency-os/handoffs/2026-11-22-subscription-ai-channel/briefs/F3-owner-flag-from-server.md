# F3 「是不是本人」在伺服器產生頁面時就決定，頁面不再發請求去問

先讀以下資料：
- `briefs/COMMON.md`
- `briefs/F1-design-door-codex-laptop.md`
- F1 commit `19c0d3d66`

路徑一律相對於 next-admin。

操作者 11-30 的決定：頁面打開後不要再額外發一次請求去問「是不是本人」。員工頁在伺服器產生頁面時就知道是誰，直接把結果帶給頁面。

## 現況（監工 grep）
- `app/(shell)/tools/banner/BannerStudioStaff.tsx:43`：`subscriptionOwner: () => fetch("/api/tools/codex-laptop")`。這是 F1 剛搬到 Staff 檔的寫法，頁面開啟後由瀏覽器端去問。
- `app/CodexLaptopButton.tsx:23`：同樣由瀏覽器端 `fetch("/api/tools/codex-laptop")`。
- `ContentStudioStaff.tsx:4`、`SiteManagerStaff.tsx:3`：用來決定訂閱相關按鈕的同一類判斷。請讀清楚它們是怎麼判斷的。
- 判斷本人的唯一規則在 `lib/tarot/codex-bridge.ts:123`（只認操作者本人的 user id）。
- `banner/scene-flow.ts` 用 `fetchAwaitingCodex` 拼出 `/api/tools/codex-laptop/jobs` 來輪詢（F1 的 RISK）。

## 要的結果
1. 新增或沿用**唯一一個**伺服器端函式，例如 `isSubscriptionOwner(req or session)`，裡面直接用 `codex-bridge.ts:123` 的規則，不要另外寫一套判斷。
2. 所有需要「是不是本人」來決定顯示什麼的頁面，都改成在伺服器元件、layout 或 page 產生頁面時呼叫這個函式，再用 props 傳給前端元件。前端不再發請求去問。範圍至少包括：
   - Banner：`BannerStudioStaff` 改由伺服器端傳布林值進來
   - `CodexLaptopButton`
   - Content 和 Sites 的 Staff 檔，如果它們也是前端去問的話
3. 產品門頁面不呼叫這個函式，一律當作「不是本人」：產品門本來就不載入 Staff 檔。
4. `/api/tools/codex-laptop` 本身照舊，伺服器端守衛不動。生圖、輪詢 jobs 這些**真正使用功能**的呼叫保留，只拿掉「詢問身分」這一種用途。如果某個路由的 GET 只是拿來問身分、拿掉之後已經沒有人呼叫，就連路由一起刪掉，並把刪掉的東西列在回報裡。
5. 輪詢 jobs 的網址：確認只有「是本人」的流程會走到那一步。如果可以改成由 Staff 檔傳入、讓共用程式完全不含這個路徑，就照 F1 的模式一起收乾淨。

## 測試（只寫這些）
- 伺服器端函式：本人回 true，其他員工和客戶回 false。這屬於身分守衛，要做一次突變測試：把判斷拿掉，測試必須變紅。
- Banner 和 `CodexLaptopButton`：拿到 `owner=false` 時不顯示，而且**完全不發** `/api/tools/codex-laptop` 的請求；`owner=true` 時顯示。
- `registry-code.test.ts` 保持綠燈。
- `npx tsc --noEmit` 和**全套** `npm test`，都在前景跑完。

## 邊界
- 不改權限規則、不改 `codex-bridge.ts:123` 的判斷內容。
- 不部署、不 push。
- 等全套測試跑完並 commit 之後才結束。commit 用 pathspec。

回報（繁體中文）：
- 改了哪些地方（附 `file:line`）
- 刪掉了什麼
- FILES
- TESTS（全套數字）
- COMMITS
- RISKS
- 一句結論

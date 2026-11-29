# G3 唯一接收點 `acceptExternalSubmission()`

先讀：
- `briefs/COMMON.md`
- `PLAN-GPT-INTAKE.md`
- G2 的兩個 commit `f4612d7c7`、`062238619`（`source_ref.via = "external"` 的形狀，以及 `submittedImages`）

路徑都相對 next-admin。

## 目標
新檔 `lib/content/topics/external-submission.ts`，export 一個函式 `acceptExternalSubmission(input, who)`。之後會有兩個入口共用它：MCP 內部路由（G4）和網頁表單路由（W1）。這張卡只做函式本身，不做任何路由。

## input
- `siteId`：`wp_sites.id`
- `requestId`：8–100 字元，只能是英數、底線、連字號
- `markdown`：要有 meta 區塊（`lib/content/article/meta.ts:27-46`）、`COVER_TITLE`、`COVER_SUBTITLE`，以及 `IMAGE_PLACEHOLDER_N`
- `bodyImages[]`：網址
- `coverBase`：網址
- `squareBase?`：網址，可省略
- `social`：以頻道 key 對應文字
- `formats`：第一階段固定 `["article","social"]`，不接受 `video`

## who
- `actor`
- `via`：`"mcp"` 或 `"web"`

## 要做的事（照順序）
1. **驗證**，任何一項不過就回錯，什麼都不建：
   - `markdown` 的 meta 區塊解析得出 SEO 標題與描述。
   - 佔位符的數量等於 `bodyImages` 的數量，而且是 3 或 4 張（`articleBodyImages`）。
   - 每個網址都要通過 G2 的 `isMintedDesignUrl`。
   - `social` 的 key 至少要涵蓋這個網站已連的頻道。缺的不擋，由 G2 的檢查標出來。
2. **網站與組織**：
   - 從 `wp_sites` 讀出 `organization_id`。
   - `via = "mcp"` 時，org 必須通過 `subscriptionOrgAllowed`（`lib/content/text-road-guard.ts`）。
   - `via = "web"` 不在這裡檢查身分，身分交給 W1 的路由去查。
3. **冪等**：
   - 同一個 `siteId` 加同一個 `requestId` 已經建過題目 → 回傳同一個題目，不重建。
   - `requestId` 存在 `source_ref`。
   - 不同的 `requestId` 但關鍵字（標題）在同月重複 → 回明確錯誤。現在 `store.ts:173-180` 碰到這種情況會靜默略過，要改成能分辨並回錯。
4. **建題目並開始**：
   - 建一筆 `source = 'manual'`、`source_ref.via = 'external'` 的題目，加上 G2 需要的欄位。
   - 走「核准並開始」同一條路（`app/api/content/topics/[id]/start/route.ts:41-52` 的 `deps.blocker` → `deps.start` → `makeStarted`）：權限檢查（`topicFeatures`）照查，每日上限照算。
   - 回傳 `{ topicId, status }`。
5. **製作不在 request 內完成**：用 `after()` 跑製作，呼叫端立即收到回應。第一版先照現有做法，十站排隊是 S4 的事。

## 測試（只寫這些）
- 正常交稿 → 建出題目並開始。
- 同一個 `requestId` 再交一次 → 回傳同一個題目，資料表只有一筆。
- 佔位符數量和圖片數量不符 → 拒絕。
- 網址不合格 → 拒絕。
- 同月關鍵字重複 → 回明確錯誤。
- `via = "mcp"` 交到非自有組織 → 拒絕。
- 跑 `npx tsc --noEmit`，再跑**全套** `npm test`。

## 邊界
- 不做路由、不改 probe、不加 migration。
- 如果非加 migration 不可，先停下來，寫進 RISKS 回報。
- 不部署、不 push。commit 要帶 pathspec。

回報操作者一律用繁體中文：FILES／TESTS（全套數字）／COMMITS／RISKS／一句結論。

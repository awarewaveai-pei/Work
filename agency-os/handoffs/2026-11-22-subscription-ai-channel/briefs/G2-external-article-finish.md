# G2 外部稿走「收尾」，社群文字用交來的，外部題目不自動發布

先讀 `briefs/COMMON.md`、`PLAN-GPT-INTAKE.md`，以及 G1 的 commit `0ea0cafe3`（`finishArticle`、`ImageSource`）。路徑都相對 next-admin。

## 要的結果
1. 題目要能標記成「外部交稿」：放在 `artifacts.external` 或 `source_ref.via`，用不用 migration 由你選，並寫明理由（PLAN 傾向用 `manual` 加上 `source_ref.via`，不做 migration；`0121_content_topics.sql:38`）。外部稿會帶這些資料：
   - Markdown 正文：含 meta 區塊、`COVER_TITLE/SUBTITLE`，以及 `![alt](IMAGE_PLACEHOLDER_N "scene")`
   - 內文圖網址：照 N 的順序排，比例 3:2
   - 封面底圖網址：16:9，必要
   - 直式社群底圖網址：1:1，選填；沒交就由程式從網站底圖裁
   - 社群文字：JSON，key 是頻道
   - `request_id`
2. `makeDrafts` 遇到外部題目時：
   - 文章：直接呼叫 `finishArticle`，`ImageSource` 用交來的網址，付費生圖呼叫必須是 0 次。若交來的網址缺第 N 張，或比例對不上，就照 `finishArticle` 原本的退路處理（不附圖、加檢查項），**不可以**回頭去付費生圖。
   - 社群：`writeSocialPosts` 的 `ask` 注入「回傳交來的 JSON」（`lib/social/write-posts.ts:169`）；長度、語言、主題標籤這些檢查照跑。某個頻道沒交文字 → 加一條不通過的檢查，寫清楚是哪個頻道。
   - 不經過 `writeArticle`，也不預留 AI 花費。
3. 外部題目一律不自動發布：做完停在 `reviewed`，等人按「發布」。網站設定成自動發布也一樣（`tick.ts:157-168` 的 `publishReviewed`）。K31 的推進照常跑。
4. 圖片網址只接受自家 R2，而且 key 要符合 `DESIGN_KEY_RE`（`lib/storage/r2.ts:325`）。不符合的拒絕，並說明原因。
5. 這張卡**不做**入口（路由、probe、表單），那是 G3、G4、W1 的範圍。測試裡直接建一個外部題目來跑。

## 測試（只寫這些）
- 外部題目：付費生圖 0 次、寫文章 0 次；WP 草稿有套版封面，圖在對應段落；社群草稿的文字等於交來的文字。
- 缺某個頻道的文字 → 有不通過的檢查。
- 網站設定成自動發布 → 外部題目仍停在 `reviewed`。
- 圖片網址不是自家 R2，或 key 不合 → 拒絕。
- `npx tsc --noEmit`，加上**全套** `npm test`。

## 邊界
只動 `make.ts`、`tick.ts`（必要時）、`write-posts.ts` 的注入點，以及它們的測試。不部署、不 push。commit 用 pathspec。

回報操作者一律繁體中文：FILES／TESTS（全套數字）／COMMITS／RISKS／一句結論。

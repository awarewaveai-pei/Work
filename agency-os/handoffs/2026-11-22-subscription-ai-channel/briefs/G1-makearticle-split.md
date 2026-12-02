# G1 `makeArticle` 拆成「寫」與「收尾」（行為不變）

先讀：
- `briefs/COMMON.md`
- `PLAN-GPT-INTAKE.md`（整體方案；這張卡是第一步）

路徑相對 next-admin。

## 為什麼要拆
GPT 訂閱交來的稿（Markdown 加圖片）要走跟自動產文一樣的後段：配圖、封面套版、SEO、WP 草稿、檢查，但不呼叫任何付費 AI。

這張卡只做拆開，不接任何外部入口（入口是 G2、G3 的事）。

## 現況
`lib/content/topics/make.ts:207` 的 `makeArticle` 一路從頭做到尾：
- 寫文章：約 `:228` 的 `runContentPipeline`，付費
- 切成本：`:231`
- 配圖：`:236-244`，`draw` 付費
- `parseArticleMeta`：`:245`
- 封面底圖：`:250`、`:253`，付費
- 封面套版：`:251`
- SEO 檢查與 WP 草稿：`:255-259`
- 文章檢查：`:268`

## 要做
1. 拆成兩段：
   - `writeArticle(...)`：呼叫寫文章的模型，回傳 Markdown 與成本。
   - `finishArticle(t, site, markdown, images: ImageSource, ...)`：從切成本之後一路做到文章檢查。
2. `ImageSource` 是一個注入介面，回答兩件事：
   - 「第 N 張內文圖的網址」
   - 「這個比例的封面底圖網址」
3. 自動產文傳入的 `ImageSource` 就是原本的 `draw`，也就是現在的付費生圖。外部稿之後改傳「取交來的圖」。
4. `makeArticle` 改成 `writeArticle` 加 `finishArticle`。對外行為、花費紀錄、`artifacts.article` 的形狀，全部逐位元不變。

## 測試（只寫這些）
- 既有的 topics 測試全部照過，不准改斷言。
- 新增一個測試：`finishArticle` 傳入假的 `ImageSource`，確認 `makeContentImage` 與任何付費生圖都被呼叫 0 次，而且封面套版和 WP 草稿照樣產生。
- 跑 `npx tsc --noEmit`，再跑**全套** `npm test`。

## 邊界
- 只動 `make.ts`，加上它的測試。
- 不新增路由、不改 probe、不改 DB。
- 不部署、不 push。commit 用 pathspec。
- 不做無效益測試。

回報操作者一律用繁體中文：FILES／TESTS（全套數字）／COMMITS／RISKS／一句結論。

# G0 文章內文圖改成 3:2（封面維持 4:3）

先讀 `briefs/COMMON.md`。全卡路徑都以 next-admin 為根。

操作者 2026-11-29 原話：「我們內文圖一直是3:2! 封面4:3」。

## 現況
- `lib/content/image/article-image.ts:12` 寫的是 `ARTICLE_IMAGE_RATIO = "4:3"`（K10 寫的）。
- 用到這個常數的地方有兩處：
  - `make.ts:147`、`make.ts:236`：自動產文
  - `ContentStudio.tsx:395`：手動文章頁的預設值
- MCP 交稿工具（`aw-image-probe`）的內文圖本來就是 3:2。
- 封面不在這張卡的範圍：完成的封面是 4:3（1200×900），底圖是 16:9（`ARTICLE_COVER_RATIO`），都不改。

## 要做
1. 把 `ARTICLE_IMAGE_RATIO` 改成 `"3:2"`。
2. grep 下面這些字串，把仍寫著「內文 4:3」的說明、提示詞、UI 文字、估價、測試全部改成 3:2：
   - `4:3`
   - `"4:3"`
   - `4／3`
   - `ARTICLE_IMAGE_RATIO`
   - `imageSize`

   範圍是 `lib/content`、`app/(shell)/tools/content`、`lib/content/topics`。封面相關的 4:3 是正確的，不要改。
3. 確認生圖路由與各模型都支援 3:2：讀 `lib/tarot/image-gen.ts` 的 `VALID_ASPECT_RATIOS`，以及 `public/editor-shared/image-models.js`。若有模型不支援，寫進 RISKS，不要自己換模型。
4. 舊文章已經生好的 4:3 圖片不動。

## 測試（只寫這些）
- 自動產文送出的內文圖比例是 `3:2`。
- 手動文章頁的預設比例是 `3:2`。
- 跑 `npx tsc --noEmit`，以及**全套** `npm test`。

## 邊界
不改封面、不改社群尺寸、不部署、不 push。commit 用 pathspec。

回報（繁體中文）：FILES／TESTS（全套數字）／COMMITS／RISKS／一句結論。

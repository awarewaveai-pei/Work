# W1＋W2 網頁交稿入口：路由＋題目頁表單（content.aware-wave.com 與 app 共用）

先讀：
- `briefs/COMMON.md`
- `PLAN-GPT-INTAKE.md`
- G3 commit `f41b1449b`（`acceptExternalSubmission`）
- ADR 018 `agency-os/docs/architecture/decisions/018-product-doors-and-buyout-delivery.md`（產品門規則）
- `lib/portal/products.ts:103-113`、`lib/portal/doors.ts:67`

路徑都相對 next-admin。

操作者 11-29 決定：這些網站都是她的。各公司的人只能看到自己公司的內容；她用員工身分代操，所有網站都能操作。交稿入口開給各公司的人用。

## W1 路由 `app/api/content/topics/submit/route.ts`
- 位置在 `/api/content` 前綴下，產品門可以直接呼叫。
- 照 ADR 018 import `lib/tenant-guard`。
- 身分檢查，照「核准並開始」的做法：
  - 角色：`canCreateAiImageJob`
  - 組織：`canAccessOrg(req, 網站所屬 org)`，看不到的網站一律回 404
  - 權限：`withFeature("content.article")`
- 收 multipart：
  - 欄位：`siteId`、`requestId`（前端產生一次，重送沿用）、`markdown`、`social`（JSON）
  - 檔案：`body_images` 3–4 張、`cover_image` 1 張、`square_image` 選填
- 上傳的檔案壓成 WebP 存進 R2，key 要符合 `DESIGN_KEY_RE`。壓縮與存檔沿用 `lib/studio/wp-web-image.ts`、`lib/storage/r2.ts` 現有的函式，不要自己寫一套。比例不要在這裡裁，交給 G2 處理。
- 呼叫 `acceptExternalSubmission(input, { actor: 登入的人, via: "web" })`。錯誤碼對應的 HTTP 狀態跟 G4 相同。
- 單檔大小上限與總大小上限要設，數值寫明理由。

## W2 表單（`app/(shell)/tools/content/topics/TopicsBoard.tsx`）
- 新增「交付外部稿件」區塊。產品門的 `DoorTopicsBoard` 也用同一個元件，所以兩邊會同時出現。
- 網站：沿用頁面上已選的網站。
- 文章：一個 Markdown 文字框，旁邊寫明要有 meta 區塊、`COVER_TITLE`/`COVER_SUBTITLE`、`![說明](IMAGE_PLACEHOLDER_N "英文畫面描述")`，附一份可以複製的範例。
- 圖片：
  - 內文圖：可多選，3–4 張，依序對應 1..N，畫面上顯示縮圖和順序
  - 封面底圖：1 張
  - 直式底圖：1 張，選填
- 社群：每個已連的頻道一格文字框，沿用頁面已知的頻道清單；沒連的頻道不顯示。
- 送出後顯示結果：題目連結和狀態；有缺漏的頻道照實寫出來。
- UI 規則：
  - 沿用 `globals.css` 的 class 和 token，零色碼
  - 不用下拉選單
  - 繁體中文
  - 手機寬度可用
- 用 `.claude/launch.json` 的預覽實際打開頁面看一次，有截圖。

## 測試（只寫這些）
- W1：
  - 別的組織的網站回 404
  - 沒有 `content.article` 權限被拒
  - 正常送出回 202
  - 同一個 `requestId` 回同一個題目
  - 產品門的機械閘測試（`registry-code.test.ts`、`door-api-holds.test.ts` 等）全綠
- W2：元件測試要確認三件事：
  - 圖片順序對應到佔位符
  - 送出時帶的是同一個 `requestId`
  - 錯誤訊息顯示中文
- `npx tsc --noEmit`，加上**全套** `npm test`。

## 邊界
- 不動 G4 的檔案：`app/api/internal/content/external-submission/` 和 probe。
- 也不動 `external-submission.ts`。如果發現非改不可，先寫進 RISKS 再停下來。
- 不部署、不 push。commit 用 pathspec。

回報操作者一律繁體中文：FILES／TESTS（全套數字）／COMMITS／RISKS／一句結論，附截圖路徑。

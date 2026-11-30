# C2 獨立程式的客戶名單也用同一個來源

先讀：
- `briefs/COMMON.md`
- `briefs/C1-one-client-list.md`
- C1 commit `bc89a7982`：next-admin 的 `lib/org-list.ts`、`organizations-bounded.test.ts`
- ADR 020（`agency-os/docs/architecture/decisions/020-client-context.md`，影片工作台用 cookie 記目前客戶是唯一允許的例外）

路徑相對 `lobster-factory/infra/hetzner-phase1-core/apps/`。

## 背景
C1 已經把 next-admin 內所有列客戶的地方統一成 `orgList`，只列啟用中的客戶，舊到新排序。範圍包括 app 和所有產品門（content、social、video、design、studio、tarot、outreach、cs、collect），以及客戶頁的各分頁（含知識庫）。操作者要求「所有的頁面」都一致，所以下面這幾支獨立程式也要查。

## 範圍
`apps/` 底下 next-admin 以外的所有程式。至少包括：
- `video-workbench`
- `meeting-service`
- `oracle-web`（或東西方命理實際所在的資料夾）
- 登記為外部的 cognitive、hci（找到它們的程式在哪；不在這個 repo 就寫「不在本 repo」）
- 用 `ls apps/` 列出其他程式，逐一檢查

## 要做
1. **盤點表**：每支程式列出它有沒有客戶清單或客戶挑選，清單從哪裡來，附 `file:line`：
   - 直接查 DB 的 organizations
   - 呼叫 next-admin 的 API（例如 `/api/ops/org-search` 或 `bootstrap`）
   - 自己存一份
2. 規則跟 C1 一樣：只列啟用中、舊到新、顯示名稱一致。
   - 已經是呼叫 next-admin API 的，因為 C1 已經修好，標成「已一致」，不用改。
   - 自己直接查 DB 的，改成呼叫 next-admin 現有的 API（優先 `/api/ops/org-search`，或該程式原本就在用的 next-admin 端點）。**不要**在那支程式裡再複製一份過濾邏輯。如果該程式沒有任何管道連到 next-admin，就停下來回報，不要硬接。
   - 影片工作台記住「目前客戶」的 cookie 是 ADR 020 允許的例外，保留不動；但它的客戶「清單」要來自 next-admin。
3. 被改到的程式，各自補一個測試：清單不會出現停用的組織，資料來源是 next-admin。
4. 照每支程式自己的測試指令全部跑過。有改到 next-admin 的話，也要跑 next-admin 的 `npx tsc --noEmit` 加**全套** `npm test`。全部在前景跑完。

## 邊界
- 不改 DB、不加 migration、不改權限。
- 不部署、不 push。
- 等測試跑完並 commit 之後才結束。commit 用 pathspec。

回報（繁體中文）：盤點表、FILES、刪掉了什麼、TESTS（各程式的數字）、COMMITS、RISKS、一句結論。

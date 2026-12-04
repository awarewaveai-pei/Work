# C1 全系統的客戶名單只能有一個來源

先讀：
- `briefs/COMMON.md`
- `agency-os/docs/architecture/decisions/020-client-context.md`（ADR 020：「目前客戶」的唯一傳法）
- next-admin 的 `lib/client-context/`

路徑相對 next-admin。

操作者 2026-11-30 原話：「https://app.aware-wave.com/ops/schedules 有2個 Soulful Expression Art Therapy。所有的頁面都要去查所有的客戶名單是否有連動，還是很多頁面客戶名單都不同？去修理。」

## 已知事實（監工查證）
- 正式 DB 有兩個同名組織：
  - `2bf60452-3d4d-47c2-9970-b9046ed1a35a`：Soulful Expression Art Therapy，customer，**active**，2026-05-08 建立。
  - `ee33a23c-4f7d-4846-98b0-0543cdbe0dd2`：Soulful Expression Art Therapy，customer，**inactive**，2026-10-30 建立。client_schedules 裡有它的一列 `mail_quota_watch`。
- 推測（待你證實或推翻）：排程頁的客戶清單把 inactive 的組織也列出來，其他頁面沒有。

## 要做
1. **盤點**：找出所有會列出「客戶名單」或「組織清單」的頁面和 API，做成一張表。
   - 欄位：頁面或路由、`file:line`、清單從哪裡來（哪個查詢或函式）、過濾條件（status／kind／權限）、排序方式、是否沿用側欄的客戶欄。
   - 範圍：app 的 `(shell)` 全部頁面，加上產品門的頁面。
   - 找法：在 `app/` 和 `lib/` 裡 grep `from("organizations")`、組織清單函式、客戶下拉或清單元件。
2. **定規則**：只留一個共用函式產生客戶清單，所有頁面都用它。
   - 預設只列 `status = active`。
   - inactive 的組織不出現在任何一般清單裡。
   - 只有「客戶管理」這類需要看停用客戶的頁面，才用同一個函式加明確參數 `includeInactive`，並且在畫面上標示「已停用」。
   - 同名的組織不合併資料，只照上面的規則過濾。
   - 排序和顯示名稱全站一致。
   - 權限照 ADR 020 和 `canAccessOrg` 現有的做法，不要放寬。
3. **改所有頁面**：每個自己查組織清單的地方都改成用共用函式，並刪掉原本自己的那一份。回報時逐一列出刪了什麼。
4. **補機械檢查**：加一個測試，掃描 `app/` 和 `lib/`，除了共用函式以外，任何地方都不准直接查組織「清單」（查單一組織可以）。寫法照專案既有的機械閘，例如 `registry-code.test.ts`，或 ADR 020 那類測試。
5. **資料**：不刪除、不合併那個 inactive 組織。用 SQL 唯讀查詢它還被哪些表參照，寫在回報裡，由監工決定怎麼處理。

## 測試（只寫這些）
- 共用函式：預設不出現 inactive；帶 `includeInactive` 時會出現，而且有標記。
- 排程頁：同名的 inactive 組織不再重複出現。
- 機械檢查：多一個直接查清單的地方，測試要變紅。做一次突變確認會紅，再還原。
- `npx tsc --noEmit`，加上**全套** `npm test`，都在前景跑完。

## 邊界
- 不改 DB 資料、不加 migration、不改權限規則。
- 不部署、不 push。
- 等全套測試跑完、commit 之後才結束。commit 用 pathspec。

回報（繁體中文）：
- 盤點表
- FILES
- 刪掉了什麼
- inactive 組織被哪些表參照
- TESTS（全套數字）
- COMMITS
- RISKS
- 一句結論

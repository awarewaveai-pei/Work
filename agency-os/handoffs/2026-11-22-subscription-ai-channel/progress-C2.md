# C2 進度（2026-11-30）

做完：盤點 next-admin 以外每支程式的客戶清單；唯一有清單的 video-workbench 已走 next-admin bootstrap（C1 已修），無程式需改。
下一步：無（卡完成，等監工驗收）。
卡住：無。

## 盤點表（路徑相對 `lobster-factory/infra/hetzner-phase1-core/apps/`，`Projects/` 相對 repo 根）

| 程式 | 客戶清單／挑選 | 來源 | 結論 |
|---|---|---|---|
| video-workbench | 有：組織挑選器 | 呼叫 next-admin `/api/video/workbench/bootstrap`（`video-workbench/scripts/organization-picker.js:12`；首頁 `:16`、搜尋 `:80`、指定 `:130`）；bootstrap 四處讀都經 `orgList`（`next-admin/app/api/video/workbench/bootstrap/route.ts:32,39,46,51`）。目前客戶 cookie 由 `next-admin/app/api/video/workbench/organization/route.ts:41` 只收 active（ADR 020 例外，不動） | 已一致 |
| meeting-service | 無（無 organizations／DB 客戶查詢；「客戶」只出現在註解 `lib/archive.py:12`） | — | 不適用 |
| video-service | 無（只讀寫 topics 表 `video-service/controller.py:61`） | — | 不適用 |
| node-api | 無（Supabase 只做 health `node-api/src/index.js:123`） | — | 不適用 |
| aw-image-probe／r2-egress-proxy／remotion-service／renderer／video-whisper-worker／wordpress | 無（grep `organizations\|org-search\|/api/ops/` 0 命中） | — | 不適用 |
| oracle-web（東西方命理）= `Projects/internal/ziwei-doushu/` | 無組織清單；只有外掛站台登記表，來源環境變數 `ORACLE_SITES`（`lib/sites/registry.ts:4`），不是 organizations | — | 不適用 |
| cognitive = `Projects/internal/cognitive-engineering-os/` | 無清單；登入表單手填 tenant_id（`ai_lego/apps/api/dashboard.html:143`），自有 tenant 概念，對 next-admin 組織只靠 `ENTITLEMENT_BILLING_ACCOUNTS` 對照（`ai_lego/platform/entitlement/check.py:119`） | — | 不適用 |
| hci = `Projects/internal/hci30/` | 無；`ORGANIZATION` 是研究對象實體（`app/server.mjs:583`），不是客戶 | — | 不適用 |

驗證：next-admin `npx vitest run lib/__tests__/org-list.test.ts lib/__tests__/organizations-bounded.test.ts app/api/video/workbench/bootstrap/route.test.ts` → 3 files / 9 passed。

# G4 MCP 入口：`submit_article`（probe）→ 內部路由 → `acceptExternalSubmission`

先讀以下文件和程式：
- `briefs/COMMON.md`
- `PLAN-GPT-INTAKE.md`
- G3 commit `f41b1449b`（`lib/content/topics/external-submission.ts`）
- probe：`lobster-factory/infra/hetzner-phase1-core/apps/aw-image-probe/` 的 `server.mjs`、`test-post.mjs`、`README.md`、`docker-compose.yml`

## 要的結果
1. **next-admin 內部路由** `app/api/internal/content/external-submission/route.ts`
   - 驗證：Bearer 密鑰，比照 `app/api/internal/codex-images/worker-auth.ts:6` 的做法。環境變數沒設時一律回 401。
   - probe 送來的是 probe 自己的 `site_id`（如 `aware-wave`）。路由用伺服器端的對照表換成 `wp_sites.id`，對照表放環境變數或 DB 都可以，選一個並寫明原因。S1 之後會統一成一份站點清單，這張卡先用最小的對照。
   - 呼叫 `acceptExternalSubmission(input, { actor: "mcp:gpt", via: "mcp" })`。
   - 錯誤碼對應：`invalid`→400、`site_not_found`→404、`forbidden`→403、`duplicate_keyword`→409、`blocked`→409。成功時回 202 並帶 `topicId`。
2. **小改 G3**：同一個 `requestId` 重交，而題目還停在「已核准但沒開始」（之前被每日上限擋下）時，要再試一次開始。其他狀態一律照舊，只回傳原題目。
3. **probe 新工具 `submit_article`**
   - 參數：`site_id`、`request_id`、`markdown`（含 meta 區塊、`COVER_TITLE`/`SUBTITLE`、`IMAGE_PLACEHOLDER_N`）、`body_images`（3–4 張原生檔案）、`cover_image`（1 張，16:9 底圖，圖上不要有字）、`square_image`（選填，1:1）、`social`（物件：頻道 → 文字）。
   - 圖片照現有流程收：`_meta["openai/fileParams"]`、只收 OpenAI 圖片來源、壓成 WebP。存 R2 時 key **一定要**符合 `DESIGN_KEY_RE`（`next-admin/lib/storage/r2.ts:325`），用 `buildWebImageKey` 的形狀，不能用 `web/aw-wp05/...`。
   - 比例不在 probe 裁，原圖照比例存；裁切由 G2 在 next-admin 做，只保留一處。
   - 把網址和其他欄位 POST 給內部路由，走容器網路 `http://next-admin:3000`，probe 的 compose 加進 `lobster-net`。
   - 回傳 `topic_id` 和狀態。同一個 `request_id` 重試時要沿用 probe 現有的排他 claim。
   - `get_job_status` 也要能查 `submit_article` 的結果，包含題目狀態。
4. `create_test_post` 保留不動，等 G6 實測通過後再停用。
5. README 補上 `submit_article` 的契約。新的環境變數只寫名稱，不寫值。

## 測試（只寫這些）
- 內部路由：
  - 沒帶密鑰 → 401。
  - 客戶的站 → 403。
  - 正常 → 202。
  - 同一個 `request_id` → 回同一個題目。
  - 卡在每日上限的題目重交 → 再試一次開始。
- probe：
  - `submit_article` 存的 key 通過 `DESIGN_KEY_RE`。
  - 送出的 payload 形狀正確，內部路由用 mock。
  - 同一個 `request_id` 不會重送。
- next-admin 和 probe 都要跑：`npx tsc --noEmit`／`npm run typecheck`，加上**全套** `npm test`。

## 邊界
- 不部署、不 push。
- 不改主機上的 `.env`：需要新增的密鑰寫進 RISKS，由監工在部署時處理。
- 不動 W1／W2 的檔案（`app/api/content/topics/submit/`、`TopicsBoard.tsx`）。
- commit 用 pathspec。

回報操作者一律繁體中文：FILES／TESTS（全套數字）／COMMITS／RISKS／一句結論。

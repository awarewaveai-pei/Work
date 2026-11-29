# Aware Wave Image Probe 0.4.0 — AW-WP-05 / AW-WP-06 / G4

來源：ks-aw-01 `/root/aw-image-probe/server.mjs`（映像 0.1.2；原 package/SDK 自報 0.1.0）。保留 `receive_image`、`receive_images`、`log_note`。工具只供持有現有秘密 MCP URL 的操作者測試；文章與原生圖片由 ChatGPT 聊天產出，主機不呼叫付費 AI 生成 API。

## ChatGPT 呼叫

沿用既有 MCP 連線網址；在 ChatGPT 重新整理連線的工具清單後呼叫 `create_test_post`。

| 參數 | 契約 |
|---|---|
| `site_id` | 先呼叫 `get_sites`；本輪核准 `aware-wave`、`soulful`，拒絕任意網址及未核准客戶 |
| `request_id` | 8–100 字元，英數、底線、連字號；每次新提交唯一，重試必須沿用 |
| `title` | 1–300 字元 |
| `html` | HTML 內文，最多 400,000 字元 |
| `images` | 4–10 個原生圖片檔案；第一張封面 4:3，其餘 3–9 張內文 3:2 |

`images` 使用已驗證 `_meta["openai/fileParams"]: ["images"]`。每個檔案物件宣告 `download_url`、`file_id`（必要）與 `mime_type`、`file_name`（選填）。ChatGPT 必須傳**對話中的檔案本身**，不要手填假網址、sandbox 連結或路徑。

比例不同會置中裁切；封面起始 1280×960、內文 1200×800。沿用現有 150 KiB 壓縮階梯，額外強制輸出與 WordPress 實際媒體均 `<200,000 bytes`。圖片可能降解析度以符合容量。封面設特色圖；內文經既有 Bridge 媒體流程上傳，使用網站可編輯的區塊附在 HTML 之後：Aware Wave 未裝 Kadence Blocks，使用原生 core/image；Soulful 已有 Kadence，沿用 BlockLibrary。狀態固定 `draft`；沒有公開發布參數。預覽須登入 WordPress；媒體檔本身和既有 WordPress 媒體庫一樣可公開存取。

## 交稿：`submit_article`（G4）

一站交一篇完成稿給 Aware Wave，由 next-admin 做成題目（文章＋社群貼文）。`create_test_post` 保留不動，G6 實測通過後再停用。

| 參數 | 契約 |
|---|---|
| `site_id` | `get_sites` 的站點 ID。站點檢查問 next-admin `GET /api/internal/content/intake-sites`（S1），不讀 `PROBE_SITES_JSON`；不在清單回 `site_not_allowed`，清單讀不到回 `intake_unreachable`／`intake_http_*`（`retryable: true`，什麼都沒送） |
| `request_id` | 同 `create_test_post`：8–100 字元英數／底線／連字號；重試必須沿用 |
| `markdown` | 全文，最多 400,000 字元；含 meta 區塊（`SEO_TITLE`、`META_DESC`、`FOCUS_KEYWORD`、`COVER_TITLE`、`COVER_SUBTITLE`）與每張內文圖一個 `IMAGE_PLACEHOLDER_N` |
| `body_images` | 3–4 個原生圖片檔案，依佔位符順序；數量要等於佔位符數 |
| `cover_image` | 1 個原生圖片檔案，16:9 底圖，圖上不要有字 |
| `square_image` | 選填，1 個 1:1 原生圖片檔案；沒給由封面裁 |
| `social` | 物件：頻道 → 文字（頻道鍵由 next-admin 檢查） |

- 圖片照 `create_test_post` 收：`_meta["openai/fileParams"]: ["body_images", "cover_image", "square_image"]`，只收 OpenAI 圖片來源，沿用 150 KiB WebP 壓縮階梯（長邊最多 1280）且 `<200,000 bytes`。**不裁切**，原比例存；比例由 next-admin（G2）裁，只有一處。
- R2 key 用 `buildWebImageKey`（`web/YYYY-MM/<uuid>.webp`），符合 next-admin `lib/storage/r2.ts` `DESIGN_KEY_RE`；不用 `web/aw-wp05/...`。`buildWebImageKey`／`isMintedDesignUrl` 也由 `build-shared.mjs` 從 next-admin 打包，不另寫。
- 上傳後以 `Authorization: Bearer $CONTENT_INTAKE_SECRET` POST `http://next-admin:3000/api/internal/content/external-submission`（容器網路 `lobster-net`），body `{ site_id, request_id, markdown, body_images: url[], cover_image: url, square_image?: url, social }`。
- 回傳成功：`topic_id`、`topic_status`、`created`、`missing_social`、`note?`（如每日上限）、`images[]`（角色、網址、容量、尺寸）。失敗：`error`（`intake_invalid`／`intake_forbidden`／`intake_site_not_found`／`intake_duplicate_keyword`／`intake_blocked` 為 next-admin 的明確拒絕，附中文 `message`）、`retryable`。
- 重試：同 `site_id`＋`request_id` 沿用同一排他 claim（`test-post-state`）。已收到 202 或明確拒絕 → 只回原結果（`replayed: true`），不再上傳也不再送。下載／壓縮／上傳失敗 → 釋放 claim，`retryable: true`。已上傳但 next-admin 回應不明（連不上、401、5xx）→ `retryable: true`，重試只用已存網址重送；內部路由對同一 `request_id` 回同一題目，不會多建。內容改了卻沿用 ID → `request_id_conflict`。

- 私鑰：`create_test_post` 與 `get_article_history` 仍直接打 WordPress Bridge，所以 `PROBE_SITES_JSON` 的私鑰還在。G6 已通過，下一步停用 `create_test_post`，之後把 `get_article_history` 也改問 next-admin，再從 `.env` 清掉私鑰（都不在 S1）。

## 查詢工具

| 工具 | 參數與結果 |
|---|---|
| `get_sites` | 無參數；轉呼叫 next-admin `GET /api/internal/content/intake-sites`（Bearer `CONTENT_INTAKE_SECRET`）。清單只有一份 `wp_sites`：同時符合 `content_defaults.externalIntake = true`、組織可用操作者訂閱、在 `CONTENT_INTAKE_SITE_MAP` 裡。回 `site_id`／`name`／`url`／`channels`（已連頻道的 writer key）／`daily_count`＋`submit_article` 圖片規則；不回任何金鑰 |
| `get_brief` | `site_id`；寫稿前先呼叫。轉呼叫 `GET /api/internal/content/intake-brief?site_id=`：網站策略（語言、目標國家、語氣、文章類型、易讀度、人稱、品牌語氣、行銷簡報、讀者輪廓、必附段落、禁用詞、圖片風格）、已連頻道與字數上限、近 90 天題目、本月提案中／已核准未做的題目、今天還可交幾篇（`daily.remaining`）、交稿格式。不在清單回 `site_not_allowed` |
| `get_daily_report` | `date`（`YYYY-MM-DD`，可省略＝各站自己組織的今天）；每天交完稿後呼叫，回報給操作者。轉呼叫 `GET /api/internal/content/intake-report?date=`（S7）。站點範圍同 `get_sites`。每站回：`daily`（`allowed`／`submitted_today` 只算 MCP 交的／`remaining`）、`counts`（排隊／製作中／已審核／已排程／已發布／失敗／已退回）、`articles[]`（題目、`via` mcp／web、`state_text`，已審核寫「已審核，等你按發布」、失敗原因 `error`、WP 草稿編輯網址 `wp_edit_url`、不通過的檢查一行 `failed_checks`）。網頁交的稿會列出但不算篇數；日期格式錯回 `bad_date` |
| `get_article_history` | `site_id`、`limit`（1–50，預設20）；讀真 WordPress 的近期公開文章＋最新30篇草稿，並非完整歷史或獨立內容策略資料庫 |
| `get_job_status` | `site_id`＋`request_id`；讀持久提交階段、已知 Post／Media ID 與原始結果；`submit_article` 另以內部路由 GET 讀題目現況 `topic: { topic_id, status, last_error }`（沒有題目為 `null`，讀不到附 `topic_error`）；不重送、不代表持續監控後續公開狀態 |

這輪是兩站草稿分流；沒有新增公開發布、WordPress 定時公開或 AI 定時生成。不能把站點查詢當成十站內容策略已全部接入。

回傳：`post_id`、`status`、`featured_media_id`、`media_ids`、`images[]`（容量、原始容量、WordPress 容量、尺寸、比例、角色）、`preview_url`、`edit_url`、`errors`。失敗提供 `error`、階段與已知 Post/Media ID；`needs_reconciliation` 表示先查主機紀錄與 WordPress，不能換 request_id 盲重送。

## 沿用路徑與機密

- `existing-runtime.mjs` 是 `build-shared.mjs` 從 `next-admin/lib/studio/wp-web-image.ts` 與 `lib/storage/r2.ts` 產生的套件；不另維護壓縮或 R2 邏輯。來源修改後跑 `npm run build:shared`；測試對照來源 SHA-256（統一 LF）。
- WordPress 走現有 Ed25519 `/aware-wave-bridge/v1/post`、`/post/read`、`/draft/update`、`/drafts`；沿用 PostCreator、MediaSideloader、BlockLibrary、CAS 草稿更新。沒有安裝第二個 WordPress 系統，也沒有修改外掛。
- `.env` 只在 ks-aw-01：`PROBE_SECRET`、`PROBE_SITES_JSON`（網站 ID → `base_url/key_id/private_key`，可加 `name`、`image_blocks: core|kadence`；預設沿用 Kadence；S1 起只剩 `create_test_post`／`get_article_history` 讀它，`get_job_status` 認它或 next-admin 清單任一）、`R2_API_TOKEN`、`R2_ACCOUNT_ID`、`R2_DESIGNS_BUCKET`、`R2_DESIGNS_PUBLIC_BASE`、`CONTENT_INTAKE_SECRET`（與 next-admin 同名變數同值）。不得輸出或提交。Soulful 本輪只授權手動觸發測試草稿，沒有開啟自動發文。
- 舊 `.secret`、`.url`、inbox、cloudflared 與 tunnel.sh 原地保留，均排除 Git。原生檔、log、提交紀錄不進映像／Git。MCP URL 路徑是憑證，不放 README、WORKLOG 或 GitHub。
- 下載只允許 OpenAI 圖片來源，逐跳檢查轉址，上限 20 MiB／檔、30 秒；單圖 25 MP 解碼上限。動畫拒絕。`PROBE_ALLOW_HTTP=1` 只允許 loopback，僅隔離 E2E 使用，正式 compose 不設定。
- `site_id`＋提交 ID 固定內容意圖；同一 ID 可在不同站獨立提交。圖片原始 SHA-256＋網站＋標題＋HTML 再做去重。`/data/inbox/test-post-state` 的排他 claim 和遠端寫入前紀錄跨重啟持續存在；讀取舊0.2紀錄時先驗網站歸屬，避免升級重建舊草稿或跨站洩漏結果。結果不確定時保留失敗與已知 ID，禁止自動重建；不刪操作者草稿，也不自動發布。

## 測試、部署與回復

```powershell
npm ci --prefix lobster-factory/infra/hetzner-phase1-core/apps/aw-image-probe
npm run typecheck --prefix lobster-factory/infra/hetzner-phase1-core/apps/aw-image-probe
npm test --prefix lobster-factory/infra/hetzner-phase1-core/apps/aw-image-probe
```

第一次：在主機以 root 執行 `python3 adopt-012.py <已審查的 docker-compose.yml>`。它備份舊 source／容器設定、保留舊容器與映像，將既有金鑰直接帶入主機 0600 `.env`，透過 `safe-infra-patch.sh compose-new` 接管原 0.1.2，失敗還原。既有 inbox 不搬不刪。

後續僅走主機 `/root/lobster-phase1/scripts/sg-deploy.sh aw-image-probe`。`own-compose-apps.sh` 登記唯一 compose/project/env 路徑；部署含新映像 syntax＋test gate、healthcheck、HTTP smoke、快照、失敗自動回退與既有部署結果通知。

回復：主機 `/root/lobster-phase1/scripts/rollback-phase1.sh restore aw-image-probe <快照標籤>`。第一次部署的快照是已接管的原 0.1.2。回退不刪 inbox／提交紀錄，也不刪測試草稿。

`e2e.mjs` 只在隔離候選容器執行：唯讀掛載已接收的原生圖片為 `/fixtures`，透過 loopback 傳檔，實際呼叫 HTTP MCP→既有 R2→真 WordPress Bridge。可設 `E2E_IMAGE_COUNT=4|10`、`E2E_SITE_ID`、`E2E_RUN_KEY`、`E2E_FIXTURE_OFFSET`；兩站使用相同 run key、不同文章與圖片驗證分流。同站再呼叫必須回同一 Post ID，並驗證任務／文章查詢。它不冒充新一輪 ChatGPT 前景交付；已另觀察到真實原生來源提交 `AW-WP-05-001` → 草稿96。

`node repair-owned-draft.mjs <site_id> <request_id>` 預設只預覽；加 `--apply` 只可修本 MCP 成功紀錄所屬的草稿，先在 state/repair-backups 保存完整內容，再以 CAS 將已知尾端圖片 wrapper 換成 core/image。文章文字與既有圖片替代文字保留，圖片 ID／來源必須逐一相符；拒絕已公開文章、非本工具紀錄，以及含額外文字／區塊或媒體不符的尾段。

## 固定網址（S6，2026-11-30）

ChatGPT 連線網址：`https://mcp.aware-wave.com/mcp/<PROBE_SECRET>`。秘密在主機 `/root/aw-image-probe/.env` 的 `PROBE_SECRET`，不寫進任何文件。舊的臨時 trycloudflare Tunnel（`tunnel.sh`）在操作者把 ChatGPT 改到新網址並確認可用之前保留，之後由監工關。

| 層 | 做法 | 主機位置 |
|---|---|---|
| DNS | Cloudflare `A mcp → 145.239.195.47`，開代理 | record ID 存 `/root/aw-image-probe/mcp-dns-record.id` |
| nginx | 主機 nginx 獨立 vhost（同 `trust`／`video-svc` 型）：`cf-only.conf`；只代理 `= /health` 與 `^~ /mcp/` 到 `127.0.0.1:8787`，其他一律 404；`/mcp/` 關 buffering、timeout 600s、`limit_req zone=general`、body 2m；`access_log off`（路徑含秘密） | `/etc/nginx/sites-available/mcp.aware-wave.com`（+ sites-enabled 連結） |
| 憑證 | certbot `--nginx` 獨立一張 `mcp.aware-wave.com`，自動續期與其他張相同 | `/etc/letsencrypt/live/mcp.aware-wave.com/` |

改 vhost 只走 `safe-infra-patch.sh host-nginx /etc/nginx/sites-available/mcp.aware-wave.com mcp.aware-wave.com/health`（失敗自動還原；備份在 `/root/lobster-phase1/safe-patch-backups/`）。錯的秘密路徑由 probe 回 404；`GET` 正確路徑回 405（只收 POST）。Cloudflare WAF 未改：Bot Fight Mode 開著、rate limit 每 IP 50 次／10 秒對 `mcp` 有效。

驗證：

```bash
curl -s https://mcp.aware-wave.com/health          # {"ok":true,"version":"0.4.0"}
curl -s -o /dev/null -w "%{http_code}" https://mcp.aware-wave.com/   # 404
# initialize 只在主機跑，秘密從 .env 讀、不印出
```

回復（整個拆掉，舊 Tunnel 不受影響）：

```bash
rm /etc/nginx/sites-enabled/mcp.aware-wave.com && nginx -t && systemctl reload nginx
mv /etc/nginx/sites-available/mcp.aware-wave.com /root/lobster-phase1/safe-patch-backups/
certbot delete --cert-name mcp.aware-wave.com
# Cloudflare: DELETE /zones/<aware-wave.com zone>/dns_records/$(cat /root/aw-image-probe/mcp-dns-record.id)
```

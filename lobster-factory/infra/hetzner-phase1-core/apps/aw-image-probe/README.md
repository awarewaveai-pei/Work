# Aware Wave Image Probe 0.2.0 — AW-WP-05

來源：ks-aw-01 `/root/aw-image-probe/server.mjs`（映像 0.1.2；原 package/SDK 自報 0.1.0）。保留 `receive_image`、`receive_images`、`log_note`。新增工具只供持有現有秘密 MCP URL 的操作者測試，不是收費產品或自動文章引擎。

## ChatGPT 呼叫

沿用既有 MCP 連線網址；在 ChatGPT 重新整理連線的工具清單後呼叫 `create_test_post`。

| 參數 | 契約 |
|---|---|
| `site_id` | `aware-wave`；網站由主機允許清單決定，拒絕任意網址及未核准客戶 |
| `request_id` | 8–100 字元，英數、底線、連字號；每次新提交唯一，重試必須沿用 |
| `title` | 1–300 字元 |
| `html` | HTML 內文，最多 400,000 字元 |
| `images` | 4–10 個原生圖片檔案；第一張封面 4:3，其餘 3–9 張內文 3:2 |

`images` 使用已驗證 `_meta["openai/fileParams"]: ["images"]`。每個檔案物件宣告 `download_url`、`file_id`（必要）與 `mime_type`、`file_name`（選填）。ChatGPT 必須傳**對話中的檔案本身**，不要手填假網址、sandbox 連結或路徑。

比例不同會置中裁切；封面起始 1280×960、內文 1200×800。沿用現有 150 KiB 壓縮階梯，額外強制輸出與 WordPress 實際媒體均 `<200,000 bytes`。圖片可能降解析度以符合容量。封面設特色圖，其餘經既有 BlockLibrary 產生 Kadence 圖片區塊，附在 HTML 之後。狀態固定 `draft`；沒有公開發布參數。預覽須登入 WordPress；媒體檔本身和既有 WordPress 媒體庫一樣可公開存取。

回傳：`post_id`、`status`、`featured_media_id`、`media_ids`、`images[]`（容量、原始容量、WordPress 容量、尺寸、比例、角色）、`preview_url`、`edit_url`、`errors`。失敗提供 `error`、階段與已知 Post/Media ID；`needs_reconciliation` 表示先查主機紀錄與 WordPress，不能換 request_id 盲重送。

## 沿用路徑與機密

- `existing-runtime.mjs` 是 `build-shared.mjs` 從 `next-admin/lib/studio/wp-web-image.ts` 與 `lib/storage/r2.ts` 產生的套件；不另維護壓縮或 R2 邏輯。來源修改後跑 `npm run build:shared`；測試對照來源 SHA-256（統一 LF）。
- WordPress 走現有 Ed25519 `/aware-wave-bridge/v1/post`、`/post/read`、`/draft/update`、`/drafts`；沿用 PostCreator、MediaSideloader、BlockLibrary、CAS 草稿更新。沒有安裝第二個 WordPress 系統，也沒有修改外掛。
- `.env` 只在 ks-aw-01：`PROBE_SECRET`、`PROBE_SITES_JSON`（網站 ID → `base_url/key_id/private_key`）、`R2_API_TOKEN`、`R2_ACCOUNT_ID`、`R2_DESIGNS_BUCKET`、`R2_DESIGNS_PUBLIC_BASE`。不得輸出或提交。
- 舊 `.secret`、`.url`、inbox、cloudflared 與 tunnel.sh 原地保留，均排除 Git。原生檔、log、提交紀錄不進映像／Git。MCP URL 路徑是憑證，不放 README、WORKLOG 或 GitHub。
- 下載只允許 OpenAI 圖片來源，逐跳檢查轉址，上限 20 MiB／檔、30 秒；單圖 25 MP 解碼上限。動畫拒絕。`PROBE_ALLOW_HTTP=1` 只允許 loopback，僅隔離 E2E 使用，正式 compose 不設定。
- 提交 ID 固定內容意圖；圖片原始 SHA-256＋網站＋標題＋HTML 再做去重。`/data/inbox/test-post-state` 的排他 claim 和遠端寫入前紀錄跨重啟持續存在。結果不確定時保留失敗與已知 ID，禁止自動重建；不刪操作者草稿，也不自動發布。

## 測試、部署與回復

```powershell
npm ci --prefix lobster-factory/infra/hetzner-phase1-core/apps/aw-image-probe
npm run typecheck --prefix lobster-factory/infra/hetzner-phase1-core/apps/aw-image-probe
npm test --prefix lobster-factory/infra/hetzner-phase1-core/apps/aw-image-probe
```

第一次：在主機以 root 執行 `python3 adopt-012.py <已審查的 docker-compose.yml>`。它備份舊 source／容器設定、保留舊容器與映像，將既有金鑰直接帶入主機 0600 `.env`，透過 `safe-infra-patch.sh compose-new` 接管原 0.1.2，失敗還原。既有 inbox 不搬不刪。

後續僅走主機 `/root/lobster-phase1/scripts/sg-deploy.sh aw-image-probe`。`own-compose-apps.sh` 登記唯一 compose/project/env 路徑；部署含新映像 syntax＋test gate、healthcheck、HTTP smoke、快照、失敗自動回退與既有部署結果通知。

回復：主機 `/root/lobster-phase1/scripts/rollback-phase1.sh restore aw-image-probe <快照標籤>`。第一次部署的快照是已接管的原 0.1.2。回退不刪 inbox／提交紀錄，也不刪測試草稿。

`e2e.mjs` 只在隔離候選容器執行：唯讀掛載已接收的原生圖片為 `/fixtures`，透過 loopback 傳檔，實際呼叫 HTTP MCP→既有 R2→真 WordPress Bridge；可設 `E2E_IMAGE_COUNT=4|10`，同一 ID 再呼叫必須回同一 Post ID。它不證明新一輪 ChatGPT 前景檔案交付；該步由操作者回 ChatGPT 直接測試。

目前沿用原臨時 Cloudflare Tunnel；程序或主機重開可能換公開網址。這次不另建網域、排程或 AI 引擎。正式 MCP 仍沿用原秘密路徑與三個舊工具。

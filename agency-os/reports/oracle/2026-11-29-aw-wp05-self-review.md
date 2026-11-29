# AW-WP-05 書面對抗自審（非跨模型 oracle）

- 範圍：`apps/aw-image-probe` 全部來源、Dockerfile／compose／ignore、`scripts/own-compose-apps.sh`、`scripts/check-compose-invariants.py`、系統登記列。
- Claude Max 已登入，但實際 CLI 回 `You've hit your 5-hour limit · resets 6:10pm (Asia/Taipei)`；額度斷路器設至 2026-11-29 18:10 +08:00。依操作者限制不轉付費 API，依 AGENTS §4 走書面自審＋守衛突變；沒有宣稱 Claude 審查通過。
- 不變量：核准網站＋固定草稿；每圖 WebP `<200000 bytes`；封面 4:3、3–9 張內文 3:2；遠端 create 前有持久排他紀錄；結果不確定不得自動重建；原生圖與 secrets 不進 Git。

## 檢查與處置

1. 網站授權：`test-post.mjs:86` 用 own-property 查允許清單；補拒絕 `__proto__`、`constructor`，不能繼承 Object 屬性。SDK 參數沒有金鑰／網站網址 override；正式清單只有 Aware Wave。
2. 發布限制：`test-post.mjs:143` 固定 `status: draft`，HTML 經既有 `/draft/update` CAS 更新；來源外掛 `DraftPostEditor.php` 拒絕 live post。真 WP 77／89 均 draft，匿名 REST 401，特色圖 78／90。
3. 重送：`test-post.mjs:121` request ID 綁意圖；`test-post.mjs:123` SHA-256 指紋排他 claim；`test-post.mjs:141` 在非冪等 create 前同步紀錄；重啟／逾時／別的 request ID 均不自動再建。只有取得 claim 者可寫 job 結果，避免錯誤路徑覆蓋別人的紀錄。
4. 網路／解碼：`download.mjs:2` 只收 OpenAI 圖片來源、每次轉址再驗證、拒絕 credentials 與私網；正式 compose 沒有 HTTP 測試開關。20 MiB／檔、25 MP／圖、依序處理，記憶體 512 MiB／no-swap／pids／init／健康探針均有界限。
5. 容量與媒體：重用既有 codec 與 R2 transport；`test-post.mjs:110` 後驗證真 WebP，再讀 WordPress media_details.filesize。真實 4／10 張測試最大 151596 bytes，特色／內文 Media ID 與既有 Kadence 區塊讀回相符。
6. 部署：`adopt-012.py` 只接受已知 0.1.2，先備份 source／容器設定，保留原 inbox／舊容器。現有金鑰直接在主機 0600 檔流轉，不打印；compose 只經 safe-infra-patch，程式只經 sg-deploy，後者含測試／健康／smoke／快照回復。
7. 原本三工具名稱與 fileParams 保留；新增工具 4–10 張契約由真 HTTP SDK tools/list 驗證。長回應 SSE keepalive 的測試解析已修正；沒有因解析失敗另換 ID 建草稿。

## 守衛突變（每次只拔一個，僅 TEMP 副本）

`C:\Users\user1115\AppData\Local\Temp\aw-wp05-mutation-20261129-163028`：

- 拔網站 guard → `unknown site` 指名測試 exit 1；還原 exit 0。
- 固定 draft 改 publish → `four images` 指名測試 exit 1（publish !== draft）；還原 exit 0。
- 正式檔未突變；本機 11 tests PASS、Linux 候選映像 11 tests PASS、own-compose 87 PASS。

## 剩餘限制

- Bridge create 沒有原生冪等鍵；網路中斷而無 Post ID 時保留 state、要求人工對帳，不自動補建。失敗的 R2／媒體可能保留供查證，不刪使用者資料。
- draft 文章受權限保護，媒體檔仍沿用既有公開媒體庫語意。
- 原臨時 Cloudflare Tunnel 沿用，重啟可能改網址；本次不另建長期網域或排程。
- 真實測試使用先前已接收的原生圖片 fixture；ChatGPT 新一輪前景原生檔交付仍由操作者於新工具清單刷新後執行。

- REVIEW_DONE: critic=Deep | verdict=warn | findings=0c/0m/0n
- ORACLE_WAIVED: Claude Max quota blocked until 2026-11-29T18:10:00+08:00; paid API forbidden; adversarial self-review and isolated site/draft mutation red-green evidence completed.

部署後補驗：公開 MCP 0.2.0／四工具／4–10 張 metadata；Post77、89 跨部署 replay PASS；Bridge read200／nonce重播401／壞簽名write401；正式 HTTP 測試開關未設定。新增 Actions CI 只讀 contents、Node22、npm ci→typecheck→tests，沿用既有 action 主版；監看共用 codec／R2 檔使 bundle 漂移會變紅，YAML 結構 PASS。

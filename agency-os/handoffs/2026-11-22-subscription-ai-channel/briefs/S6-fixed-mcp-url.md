# S6 MCP 固定網址（取代臨時 Tunnel）

先讀：
- `agency-os/AGENTS.md` §0（部署、compose／nginx 只能走 safe-infra-patch）
- `runbooks/CLOUDFLARE-WAF-SETUP.md`
- probe 的 `README.md`（秘密路徑 `/mcp/<PROBE_SECRET>` 就是憑證）

## 問題
probe 現在靠主機上 `/root/aw-image-probe/tunnel.sh` 跑一個 trycloudflare 臨時 Tunnel，對外網址是隨機的 `*.trycloudflare.com`。主機重開或程序掛掉，網址就會變，操作者在 ChatGPT 設好的 MCP 連線就斷了。

## 要的結果
給 probe 一個固定的網址：**`mcp.aware-wave.com`**。

1. **先調查再動手**：
   - aware-wave.com 的 DNS 是否在 Cloudflare。
   - 主機上 `lobster-nginx` 或主機 nginx 現在怎麼接各個子網域，找一個現有子網域的設定當範本。
   - 主機和筆電上有沒有可用的 Cloudflare API token。只查名稱，不印值；值在筆電的 `mcp/user-env.ps1`，可以用 `scripts/secrets-vault.ps1` 讀。
   - Cloudflare 的 WAF 規則會不會擋 MCP 的 POST（ChatGPT 的請求）。
2. **做法**：照主機現有子網域的同一套做法。
   - DNS 建一筆 `mcp` 指向主機，開 Cloudflare 代理。
   - nginx 只代理 `/mcp/` 和 `/health` 到 `127.0.0.1:8787`，其他路徑一律回 404。
   - 憑證沿用現有做法。
   - nginx 的改動**只能**用 `/root/lobster-phase1/scripts/safe-infra-patch.sh`：`host-nginx` 或 `nginx` 型，看那個子網域屬於哪一種。
   - SSE／串流需要的設定（關掉 buffering、拉長 timeout）要加上。
3. **驗證**：
   - `https://mcp.aware-wave.com/health` 回 200。
   - 錯的秘密路徑回 401 或 404。
   - 用正確的秘密路徑對 MCP 做一次 `initialize`，確認能連上。秘密只在主機上讀，不印出來。
4. **舊的臨時 Tunnel 先不要關**。操作者把 ChatGPT 的連線改成新網址、確認可用之後，才由監工關掉。在回報裡寫清楚：操作者要在 ChatGPT 改成的新網址，格式是 `https://mcp.aware-wave.com/mcp/<秘密>`。秘密在主機的 `/root/aw-image-probe/.env` 或 `.url`，**回報不可以寫出秘密**，只寫去哪裡拿。
5. 把做法和回復步驟寫進 probe 的 README，加一段「固定網址」，commit 用 pathspec。

## 邊界
- Bash 碰主機的第一行要寫 `# CONFIRMED-HIGH-RISK: 操作者 11-30「繼續做」S4–S7，含 S6 固定網址`。
- 改任何東西之前先備份；nginx 失敗時 safe-infra-patch 會自動還原，照它的結果判斷。
- 不改 WAF 規則：如果會被擋，停下來回報。
- 不關舊 Tunnel、不改 PROBE_SECRET、不印任何金鑰。
- 卡住超過 20 分鐘就停下來，照實回報。

回報（繁體中文）：
- 每一步的結果與證據
- 改了哪些主機檔案，以及各自的備份位置
- 操作者要做的事（只寫一行）
- 花費
- 一句結論

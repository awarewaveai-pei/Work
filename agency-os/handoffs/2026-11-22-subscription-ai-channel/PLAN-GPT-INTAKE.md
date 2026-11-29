# GPT 訂閱交稿 × 十站 × 兩個入口（2026-11-29 Fable 研究；監工抽查 file:line 屬實）

路徑縮寫：`NA`＝`lobster-factory/infra/hetzner-phase1-core/apps/next-admin`，`PR`＝`.../apps/aw-image-probe`。

## 結論
- 沿用 ChatGPT 的大方向：一個 MCP、用 `site_id` 分流、GPT 寫文生圖、AW 做後段。
- 不沿用「直接寫進 WordPress」和「WordPress 排程公開」，改成交給題目管線。
- 站點清單只留 `wp_sites` 一份。probe 不碰 WordPress，也不持有各站金鑰。
- 每日流程不依賴 GPT 半夜自己開工。排程任務能否呼叫自訂 MCP、能否傳圖檔，目前未證實。

## 架構
- ChatGPT 端工具：`get_sites`、`get_brief`、`submit_article`、`get_daily_report`。
- probe 只做三件事：收圖、壓成 WebP、存 R2。key 要符合 `DESIGN_KEY_RE`（`NA/lib/storage/r2.ts:325`）。
- 網頁端：content.aware-wave.com/topics 與 app 題目頁共用 `TopicsBoard`，加一個「交付外部稿件」表單。
- 兩個入口都呼叫同一個 `acceptExternalSubmission()`，後面接 `content_topics` → `makeStarted`。`makeStarted` 會套封面、跑 SEO 與檢查、建 WP 草稿和社群草稿。
- 外部題目停在 `reviewed`，由人按「發布」。原因：`tick.ts:157-168` 會依網站設定自動發布。
- 接入點：`make.ts:231` 之後。`draw` 換成取交來的圖；社群內容由 `write-posts.ts:169` 的 `ask` 注入。

## ChatGPT 方案逐點判斷
| 項目 | 判斷 | 依據 |
|---|---|---|
| `get_sites`、`get_article_history`、`get_job_status`、兩站分流 | 已存在 | `PR/server.mjs:74-80`、`PR/site-tools.mjs:7-40` |
| `create_post` 直寫 WP | 不採用，會缺封面、SEO、檢查、社群 | `PR/test-post.mjs:157-177` |
| `schedule_post`／WP 排程 | 做不到，也不該做 | Bridge 不支援 `future`（`wordpress-core.ts:396-405`）；管線不靠 wp-cron（`tick.ts:8-10`）；已有 `scheduled_for`（`tick.ts:167`） |
| GPT 規劃主題 | 可以，但結果要寫進 `content_topics`，並關掉該站的付費規劃 | `plan-due.ts`、`daily.ts` |
| 封面 4:3、內文 3:2 | 跟現行規格衝突，待操作者決定 | 現行內文 4:3、封面底圖 16:9 再套成 1200×900（`article-image.ts:12,15`） |

## 每天的流程
1. 操作者早上在 ChatGPT 說「開始今天的」。
2. GPT 依序呼叫 `get_sites` → 每站 `get_brief` → 寫稿、生圖 → `submit_article`，一站交一次，各自用自己的 `request_id`。
3. AW 在幾分鐘內建好題目、封面、WP 草稿、社群草稿。
4. 操作者到題目頁看，按「發布」。
5. 中途碰到生圖上限：已交的不重做，之後接著交。

## 卡片與順序
| 順序 | 卡 | 目標 |
|---|---|---|
| 1 | G1 | `makeArticle` 拆成「寫」和「收尾」 |
| 1 | G2 | 外部稿走收尾、社群用交來的文字、不自動發布 |
| 1 | G3 | 唯一接收點 `acceptExternalSubmission()`：驗證、`request_id` 冪等 |
| 2 | G4 | MCP 入口：內部路由加 `submit_article`，走 `lobster-net` |
| 2 | W1 | 網頁入口路由：收檔、壓圖、存 R2 |
| 2 | W2 | `TopicsBoard` 加「交付外部稿件」，門和員工頁共用 |
| 3 | G5 | 帳本記「訂閱、0 元」 |
| 3 | G6 | 兩站部署實測：兩個入口各交一篇 |
| 4 | S1 | 站點清單合一：`get_sites`／`get_article_history` 改問 next-admin，移除 `PROBE_SITES_JSON` 的金鑰 |
| 4 | S2 | `get_brief`：策略、禁用詞、必附段落、頻道、近 90 天題目、今日篇數 |
| 4 | S3 | 網站設定加兩個欄位：「接受外部交稿」「每天幾篇」 |
| 5 | S4 | 交稿逐件排隊，先回 202 |
| 5 | S5 | 每日上限要夠十站用（目前是每組織 1–10，`0125` migration） |
| 5 | S6 | MCP 固定網域（目前是臨時 Tunnel） |
| 6 | T1–T5 | 實測：排程任務能否呼叫 MCP、能否傳圖、每天 40 張圖、連交幾站、十篇壓測 |
| 7 | S7 | `get_daily_report` |
| 7 | G7 | 影片 |

- 同一順序號的卡要依序做，不能平行（G1–G3 同檔）。
- 順序 2 的兩條可以平行：G4 一條，W1→W2 一條。
- `create_test_post` 保留到 G6 通過，之後停用。

## 操作者決定（2026-11-29）
1. 圖片比例：內文 3:2、封面 4:3。自動產文現在內文用的是 4:3（K10，`article-image.ts:12`），由 G0 改成 3:2，讓兩條路一致。
2. GPT 交的封面只是「底圖」：16:9、圖上不要有字。程式拿 `COVER_TITLE`／`COVER_SUBTITLE` 套成 1200×900 的統一版型（上圖、下字）。社群用的直式封面由程式另外裁，或請 GPT 另交一張 1:1。
3. 權限：
   - 各公司的人只看得到自己的內容（產品門 `canAccessOrg`）。
   - 操作者用員工身分代操，可以操作全部網站。
   - 這些網站都屬於操作者，所以交稿入口也開給各公司的人。
   - 每家公司的 org metadata 要標成操作者訂閱可用（`text-road-guard.ts` 的 `ownerSubscriptionOn`），在 S1 一起處理。

## 未讀
- 十站各屬哪個組織、目前登記了幾站
- `MarketingBrief` 的欄位
- R2 配額
- 操作者的 ChatGPT 方案別

## 公開資料（排程任務、生圖上限，彼此矛盾，視為未證實）
- porteden.com/blog/chatgpt-scheduled-tasks-tools
- community.openai.com/t/task-connection-google-sheets/1382361
- community.openai.com/t/image-creation-limit-720-hour-wait/1340856

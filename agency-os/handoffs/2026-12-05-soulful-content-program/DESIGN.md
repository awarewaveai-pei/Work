# Soulful 內容工程 設計（2026-12-05）

讀者＝AI agent。狀態只在 `data.mjs`；本檔只放決策與做法。`NA` = `lobster-factory/infra/hetzner-phase1-core/apps/next-admin`，`BR` = `lobster-factory/packages/wp-bridge-plugin`。

## 1 任務
目標：AI 完整操控 soulfulexpression.org（全欄位、內部連結、外掛更新），內容工具一次排月/季/年活動（市場研究→熱門話題→標題→文章→SEO+GEO→草稿）。
根本問題：三塊都已有大半實作，缺口在「接起來」與「安全閘」，不是重寫。

## 2 現況（已驗證）
- 內容管線：P1–P9 全 done（`agency-os/handoffs/2026-10-24-auto-content-supervisor/data.mjs:65-161`）。月提案 `NA/lib/content/topics/plan.ts:158` 每月 28 題（`:20`）；只排本月 `plan-due.ts:30`；`content_topics.month` 限每月 1 號（`packages/db/migrations/0121_content_topics.sql:40`）。22 項 SEO/GEO 檢查 `NA/lib/seo/rankmath-checker.ts:99`；審核閘只看 SEO 綠燈 `NA/lib/content/topics/review.ts:66`。發佈走 bridge `/post` `NA/lib/content/publish/wordpress-core.ts:388-420`。
- 市場研究 route `NA/app/api/content/market-analysis/route.ts:43` 存在，`lib/content/topics/*` 未引用。GSC：0 筆。
- Bridge v0.25.1（`BR/aware-wave-wp-bridge.php:6`）：只建 `post`（`BR/includes/Post/PostCreator.php:50`）、只改草稿內文；Rank Math 3 欄只在建立時；無 ACF/ACPT/CPT/自訂分類/發佈既有稿；稽核只 error_log；`/option/{name}` 無 allowlist（`BR/includes/Http/RestController.php:257-285`）；無 request_id 冪等。設計 SSOT 已規劃 L1 通用 meta/CPT/term、L2 Rank Math adapter、L3 外掛生命週期（`BR/WP_BRIDGE_CONTROL_PLANE_DESIGN.md:54-55,99`）。
- 內部連結：soulful 裝的是 Internal Link Juicer（slug `internal-links`），bridge 已寫 `ilj_linkdefinition`（`PostCreator.php:121`）。Rank Math `wp_rank_math_internal_links` 是 Rank Math 自算的連結計數表，不寫。
- 外掛更新三條路：MainWP 只有加站/讀備份/觸發 cron，無更新程式（`NA/lib/site-flow/mainwp-client.ts:74,96`、`NA/lib/schedules/host-jobs.ts:32,44`）；`scripts/update-client-wp-plugins.ps1:9-17` 有備份→逐個更新→健康檢查→自動還原；`NA/app/api/ops/clients/[slug]/wp-update/route.ts` 無備份、無還原（grep backup＝0）。wave 清單兩份來源：DB `client_config.waves` 與 `tenants/*/core/wp-update-config.json`。

## 3 風險
- R1（現在就在）：後台 wp-update 按鈕對 soulful 已可用（c50d6f8f1＋今日設定），無備份閘，違反 `.claude/commands/wp-maintenance.md` 規則。
- R1b（今日造成）：next-admin 不得持有主機 shell（不變量 I3，`lobster-factory/infra/hetzner-phase1-core/apps/next-admin/lib/site-flow/gate-client.ts:1-2`）；今日加的 `SSH_KEY_KS_AW_01`（ubuntu＋sudo docker，無 forced command）違反 I3。U2 收尾時移除該金鑰、compose 變數與 authorized_keys 行。
- R2：bridge `/option` 有 write 金鑰即可改 `siteurl`、`active_plugins`。擴充寫入面前必先關。
- R3：寫入既有已發佈文章＝正式內容變更；需 before 值與一鍵還原。
- R4：license-gated 外掛（`wp-update-config.json:52-59`）wp-cli 更新會靜默失敗。
- R5：排名第一無法保證；只能保證 SEO/GEO 檢查與追蹤。
- R6（接受）：plugin-update 失敗還原 DB 會丟掉 export 後幾秒的寫入（`aw-hosting-gate.sh` plugin-update `db_restore`，與 `site-wp plugins` 同取捨）；更新中 `.maintenance` 擋訪客，窗口僅秒級。Codex review-ef11f771。

## 4 方案
- A 最小：route 補備份；bridge 加幾個 Rank Math 欄位；提案迴圈跑 3/12 個月。rollback＝git revert。缺點：更新引擎仍兩份、欄位寫死 soulful、無稽核。
- B 完整（建議）：一條更新引擎、bridge 欄位由站上自報（任何站可用）、寫入全進 EventLog 可還原、活動是一筆資料。rollback：每卡獨立 revert；bridge 舊版 zip 可回裝；DB 改動只加表/加可空欄位。

## 5 建議＝B，決策
- D1 外掛更新唯一引擎＝主機閘 `aw-hosting-gate.sh` 新 sub-verb `site-wp <slug> plugin-update <plugin>`（沿用同檔 `plugins` sub-verb 的 DB 匯出／失敗還原，`scripts/aw-hosting-gate.sh:648-660`；加 plugins 目錄快照與健康檢查；licenseGated 拒絕）。一次一個外掛；wave 順序由 next-admin 經 `gate-client.ts` 逐一呼叫。route 與 ps1 只是呼叫者；刪 route 內 SSH/wp-cli 迴圈與 `wpCommand`。soulful 是手建站：compose 在 `/root/soulful`、DB 名 `soulful`（非 render.sh 預設的 `/root/sites/<slug>`、`wordpress`），未登記於 `/etc/awarewave/sites.d/`；U1 讓 registry 可登記既有站（明示 compose_dir、db_name，經驗證），gate 不另開例外路徑。MainWP 留做畫面盤點與 WPvivid 異地備份（Tier 2），不寫更新自動化（repo 無其 API 程式，且無逐個健康檢查與還原）。
- D2 wave 與 licenseGated 清單 SSOT＝DB `client_config`；`wp-update-config.json` 刪這兩段。
- D3 Bridge 欄位不寫死：`/schema` 回報站上 post type、taxonomy、ACF 群組欄位、ACPT 欄位、Rank Math 鍵、ILJ；寫入只准 schema 內欄位（allowlist 即 schema）。
- D4 每次寫入進 `awbridge_events`（key、route、對象、before、after、request_id）；`/revert/{event}` 還原。request_id 重送回同一結果。
- D5 活動＝新表 `content_campaigns`（站、期間 month/quarter/year、主題、每月題數、市場研究快照）；`content_topics.campaign_id` 可空 FK。月題目表不改。
- D6 預設只存草稿；自動發佈沿用站設定 `publishMode`，預設關。

## 6 卡（狀態在 data.mjs）
| 卡 | 做什麼 | 檔 | 風險 |
|---|---|---|---|
| U1 | gate `site-wp plugin-update`＋registry 登記既有站＋host-script 測試；licenseGated 拒絕（briefs/U1.md） | `lobster-factory/infra/hetzner-phase1-core/scripts/aw-hosting-gate.sh`、`scripts/templates/client-wp/render.sh`、`tests/host-scripts/` | Medium |
| U2 | route 經 `gate-client.ts` 呼叫 U1、刪 SSH 迴圈與 wpCommand；ps1 退役（改呼叫同一 verb）；waves/licenseGated 移 DB；移除 `SSH_KEY_KS_AW_01` | `NA/app/api/ops/clients/[slug]/wp-update/`、`scripts/update-client-wp-plugins.ps1` | Medium |
| B1 | `/option` allowlist；`/draft/update` 跑 KadenceValidator；request_id | `BR/includes/Http/` | Medium（資安） |
| B2 | `awbridge_events` 表＋`/revert` | `BR/includes/` | Medium |
| B3 | `/schema` 站上欄位自報 | `BR/includes/` | Low |
| B4 | `/post/update`：title/excerpt/status/terms/featured/CPT/meta/ACF/ACPT/Rank Math 全欄位（robots/canonical/schema/OG） | `BR/includes/Post/` | Medium |
| B5 | 發版＋rollout 到 soulful | `scripts/release-wp-bridge.sh`、`scripts/rollout-wp-bridge.ps1` | High |
| C1 | `content_campaigns`＋期間迴圈提案＋頁面；每月題數改為活動設定（現寫死 `PLAN_TOPICS=28`，`NA/lib/content/topics/plan.ts:20`） | `packages/db/migrations/`、`NA/lib/content/topics/` | Medium（migration） |
| C2 | 市場研究結果存進活動並餵提案 prompt | `NA/lib/content/topics/plan.ts` | Low |
| C3 | 標題：每題產多個、評分取最佳（重用 `NA/app/api/content/title/route.ts` 的邏輯） | `NA/lib/content/topics/` | Low |
| C4 | 審核閘加 GEO 門檻（22 項中 3 項 AEO） | `NA/lib/content/topics/review.ts` | Low |
| C5 | 發佈帶全欄位：依 B3 schema 由 AI 產值、送 B4 | `NA/lib/content/publish/` | Medium |
| C6 | GSC 來源＋排名追蹤 | `NA/lib/content/` | Medium（需 Google OAuth） |
| C7 | 既有文章補欄位：依 B3 列缺欄清單→操作者同意→B4 寫入（每篇 B2 可還原） | `NA/lib/content/` | High（正式內容） |
| G1 | soulful 開通：wp_sites 列、bridge 金鑰、一個月活動實跑全草稿 | DB、主機 | High |

順序：U1→U2；B1→B2→B3→B4→B5；C1→C2/C3/C4；C5、C7 需 B5；G1 最後。U、B、C 三線檔案不重疊，可同時派。

## 7 驗證
- U：host-script 測試（注入健康檢查失敗→斷言 DB 與 plugins 還原）；soulful 實跑一個外掛。
- B：PHPUnit（allowlist 拒絕、request_id 重送同結果、revert 還原 byte 一致）；soulful 寫一篇草稿全欄位再 revert。
- C：vitest；季活動在測試站產 3 個月題目、全為草稿。
- 每卡：REALTEST/REVIEW/BUGHUNT＋WORKLOG；Claude 寫的卡走 `/codex-review`。

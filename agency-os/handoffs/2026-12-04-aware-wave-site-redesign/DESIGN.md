# aware-wave.com 改版設計（2026-12-04）

續接語：續做 aware-wave.com 改版：讀本檔，從 §4 第 1 步開始；完成 = 每個版型有預覽頁、操作者看過。建議模型：Fable 5.2

操作者原話：「最低買300點 $300…去設計每個頁面…離國際頂尖網頁設計師差很遠, UI/UX 也都很差…用網站裡的外掛的程式去改, 如果沒有必要不要自己寫, 這樣我之後才有辦法自己維護」

## 1. 現況（2026-12-04 實查）

- 主題 kadence 1.6.0.1；kadence-pro 1.1.16 只開 `header_addons`；kadence-blocks 3.9.2（無 Blocks Pro）；woocommerce 11.2.1；fluentform(+pro)。
- 22 頁全由 `lobster-factory/sites/aware-wave-com/public-pages/build-specs.mjs` → `pages.json` → `write-pages.php`（wp-bridge BlockLibrary 的 Kadence 區塊）。頁面本身已是 Kadence 區塊，後台可編。
- 自己寫的只有一處：`aware-wave-store-plugin/includes/MyAccountDoors.php:115-127` 的 CSS（1.6.2）。
- 商店：`woocommerce_coming_soon=yes` + `store_pages_only=yes` → 訪客看 /shop/、/product/*、/cart/ 都是「大事即將發生」。付款方式 newebpay／bacs／cheque／cod 全部未啟用。**現在沒有人能付錢買點數。**
- 點數包：382「300 點」NT$300（本次新增，無折扣，meta 同 162）；162–165 = 500/1000/2000/3000。
- 截圖：`D:\tmp\awaudit\{d,m}-*.jpg`（桌機 1440、手機 390 全頁）。

## 2. 現況缺點（對照截圖）

- D1 每一區都是同尺寸深色框卡片格；首頁 9 區 7163px，「三種合作」出現兩次（pillars、modes）。
- D2 沒有任何工具實際畫面或成品，只有抽象金色圖。
- D3 按鈕三種樣子：金色 4px 方角、白框方角、我的帳號藥丸形。
- D4 點數方案卡沒有購買鈕；價格寫死在 `build-specs.mjs:17-22` 與 `copy.json` `pricing.packs_note`。
- D5 工具頁功能區 = 10 張同圖示卡片（`build-specs.mjs:144`）。
- D6 頁首按鈕對訪客寫「我的帳號」，沒有「登入／免費試用」。
- D7 手機：點數卡直排四張佔兩個螢幕；首圖裁切。

## 3. 設計

### 3.1 全站（只動 Kadence「自訂」，一處改全站變）

- 按鈕：一種主鈕（金底、圓角 999）＋一種次鈕（金框）；WooCommerce 按鈕自動跟主題。
- 字：標題 Noto Serif TC 600（h1 72/40、h2 48/30），內文 Noto Sans TC 17/16。
- 區塊間距 140/72；內容寬 1200。
- 頁首：選單 4 項（AI 工具／服務／點數方案／關於）；右側「登入」文字鈕＋「免費試用」主鈕。頁尾 4 欄。

### 3.2 版型（10 種，涵蓋 22 頁＋帳號與商店頁）

| 版型 | 頁 | 區塊順序 |
|---|---|---|
| 首頁 | / | 影片首圖＋一顆主鈕 → 數字列（8 工具／1 個錢包／50 點試用／300 點起）→ 工具拼圖格（2 大格放實際畫面＋6 小格）→ 三種用法分頁籤（合併原 pillars＋modes）→ WP Bridge 左右分欄 → 點數包（WooCommerce 商品）→ FAQ → 結尾 |
| 工具總覽 | /tools/ | 首圖 → 分類錨點列 → 每個工具一列左右分欄（實際畫面＋三個重點＋進入） |
| 分類 | /tools/category/* ×7 | 首圖 → 同上工具列（只列該分類） |
| 工具頁 | /tools/* ×8 | 首圖放實際畫面 → 做得出什麼（3 個成品範例）→ 功能（兩欄圖示清單，取代 10 張卡）→ 三步驟 → 扣點範例表 → FAQ → 結尾 |
| 服務 | /services/ | 首圖 → 三項服務分頁籤 → 交付清單 → 流程時間軸 → FAQ → 聯絡 |
| 點數方案 | /pricing/ | 首圖 → 5 個點數包（WooCommerce `[products category="credits"]`，每張有購買鈕，後台改價即變）→「300 點可以做什麼」表 → 怎麼用 3 步 → 代操／買斷 → FAQ |
| 關於 | /about/ | 大圖首圖 → 故事（窄欄）→ 原則 → 結尾 |
| 聯絡 | /contact/ | 左：Fluent Form；右：會收到什麼、回覆時間 |
| 英文 | /en/<每頁> | TranslatePress 整站翻譯，字串 `public-pages/en.json`，步驟 HOW-TO-RUN §3 |
| 我的帳號 | /my-account/* | 頁本身由 `write-pages.php` 管（`build-specs.mjs` `account()`）：未登入看說明帶（`show_to: guests`），登入看標題帶，下面是 `[woocommerce_my_account]`；選單 = Kadence `woo_account_navigation_layout=above`，手機橫向捲動（`apply-theme.php`）。控制台內容仍是 store 外掛輸出，未改外掛 |
| 商店頁 | /shop/ /product/* /cart/ /checkout/ | WooCommerce 原生區塊＋主題樣式；不寫程式 |

### 3.3 必要的自寫（其餘皆外掛）

- 外掛短碼：點數餘額、我的產品（資料來自 app，沒有外掛能提供）。
- wp-bridge 不新增磚；商品列表用既有 `shortcode` 磚。

## 4. 步驟

1. `apply-theme.php`：按鈕、字、頁首頁尾（§3.1）。
2. 截工具實際畫面（app.aware-wave.com 八個工具）→ `brand-assets/`。
3. `build-specs.mjs` 改 10 版型；文案缺的交 GPT 寫進 `copy.json`。
4. 預覽：寫成未連結的 `/v2/…` 頁，Playwright 桌機＋手機截圖給操作者。
5. 操作者點頭 → 換上正式頁；之後以後台為準，產生器停用。
6. 我的帳號：已做（2026-12-05，不改外掛、不開 Hooked Elements；見 §3 表）。

## 5. 待操作者決定

- 開店＋啟用藍新付款（High）。不開，任何購買鈕都走不到付款。

## 6. 未記錄

- 商品 382 新增尚未寫 WORKLOG；rollback = `wp post delete 382 --force`。

## 7. 進度（2026-12-04 晚）

- 本機預覽站：`D:\tmp\awlocal\docker-compose.yml`（http://localhost:8791；`docker compose up -d`）。正式站未動（除商品 382）。
- 已改、未 commit：`public-pages/build-specs.mjs`（首頁／點數方案／工具總覽／工具頁版型、PACKS 改 SKU）、`pages.json`、`copy.json`（`home.stats`，暫由 Claude 寫，待 GPT 潤）、`apply-theme.php`（襯線標題、圓角 999、頁首鈕「免費試用」、Additional CSS 一段 `aw-brand`）、`write-pages.php`（外框鈕金框）、`wp-bridge-plugin/includes/Content/BlockLibrary.php`（buttons 磚加 `radius`；上線需 bridge 發版）。
- 點數包用 `[add_to_cart sku="aw-credits-N"]`：上線前正式站 382/162–165 要設 SKU `aw-credits-300…3000`。
- 捨棄：工具實際畫面（app 是淺色空白工作台，放上去比現在差）；改為需要操作者提供成品範例。
- 未做：我的帳號（本機沒有 app，無法預覽）。服務／關於／聯絡／分類頁／「300 點可以做什麼」已於 2026-12-05 續1 改版上線（表格由 app 價目表 `image-models.js` 算出，只收每張固定價的模型）。
- 截圖：`D:\tmp\awaudit\v2\`。

## 8. 進度（2026-12-04 深夜）

- 米白區塊被否（「很醜」）→ 改暖炭色 `palette7` 一頁一段（`LIFT`）；操作者尚未表態。
- 會議即時翻譯：`copy.json` `extra_tools`（即將推出、預約試用 → /contact/）；圖 `brand-assets/aw-tool-meeting.webp`（本機免費引擎）；尚未登記 `products.ts`。
- 九個工具文案由訂閱制 GPT（gpt-6-sol，`codex-oracle -Mode inspect`）依 catalog.json 與 meeting-service 文件重寫，已併入 `copy.json`（`home.tools`／`home.stats`／`tools_index`／`tool_pages`）。prompt：`D:\tmp\awaudit\gpt-copy-prompt.md`；回覆：`agency-os/reports/oracle/2026-12-04-inspect-1b228ec6.md`（含各工具增刪依據）。
- 本機預覽已重發 24 頁；截圖 `D:\tmp\awaudit\v3\`。仍未 commit、正式站未動。
- GPT 第二、三輪（操作者：「所有工具你都有去寫吸引文案和功能嗎? 跟gpt討論」）：第一輪只讀 catalog.json，功能被合併（content 13→8、video 10→7、design 只有 1 筆目錄）。第二輪依 `products.ts` nav 逐項列、不合併（`reports/oracle/2026-12-04-inspect-35bc2c1f.md`，含 inventory／critique）；第三輪設計編輯器依四個編輯器程式重寫 13 項（prompt `D:\tmp\awaudit\gpt-copy-prompt3.md`）。工具頁功能區由單欄清單改三欄小格（`build-specs.mjs` toolPage）。截圖 `D:\tmp\awaudit\v5\`。
- 未做：studio／video／social／outreach／tarot／cognitive 尚未像 design 一樣逐一讀頁面程式（第二輪 inventory 每工具只引 2 處）。

## 9. 申請免費試用（2026-12-04，操作者：「免費試用>> 申請免費試用…填 fluent 申請…訂閱…加入潛在客戶名單」）

- 全站主鈕「申請免費試用」→ 新頁 `/trial/`（`build-specs.mjs` `trial()`、`TRIAL`；`copy.json` `trial`，文案暫由 Claude 寫）。
- `apply-theme.php`：建 Fluent 表單「Aware Wave 免費試用申請」（option `aw_brand_trial_form`；姓名／Email／品牌／想試用的工具 9 項勾選／想解決的事／同意收信必勾）；送出後訊息＋「建立帳號」鈕 → /my-account/（既有 Email 驗證送 50 點，WelcomeGift）。`write-pages.php` 認 `trial_form`。
- 根因修正：舊寫法 `_fluentform_fluentcrm_feeds` 沒有任何程式讀（FluentCRM 讀 `fluentcrm_feeds`，一筆一列，`tag_ids`/`list_id` 用 id）→ 正式站聯絡表單（form 4）與 form 3 的 CRM 串接從未生效。現在兩張表單都寫正確格式：名單「潛在客戶」＋標籤（聯絡：潛在客戶／網站詢問；試用：潛在客戶／試用申請）。
- 本機實測：Playwright 送出 → `fluentform_submissions` 1 筆 → `fc_subscribers` 1 筆（subscribed、名單 1、標籤 潛在客戶＋試用申請）、FF log「Contact has been created in FluentCRM」。本機需先把正式站 form 3 的 `formSettings` 複製進來（無 settings 的表單不顯示；腳本已改成缺 settings 就報錯）。
- 未做（需操作者點頭）：FluentCRM 自動化信件序列、Telegram 申請通知、送進開發信工具 warm lead、依勾選工具貼 `aw·<工具>／訂閱` 標籤。
- 操作者 2026-12-04：暖炭色區塊「可以」；申請後自動信件「要」。
- GPT 第五輪（`reports/oracle/2026-12-04-inspect-53c969b7.md`，prompt `D:\tmp\awaudit\gpt-copy-prompt5.md`）：重寫 `copy.json` `trial`；新增 `trial_emails`（4 封，`day` = 申請後第 0/2/5/9 天）與 `trial_tool_starters`（每工具一句「先試做什麼」）。第 2 封的 `{tool_starters}` 由 `build-specs.mjs` `trialEmails()` 依 catalog 產生（真名＋連結；工具下架自動消失）。
- `apply-theme.php`：經 FluentCRM 自己的匯入端點 `POST /fluent-crm/v2/funnels/import`（一律存成草稿）建「Aware Wave 試用申請後信件」（觸發 = 試用表單送出；option `aw_brand_trial_funnel`；需 `--user=<admin>`）；只建一次，之後在 FluentCRM > 自動化改。rollback 把它設回草稿。**上線寄信 = 在 FluentCRM 按發布（High，需操作者點頭）。**
- 本機實測：送出試用表單 → 聯絡人（潛在客戶＋試用申請）、自動化 `draft`、`fc_funnel_subscribers` 0、`fc_campaign_emails` 0。信件預覽 `D:\tmp\awaudit\v7\emails.jpg`、頁面 `v7\d-trial.jpg`。
- FluentCRM 免費版不能依勾選工具分流；正式站有 Pro，之後可改成依工具分信（未做）。
### 9.1 申請後流程 v2（操作者 2026-12-04「照這樣做」）

- 工作區已移到 origin/main `1de00c7bc`（原本落後 42 個 commit；店面外掛 main 已是 1.6.3 → 本次 1.6.4）。
- 寄信：FluentCRM 排程、FluentSMTP 寄（正式站已有一個 SMTP 連線）。
- 表單送出 → 跳到新頁 `/get-started/`（新手開始；正式站 `/start/` 是 2026-07 的舊頁「客戶建站諮詢」，轉去 app.aware-wave.com/intake，不是我們的，不動；`build-specs.mjs` `start()`；`copy.json` `start`；表單 `formSettings.confirmation.redirectTo=customUrl`，只在建立表單時寫入）。GPT 第六輪 `reports/oracle/2026-12-04-inspect-bf82216e.md`。
- 試用信 3 封（第 0／2／5 天）；第 5 天先跑 Pro「Check Condition」：沒有 `已驗證會員` 標籤才寄提醒。
- `已驗證會員` 由店面外掛 1.6.4 `includes/CrmMemberTag.php` 在 `aware_wave_member_verified`（與送 50 點同一刻）貼上；沒聯絡人就建 `transactional`（只收通知、不收電子報）。測試 `tests/CrmMemberTagTest.php`；phpunit 89 OK。
- `AW·點數快用完`：既有會員標籤同步的一個標籤（`lib/entitlements/member-tags.ts` `lowCredits`：客戶、餘額 < 20、且有餘額或 30 天內有花點數；從沒拿過點數的人不貼）；`member-crm-sync.ts` 用 WordPress 的 Email、過正式環境變更閘、記稽核。主機排程 `crm_member_sync` 每小時第 15 分 → `app/api/internal/crm/member-sync`（`SCHEDULE_INGEST_TOKEN`；只為有變動或失敗的會員記稽核）。bridge `managed_tag_prefix` 只貼缺的 → 每次掉下去只寄一次。原本另寫的 `lib/crm/low-points.ts` 已刪（全套測試抓到它繞過變更閘、直接讀會員表，且用 app 的 Email 而非 WordPress 的）。FluentCRM 自動化「Aware Wave 點數快用完」（觸發 = 標籤 `AW·點數快用完` 加上，run_multiple）。
- 舊會員：1.6.4 第一次開後台時（`admin_init`）一次補貼「已驗證會員」給所有已驗證的會員（`CrmMemberTag::backfill`，option `aware_wave_crm_verified_backfilled`；有失敗就下次再補）。Codex 審查抓到：只掛驗證事件的話，上線前已驗證的人會收到「請驗證」提醒。
- 已知上限：會員同步一次最多 500 位（`member-crm-sync.ts` `IDENTITIES_MAX`），超過時每小時排程整批回 502、/ops/schedules 變紅；屆時改成分頁跑（2026-12-04 正式站 3 位）。
- 點數包 SKU：`write-pages.php` 看頁面裡的 `[add_to_cart sku="aw-credits-N"]`，找 `_awarewave_credit_units`=N 的唯一已發布商品補 SKU；找不到或不只一個就整批停（本機實測兩種情況）。商店仍是「即將推出」、付款未開 → 按鈕看得到、付不了錢（§5，操作者決定）。
- `apply-theme.php`：兩條自動化都經 `/fluent-crm/v2/funnels/import` 建成草稿；沒有 Pro 就警告不建；rollback 設回草稿。
- 本機預覽站改裝正式站同版 FluentCRM 3.1.8 + Pro 3.1.8（從正式站複製；舊 3.3.5 移到容器 `/tmp/fluent-crm-3.3.5-old`）。
- 本機實測（暫時發布、本機無寄信設定）：兩筆申請都跳到新手頁；一人貼已驗證 → 快轉後已驗證者收 2 封、未驗證者收 3 封（含提醒）；點數 12→8→300→15 = 寄 1 → 不重寄 → 拿掉 → 再寄（共 2 封）。測完設回草稿。注意：直接改 DB 發布不會更新 FluentCRM 觸發索引，要在後台按發布。
- 上線步驟（High，需操作者點頭）：store 1.6.4 發版、next-admin 推 main（當晚 03:00 自動部署）＋主機 cron 安裝、正式站跑 apply-theme/write-pages、在 FluentCRM 按發布。
- 截圖 `D:\tmp\awaudit\v8\`（d-start、m-start、emails）。

- GPT 第四輪（六工具讀頁面程式，`reports/oracle/2026-12-04-inspect-62e7707d.md`）較細但漏第二輪已有的功能 → 以第四輪為主、補回第二輪 GPT 原句（video 15、studio 15、outreach 14、social 12、cognitive 11、tarot 10）。

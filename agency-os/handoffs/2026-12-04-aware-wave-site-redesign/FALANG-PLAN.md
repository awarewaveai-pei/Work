# aware-wave.com：TranslatePress → Falang（第 3 種語言）

操作者 2026-12-05 定案：要第 3 種語言、不付費 →「排 Falang 計畫」。第 3 種語言＝**日文 `ja`**（操作者 2026-12-05 定）；程式仍以 `<lang>` 參數寫。oracle.aware-wave.com 不在範圍（仍 TranslatePress 中英）。

## 0. 本機實測結論（2026-12-05，`D:\tmp\awlocal`，測後已還原）

- Falang 1.4.9 免費：三語、`/ja/` 網址、slug 翻譯（`/ja/about/` 302 → `/ja/about-us/`）、頁面／分頁標題／選單項／Kadence 頁首按鈕與頁尾（字串）／商品名稱全部可翻。WooCommerce、Kadence 介面字 = WordPress 免費語言包（`wp language plugin install woocommerce <lang>`）。
- 免費版做不到：Fluent Forms 欄位字、WooCommerce 寄信（README「Free vs Pro」）。
- 我們的 `aware-wave-store` 中文寫死在程式（例 `includes/CreditsPage.php:43-55`、`includes/AccountMenu.php:24`），任何 gettext 型外掛都翻不到。
- 儲存：翻譯存 post meta `_<locale>_<field>` ＋ `_<locale>_published=1`（`src/Falang/Core/Post.php:424-445`、前綴 `Falang_Core.php:160-163`）；字串存 `falang_mo`（`Falang_Mo::import_from_db/export_to_db`）。原文不動 → 停用外掛無殘留。
- 設定：`get_option('falang')['post_type'][<type>] = ['translatable'=>true]`（寫成 `1` 不生效，實測）；商品要開 `product`、`product_variation`，分類 `product_cat`。
- 有 hreflang 與 Rank Math 過濾（`public/class-falang-public.php`、`src/Falang/Filter/Site/RankMath.php`）；正式站沒裝 Rank Math。
- WP Multilang 排除：所有語言塞同一欄 `[:zh]…[:ja]…[:]`，停用即露代碼、write-pages 的內容比對會覆蓋翻譯、啟用後中文站介面字變英文。

## 1. 不變量

- 中文是唯一原文；每種語言 = 一本字典 `<lang>.json`（鍵 = 中文原字串，格式同現 `en.json`，909 條沿用）。
- 產生器寫中文時同一次寫完所有語言；缺翻譯 = 產生失敗（測試擋），不上半中半外的頁。
- 後台人改的譯文不被產生器蓋掉（沿用 `translate-en.php` 的 `aw_en_applied` 概念：記上次寫入值，站上值不同 = 人改，保留並列出）。
- 切換可回滾：TranslatePress 資料表與 `trp_settings` 不刪；rollback = 停 Falang、啟 TranslatePress。
- 網址不變：英文仍在 `/en/<中文頁同 slug>/`（不開 slug 翻譯，避免舊連結失效）。

## 2. 卡片（依序；F1–F6 只動 repo＋本機，F8 才碰正式站）

| 卡 | 做什麼 | 檔案 | 驗收 | 建議模型 |
|---|---|---|---|---|
| F1 ✅ 2026-12-05 | `translateSpecs(specs, dict)`：走訪 pages.json 每個字串葉節點，字典精確對應；網址／數字／純符號跳過；回傳缺字清單 | `public-pages/build-specs.mjs`（`generate()` 在 :367）＋`build-specs.test.mjs` | 測試：en.json 套上現 specs 缺字 = 0。現 909 條有 108 條不是 pages.json 的字串（實測），先分類到 F3／F4／目錄來源，不得用部分比對硬套 | Opus |
| F2 ✅ 2026-12-05 | write-pages 寫每語言：頁面 `_<locale>_post_title/_post_content/_post_excerpt/_published`，帳號頁同（:259-285）；記「上次寫入」option，站上值不同 → 保留＋警告 | `public-pages/write-pages.php`（存檔 :238、帳號頁 :259） | 本機：`/en/` 每頁 0 中文字（排除語言切換）、中文頁 byte 不變；手改一頁英文後重跑不被蓋 | Opus |
| F3 ✅ 2026-12-05 | apply-theme 改 Falang：WooCommerce 四頁標題（:604，含「我的帳號」：F2 只寫帳號頁內容）與首頁分頁標題（站名＋標語）譯名；語言（zh_TW 預設、en_US、`<lang>`）、`post_type`/`taxonomy` 開啟、選單項譯名寫 nav_menu_item meta、頁首按鈕／頁尾／站名／標語寫 `falang_mo`；`@language` 改 Falang 語言切換器選單項（:583-585；取代 TranslatePress 段 :513-556）；裝各語言 WooCommerce／Fluent Forms／Kadence 語言包 | `public-pages/apply-theme.php` | 本機三語頁首、頁尾、選單、切換器正確；rollback 還原 `falang` option | Opus |
| F4 ✅ 2026-12-05 | 表單一語一份：聯絡、試用兩表單各語言各建一份（欄位字、送出後訊息、確認信），各語言頁面內容引用自己那份 form id（F2 寫的是每語言完整內容，天然支援）；FluentCRM 聯絡人加語言標籤 | `apply-theme.php`（表單 :234-392）、`write-pages.php` `$aw_resolve`（:84-99） | 本機 `/en/contact/` 欄位英文、送出存進同一 FluentCRM 名單且帶語言標籤 | Opus |
| F5 ✅ 2026-12-05 | 商品：點數包標題／描述寫 `_<locale>_post_title` 等（write-pages 已找得到每個 pack，:180-212） | `write-pages.php` | `/en/pricing/`、`/en/cart/` 商品名英文 | Sonnet（卡已寫死） |
| F6 | 商店外掛字可翻：寫死的中文包 `__( '…', 'aware-wave-store' )`，中文為 msgid；`languages/aware-wave-store-<locale>.po/.mo` 由字典產生；含 MyAccountDoors／CreditsPage／AccountMenu／CheckoutGate；照外掛發版流程升版 | `lobster-factory/packages/aware-wave-store-plugin/` | 本機登入會員 `/en/my-account/` 點數紀錄、按鈕英文；中文不變 | Opus |
| F7 | 第 3 語字典 `<lang>.json`：GPT 依 en.json 鍵翻（頁面文字由 GPT 寫），逐條抽查；`translate-en.php` 改通用 `translate.php <lang>`（pending/pull 保留，改讀 Falang meta） | `public-pages/` | F1 缺字 = 0；她看過第 3 語首頁 | 卡寫死後 Sonnet；語言她定 |
| F8 | 正式站切換：DB 備份 → `translate-en.php pull` 先把她在 TranslatePress 改過的英文收回 en.json → 停 TranslatePress → 裝並啟用 Falang → **立刻** apply-theme（Falang 一啟用就把預設語言與 WPLANG 改成英文；apply-theme 兩者都同時啟用時會停，`apply-theme.php:35`）→ write-pages publish → apply-theme 再跑一次（頁尾法律頁）→ 複製 mu-plugin `aw-falang-wc-short-description.php`（F5）→ 全頁巡檢（停 TranslatePress 到 write-pages 跑完約數分鐘 `/en/` 不通） → 刪 `aw-trp-document-title` mu-plugin（Falang 自己翻標題） | 正式 `lobster-wordpress` | 26 頁 × 三語 200、英文頁 0 中文字、中文頁不變、結帳頁與會員頁三語、rollback 實跑一次 | Opus |
| F9 | 文件：`HOW-TO-RUN.md` §3/§4 改 Falang；`WP_CLIENT_PLUGIN_STACK.md:142,211-215,246` 加「3 語以上 → Falang；不可與 TranslatePress／WPML 同時啟用」；DESIGN.md 多語列 | 文件 | `verify-governance-pointers.mjs` 綠 | Sonnet |

F1 結果：`build-specs.mjs` `LANGUAGES`／`translateSpecs`，`pages.json` 多 `translations.<locale>`（中文部分 byte 不變）；字典鍵 = 頁面上一段文字的全文，HTML 標籤切開逐段查。108 條不在 pages.json 的不是缺口（目錄、頁尾、表單、法律頁字，F3–F5 用）；真正缺的 11 條（首頁 `<title>`、meta description、9 張工具圖 alt：TranslatePress 不翻這三種）已補進 en.json（composed 者機械組合，description 由 Codex inspect-22040de4 譯）。副作用：TranslatePress 還在時 `translate-en.php pending` 會把這 11 條列為未上站，F8 後消失。

F2 結果：`write-pages.php` `aw_public_translate()`；Falang 未啟用時只警告不寫（TranslatePress 期間正式站行為不變，本機實測 0 筆 `_en_US_`）。本機 Falang：25 頁＋帳號頁內文全英文，剩下的中文＝選單／頁首按鈕／頁尾（F3）、表單（F4）、首頁與帳號頁分頁標題（F3）；後台改過的英文重跑保留並警告；rollback 移除帳號頁譯文、新建頁照舊進回收桶。**rollback＝回到第一次執行前，包含丟掉後台改過的譯文**（中文頁一向如此）→ rollback 前先跑 F7 的 `translate.php pull` 收回字典。

F3 結果：`apply-theme.php` Falang 分支（TranslatePress 分支原樣保留，兩者同時啟用 = 錯誤停止）；`copy.json` 新 `frame`（選單、頁首按鈕、WooCommerce 頁名）由 build-specs 一起翻成 `translations.<locale>.frame`。本機：`/en/` 剩「繁體中文」切換字與商品名（F5）；rollback 刪本腳本建的語言、還原字串庫與 WooCommerce 頁譯名（實測預設值回來、原本沒有的刪掉）。**WPLANG 不備份**：rollback 後站語言留 zh_TW（Falang 啟用時自動改英文，那不是站的真實語言；Codex df3f0daa F2 判定 by design）。

F4 結果：`apply-theme.php` `$aw_form()` 一個建表單函式（原聯絡／試用兩段幾乎相同的程式合併；中文表單欄位 byte 相同，實比）；Falang 啟用時每語言各建聯絡、試用表單（option `aw_brand_contact_form_<locale>`／`aw_brand_trial_form_<locale>`）、FluentCRM 同名單＋標籤 `語言 <locale>`、試用後信件自動化一語一份（草稿；信中 aware-wave.com 連結改到 `/<slug>/`）；`write-pages.php` 各語言頁引用自己那份表單。`copy.json` 聯絡表單欄位字與「請填寫{label}」從程式移進文案。本機：`/en/contact/`、`/en/trial/` 英文欄位，實送一筆 → 轉 `/en/get-started/`、聯絡人帶 `語言 en_US`。沒帶語言標籤的聯絡人＝中文。**另發現**：既有中文試用信第一封連 `/start/`（舊頁），因腳本不覆蓋既有自動化而留著 → F8 巡檢時在正式站核對並手改（自動化是草稿，未寄出）。

F5 結果：點數包名稱與短說明是商店自己的資料 → `copy.json` `pricing.pack_product` 寫中文樣板（`{units} 點`、含價格的兩種說明，與正式站 2026-12-05 字樣相同），`write-pages.php` 用 WooCommerce 價格代入，站上中文＝樣板才寫譯文，不同（商店手改或改價沒改說明）→ 不寫，且本腳本先前寫的譯文刪掉（避免英文頁留舊價；人手改的譯文保留）＋警告；備份在 backup `meta`，rollback 刪除。免費 Falang 的短說明翻譯要全域 `$post`，區塊購物車／結帳走 Store API 拿不到 → 新 mu-plugin `aw-falang-wc-short-description.php`（只在前台 view 情境，後台與存檔不動）。本機 `/en/pricing/`、`/en/cart/`、`/en/checkout/` 0 中文字、中文購物車不變。**F8 部署多一檔**：該 mu-plugin 複製進正式站 `wp-content/mu-plugins/`。

## 3. 不做／延後

- WooCommerce 寄給客人的信多語：Falang Pro 才有；商店未開（藍新未接）→ 開店時另議：依訂單語言 `switch_to_locale()` 寄信（WooCommerce 介面字有語言包），或買 Pro。
- 網址 slug 翻譯：免費版有，但會讓現有 `/en/…` 連結失效，不開。
- oracle.aware-wave.com：中英兩語，TranslatePress 夠用，不動。
- 「點數快用完」信：觸發是標籤不是表單，一份中文；要多語時依 `語言 <locale>` 標籤分支（FluentCRM Pro 條件）。

## 4. 風險

- 本機缺正式站的 kadence-pro、nextend-facebook-connect（Google 登入）、simple-cloudflare-turnstile、newebpay-payment、fluentformpro、fluent-smtp → F8 前先用正式站 DB＋外掛做一份 staging 實跑 F2–F6。
- Falang 停用時「後台改的譯文」只在 Falang meta：F7 的 `translate.php pull` 要能把它收回字典，才算可回滾。

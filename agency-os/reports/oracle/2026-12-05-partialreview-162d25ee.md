# codex-oracle review -- 2026-12-05 18:58:42 +08:00

- mode: `review`
- scope: -Path lobster-factory/sites/aware-wave-com/public-pages/apply-theme.php, lobster-factory/sites/aware-wave-com/public-pages/build-specs.mjs, lobster-factory/sites/aware-wave-com/public-pages/copy.json  <-- PARTIAL: does not satisfy the ORACLE gate
- target: `working tree (staged + unstaged + untracked)`
- context: (none given)
- exit: 0 | elapsed: 78212ms | answer: 1404B
- files-reviewed: lobster-factory/sites/aware-wave-com/public-pages/apply-theme.php, lobster-factory/sites/aware-wave-com/public-pages/build-specs.mjs, lobster-factory/sites/aware-wave-com/public-pages/copy.json
- deletions-reviewed: (none)

> Codex output, NOT verified truth. R0 requires the caller to confirm every
> `file:line` before acting on it. Archived so that SKIPPING the oracle is
> visible -- not so that its findings are trusted.

---

FINDING 1: 外掛語言包指令把外掛名稱當成語言代碼，無法安裝預期的翻譯
  file:line   -> `lobster-factory/sites/aware-wave-com/public-pages/apply-theme.php:580`
  confidence  -> CONFIRMED
  scenario    -> `en_US` 存在時，指令成為 `wp language plugin install woocommerce fluentform fluent-crm en_US`。WP-CLI 的語法是**一個外掛名稱，後接多個語言代碼**；因此它會嘗試替 WooCommerce 安裝 `fluentform`、`fluent-crm` 和 `en_US` 語言，而不會替 Fluent Forms 或 FluentCRM 安裝英文語言包。失敗只產生 warning，套用流程仍繼續。[WP-CLI 指令規格](https://developer.wordpress.org/cli/commands/language/plugin/install/)
  why missed  -> 指令字串看起來像列出三個外掛，但 WP-CLI 將後續位置參數解析為語言。

FINDING 2: rollback 未還原新增或覆寫的 Falang 字串翻譯
  file:line   -> `lobster-factory/sites/aware-wave-com/public-pages/apply-theme.php:601`
  confidence  -> CONFIRMED
  scenario    -> Falang 原本已有英文 tagline 翻譯時，`export_to_db()` 寫入新值；執行 rollback 只還原 `falang` option 並刪除本次建立的語言，沒有還原字串翻譯。若英文語言原本就存在，rollback 後仍顯示本次套用的 tagline。
  why missed  -> 備份涵蓋設定與語言建立記錄，沒有涵蓋 `Falang_Mo` 寫入的翻譯資料。

TOTAL: 2 findings
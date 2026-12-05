# codex-oracle review -- 2026-12-05 18:49:03 +08:00

- mode: `review`
- scope: -Path lobster-factory/sites/aware-wave-com/public-pages/write-pages.php  <-- PARTIAL: does not satisfy the ORACLE gate
- target: `working tree (staged + unstaged + untracked)`
- context: (none given)
- exit: 0 | elapsed: 66946ms | answer: 1071B
- files-reviewed: lobster-factory/sites/aware-wave-com/public-pages/write-pages.php
- deletions-reviewed: (none)

> Codex output, NOT verified truth. R0 requires the caller to confirm every
> `file:line` before acting on it. Archived so that SKIPPING the oracle is
> visible -- not so that its findings are trusted.

---

FINDING 1: 回滾會損壞原有譯文中的反斜線
  file:line   -> lobster-factory/sites/aware-wave-com/public-pages/write-pages.php:108
  confidence  -> CONFIRMED
  scenario    -> 既有 Falang `post_content` 含 Gutenberg 區塊 JSON 的跳脫字元；腳本備份後寫入新譯文，再執行 rollback。此處未經 `wp_slash()` 就交給 `update_post_meta()`，WordPress 會去除反斜線，還原內容因此與原值不同。
  why missed  -> 新增的寫入路徑在第 62 行有使用 `wp_slash()`，但既有回滾路徑沒有同步處理譯文。

FINDING 2: 我的帳號頁仍顯示中文標題
  file:line   -> lobster-factory/sites/aware-wave-com/public-pages/write-pages.php:253
  confidence  -> CONFIRMED
  scenario    -> Falang 顯示英文「我的帳號」頁時，此處只安排翻譯 `content`；第 36、41 行雖支援 `title` 和 `excerpt`，卻沒有提供這兩欄，因此頁面標題仍取中文原文。
  why missed  -> 一般頁面在第 245 行提供了三欄譯文；帳號頁走獨立分支，只接入內容。

TOTAL: 2 findings
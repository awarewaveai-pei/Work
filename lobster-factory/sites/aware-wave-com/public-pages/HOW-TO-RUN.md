# 公開工具頁
1. 在本站安裝啟用含 BlockLibrary 的 wp-bridge，使用 Kadence 佈景。
2. 執行 `node build-specs.mjs`，確認 `pages.json` 的變更。
3. 在本站的 WordPress 目錄，執行 `wp eval-file /path/to/public-pages/write-pages.php --user=<admin>`；新頁面是草稿。
4. 在後台檢查 `/tools/`、分類及產品頁後，由操作者決定發佈。
5. 還原：`wp eval-file /path/to/public-pages/write-pages.php rollback --user=<admin>`。

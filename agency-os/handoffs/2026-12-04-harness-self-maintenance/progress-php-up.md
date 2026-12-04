# D6-1 php 8.2 → 8.4（php-up）

worktree `D:\Worktrees\Work\php-up`（從 origin/main ce6406e32 開）；commit 見回報，未 push，未部署。

## 目標版：8.4.28（`wordpress:php8.4-apache@sha256:7aa67f566e29…`）
- endoflife.date（2026-12-04 抓）：8.3 安全修補到 2027-12-31，8.4 到 2028-12-31。卡只允許這兩版，選支援較久的 8.4。8.3 在 2027-07 左右就會進 D2 的 180 天紅燈。（8.5 支援到 2029-12-31、8.6 到 2030-12-31，不在卡的範圍內）
- WordPress：Soulful 跑 6.9.x，另外兩站跑 7.1.3（WORKLOG 2026-10-27 續3），都支援 8.4。
- 外掛：Soulful 啟用 38 個（SITE_CODE_MANIFEST.md，ACF Pro、Kadence 系列、Fluent 系列、CartFlows、Ultimate Member、WooCommerce 等），程式碼在主機上，本機沒有。8.4 對舊程式碼多半只出 deprecated 提示（例如隱含的可為 null 參數），不會讓網站掛掉。真正會壞的是被移除的擴充（imap、pspell、oci8）；imap 本來就沒裝，也沒有外掛呼叫（Soulful Dockerfile 註解）。**外掛相容沒有實機驗證**：部署計畫第 0 步先用 Soulful 的複本在 8.4 上跑一遍。

## 每個映像怎麼部署
| 映像 | 服務／網站 | 部署方式 |
|---|---|---|
| apps/wordpress/Dockerfile | `lobster-wordpress` = **aware-wave.com 對外收錢站**（不只是內部站） | `sg-deploy.sh wordpress`（建置、healthcheck、smoke，失敗自動回滾；`RESTORABLE_APPS` 含 wordpress）；不在 03:00 自動部署內 |
| mainwp/docker-compose.yml | `mainwp-web`（內部） | `safe-infra-patch.sh compose /root/mainwp/docker-compose.yml mainwp-web` |
| soulful/Dockerfile＋compose | `soulful-wp`（客戶站） | 先在主機 `docker build -t soulful-wordpress:php8.4.28-r1`（舊 tag 保留），再 `safe-infra-patch.sh compose /root/soulful/docker-compose.yml soulful-wp` |
| scripts/templates/client-wp | 之後新建的客戶站 | render.sh 依約定「映像不存在就先建」；**已經建好的站，compose 裡還是寫舊 tag**，要逐站改 tag，再走 safe-infra-patch |

## 已驗證
- 6 個映像都 build 成功（新舊各三）；`php -m` 舊新完全相同（root 47／client 47／soulful 62 行），新版沒有少掉任何模組。
- build 時斷言通過：PHP_VERSION_ID 介於 80428 與 80500 之間，且 upload_progress=0；soulful 的 tidy／xsl／gmp 能載入；wp-cli 2.12.0 的 sha512 驗證通過。
- Apache 跑起來了：client 和 soulful 回「Error establishing a database connection」，代表 PHP 有執行；root 回 404／403，8.2 也一樣（空 volume，不是退步）。
- `check-compose-invariants.py`：16 個檔、0 個問題。

## 部署計畫（High，等操作者同意）
0. **相容預演（不碰正式站）**：在主機用 Soulful 最新的 DB＋wp-content 複本，起一個不對外的 8.4 容器，跑 `wp plugin list`、首頁／商店／結帳頁 curl，並 `grep -i "fatal\|deprecated"` Apache log。有 fatal 就停，不進第 1 步。
1. 部署前看 `cat /run/lock/lobster-compose-state.lock.holder`、`pgrep -af sg-deploy`，確認沒有別的部署在跑；同時先看 DEPLOY_HOLD。
2. **mainwp-web**（內部、風險最低）：先跑 `/root/scripts/backup-eu-stack.sh`，再 `safe-infra-patch.sh compose /root/mainwp/docker-compose.yml mainwp-web`。驗證：`docker exec mainwp-web php -v` 顯示 8.4.28、MainWP 後台登入、同步一次子站。回滾：safe-infra-patch 失敗會自動還原；事後要回滾，就還原本次 compose 備份裡的 8.2 digest 再跑同一個閘。
3. **lobster-wordpress（aware-wave.com）**：備份 `/root/scripts/backup-ks-aw-01.sh`，確認 R2 有收到；`sg-deploy.sh wordpress`。驗證：sg-deploy 的 smoke、`docker exec lobster-wordpress php -v`、`/playwright smoke`、登入 wp-admin。回滾：sg-deploy 失敗會自動還原；事後要回滾，在 `lobster-factory/infra/hetzner-phase1-core/` 跑 `scripts/rollback-phase1.sh restore wordpress <sg-deploy 印出的快照 tag>`。
4. **soulful-wp**：備份 `/root/scripts/backup-ks-aw-01.sh`，確認 R2 有收到；在主機 build `soulful-wordpress:php8.4.28-r1`（`php8.2.35-r1` 保留）；`safe-infra-patch.sh compose /root/soulful/docker-compose.yml soulful-wp`。驗證：`/client-status`、`/playwright client company-soulful-expression`、手動走一次結帳到付款頁（不付款）、Apache log 沒有 fatal。回滾：把 compose image 改回 `soulful-wordpress:php8.2.35-r1`，同一個 safe-infra-patch 閘。
5. **客戶範本**：在主機 `docker build -t awarewave-client-wp:php8.4.28-wpcli2.12.0-r1 <template dir>`；先列出 `sites.d/*.json` 裡已建的站，每站各改 compose tag 走 safe-infra-patch，再跑 `/client-status`、`/playwright client <slug>`。回滾：改回舊 tag（舊映像保留）。
6. 部署完才改 `DEPLOY_ROLLBACK_RUNBOOK.md:46` 與 `:47` 的 image 欄，然後 `node scripts/check-runtime-eol.mjs --write`。

## 第 0 步預演結果（2026-12-04 08:00 UTC，ks-aw-01，複本＋內部網路，正式容器未碰）
- 網頁（Host 帶 soulfulexpression.org）：8.2 基準 / 8.4 都是 `/` 200、`/shop/` 200、`/checkout/` 302（空購物車轉頁）、`/wp-login.php` 200；Apache log fatal 8.2=0、8.4=0。
- deprecated（複本開 WP_DEBUG）：8.2=0，8.4=65 行，49 種訊息，全是「隱含可為 null 參數」；來源 kadence-woo-extras／kadence-pro／kadence-blocks(-pro)／advanced-custom-post-type／permalink-manager-pro。
- **wp-cli 在 8.4 壞**：`wp option get home` exit=1，「There has been a critical error on this website」；`--skip-plugins` 時 exit=0，`--skip-themes` 和跳過 ACPT 都還是 1 → 是某個外掛在 CLI 下 fatal（8.2 同一份複本 wp-cli 正常，外掛清單 43 個相同）。哪一個外掛未二分。
- 清理：php84-* 容器、php84-rehearsal 網路、rehearsal 映像、/root/php84-rehearsal* 全無（docker ps -a／ls 證明）；soulful-wp/db/redis Up 8 days healthy，映像仍 php8.2.35-r1。

## 0b：wp-cli「fatal」查明（2026-12-04 08:14 UTC）
- fatal 原文：`PHP Fatal error: Allowed memory size of 134217728 bytes exhausted ... in phar:///usr/local/bin/wp/vendor/composer/ClassLoader.php on line 571`（每次死在不同外掛檔，二分出 9 個「單獨加回就壞」＝總量問題，不是某個外掛）。
- 根因＝**預演腳本自己的錯**：腳本 `umask 077` 讓複製進 build context 的 `php-limits.ini` 變 600，映像內只有 root 讀得到；www-data 跑 wp-cli 讀不到 → memory_limit 退回預設 128M（8.4 `php -r` 顯示 128M、`php -d memory_limit=-1 wp …` exit 0、峰值 305M；8.2 正式容器 CLI 為 1536M、wp-cli 峰值 303M）。網頁沒事是因為 Apache 主程序以 root 讀 ini。
- 外掛：無需更新，沒有 8.4 不相容的外掛。
- 修正後重跑（chmod 644）：wp-cli exit 0、`wp option get home`＝https://soulfulexpression.org、`wp plugin list` 39 啟用／43 個、`/` 200、`/shop/` 200、`/checkout/` 302、`/wp-login.php` 200、fatal 0；deprecated 592 行（全是「隱含可為 null」提示）。
- 正式部署不受影響：主機 `/root/soulful/php-limits.ini`、`apache-mpm-prefork.conf` 都是 644 root。建議（未改）：Dockerfile `COPY --chmod=644`，不再依賴 build context 權限。
- 清理：php84-* 容器／網路／映像、/root/php84-rehearsal* 全無；soulful-wp/db/redis Up 8 days healthy，仍 php8.2.35-r1。

## 關整類（commit 2db03c8d3，amend 取代 8a8523c6b，未推）
- 三個 Dockerfile 所有 COPY 加 `--chmod=644`（entrypoint 755）；build 時以 www-data 斷言 memory_limit（256M/512M/1536M）＋每個 COPY 檔可讀。
- umask 077 tar context：三映像皆過；拿掉 --chmod：三映像皆紅。check-compose-invariants I5 跳過 COPY flag（＋測試，舊 regex→紅）。

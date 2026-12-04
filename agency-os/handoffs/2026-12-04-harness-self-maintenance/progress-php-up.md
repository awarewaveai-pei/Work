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

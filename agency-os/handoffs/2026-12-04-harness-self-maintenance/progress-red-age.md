# B1 紅燈計齡 — 設計（red-age）

1. 沿用：CI 計齡＝連續失敗串最早一次的時間（`scripts/check-ci-health.ps1:263-283`，≥7 天升級）；主機已有每 10 分鐘排程告警＋每天 01:00 UTC（台灣 09:00）日報，走 Telegram（`next-admin lib/schedules/alerts.ts` formatDigest，cron `schedule_digest`）。不新寫通知管道，也不新開 cron。
2. 身分鍵：主機排程列＝`host-schedule:<key>`（既有 ops_incidents fingerprint）；筆電巡檢＝`smoke:<check 名>`（smoke-LATEST.json `checks` 的鍵，只看 warn/fail，不看後面的細節字串）。
3. 首次出現日：主機列＝該列目前那段事件（ops_incidents 的 last_seen_at；排程告警每段事件只 upsert 一次，所以它就是這段事件的開始，重開也會更新）；筆電不會開事件的列（laptop 群組，停推報告）＝報告最後一次落到 origin/main 的時間（row.lastAt）。筆電巡檢＝一個檔 `agency-os/.agency-state/smoke-red-since.json`（本機，不進 git），轉綠就刪掉那個鍵，再紅從頭算。
4. 接受到哪天：一個檔 `apps/next-admin/lib/schedules/red-acceptances.json`（`[{key, until:"YYYY-MM-DD", reason}]`），主機（部署後）與筆電（讀 repo）共用。過了 until 自動失效、日報寫「接受已過期」；until 超過今天 +30 天或沒寫理由＝不算接受（防永久豁免）。接受只關掉「超過 7 天」這段提醒，紅燈本身照列。
5. 筆電關著也會跑的＝主機 cron（選它不選 GitHub schedule：Telegram 憑證與日報只在主機上，GitHub 沒有現成 Telegram 管道；主機已每天發日報）。主機看得到：所有主機排程（備份、部署、站台巡檢、雲端排程報告、GitHub 排程 workflow，含每週安全稽核）＋「筆電報告多久沒推」。
6. 只能在筆電的：mainline 落後、Docker 守門、Codex 閘、DEPLOY_HOLD、CI 健康等 smoke 檢查。做法：check-smoke-tests 寫 smoke-red-since.json，紅 ≥7 天且未接受→加一條 `[紅 N 天]` blocker（AO-RESUME §6 逐行印）；筆電關機期間這幾項由主機的「筆電報告 N 天沒推」那條（≥7 天也會進每天提醒）代表。
7. 閘故障（`~/.claude/verify-gate-failures.log`）目前沒有任何偵測器讀它→沒有紅燈可計齡，列 RISKS，不在本卡新增偵測器。
8. 改動檔：alerts.ts、route.ts、red-acceptances.json、schedule-alerts.test.ts、check-smoke-tests.ps1、runbook、本檔、WORKLOG（8 檔 ≤10，照做）。

## 結果
B1 完成 commit fbc398460（未 push），worktree D:\Worktrees\Work\red-age。審查後修正：算不出天數的主機列改成獨立一行「❔」（不算紅超過 7 天）；筆電 laptop_workers 沒 lastAt 不列（記憶體值，部署歸零）。
推上 main 後當晚部署，隔天 09:00 日報生效；筆電腿 AO-RESUME 下次跑就生效。

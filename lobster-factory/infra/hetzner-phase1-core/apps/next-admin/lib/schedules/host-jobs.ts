// Every host schedule we own, keyed as report-host-schedules.py reports it (the cron-run.sh key; run_parts_<file>;
// a systemd timer's unit name). A live key missing here shows as unregistered, a key here missing on the host as
// missing -- so this list and scripts/cron.d cannot drift apart unseen. Copy written by GPT (codex-oracle inspect
// 2026-10-24, agency-os/reports/oracle/2026-10-24-inspect-273b113e.md), used as written.

export type HostJobGroup = "backup" | "deploy" | "site" | "external" | "laptop";

export interface HostJob {
  label: string;
  description: string;
  group: HostJobGroup;
  /** Who hears about a failure, when the job has its own alert; otherwise HOST_UI.fail_default. */
  fail?: string;
  /** Its exit code never reports failure (exit 0 by design, or curl without -f): "ok" only proves it ran on time. */
  exitAlwaysZero?: true;
}

export const HOST_GROUP_ORDER: HostJobGroup[] = ["backup", "deploy", "site", "external", "laptop"];

export const HOST_JOBS: Record<string, HostJob> = {
  backup_coverage_check: { label: "備份完整性檢查", description: "每天確認資料庫與檔案備份完整、異地有副本，且每月還原演練通過。", group: "backup", fail: "檢查失敗時，Slack 會收到告警，備份頁也會顯示失敗項目。" },
  backup_offsite_cognitive_hci: { label: "資料庫異地備份", description: "每天將 Cognitive OS 與 HCI 兩個資料庫備份複製到 R2 異地保存。", group: "backup" },
  backup_restore_drill: { label: "備份還原演練", description: "每月從備份實際還原資料，確認備份在需要時確實可以救回。", group: "backup" },
  lobster_backup: { label: "Lobster 資料備份", description: "每天備份 WordPress 資料庫、上傳檔案與 n8n 資料，保留可還原副本。", group: "backup" },
  lobster_backup_verify: { label: "Lobster 備份檢查", description: "每天在前一項備份完成 30 分鐘後檢查完整性，及早發現備份問題。", group: "backup" },
  ks_aw_01_backup: { label: "Soulful 異地備份", description: "每天備份 Soulful 網站與服務，並將副本送到 R2 異地保存。", group: "backup" },
  ks_aw_01_backup_verify: { label: "Soulful 備份檢查", description: "每天檢查 Soulful 網站備份是否完整，確認需要時可以使用。", group: "backup" },
  stack_backup: { label: "服務資料異地備份", description: "每天備份 Supabase、Trigger.dev、MainWP 等服務資料，並送到 R2 異地保存。", group: "backup" },
  stack_backup_verify: { label: "服務備份檢查", description: "每天檢查上一項服務備份是否完整，確保各項資料可供還原。", group: "backup" },
  cognitive_db_backup: { label: "Cognitive OS 備份", description: "每天備份 Cognitive OS 資料庫，保留最近 7 天的備份。", group: "backup" },
  hci_postgres_backup: { label: "HCI 資料庫備份", description: "每天備份 HCI 系統的正式資料庫，確保正式資料有備份。", group: "backup" },
  backup_status_sync: { label: "網站備份狀態同步", description: "每天從 MainWP 讀取各客戶網站的備份狀態，存在主機並判斷：太久沒成功備份、最近一次失敗或資料停止更新時標示失敗。", group: "backup" },
  host_schedules_report: { label: "主機排程盤點", description: "每 10 分鐘盤點主機排程與最近結果，供本頁讀取；停止後狀態會過時。", group: "deploy" },
  awarewave_endpoint_alert: { label: "網站回應檢查", description: "每分鐘檢查對外網站是否正常回應，異常時通知並在恢復時再通知一次。", group: "deploy", fail: "檢查失敗時，Slack 與 Telegram 會收到通知；恢復時也會再通知一次。" },
  ops_probe_heartbeat: { label: "主機存活回報", description: "每 30 分鐘回報主機仍在運作，讓健康檢查確認主機排程正常執行。", group: "deploy" },
  auto_deploy_next_admin: { label: "管理後台自動部署", description: "每天凌晨部署最新管理後台版本，部署前測試，失敗時自動退回上一版。", group: "deploy", fail: "部署失敗時，Slack 與 Telegram 會收到通知。" },
  deploy_drift_check: { label: "部署版本檢查", description: "每天檢查主機版本是否落後程式庫，及早發現運作中的版本有落差。", group: "deploy", fail: "發現版本落差時，Slack 會收到通知。" },
  systems_import: { label: "系統總控匯入", description: "每天 04:30 讀取新的 git commit，更新系統總控頁的進度與缺口清單；只讀 git，不產生 commit。", group: "deploy", fail: "匯入失敗時資料只會停在上一次，系統總控頁會顯示最後成功時間。" },
  systems_import_requested: { label: "系統總控立即更新", description: "每 5 分鐘問一次系統總控頁有沒有人按「立即更新」；有才讀取新的 git commit 並更新頁面，沒有就什麼都不做。", group: "deploy", fail: "失敗時「立即更新」不會生效，頁面資料停在上一次匯入；每天 04:30 的匯入照常。" },
  routine_watchdog: { label: "雲端排程報告檢查", description: "每天檢查 Claude routine 是否按時產生報告，確保雲端自動排程正常。", group: "deploy", fail: "檢查失敗時，Telegram 會收到通知。" },
  schedules_run_due: { label: "客戶排程時鐘", description: "每 5 分鐘找出到期的客戶排程（自動爬取、內容管線、月報等）並啟動，並推進所有按了「做到草稿」的影片專案。", group: "site", fail: "某個排程本身失敗時，會記在該格並送到營運收件匣。" },
  reconcile_videos: { label: "影片畫廊補登", description: "每天兩次找出 R2 中未出現在畫廊的影片並補登，避免關閉頁面後遺漏。", group: "site", fail: "同一輪重試 3 次仍失敗時，Telegram 會收到通知。" },
  wp_cron_runner: { label: "WordPress 排程執行", description: "每分鐘替關閉內建排程的 WordPress 網站執行到期工作，維持寄信與發文等功能。", group: "site", fail: "連續超過 15 分鐘沒有成功時，告警系統會發出通知。" },
  mainwp_wp_cron: { label: "MainWP 排程", description: "每 5 分鐘觸發 MainWP 的 WordPress 排程，同步並檢查各客戶網站。", group: "site", exitAlwaysZero: true },
  certbot_renew: { label: "SSL 憑證續期", description: "每週檢查網站 SSL 憑證，接近到期時自動續期，避免憑證失效。", group: "site" },
  supabase_weekly_restart: { label: "Supabase 定期重啟", description: "每週重新啟動 Supabase 管理介面與 API 閘道，降低長時間運作造成的記憶體累積。", group: "site" },
  docker_weekly_cleanup: { label: "Docker 閒置清理", description: "每週清理閒置超過 7 天的 Docker 映像檔與暫存，釋出空間且保留使用中項目。", group: "site" },
  // Former Trigger.dev schedules, rung by the host clock since handoffs/2026-10-25-schedules-off-trigger C1.
  site_watch_tick: { label: "客戶網站巡檢", description: "每小時找出到期的客戶網站並截圖比對，完成後清理舊截圖；停止時不會檢查任何網站。", group: "deploy", fail: "網站本身異常時，Telegram 在發生與恢復時各通知一次；巡檢工具故障時本列標示失敗。" },
  ao_infrastructure_check: { label: "基礎服務檢查", description: "每天檢查資料庫、Trigger、n8n、監控、Sentry、PostHog 能否連線，並確認客戶資料彼此隔離。", group: "deploy" },
  schedule_alerts: { label: "排程異常通知", description: "每 10 分鐘檢查本頁，有排程變紅或恢復時，送一則通知到 Telegram 與 Slack；持續異常不重複通知。", group: "deploy", fail: "本列失敗代表通知沒有送出，或送出後沒有記下；各通道是否收到，看每日排程報告。" },
  schedule_digest: { label: "每日排程報告", description: "每天 09:00 送一行排程報告到 Telegram 與 Slack；沒收到這行代表通知系統故障。", group: "deploy" },
  trigger_slots_check: { label: "Trigger 名額檢查", description: "每 10 分鐘檢查 Trigger 的執行名額，找出已停止卻仍占用名額的工作；名額被占滿時，所有 Trigger 工作都會停住。", group: "deploy", fail: "發現卡住的名額時本列標示失敗並推播；處理方式見 runbooks/TRIGGER-RUNS-STUCK-QUEUED.md。" },
  auth_profiles_check: { label: "登入帳號資料檢查", description: "每 10 分鐘確認每個登入帳號都有對應的 profiles 資料列，且建立／刪除帳號的兩個資料庫觸發器仍啟用；缺列時新功能寫入該帳號會失敗。", group: "deploy", fail: "發現缺資料列或觸發器停用時本列標示失敗並推播；輸出只有數量，處理方式見 migration 0161 檔頭。" },
  dispatch_action_run: { label: "後台操作補派", description: "每 10 分鐘把未送出的後台操作（例如建站）交給 Trigger 執行；平常按下按鈕就會立即送出。", group: "deploy" },
  social_dispatch: { label: "社群貼文發送", description: "每 5 分鐘將到期的社群貼文送到 Postiz 發布，並取回發布結果。", group: "site" },
  social_rotation: { label: "社群輪播排程", description: "每天將輪播清單展開成未來 7 天的排程貼文。", group: "site" },
  social_channel_health: { label: "社群頻道授權檢查", description: "每 5 分鐘讀 Postiz 的頻道狀態（授權失效、停用、已刪除、連接沒走完），同步成社群設定頁的頻道狀態；失效時開事件並推播，恢復時關閉事件；按「重新連接」後也是由它確認完成。", group: "site", fail: "頻道失效時 Telegram 會收到「<平台> 頻道需要重新授權」；本列失敗代表頻道狀態沒同步到、可能過時，「重新連接」也會等不到完成。" },
  postiz_meta_token_truth: { label: "Meta 權杖期限校正", description: "每天台灣 02:20 問 Meta 每個 Facebook／Instagram 頻道的權杖還能用多久，寫回 Postiz；Meta 的頁面權杖永不過期，但 Postiz 預設當成 59 天，不校正就會在第 59 天把正常頻道標成「需要重新授權」。Meta 說無效或缺發文權限時改標失效，5 分鐘內社群頻道檢查會開事件。", group: "site", fail: "Meta 查不到或回應看不懂；頻道狀態維持原樣，若 Postiz 自己的 59 天到了，頻道可能被誤標失效。" },
  social_metrics: { label: "社群數據快照", description: "每天記錄各社群帳號的數據，供數據分析使用。", group: "site" },
  cs_inbound_sweep: { label: "客服漏接轉人工", description: "每 5 分鐘找出 AI 未完成回覆的客服訊息，轉交員工處理。", group: "site" },
  pod_order_inbox_sweep: { label: "印製訂單重送", description: "每 10 分鐘重送已付款、但尚未送到 Printful 的訂單。", group: "site" },
  entitlements_expire: { label: "方案到期處理", description: "每天關閉已到期的方案與試用，並為新功能補上預設權限。", group: "site" },
  crm_member_sync: { label: "會員標籤同步", description: "每小時把 aware-wave.com 每位會員的標籤同步到 FluentCRM（客戶／訂閱／點數…）；點數低於 20 點貼「AW·點數快用完」，儲值回到 20 點以上拿掉。貼上時 FluentCRM 的「點數快用完」自動化會寄信（要先在 FluentCRM 發布）。", group: "site", fail: "連不到網站或資料庫，或有會員同步失敗時本列變紅；下一小時會重試，沒同步到的會員不會漏掉。" },
  outreach_sender_health: { label: "寄件信箱健康檢查", description: "每天檢查寄件池每個信箱：網域的 SPF、DKIM、DMARC，7 天退信率，以及暖機能否升階；並清掉 31 天前的寄送名額紀錄。", group: "site", fail: "信箱設定有缺或退信過多時，Telegram 會收到通知；本列失敗代表有信箱沒檢查到。" },
  outreach_gmail_sync: { label: "外聯回信同步", description: "每 10 分鐘查每個連上的 Gmail：草稿寄出了沒有，以及名單的回信、退訂與退信；回信分類後停掉追蹤信。", group: "site", fail: "有信箱讀不到信時本列變紅。Google 授權失效（invalid_grant）時，收件匣會多一筆「<信箱> Gmail 需要重新授權」：到 /tools/outreach/connectors 在該信箱按「🔗 重新連接」重新登入；下一輪同步成功後事件自動結案，再按寄件信箱的「補掃 N 天」補回漏掉的信。" },
  fx_fetch_cbc: { label: "會計匯率抓取", description: "每天 17:00 從中央銀行開放資料抓美元兌新台幣每日收盤價，供成本頁月報算每月會計匯率；央行約每月更新一次，當月通常要等下次更新才有資料。", group: "site", fail: "抓取失敗或資料格式改變時，營運收件匣會開一筆事件；修好後在成本頁月報按「立刻抓匯率」補抓。" },
  billing_reconcile: { label: "WooCommerce 對帳", description: "每天比對 aware-wave.com 近 7 天已付款的 AwareWave 訂單與收到的付款事件，對不上就開事件通知；/ops/billing 看同一份結果。", group: "site" },
  // Clocks off this host's cron, inventoried by report-host-schedules.py (handoffs/2026-10-25-schedules-off-trigger C5).
  // pg_cron_<job> and n8n_<id> rows are named from HOST_FAMILIES below; these are the fixed ones.
  cloud_phase4_weekly: { label: "修復中心週檢報告", description: "雲端 Claude routine 每週產生修復中心週檢報告並存進程式庫；超過 8 天沒有新報告時標示過時。", group: "laptop", fail: "過時時，「雲端排程報告檢查」會發 Telegram 通知。" },
  cloud_weekly_review: { label: "每週自動化週報", description: "雲端 Claude routine 每週產生自動化週報並存進程式庫；超過 9 天沒有新報告時標示過時。", group: "laptop", fail: "過時時，「雲端排程報告檢查」會發 Telegram 通知。" },
  cloud_monthly_review: { label: "每月檢討報告", description: "雲端 Claude routine 每月產生檢討報告並存進程式庫；超過 35 天沒有新報告時標示過時。", group: "laptop", fail: "過時時，「雲端排程報告檢查」會發 Telegram 通知。" },
  laptop_status_reports: { label: "筆電狀態報告", description: "筆電執行開工與收工報告時，會更新一批狀態報告並存進程式庫；超過 3 天沒有更新時標示過時。", group: "laptop", fail: "筆電關機也會過時，所以只在本頁標示，不推播通知。" },
  // The laptop's own Windows scheduled tasks (scripts/report-laptop-tasks.ps1 -> laptop-tasks-LATEST.json, read by
  // report-host-schedules.py). Keys from laptop_task_key(): a Chinese task name gets 8 hex of its sha1.
  laptop_task_agencyos_systemguard_daily: { label: "筆電每日系統檢查", description: "筆電每天 22:30 跑一次系統健康檢查和文件同步，分數不到 100 時自動重跑一次；報告寫在 agency-os/reports/health/。", group: "laptop", fail: "筆電關機或睡眠時不會跑，只在本頁標示，不推播通知。註冊腳本：agency-os/automation/REGISTER_SYSTEM_GUARD_TASKS.ps1。" },
  laptop_task_agencyos_monthlysystemreview: { label: "筆電每月系統檢討", description: "筆電每月 1 日 09:20 跑建置檢查並產生每月整合狀態報告。", group: "laptop", fail: "筆電關機或睡眠時不會跑，只在本頁標示，不推播通知。註冊腳本：scripts/register-monthly-system-review-task.ps1。" },
  laptop_task_docker_desktop_runtime_preflight: { label: "Docker Desktop 開機檢查", description: "筆電登入時，先清掉 Docker Desktop 上次當掉留下的暫存資料夾，再啟動 Docker Desktop。", group: "laptop", fail: "失敗時 Docker Desktop 可能起不來，處理方式見 runbooks/DOCKER-DESKTOP-LOCAL-RECOVERY.md。" },
  laptop_task_awarewave_49f70501: { label: "筆電生圖工人排程", description: "Windows 排程「AwareWave 筆電生圖工人」：登入時啟動生圖工人，之後每 10 分鐘確認還在，不在就重開。", group: "laptop", fail: "工人本身是否在線看「筆電工人」那一列。安裝腳本：scripts/codex-image-worker-install.ps1。" },
  laptop_task_awarewave_d487ec48: { label: "筆電影片工人排程", description: "Windows 排程「AwareWave 筆電影片工人」：登入時啟動影片工人，之後每 10 分鐘確認還在，不在就重開。", group: "laptop", fail: "影片工人是否在線看影片工作台的筆電狀態。安裝腳本：scripts/codex-image-worker-install.ps1。" },
  run_parts_netdata_updater: { label: "Netdata 自動更新", description: "每天自動更新主機監控工具 Netdata，讓監控維持在最新版本。", group: "site" },
};

/** Rows named by their source, not listed one by one: a pg_cron job or n8n workflow added later shows up by itself.
 * Matched on the entry's source (set only by the reporter's collectors), never on the key: a host cron line keyed
 * n8n_backup must still show as unregistered. */
export const HOST_FAMILIES: Array<{ source: string; label: string; description: string; fail: string }> = [
  { source: "pg_cron:", label: "資料庫排程：{name}", description: "Supabase 資料庫內建排程（pg_cron）「{name}」，結果取自資料庫的執行紀錄。", fail: "最近一次執行失敗時，本列標示失敗並推播。" },
  { source: "github:", label: "GitHub 定時檢查：{name}", description: "GitHub Actions 的「{name}」，結果取自主要分支最近一次定時或手動執行；手動成功不代表定時執行已恢復。", fail: "工作失敗或定時執行延遲時推播；延遲代表檢查沒有按時執行，不能據此判定主機故障。" },
  { source: "n8n:", label: "n8n 流程：{name}", description: "n8n 中已啟用、由時間觸發的流程「{name}」，結果取自 n8n 的執行紀錄。", fail: "最近一次執行失敗時，本列標示失敗並推播。" },
];

export const HOST_UI = {
  group_backup: "備份",
  group_deploy: "部署與監控",
  group_site: "網站與服務維護",
  group_external: "資料庫、n8n 與 GitHub",
  group_laptop: "筆電與雲端",
  state_ok: "正常",
  state_stale: "長時間未回報",
  state_missing: "尚無資料",
  state_failed: "執行失敗",
  state_unregistered: "未登記",
  state_untracked: "不回報",
  detail_untracked: "這個排程會執行，但不會回報執行結果。",
  detail_no_record: "這個排程目前還沒有執行紀錄。",
  detail_exit: "執行結束但失敗，結束代碼為 {code}。",
  detail_not_on_host: "頁面已登記這個排程，但主機上找不到。",
  detail_not_on_laptop: "頁面已登記這個排程，但筆電最近一次排程清單裡沒有它。",
  detail_list_stale: "主機的排程清單已 {min} 分鐘沒有更新，這些狀態可能已過時。",
  unregistered_label: "未登記排程",
  unregistered_desc: "{command} 直接加在主機上執行，頁面沒有登記這個排程。",
  unregistered_laptop_desc: "筆電上的 Windows 排程「{name}」會執行我們的程式，但頁面沒有登記它。它執行的是：{command}",
  drift_label: "排程版本不一致",
  drift_desc: "{files} 的主機版本與程式庫不一致，主機實際執行的排程不是程式庫記錄的版本。",
  list_missing_label: "尚未產生排程清單",
  list_missing_desc: "主機的排程清單檔尚未產生，因此目前無法比對排程狀態。",
  where_log: "執行紀錄寫在主機的 {log}。",
  where_none: "這個排程沒有另外寫執行紀錄。",
  look: "本頁顯示上次執行時間與結果；詳細內容請查看主機上的執行紀錄。",
  // Not from the GPT pass (added for codex review F2, same register).
  errors_label: "主機排程清單不完整",
  errors_desc: "主機排程清單有部分內容無法讀取：{errors}",
  detail_unknown: "主機排程清單不完整，無法確認主機上是否有這個排程。",
  external_errors_label: "外部排程讀取失敗",
  external_errors_desc: "以下來源暫時無法讀取，這些來源的排程狀態未知：{errors}",
  digest_quiet: "ℹ️ 筆電與雲端有 {n} 項過時（筆電關機時屬正常，不推播）",
  detail_timer_stopped: "主機上的計時器已停止，這個排程不會再執行。",
  detail_github_clock: "GitHub 尚未連續按時執行檢查；這代表探測排程不穩定，不能據此判定主機故障。",
  detail_exit_always_zero: "這個工作失敗時不會回報，本頁只能確認它有按時執行。",
  fail_default: "執行失敗時，本頁會標示「執行失敗」。",
} as const;

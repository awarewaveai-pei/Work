# Weekly Summary 2026-11-30

> Period: 2026-11-24 → 2026-11-30 | Generated: 2026-11-30 01:10 UTC by remote-weekly-agent

---

## Completed this week

### 影片工作台（影片故事一致性 + 新模型接入）

- **W1–W9（2026-11-29）**：「故事片人物一致」批 0–3 全部上線實走；角色圖路提示詞加固（castPreamble），每鏡頭兩排生影片按鈕；`POST /tools/last-frame`（接上一鏡最後一格）；一致性比對 W6/W7（中段＋最後一格，分批報價）；線上驗收 Gemini Omni（NT$13.8）＋Veo 3.1（NT$51.2）兩支成功
- **W10–W11（2026-11-30 續2）**：接 Seedance 2.0 Mini＋Kling 4.0 Flash；`video-motion-models.ts` 加角色圖/第一格互斥、buildInput；`cost-model.ts` 價目；`/tools/ai-models` 加故事片・剪紙風/真人風兩組實測紀錄；線上 job 3005a6ed（Seedance，剪紙風有音軌）verified
- **W12–W13（2026-11-30 續4）**：模型精簡只留 Gemini／Seedance 2.0 Mini／Kling 4.0 Flash，其餘退役（cost-model.ts RETIRED_VIDEO_MOTION_RATES 保留舊 job 扣款）；破框三模型直打 API 實測（Gemini 兩張衝出，Seedance 兩張衝出但重畫元素，Kling 兩張未衝出）；部署 957d7a73f healthy
- **影片工作台 503 修復（2026-11-29 續4）**：生成圖與影片全部 503 → 查明根因（使用許可偶發失敗），修復並上線

### Oracle（算命站）新站完整建立與功能推進

- **GO-3（2026-11-26 續34）**：oracle.aware-wave.com 首頁換成 WordPress 並正式開放；Rank Math 前台啟動修復
- **外掛 0.5.1–0.5.5（2026-11-25 至 2026-11-30）**：
  - 0.5.1：英文頁 `<title>` 走翻譯
  - 0.5.2：訂閱表單不再要訪客填經緯度
  - 0.5.4：AI 解讀排版、兩段式解讀（Z1+Z2）、命盤版面、會員出生資料存檔
  - 0.5.5：會員算命結果存帳號（「我的解讀」）上線
- **站點建設（2026-11-25）**：FluentCRM 每日信、Turnstile、Resend 帳號（獨立）、WPvivid 遠端備份、Cloudflare 限流（排除 `/_next/static/`）全部設定完成；TranslatePress 英文頁定案
- **Kadence 升級（2026-11-26）**：Kadence Pro 1.1.16＋Blocks Pro 2.8.17 裝好；全站頁面改 Kadence 積木、訂閱表單改 Fluent Forms Pro（2026-11-27 續7）

### 平台（aware-wave.com）ADR 021 M 系列批次

- **第 10 批（2026-11-25 續3）**：K14、M6、M8（0182 migration 套用）上線，U13/U14 解除卡點
- **第 11 批（2026-11-26 續35）**：K15、M10 上線，第一階段全部完成
- **第 12 批（2026-11-27 續2）**：U16、U17、U19、U28 上線
- **第 13/14 批（2026-11-29 續7）**：main 併入；aware-wave.com 店面外掛正式開啟；M9 關訪客結帳
- **M4 會員標籤（2026-11-30 續1）**：`ContactUpserter` 加 `managed_tag_prefix`（只替換 `AW·` 前綴標籤）＋`new_contact_status`；`MemberSync.php` 簽章路由；正式站 wp-member-7 同步（AW·客戶 label，transactional）；Kadence 佈景主題上線；M7 Soulful（WP user 8）連上並同步 12 個標籤；外掛升至 1.5.2
- **店面外掛 1.5.3（2026-11-30 續3）**：`HeldDelivery` 共用——disabled 保留每小時重排、gave_up 每 6 小時重試＋告警；會員/付款事件不再丟失；wp-member-2 孤兒進 `former_customer_identities`；phpunit 78 綠

### Meeting Service 段 4 推進（C12–C19）

- **批 1（2026-11-27 續3）**：C12 每句格式＋場次旁檔、C13 統一設定＋跨站守衛（上線 8420）
- **批 2（2026-11-27 續5）**：C14 語言、C15 會後整理＝產物鏈進工作區（上線 8420）
- **批 3（2026-11-27 續6）**：C16 輸出目的地、C17 我／對方兩路聲音（上線 8420）
- **C18（2026-11-29 續2/3）**：即時分講者上線（上線 8420），但真人驗收 19% 準確率未達標，**暫不提供**；Gemini 聆聽斷句器移植（2026-11-25 續16）
- **C19（2026-11-29 續2）**：舊首頁退休

### 橫幅工具（Banner）

- **R2（2026-11-27 續1）**：操作者十點回饋全部上線（排版引擎、九步流程、AI 文案五組、品牌 logo）
- **C12/C13（2026-11-26 續31）**：品牌色跟著客戶走、半透明字逐通道混色、空白提示只給沒動過的設計；生成文案預設改 Claude Sonnet 5.5，一次 7 組（2026-11-26 續39）
- **尺寸鈕重設計（2026-11-25 續18）**：一個比例一顆鈕；部落格封面加 4:3（2026-11-25 續19/21）

### 其他

- **自動啟動 Claude（2026-11-25 續4/6）**：排程頁每天設定時間；主機 `.env`＋compose 上線；實際觸發成功
- **/ops/systems/blocks LEGO 積木目錄（2026-11-25 續17）**：固定編號、圖解、系統×積木進度表，登記成總控中心階段 lego-catalog
- **排程頁寄信額度提醒（2026-11-26 續37）**：`mail_quota_watch` 新增
- **影片工作台工具接入（2026-11-25 續15）**：肖像權保護／深度影片／去配樂三個工具部署（8f477587d）
- **next-admin CI 修復（2026-11-28 續2）**：site-flow 測試寫死 bridge 0.22.0 → 擋夜間自動部署，修正後 CI 恢復綠燈

---

## Open tasks

### A. ⏰ 有外部時鐘（⚠️ 以下兩項已逾期）

- [ ] **【≈2026-11-01 逾期】** 員工逐工具權限：操作者需先到 `/ops/staff` 勾工具；再看 `docker logs` 決定是否開 enforce（`STAFF_TOOLS_MODE=enforce`）
- [ ] **【≈2026-11-06 逾期】** aware-wave.com DMARC 升級第三階段（p=quarantine → p=reject）：需查 10-23 起 rua 報表零未解釋失敗後才改

### B. 🔒 卡在你（需操作者動手）

- [ ] **【2026-11-15｜Codex 生圖】** Chrome 點「啟動筆電」無回應，需操作者截圖確認框
- [ ] **【外聯 v2】** 買冷信次網域＋開池信箱（C11.1）→ 解鎖 C11.4、C8.5、C15.4
- [ ] Soulful 搬站後收尾：網域轉 Cloudflare Registrar
- [ ] 社群管理平台 V1：樣稿 v16 定案後開 C19–C31（SOCIAL_MANAGER_PLAN.md §1b）
- [ ] POD A1 e2e：操作者驅動瀏覽器 → Printful 建品驗收

### C. 🔒 卡在外部

- [ ] 研究線：操作者定 P2 門檻（DOD-2 已過）
- [ ] Cognitive OS P4：操作者決定報告核准角色與來源搜尋規模
- [ ] Postiz OAuth app 審核（Meta App Review、商家驗證）
- [ ] Scenery Travel Mongolia：等客戶刷卡

### D–G. ▶️ 無阻塞（依優先序）

**新增本週**
- [ ] **【2026-11-28｜Repair Center】** 分析型（analysis_only）issue 無「只分析」閘（`.github/workflows/auto-repair-claude.yml:21-27`）→ 建議模型：Opus 5.5

**D 安全**
- [ ] collection 事件不走 `upsertIncidentAtomic`（`lib/collect/report-store.ts:166`）
- [ ] `queryAsTenant()` 缺明確 transaction 包裹
- [ ] `POST /api/hci/v1/cases` active-authorization TOCTOU 窗口

**E 治理**
- [ ] Codex 佇列驗收 check 在沙箱外跑
- [ ] 欠的 review：commit `f2eb6cefa`

**F 產品**
- [ ] **PhotoCraft 專業版**（計畫定稿待開工）：C1.1 開始，`handoffs/2026-11-05-photocraft-pro/R0-PLAN.md` §6
- [ ] **VectorCraft 專業版**（未開始）：`handoffs/2026-11-04-vectorcraft-pro/R0-PLAN.md` §6
- [ ] ADR 017 第一個方案列（plans 0 筆）
- [ ] ADR 017 4b 對帳報表（`/ops/billing`）
- [ ] 生圖額度三軸五對象共用層（刪 `checkAndConsumeQuota`）
- [ ] Soulful 課程類 AI 自動回覆（考試閘已寫，剩部署+匯入 JSON）
- [ ] Canvas 編輯器整輪瀏覽器實測（Redo、生成填色、群組、.design.json）
- [ ] POD A2 confirm phase（🔴 金流紅線，待操作者批准）
- [ ] density 單獨否決權設計決策
- [ ] /api/video/regenerate-image 502（需操作者登入後點一次）
- [ ] Mockup Studio 診斷（需操作者提供 F12 console + network）

**G 基建**
- [ ] `provenance`/`author` 到 KB sink 斷鏈
- [ ] 影片歸屬持久化 `outName → organization_id` mapping
- [ ] env 設定的 WP 站與 bridge 站綁 org
- [ ] HCI30 快照未存 HTTP header charset
- [ ] KB migration 0076 critic 五個延後項

---

## System health

> smoke-LATEST.json：2026-10-29T16:32:06Z（報告偏舊，主機無法自動更新至此遠端容器）

| 項目 | 狀態 |
|------|------|
| docker_watchdog | ⚠️ WARN: shortcut_unguarded |
| deploy_hold | ✅ ok: none |
| client_mail | ✅ ok: no_failures_7d_last_send_0d |
| nightly_health | ✅ ok |
| codex_parity | ✅ ok: parity |
| n8n_failures | ✅ ok: none_24h |
| pod_order_inbox | ✅ ok |
| repair_center | ✅ ok |
| ci_health | ✅ ok（本週 11-28 CI 紅已修） |
| client_sites | ✅ ok: 6_active |

**注意**：smoke 報告來自 2026-10-29，非本週即時狀態；integrated-status 來自 2026-10-30。主機最新實際部署狀態請 SSH 確認。

---

## Risks & blockers

1. **A 區兩項已逾期**：員工逐工具權限（原 11-01）、DMARC 升級第三階段（原 11-06）——需操作者確認後才能推進
2. **meeting-service C18 分講者準確率 19%**：暫不提供；真人驗收需操作者配合重錄
3. **影片模型政策剛變（11-30）**：Seedance/Kling 為新接入，累積實測數據不足；Gemini 破框只有小型樣本
4. **Codex 額度週期性耗盡**：本週多次 `oracle-quota.ps1` exit 3，改書面自審；週四 04:00 台灣重設
5. **wp-member-2 孤兒 identity**：WP 已刪、app identity 已清，但 FluentCRM 聯絡人/標籤狀態待操作者確認
6. **docker_watchdog shortcut_unguarded**：持續 WARN，smoke 報告偏舊，需主機端更新

---

## Memory highlights

- **操作者 2026-11-29 決定**：「接下來如果要做東西都用 SDK API 做」→ 後續派工走 `cc.py`，不是 GUI app.py
- **操作者 2026-11-30 解除「不用中國模型」限制**：Seedance 2.0 Mini / Kling 4.0 Flash 已接入影片工作台，要求有聲音
- **ADR 017 客戶模型**：五種方式（自用/代操/訂閱/點數/買斷）定案；程式三軸（部署/商業/操作）不再因新方式改
- **平台第一階段全部完成**（2026-11-26）：K15、M10 是最後兩張卡，第 12 批已派出
- **Oracle 算命站**（oracle.aware-wave.com）本週完成 WordPress 建站全部八步，正式開放，外掛推進至 0.5.5
- **主機**：唯一主機 `ks-aw-01`（145.239.195.47，SSH -p 58122），next-admin 每天台灣 03:00 自動部署 main

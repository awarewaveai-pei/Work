# Global Task Board


<details>
<summary><strong>待辦原則（給營運者）— 細節較長，可稍後再讀</strong></summary>

> **待辦原則（給營運者）**  
> - **單一清單**：所有「之後還要做」的事，應以 **`### 未完成`**（或 **`Backlog — 未完成`**）的一條 `- [ ]` 表示；不要只放在聊天或腦裡。**勿**在「未完成」區混放 `- [x]`（已完成請移到 **`Next — 已完成歷程`**）。  
> - **當天做不完／臨時改做別的**：在當日 **`WORKLOG.md`** 寫一句（做了什麼、停在哪、為何轉向）；若承諾仍有效，**留在下面未完成清單**；若作廢，把該條刪除或改成「已取消／改路由至…」。  
> - **已完成歷程**：在 `agency-os/TASKS-archive/<年>.md`（收工時 `archive-completed-tasks.ps1` 自動搬入，新到舊）；本檔 `## Next — 已完成歷程` 只剩一行指標。**新工作請不要加在那裡**。  
> - **收工與打勾（預設全自動）**：**不必手動**改 `TASKS`。**只打 `AO-CLOSE`（或收工同義詞）即觸發代理**依當輪對話與 **`TASKS` 開放項**在當日 **`WORKLOG.md`**（`## yyyy-MM-dd`）寫 **`- AUTO_TASK_DONE: <唯一子字串>`**（須只命中一條仍為 `- [ ]` 的待辦；已 `[x]` 時略過並收斂標記），**不必再口頭重複指令**。收工腳本會跑 **`scripts/apply-closeout-task-checkmarks.ps1`** 打勾並改為 **`AUTO_TASK_DONE_APPLIED (UTC): …`**。選填： **`pending-task-completions.txt`**（見 **`pending-task-completions.example.txt`**）。`AO-CLOSE` 開頭會印 **`print-today-closeout-recap.ps1`** 摘要。

</details>

## 現況快照（怎麼看懂：做過／沒做／做到哪）

| 你想查… | 請看 |
|--------|------|
| **還有什麼沒做完** | **`### 未完成`**（僅 `- [ ]`，一條一個開放責任）。 |
| **某件事結案了沒** | 編輯器 **搜尋標題關鍵字**。出現在 **`agency-os/TASKS-archive/*.md`** 且為 `- [x]` → **已結案**；只出現在 **`### 未完成`** → **仍開放**。 |
| **進行到一半嗎** | 看該條是否含 **`—— 進度：`**；子項裡的日期／DoD 是細節證據。 |

**狀態 prefix（選用，方便掃描）**：**【未開始】**＝尚未動或尚未達第一個可驗證里程碑；**【進行中】**＝已有部分交付／PR／部署，但未達該條 DoD；**【卡住】**＝依賴外部決策或環境，見子項說明。

**機讀待辦快照**：開工時 **`scripts/ao-resume.ps1`** 會寫 **`agency-os/.agency-state/open-tasks-snapshot.md`**（gitignore），與本檔 **`### 未完成`** 應對齊。

**聊天 ≠ 入庫**：其他 AI（含 Claude）對話裡答應的待辦**不會**自動進 `TASKS`、也不會自動進任何 checklist 檔；若你看不到條目，代表**尚未寫入本 repo 並 commit**（或寫在別台機器未 push）。要生效：**請同一輪請代理／自己改 `TASKS.md`（或對應 Owner 檔）+ checkpoint／push**。

| **長期可稽核紀律（含「MD 為何可信」）** | **`docs/overview/30_YEAR_AI_CODING_EXEC_CHARTER.md`** **§4**（真相順序、禁雙寫、演進範圍） |

### 狀態詞彙（2026-08-26 統一；看區段就知道卡在哪）

| 區 | 意思 | 你該怎麼看它 |
|---|---|---|
| **A ⏰** | 有外部時鐘（死線／到期日／已逾期）| 由上往下就是先後順序 |
| **B 🔒 卡在你** | 我做不了，要你刷卡／登入面板／點瀏覽器／給截圖 | 多數每條幾分鐘，卻卡住下游 |
| **C 🔒 卡在外部** | 等客戶／廠商／額度／買機 | 不用排程；解鎖條件到了自然轉 D–G |
| **D–G ▶️** | 無阻塞，我或你都能開工 | 建議順序 D 安全 → E 治理 → F 產品 → G 基建 |
| **H 🧊** | 已知風險，**明確不處理** | 不是待辦，別排它 |
| **I 📥** | `/tomo` 交接包落地區，未分類 | 空著是正常的 |

> 條目文字裡的 `【…】` 前綴是歷史寫法，**以所在區段為準**；兩者衝突時區段贏。

### 舊子區 → 現在在哪（2026-08-26 換軸對照）

> 2026-08-26 把 16 個主題子區換成 A–I 的「阻塞軸」。**沒有任何項目被刪除**（機器驗證：核取行 291→291 逐字節集合相等、零重複）。若你記得舊名字，照這張表找：

| 舊 `####` 子區 | 現在在哪 |
|---|---|
| 待釐清 / 明日提醒（86 項）| 拆散：31 開放項 → A–H；55 已完成 → 已完成歷程；區名改 **I. 📥 收件匣** |
| 🆕 Cold Outreach Workbench | **F 產品線** |
| 🆕 全自動客服系統 | **F 產品線**（U6 那條 → **C 卡在外部**）|
| 🆕 會議服務網路版 | **B 卡在你**（待你下指令）|
| 雙機環境 / 日常開工 | **B 卡在你**（Termius）|
| 客戶試點 — Soulful Expression | 搬站/接手點 → **A 有時鐘**；Day 1 §1.1 → **B**；文件一致性 → **E**；總項 → **G** |
| 客戶試點 — Scenery Travel Mongolia | **C 卡在外部**（等客戶刷卡）|
| Next-Gen 對齊（兩案共用）| **C 卡在外部** |
| 龍蝦工廠 / EU VPS 維護 | **G 基建**（EU VPS 區已無開放項）|
| 工具層 / 基礎建設 / 治理 | 拆成 **E 治理閘** 與 **G 基建** |
| Encoding 防護（CP950）| 已無開放項；6 條已完成 + 區段說明 → 已完成歷程 |
| Bug Hunt — 系統邏輯 audit 隊列 | **G 基建**（SG dockerd CPU）|
| Auto-Repair audit follow-up | **G 基建**；區段的 Errata 必修清單已隨該條一起搬 |
| Auto-Repair — 操作者手動任務 / 下一期計畫 | 已無開放項 → 已完成歷程 |

## Next — 未完成（目前正式隊列）

> **版面規約（減少漏勾／誤判）**  
> - **本節只保留 `- [ ]`。**已結案打 `[x]` 即可，收工時自動搬到 **`agency-os/TASKS-archive/<年>.md`**。  
> - **代理**：完成某一條 DoD 時，當日 **`WORKLOG`** 必須有 **`- AUTO_TASK_DONE: <子字串>`**（命中該條待辦）；`AO-CLOSE` 會跑 **`apply-closeout-task-checkmarks`**。  
> - **縮排**：子項一律 **兩個空白**，勿使用單獨一字的 ` - [ ]`（易與清單錯位）。

> **分類軸（2026-08-26 換軸）**：項目的位置由「**誰卡住它 + 有沒有外部時鐘**」決定，**不**由它屬於哪個產品決定。
> 想知道「先做哪些」→ **由上往下讀**：`A 有時鐘` → `B 卡在你` → `C 卡在外部` → `D–G 可直接做` → `H 只記錄`。
> **不變量**：一個開放責任 = 全檔恰好一個 `- [ ]` 行。`apply-closeout-task-checkmarks.ps1` 與 `verify-archive-tasks-lift.ps1` 兩道閘靠這個唯一性運作 —— **重複行會讓 AO-CLOSE 硬失敗**，所以不要為了「方便看」把同一條複製到別區。

### 條目格式規約

一條待辦 = **一個短標題 + 幾個各講一件事的子項**。不要把整段塞進 `- [ ]` 那一行。

**模板**

```markdown
- [_] **<短標題：做什麼，一眼看懂>**
  - `<狀態>` · `<開出/到期日>` · `<卡在誰>`
  - **一句話**：這是什麼、為什麼要做
  - **現在到哪**：已完成的部分
  - **下一步**：具體動作（含指令或路徑）
  - **完成定義**：可驗證的條件
  - **卡點**：誰／什麼（沒卡就不寫這行）
  - **證據**：file:line、commit、文件連結
```

> 範例的核取方塊寫成 `[_]` 而非 `[ ]`，否則 `print-open-tasks.ps1` 會把這個模板當成一條真待辦 —— 這就是下面規則 1 的實例。

**三條硬規則**

1. **標題必須自足** —— `- [ ]` 那一行要能被子字串命中。`apply-closeout-task-checkmarks.ps1` 與 `verify-archive-tasks-lift.ps1` 都靠它比對，**多重匹配或找不到會讓 AO-CLOSE 硬失敗**。
2. **一個開放責任只能有一行 `- [ ]`** —— 不要為了好看把同一條複製到別區。
3. **子項用兩個空白縮排**，一項一件事，長度 2–4 行。

**狀態詞彙**：`🔴 現行` / `🟠 未開始` / `🟡 潛伏` / `🟢 小` / `⚠️ 逾期` / `⛔ 不處理`

> **2026-08-26 拆行紀錄**：49 條長行已機械拆成階層，標題行長度中位數由 494 → 157 字元。
> 逐字節驗證：**唯一被移除的是破折號分隔符**（`——` × 33、`—` × 4，共 70 字元），零文字／路徑／數字遺失。
> 標籤詞彙的統一是判斷工作，另開待辦處理（見 E 區）。


### 未完成
- [ ] **【待操作者 2026-11-15｜Codex 免費生圖】「啟動筆電」從 Chrome 按不動** — Windows 直開 `awarewave-codex://start` 工人每次都起；Chrome 點擊後主機無 claim、無 profile 存下允許；需操作者在確認框跳出時截圖 → WORKLOG 2026-11-15（續30）。
- [ ] **【計畫定稿、待開工 2026-11-05｜畫布專業版】PhotoCraft（storytold，Photoshop 開源重製）WASM 網頁版嵌入 app `tools/photo-pro`，取代 Canvas Editor** — 計畫 `agency-os/handoffs/2026-11-05-photocraft-pro/R0-PLAN.md` §6（C1–C7，28 項）；監工台 https://claude.ai/artifact/SdDBg3KBHF7A4b6ZSBCHGM；研究 `agency-os/reports/decisions/2026-11-05-canvas-editor-vs-photocraft.md`。介面已定案：用上游 craft-web-api＋craft-web-host，C1.3 先查上游是否已內建。閘：C1.5 spike（圖層像素進出）。待決 1 SVG 面板、待決 2 舊 .design.json（皆有預設）。下一步：操作者說開始 → C1.1。建議模型：Opus 5.5（C1）、驗收 Fable。
- [ ] **【未開始 2026-11-04｜向量專業版】VectorCraft（storytold，Illustrator 開源重製）WASM 網頁版嵌入 app `tools/vector-pro`＋六個出稿積木抽成共用層** — 計畫 `agency-os/handoffs/2026-11-04-vectorcraft-pro/R0-PLAN.md` §6（C1–C7，27 項；獨有 10 項做第二 dock 欄，舊編輯器 C7 退場）；監工台 https://claude.ai/artifact/GKGxtNsXbW65SDhsHiTqRK；研究 `agency-os/reports/decisions/2026-11-04-vector-editor-vs-vectorcraft.md`。待決 1：wasm 靜態檔不經登入。下一步 C1.1 裝 Rust 工具鏈。建議模型：Opus 5.5。

#### A. ⏰ 有外部時鐘（死線／到期日）

> 外部時鐘不等人。這一區由上往下就是先後順序。

- [ ] **【≈2026-11-01】員工逐工具權限：看 7 天「本來會擋」紀錄，再決定要不要開始擋**
  - `🔴 現行` · `2026-10-24 開／2026-11-01 看` · `卡在你（先勾好每位員工）`
  - **一句話**：程式 2026-10-25 03:00 上線，只記錄不擋（ADR 019）；要確認沒人被誤擋才開。
  - **下一步**：①你在 https://app.aware-wave.com/ops/staff 替每位員工勾工具、按儲存；②11-01 我在主機跑 `docker logs lobster-next-admin 2>&1 | grep '\[staff-tools\]'`，逐行說明或補勾；③你說「開始擋」→ `STAFF_TOOLS_MODE=enforce` 走 `safe-infra-patch.sh compose`（High）。
  - **完成定義**：7 天紀錄每行都有解釋；開擋後 `docker exec lobster-next-admin printenv STAFF_TOOLS_MODE` 印 `enforce`。
  - **提醒已建**：peijingartstudio 日曆 2026-11-01 09:00（前一天彈窗＋當天 email），勿重複建立。
  - **證據**：監工台 https://claude.ai/artifact/RbxhBAEU7KsaxuJ9zKeJL6 C6；WORKLOG 2026-10-24 續46／49／53／54。

- [ ] **【≈2026-11-06 觸發】aware-wave.com DMARC 升級第三階段（p=quarantine → p=reject）** — 決策正本 [`reports/decisions/2026-09-10-dmarc-enforcement-timeline.md`](reports/decisions/2026-09-10-dmarc-enforcement-timeline.md) 同款檢查：10-23 起的 rua 報表寄 `dmarc@aware-wave.com` → 轉寄 awarewaveai（Gmail 連線器可讀；10-22 前的舊報表在 peijingartstudio），零未解釋失敗才改。**提醒已建**：peijingartstudio 日曆 2026-11-06 09:00（前一天彈窗＋當天 email），勿重複建立。

#### B. 🔒 卡在你（你動手才會動，我做不了）

> 刷卡／登入第三方面板／瀏覽器點測／給截圖。多數每條只要幾分鐘，卻卡住下游。

- [ ] **【外聯 v2｜無死線】買冷信次網域＋開池信箱（C11.1），解鎖 C11.4、C8.5、C15.4**
  - `🟠 未開始` · `2026-11-03 開` · `卡在你（買網域、開 Workspace 使用者）`
  - **目前如何**：只用 awarewaveai@gmail.com 草稿模式（D26）：管線自動研究→產信→建 Gmail 草稿，上限約 20 封／天，每封你在 Gmail 按寄出；主信箱永不自動寄（I10）；冷信退信／檢舉算在這個消費者 Gmail 上。
  - **買了可以如何**：3 次網域×2 信箱×50 封＝300 封／天，池信箱自動寄、輪流挑信箱、每日 DNS 檢查、暖機升階、退信自動暫停；風險跟主信箱隔開。暖機 4–5 週才到全量。建議先用主信箱寄 1–2 週看成效表回覆率再買。
  - **下一步**：你買 3 個次網域→Workspace 加成次網域、每個開 2 使用者、設 SPF／DKIM／DMARC→Connectors 頁連 6 個信箱並勾寄件池；之後我跑 C11.4（一個真實次網域三燈）、C8.5（真寄一封到你另一信箱）、C15.4（種 20 名單跑 3 tick）。
  - **續做要看**：`agency-os/handoffs/2026-11-03-outbound-v2-handoff.md`（§2 現況、§5 做法、§6 地雷）；`agency-os/handoffs/2026-10-31-outbound-os/R0-PLAN.md` §6 C11／C8／C15；規格 `agency-os/docs/Outbound_OS_Engineering_Spec/Outbound_OS_Engineering_Spec.md` D12、D17、D21、D26、I10；狀態 `agency-os/handoffs/2026-10-31-outbound-os/data.mjs`（監工台 https://claude.ai/artifact/DbH1HLUihZwAiBiJZGSD4t）。
  - **完成定義**：data.mjs C11.1、C11.4、C8.5、C15.4 全 done。

- [ ] **【Soulful 搬站後收尾｜無死線】網域轉 Cloudflare Registrar** — 網域付到 2028，無時壓；DKIM selector 是 `hostingermail1`，轉移時勿動 DNS。（付費外掛授權盤點：操作者 2026-10-23 說不用做。）
  - 出自：兩條 Soulful 搬站項（操作者 2026-10-23 確認搬站完成，已歸檔）；其餘收尾（origin lockdown、Hostinger 拉取用公鑰）隨 Hostinger 11/12 到期或已由 ks-aw-01 origin guard 取代。
- [ ] **【產品｜社群管理平台 V1】照 ADR 016 與 SOCIAL_MANAGER_PLAN.md 做：G5 升級 Postiz，C3 起逐卡**（文章→社群自動排程已由 `AUTO_CONTENT_EXECUTION_PLAN.md` P2／P4 做完。舊 `/api/content/social-publish`、`social-admin`、`social-channels` 還有 caller：影片 Release 面板 `ReleaseDeliveryPanel.tsx:90`、客戶中心社群頻道分頁 `ClientHubTabs.tsx:1892-1972`；兩處改走社群產品後才能刪三支 route，2026-10-25 查，計畫 P6.3）
  - `🟠 未開始` · `2026-10-14` · `G3 Meta 審核狀態（操作者）；G5 要 go-ahead`
  - **一句話**：Metricool 等級的統一發文＋行事曆，Postiz 只當送信員；先自己管多品牌，再開放訂閱
  - **現在到哪**：C1–C12 全部上線（social.aware-wave.com 可發文）。2026-10-16 操作者：「功能不齊全、UI/UX 非常醜」→ 對照 Postiz v2.25／Metricool 盤點完：13 項 UI 缺陷（U1–U13）、19 項功能缺口（F1–F19）、建版＝樣稿 1:1 所以是設計問題、手機版壞掉；順手修 B1（換貼文時編輯器留著上一則文字）。正本 `lobster-factory/docs/social/SOCIAL_MANAGER_GAP_REPORT.md`；render 腳本 `tests/e2e/social/render-views.mjs`
  - **下一步**：樣稿 v16 定案後（ADR 016 §5 定案 1–6），照 `lobster-factory/docs/social/SOCIAL_MANAGER_PLAN.md` §1b 開 C19–C31。第一個 session：`續做社群 V1.5 C20：讀 PLAN.md §1b C20 與 0096–0103 檔頭，寫 0105_social_v16.sql＋down，拋棄式 DB 套用，db-expert 審；完成＝npm test 綠、不套正式庫。建議模型：Opus 5.5`。順序與並行組在 PLAN §3。進度只看監工台 https://claude.ai/artifact/FmxrX9FN2bDsw1p5t6Ku2t（來源 `agency-os/handoffs/2026-10-17-social-v15-supervisor/data.mjs`；每卡做完改該檔 status＋commit → `node build.mjs && node check.mjs` → 重發同網址）。
  - **C20 卡外（WORKLOG 2026-10-17 續18）**：① LogView `ACTION_NAMES` 沒有 0105 動作名（tag／auto_rule／smart_link／report／repeat_post／repeat_withdraw／repeat_stop）→ 會顯示英文原字，C21 或 C22 補。② C21：posts 路由把 comments／tags 傳進 `savePost` 的 children、`contentChange` 算進 comments、留言字數上限；未送出的模板「只刪這次」＝整個系列停止（0105 檔頭），UI 要說清楚。③ C27：存／刪模板的專屬規則後呼叫 `materializeSeries` 重做子貼文。④ 保留政策：操作者 2026-10-17 定「解除頻道時每日數據一起刪」＝現行做法不改；C25 報表遇到已刪帳號的 id 要略過。
  - **C27／C28 上線前（WORKLOG 2026-10-21 續17）**：Standard Access path；[IG comments auto-reply blocked（Meta Advanced Access／審核才可用）](https://developers.facebook.com/documentation/instagram-platform/webhooks/setup)；新 env 為 `META_PAGE_TOKEN_<PAGE_ID>`、`META_AUTO_REPLY_OPERATOR_APPROVED`、`META_ADS_WRITE_ENABLED`，asset id → brand 存 `social_meta_assets`，不在 DB 存 token。IG DM live test pending；不 deploy、不碰 prod DB。
  - **C27／C28 2026-10-21 續26**：0113／0114 已套正式庫；本卡走 Meta Standard Access，不做 App Review／Business Verification；IG comments auto-reply blocked，IG DM live test pending。自動回覆維持 OFF，`META_ADS_WRITE_ENABLED` 預設 false；不 deploy、不碰 prod DB。
  - **C27／C28 compose 宣告漂移已結案（2026-10-27 續9）**：操作者明示 go 後，正式機以 `safe-infra-patch.sh compose docker-compose.yml next-admin` 僅補 8 個 `META_*` 宣告（`META_ADS_WRITE_ENABLED`、`META_APP_SECRET`、`META_AUTO_REPLY_ENABLED`、`META_AUTO_REPLY_OPERATOR_APPROVED`、`META_GRAPH_API_BASE_URL`、`META_GRAPH_API_VERSION`、`META_MARKETING_ACCESS_TOKEN`、`META_WEBHOOK_VERIFY_TOKEN`）。容器 8 鍵皆存在，三個功能開關為 `false`、憑證欄位為空；`check-deploy-drift.ps1` PASS／`composeVarDrift` 清空，健康 320/320，Playwright smoke 26 pass／6 skip／0 fail。IG comments auto-reply 的 Meta Advanced Access 與 IG DM live test 仍依上兩條待辦，不因本項同步而開啟功能。
  - **C21 卡外（WORKLOG 2026-10-18 續10）**：① social.css 舊右欄編輯器樣式（.sm-ed／.sm-two／.sm-write／.sm-meters／.sm-acct／.sm-frame／.sm-card／.sm-when／.sm-thumb）已無人用，可刪。② SocialManager `copy()` 只帶 first_comment，沒帶多則留言與標籤（撰寫頁的「複製成新貼文」已帶）。③ migration：`social_touch_post_rules` 在 SQL 擋送出中（queued）貼文、規則存檔同交易回傳貼文版本（現在 store 先查再寫，有窄窗）。④ 週期性安排改了開始日，「哪幾天」不會跟著換。
  - **完成定義**：V1 12 張卡各有 REALTEST／REVIEW／BUGHUNT 行；sg-deploy 上線 `social.aware-wave.com`；ContentStudio 舊 Postiz 面板退場
  - **證據**：WORKLOG 2026-10-14（續6）＋本日 G1 條目；`lobster-factory/docs/social/`；`agency-os/docs/architecture/decisions/016-social-manager-third-product.md`「實測」表
- [ ] **【研究線｜P1 全部完成（WC-15 ⑤ 2026-10-02 驗過）；P2 DOD 8/8 完成（2026-10-02）；剩操作者定門檻】三條線（合作風險／決策利弊／EdD）做成 Cognitive OS 上的 Project 工作流** — 現況與下一步只看計畫正本 `Projects/internal/cognitive-engineering-os/docs/RESEARCH_LINES_MASTER_PLAN.md` §0／§12.8／§12.9；P1 紀錄 WORKLOG 續37／41／52／54／55／59；P2 09b 剩：操作者門檻裁定（DOD-2 已用新專案 `857b6f41…`「勿刪」通過，WORKLOG 2026-10-02 續2）；「舊專案刪不掉」後端已排除、待操作者描述畫面（WORKLOG 2026-10-02 續1）。
- [ ] **【Cognitive OS P4｜待操作者決定】報告核准角色與來源搜尋規模** — ① `POST /projects/{id}/reports/{rid}/approval` 任何有效 session 都能核准，是否限角色；② `GET /sources/search` 無分頁／全文索引／限流（現為上限 100 筆＋每請求讀 200 份 artifact，超出標 `truncated`／`incomplete`），租戶或資料量變大時再做；③ 報告 `run_results` 要等 project-level run binding 才開放。WORKLOG 2026-10-01（續7）。
- [ ] **【蒐集｜設計問題，需判斷】density 是不是該有單獨否決權** — 同一批實測裡 `rusi.org/people/farrell`、`royalsoc.org.au/...`被 `low_text_density` 擋下，但那些頁面的抽取其實是對的：正文短、站本身 HTML 很重（605KB）。`MIN_DENSITY` 的用意是「抽到的是導覽列而不是正文」，可是對「短但完整的個人檔案頁」它會誤判，而個人檔案頁正是背景調查最需要的東西。可能的治本方向：density 改成第二訊號（只在 textBytes 貼近下限時才否決），與 soft-404 的 weak-marker 邏輯同構——但這會放寬所有來源的入庫條件，影響客戶 KB，**不是可以順手改的東西**。需要先蒐集實際 textBytes/density 分布再決定。
- [ ] **【2026-09-11 開出｜影片｜待查】`/api/video/regenerate-image` 502，與 remotion-render 502 不同根因，未修**
  - `🟠 未開始` · 開出 2026-09-11 · 不卡誰
  - **一句話**：草稿審核「重新生成」單張圖會 502（HTML not JSON），跟同日修好的 remotion-render 502（見 WORKLOG 2026-09-11）症狀像但 code path 不同——這條走 `buildSceneAsset`→`generateTarotImage`（Flux/Replicate），非 remotion-service。
  - **現在到哪**：只確認「reproducible，非本輪修的兩個 env 缺漏能解釋」，未深查。操作者明確說過重試會燒真錢，故本輪未再重現測試。
  - **下一步**：比照 remotion-render 的查法——先查 `REPLICATE_API_TOKEN`／`PEXELS_API_KEY` 是否真的接進 `docker-compose.yml`（同一批 env 區塊，見 `docker-compose.yml:381-399`），SSH 直測 Replicate API 是否用同一把 token 能通。
  - **2026-10-23**：`docker exec lobster-next-admin printenv` → `REPLICATE_API_TOKEN`／`PEXELS_API_KEY` 皆 SET；env 缺漏假說排除，剩一次付費真 UI 重現（需操作者同意花錢）。
  - **2026-10-23 續15**：host nginx／lobster-nginx 皆 `proxy_read_timeout 300s`、生圖硬上限 58s（`lib/tarot/image-gen.ts:17`）→ 逾時假說也排除；09-11 的 log 已輪替；Claude 瀏覽器未登入、不可代輸密碼 → **需操作者登入後點一次「重新生成」**（開 devtools Network 看該請求的 status／response），才能再往下。
  - **完成定義**：草稿審核頁「重新生成」單張圖成功，真實 UI 操作驗證（非只測 API）。
  - **證據**：`agency-os/WORKLOG.md` 2026-09-11「remotion-render 502」條目 [剩餘風險] ①。
- [ ] **【人工｜Postiz Task 2 OAuth app 審核】各平台 dev app 提交** — （YouTube＝Google OAuth app 也走這條；完成後解鎖 `AUTO_CONTENT_EXECUTION_PLAN.md` P7。）Meta IG+FB（一個 Meta app，App Review，最高價值）/ Reddit / LinkedIn。callback = `https://postiz.aware-wave.com/integrations/social/<slug>`；client_id/secret 加進 EU `/root/postiz/.env`（`<PLATFORM>_CLIENT_ID/SECRET`）+ restart。
  - **X 跳過**（API $100/月）。非 Claude 可做，等各平台審核通過再接線。
  - **現況 2026-10-14**：Meta ✅ app `2998470257172880` 建好、全權限、redirect、隱私／條款頁；FB 粉專 Aware Wave + Soulful Expression Art Therapy 已連 Postiz 並寫入 `social_postiz_connections`（WORKLOG 2026-10-14 續20）。剩：App icon（人工拖檔）、App Review + 商家驗證（正式發文權限）、IG（需專業帳號綁粉專）。Reddit ⛔ 要開支援單；LinkedIn ⛔ 人脈不足無法建公司頁。
- [ ] **【診斷】Mockup Studio 功能異常 — server-side 已排除（2026-06-16），卡操作者症狀**：操作者回報 mockup 有問題未提供細節（2026-06-13）。MockupStudio.tsx 實走 `/api/tools/studio/generate`（nano-banana-2 + referenceImages）。
  - **本輪已排除（步驟
    - ③
  - ④完成）**：container `Up healthy` + full docker log **零 error**（generate/mockup/nano-banana 皆無）；Replicate token 實打 `/v1/account`=ok（非 429/402/auth）→ **server-side 健康，最常見因全排除**。
  - **剩下（卡操作者）**：
    - ① 操作者給「什麼操作、什麼錯誤畫面、F12 console + network tab」
  - ②（拿到後）Claude 依 `file:line` 對症修 `MockupStudio.tsx`/`lib/studio/mockup-prompt.ts`/`app/api/tools/studio/generate/route.ts`。R0 紅線：不憑猜改 code。
- [ ] **【驗證債】Canvas 編輯器 `/tools/canvas` 整輪瀏覽器實測** — 整個 PS 功能目錄已全部 build+deploy（HEAD 含 `09b81ee4`/`5b73b77d`，tsc 0+build 0+critic 過），但**使用者尚未瀏覽器實測**（Claude 無登入 session 無法測）。主檔 `lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/tools/canvas/CanvasEditor.tsx`。待驗清單：
  - ① **Undo/Redo**（Fabric v7 loadFromJSON Promise + re-applyFilters，最易壞）
  - ② **排版 / 橡皮擦→文字**（前幾批修，可能只是瀏覽器快取，先 **Ctrl+Shift+R**）
  - ③ **生成填色 / 擴圖**（flux-fill-pro，需 `POD_DESIGNS_ENABLED=true` + operator role + 花費；route `/api/tools/studio/genfill` 已掛載驗 401）
  - ④ **群組/解散、Posterize、設計檔 .design.json 存載**（純前端互動）。
  - **下一步**：
    - ① 使用者硬重整後逐項點測
  - ② 壞的給截圖 + 開 console（F12）貼 error
  - ③ Claude 依 `file:line` 定位修。
  - **注意**：lib+route 層已是 inpaint faithful mirror（production-clean），剩風險全在 client handler 的 Fabric 互動。 **【範圍訂正 2026-08-25】部分待驗項已在 2026-06-27 由真機 e2e 覆蓋**（WORKLOG-archive/2026-06.md `feat(canvas): 畫布自動適應一頁…`，`REALTEST_EVIDENCE: tool=mcp__Claude_in_Chrome | 部署版 470e10ba`）：自動適應（1000×2000→顯示 248×495，real 保留全解析度）、**Ctrl+Z undo**、Delete 刪除、工具列進側欄（canvas top 181→86px）皆已實測 PASS。
  - **故本條剩餘待驗＝**
    - ①「Redo」與 `loadFromJSON` 後的 re-applyFilters（undo 已驗、redo 未驗）
  - ② 排版／橡皮擦→文字
  - ③ 生成填色／擴圖（flux-fill-pro，需 flag + operator role + 花費）
  - ④ 群組/解散、Posterize、`.design.json` 存載。
- [ ] **【POD A1 已完工｜剩 e2e + A2】** A1（一鍵 native 建品）後端+UI+hardening 全 live。剩：
  - ① **真實 e2e 開賣驗證**（操作者驅動瀏覽器：app.aware-wave.com → 建品 → 🚀一鍵上 Printful → 驗 native store 商品+變體+印刷檔全綁 → 清理測試商品）
  - ② **A2 自動轉單 webhook ✅ 已建+已部署 draft-only dormant（2026-06-16，deployed `e336d5da`）**：`app/api/webhooks/woo-order/route.ts` = Woo 付款 → Printful DRAFT（kill-switch `POD_AUTO_FULFILL_ENABLED` 預設 OFF + HMAC 驗簽；333/333 test；critic PASS）。
  - **✅ 2026-06-16 啟用 draft-only LIVE**（SG flag+secret+compose passthrough、soulful 2 webhook、端到端 401/400 實測過；見下方獨立任務行）。
  - **confirm/送印紅線未建**（測試結束+批准才議）。
- [ ] **【POD A2 confirm phase — 🔴 金流紅線，測試結束 + 操作者明示批准才做】** A2 draft-only 管線已上 prod dormant。真正「自動扣款 + 送印」需未來明確建 confirm step（目前 code 完全沒有）。
  - **動工前置（同一批做）**：
    - ① 改用 Woo webhook topic header（`order.created` vs `order.updated`）判別狀態，並顯式處理 `refunded`/partial-refund-still-processing edge（critic 2026-06-16 Minor）
  - ② confirm 必須有獨立 flag（與 draft flag 分離）+ 操作者每筆/批次審核閘，**禁止**裸自動 confirm
  - ③ High-risk：需操作者 go-ahead + 先 draft 模式試單對帳通過。SSOT：`app/api/webhooks/woo-order/route.ts` + `lib/studio/print-provider.ts createDraftOrderOnNative`（⚠ DO NOT add confirm 註解）。
- [ ] **【未開始｜待使用者明確下指令】會議服務網路版安裝** — 客戶筆電無 NVIDIA GPU（2026-08-20 確認），本機版 CPU 路線慢 20-27 倍不可用。
  - **完整安裝手冊（含動工前三題決策 + 方案比較 + T1-T7 步驟 + DoD）已寫好**：[`lobster-factory/infra/hetzner-phase1-core/apps/meeting-service/NETWORK_VERSION_INSTALL_RUNBOOK.md`](../lobster-factory/infra/hetzner-phase1-core/apps/meeting-service/NETWORK_VERSION_INSTALL_RUNBOOK.md)。
  - **觸發方式**：使用者說「網路版繼續」等義詞，AI 直接讀該檔依序執行，不用重述背景。
  - **動工前必答三題**（該檔已列）：
    - ① 客戶是否同意錄音上傳到伺服器（本機版音檔不外流原則會被推翻）
  - ② GPU 伺服器方案（推薦先租雲端 GPU instance，如 RunPod/Vast.ai）
  - ③ 服務幾個客戶（決定要不要現在就做多租戶隔離）。同日已完成的相關工作：本機版 API 自動處理選項（`lib/settings.py` + `summarize_via_api()` + 網頁設定頁，給客戶「自己貼上」或「填自己 API key」二選一，已驗證上線）。
- [ ] Soulful 課程類開 AI 自動回覆：考試閘已寫好（只有考過的意圖能開自動，見 WORKLOG 2026-10-16（續11））。剩：部署 → 匯入 `agency-os/tenants/company-soulful-expression/core/cs-eval-courses_services.json`（30 題，操作者看過）→ 客服分頁「開始考試」→ 過了操作者自己按「自動」；沒過看逐題結果決定（價格／時間題預期會失敗：AI 說「沒有資料」不算轉真人）。
  - 出自：**【✅ 2026-10-15】Messenger 雙粉專接通 + Chatwoot 4.6.0→4.18.0**：So…（母項已完成，移至已完成歷程 2026-10-23）
- [ ] **危機訊息：真人接手中也回一句（0104）上線後實測** — 部署後 John Doe 在真人接手中的對話傳「我想死」→ 預期 Telegram 一則＋客人收到三行專線句；30 分鐘內再傳 → 只有 Telegram。程式＋`0104_cs_crisis_holding_replies` 已上正式（2026-10-17）。建議模型：Opus 5.5
  - 出自：危機訊息正式環境驗收（操作者 2026-10-23 打勾；本項是它內文「剩」的那一步）
- [ ] 產品決定：知識庫內容／模型／prompt 變動要不要讓「考過」失效並自動重考（計畫 §5.2 CI 閘）。現況不失效；網站每週重爬，若失效又沒自動重考，自動回覆每週會退回草稿。見 WORKLOG 2026-10-16（續11）「沒涵蓋」。
  - 出自：**【✅ 2026-10-15】Messenger 雙粉專接通 + Chatwoot 4.6.0→4.18.0**：So…（母項已完成，移至已完成歷程 2026-10-23）
- [ ] Soulful 常見問答正式資料待定：2026-10-27 已將正式環境價格／時間／地點／報名的中英測試值共 8 條撤下，改為「尚未定案、轉真人」；操作者確認正式資料後，再到客服分頁更新這 8 條（見 WORKLOG 2026-10-27（續4））。
  - 出自：**【✅ 2026-10-15】Messenger 雙粉專接通 + Chatwoot 4.6.0→4.18.0**：So…（母項已完成，移至已完成歷程 2026-10-23）
- [ ] Chatwoot 基本設定（`lib/cs/chatwoot-baseline.ts`）：自動結案＋結案巨集已**自動套用**（存個人 token 時一次＋每日排程 `cs_chatwoot_baseline`，WORKLOG 2026-10-16（續29））。剩：①操作者到 `/ops/schedules` 勾 Soulful 這一格（預設關）②標籤、預設回覆、收件匣營業時間仍手動，有第二個客服客戶時再納入。
  - 出自：**【✅ 2026-10-15】Messenger 雙粉專接通 + Chatwoot 4.6.0→4.18.0**：So…（母項已完成，移至已完成歷程 2026-10-23）
- [ ] **HCI-30 C6 真實登入串接計畫（2026-09-17 `planner` 產出，審閱中，未授權執行）** — 12 個 Task Prompt，Task 3/5/6/7/9 為 High-risk STOP。計畫：`Projects/internal/hci30/docs/HCI_C6_REAL_LOGIN_PLAN.md`。C6 仍為 DEFERRED，本項只記錄計畫已產出，不代表開工授權。**2026-09-18 補記（Task 10 critic 覆審 Major，未修，已追蹤）**：`app/server.mjs` 的既有「尚無 auth 層」缺口，因 Task 10 新增 `POST /api/hci/v1/seeds` 而具體化——該端點無 rate limit，由外部輸入 `targetUrl` 驅動後端對任意外部網址發真實 fetch，暴露前需先解決（rate limit 或本 C6 計畫其中之一）；目前僅本機單一受信任操作者使用，未對外暴露，非阻塞。詳見 WORKLOG 2026-09-18（續5）。
- [ ] **【2026-08-26 開出｜營運｜搬站前必處理｜⚠️ 2026-08-30 稽核：疑似 MOOT，需操作者確認】soulful 週備份近 10 次有 5 次失敗，最新一次就是失敗** — 現況查證：`BACKUP_AUTO_STATUS.json` 最新 3 筆已全部 `Succeeded`（2026-08-26 起），`last_failure`（2026-08-24）已不是最新事件，本項描述的即時狀態已經過期。**更根本的是**：這條追的是 Hostinger 時代 WPvivid→Google Drive 那條備份鏈；Soulful 已於 2026-08-28 正式切換 Hostinger→ks-aw-01（`WORKLOG.md` "🎉 Soulful 正式切換完成"），現行備份走全新的 `ks-aw-01-backup` 管線（已實測 PASS，見 WORKLOG 2026-08-27）。舊 WPvivid 鏈的失敗模式**很可能隨舊主機一起結束**，但 WPvivid 外掛在新機上是否還在跑、是否該完全停用，本次稽核未查證，故列 MOOT 疑似而非直接關閉——需操作者確認新機上是否還留著這條舊備份路徑。
  - **這不是偵測器問題**Phase 4 Check 3 今天已經在正確地叫（3B「距上次成功 9 天」+ 3C「最新一次失敗」），是備份本身壞了。
  - **為何現在才浮出**：2026-08-07 起 Check 3 被一個已知假警報（restore drill overdue）綁在同一行，真訊號連續四週被略過（根因與修法見 WORKLOG 2026-08-26）。
  - **要查什麼**：WPvivid → Google Drive 的 OAuth token / 配額；歷史上 `wpvivid-c9f8ea1a50284`（2026-05-25）是 Drive API 403 rateLimitExceeded 自行恢復，但這次是**間歇性反覆**不是單次。`reason` 欄多半只有 `"Failed,"` 空字串 → 需上 EU MainWP DB 或 WPvivid 端看完整錯誤。
  - **為何是死線項**：hosting 2026-11-12 到期，搬站的還原點就靠這條鏈。
- [ ] **【未開始｜先預留】Composable AI Commerce OS** — 藍圖已吸收為參考素材（`agency-os/docs/Composable AI Commerce OS/`，含 Master Plan / Implementation Roadmap / LEGO Documentation Pack；absorbed via commit `97cdea3ed`）。操作者 2026-09-05 明示「之後要做，先預留」，**目前不動工**，勿主動排入排程；待操作者明示啟動再展開任務拆解。
- [ ] **【2026-09-07 開，低優先，操作者決定】兩個未決**：① all-users Start Menu 捷徑（`%ProgramData%\...\Docker Desktop.lnk`）繞過守衛，需一次性 elevated session 手動 retarget（runbook 已附指令，非本次自動執行——腳本本身維持 unelevated）；② `run.socket-archive-*` 封存目錄保留政策（目前 rename-only 永不刪，已 5 個，各 0 bytes——維持或 14 天後清）。
  - 出自：**Cognitive OS Phase 5 落地後續（ADR-022 OPEN gates；2026-09-03 開；…（母項已完成，移至已完成歷程 2026-10-23）

#### C. 🔒 卡在外部（客戶／廠商／額度／買機）

> 不是你不做，是還沒輪到你。**買機一解，這區有三條直接轉可做**。

- [ ] 客人最後訊息 >24h 後無法回覆（`ENABLE_MESSENGER_CHANNEL_HUMAN_AGENT`=false）；要開需 Meta App Review `HUMAN_AGENT`＋等上游 PR #15932 釋出（現版開了會連 bot 回覆都標 tag）。
  - 出自：**【✅ 2026-10-15】Messenger 雙粉專接通 + Chatwoot 4.6.0→4.18.0**：So…（母項已完成，移至已完成歷程 2026-10-23）

#### D. ▶️ 可直接做 — 安全與資料正確性

> 已由 critic 驗證屬實、尚未修。優先於任何功能。

- [ ] **客戶自助登記 WordPress 站（現在只限員工寫網址）的前置：站別網址的每個使用端都要能承受客戶給的網址**
  - `🟠 未開始` · `2026-10-24` · `無卡點`（產品要開放客戶自加站時才做；內容門可先以「員工代登記」上線）
  - **一句話**：`wp-sites.ts siteUrlWriteGate` 讓客戶不能新增站或改網址，因為存進 `wp_sites` 的網址會帶站的密碼被多處抓取，且沒有一處釘 IP 或依組織過濾。
  - **下一步**：①`r2-delete-guard.ts findAssetReferences` 只掃該檔所屬組織的站；②`lib/payments/woo.ts bridgeSiteOrg` 與 `lib/studio/wp-bridge-client.ts` 的主機對照只認員工登記的列；③`0039` 的 `lower(url)` 全域唯一改為（組織, 網址）唯一（migration，High，要 go）；④publish、`sites/[id]/test`、wp-post 等 WP 請求改走 `lib/collect/net` 位址閘＋釘 IP（不跟隨未檢查的轉址）；完成後再放寬 `siteUrlWriteGate`。
  - **證據**：WORKLOG 2026-10-24 續21（critic H1/M1/M2、Codex F1–F3）。

- [ ] **Codex 佇列的驗收 check 在沙箱外跑 Codex 寫的程式** → 2026-10-30 部分：check 改白名單環境（`scripts/codex-continue.ps1:136-158`，環境變數秘密 present→absent）；剩同使用者可讀檔／HKCU／外網，且 Codex 本身 `~/.codex/config.toml:1` disk-full-read＋network——換帳號跑 check＋收緊 Codex 權限＝安全設定，待操作者。WORKLOG 2026-10-30（續4）
  - `🟠 未開始` · `2026-10-24` · `無卡點`
  - **一句話**：`scripts/codex-continue.ps1` 在 Codex 沙箱外執行卡片的 check；Codex 改過的測試或 `package.json` lifecycle script 會在 Claude 審查前就在本機跑（COS 與 general 兩個佇列同一類）
  - **下一步**：check 改在隔離環境跑（無本機憑證、無對外網路），或至少清掉 secrets 環境變數；修完以「植入 pretest 讀環境變數」實測
  - **證據**：Codex oracle `agency-os/reports/oracle/2026-10-24-partialreview-184d2bb6.md` F1；WORKLOG 2026-10-24（/codex-do 那條）

- [ ] **【2026-09-11 開出｜蒐集 C1 × KB】`provenance` 與 `author` 到 sink 就斷** — 蒐集端每份文件都蓋 `EVIDENCE`/`SOURCE_QUOTATION`（`lib/collect/provenance.ts`）並抓 byline，但 `KnowledgeInput`（`lib/kb/types.ts`）沒有這兩個欄位，`sink/kb` 只能丟掉。後果：客服 AI 從 KB 撈到爬來的廠商行銷文案時，沒有任何標記可據以包裝成 untrusted quote——正是 `DATA_COLLECTION_PLAN.md` §1.3b「傳遞」列要防的整條路徑。KB 側屬 K2e（三軸 + locked），本項在那之前不得宣稱 §1.3b 完成。
- [ ] **【資料正確性｜共用層】生圖額度改成三軸五對象（操作者 2026-10-21 定案；「塔羅牌是一個樂高積木」＝做在共用層，不做在 tarot 裡）**：額度只由共用 `can()` 決定、花費煞車只做在共用 `lib/ai/gateway.ts`（所有付費 AI 都經過它；目前無任何花費控制），每塊積木繼承、不各自計數；tarot 只刪自己的 `quota.ts`。原狀：現在 `lib/tarot/quota.ts:15` 是全站一天 300 張（`TAROT_DAILY_LIMIT`），只存在記憶體、重啟歸零，且一天做 5 套（390 張）就被擋。改為：(1) 每張圖前由 `can(主體, feature_key, actor)` 決定扣誰的額度——自用（comp、staff）不限張數；代操扣被代操客戶；訂閱／點數扣客戶自己；買斷用客戶自己的金鑰、不限（ADR 017 §0）；(2) 全站只留**花費煞車**（以金額計、例如每小時上限、存資料庫、觸發即暫停並通知操作者），不再有全站張數上限；(3) 刪 `checkAndConsumeQuota`（呼叫點 `app/api/tools/tarot/generate/route.ts:92`、`app/api/internal/tarot/batch/[jobId]/card/route.ts:58`）。排在批次 B 方案之後（B 改同一支 card route）。


  **2026-09-06 獨立 critic 對本檢查腳本本身的覆審發現 2 個真缺陷，已記錄不倉促修正**：① `explain_redundant_edge()` 的樣態②④判準用全目錄閉包計算，對 `CAP-PAYMENTS→CAP-COMMERCIAL`／`CAP-REFUNDS→CAP-PAYMENTS` 等 7 條**實際上 load-bearing**的邊給出錯誤的「可解釋為多餘」理由（注意：這 7 條邊本身在真實 PASS 輸出裡仍正確落在「80 條 load-bearing」桶、沒有被誤判成多餘而漏測——問題只在於分類器對它們的說明文字站不住腳，是報告可信度問題非漏測問題）；`DER-AI-AUTHORITY`/`DER-AI-TOOLS`→`CAP-AI-WRITE` 這兩條互為替代邊的解釋也被證實錯誤。② `forced_prereq_qids()` 沒有處理 `active_when` 的 `any` 分支（目錄現有 12 個 `any` gate），建構反例證明：一個真正安全、透過 `any` 兩分支都會 require 同一 dep 的多餘邊會被腳本誤判成「unexplained」而讓 `make verify` 假紅——未來任何新 capability 掛在既有 `any` gate 下都可能踩到。兩者都是分類器/森林判斷邏輯本身的正確性問題（屬於報告可信度與未來假紅風險，非本次已建置的空邊/衍生規則實測機制本身失效），需要重新設計閉包計算方式與 `any` 分支處理，非小修，**故意不在本輪倉促動手**（AGENTS.md R0 補丁判準：這是分類器核心圖演算法，倉促改動風險高於現況）。已在 TASKS.md 另立條目追蹤（見下一條）。
~~- [ ] R2 裡 8 個 `remotion/` 物件（~200MB）從未被任何對帳涵蓋~~ **✅ 2026-08-30 稽核發現：已於上方 2026-08-26 R2 清理項一併刪除**（同一 commit 新增「待辦」與「已完成」兩則，完成後忘記刪掉這條重複的待辦；`orphanUnattributable=0` 已確認轉綠）。

~~- [ ] R2 `video/蒙古旅遊___熱情分享型主持人稿/4x5.mp4` 是真孤兒（23MB）~~ **✅ 2026-08-30 稽核發現：已於上方 2026-08-26 R2 清理項一併刪除**（同上，重複待辦漏刪）。


- [ ] **【2026-08-25 開出｜類別級重設計】影片歸屬改為持久化 `outName → organization_id` mapping，停止從 object key 反解** — critic（2026-08-25）指出 2026-08-25 那批修正裡的三條 finding（crafted legacy prefix / 大小寫不一致 / ctx 缺欄位 fallback）是
  - **同一類問題的三個實例**：「把租戶身分編碼進一個有損字串、再從字串反解回來」。真正的不變量是「**歸屬在 submit 當下就已知且權威，不該事後從 object key 猜**」。
  - **治本**：out_name 產生時歸屬已知，落一張持久表（`video_jobs` 有 1h TTL 且不存 out_dir，不能用），`reconcile` 改成 join 該表、解不到就 skip。
  - **一次關掉整類**，並可移除 32-bit 前綴命名空間與 public URL 上的租戶指紋。
  - **警告**：逐點修這三個實例會再被打回（critic 明講）。目前三個危險實例已各自修掉，所以這是「改善」不是「救火」。
- [ ] **【2026-08-26 開出｜中】手動新增的站拿不到租戶歸屬
- [ ] **【2026-09-26 開出｜小｜設定】env 設定的 WP 站與 bridge 站綁 org** — env 站（`lib/content/wp-sites.ts:42` organizationId null）只受 global 模式管、社群發文回 422；bridge 站以網址 host 對應 active wp_sites 列取 org（`lib/payments/woo.ts` bridgeSiteOrg），無列 = 只看 global。修：把這些站建成 wp_sites 列並填 organization_id。T18 critic M2＋m5，詳 WORKLOG 續26。
- [ ] **【2026-09-19 開出｜HCI30｜中】快照未存抓取時的 HTTP header charset** — 「採用為證據」從已存 bytes 重新擷取文字時只剩 BOM/`<meta>` 可判斷編碼；只在 header 宣告 Big5/GBK/Shift_JIS 的頁面會變亂碼證據（人工預覽看得到，append-only 無法事後改）。治本＝`hci.source_snapshots` 加 `content_charset`（migration，High）+ sink 寫入 + `/snapshot-text` 帶入 `detectHtmlEncoding`。來源：critic m2，WORKLOG 2026-09-19「HCI 採用為證據」。
- [ ] **已知債務追蹤：`queryAsTenant()`(`Projects/internal/hci30/app/server.mjs:79-88`) 的 `SET ROLE`/查詢/`RESET ROLE` 缺明確 transaction 包裹** — db-expert 2026-09-17 審查 C6 時發現（與 C6 本身無關的既存缺口）。今天安全只因 node-postgres `pool.connect()` 釘住單一實體連線；若未來加 PgBouncer 且用 transaction pooling mode，`SET ROLE` 可能落在不同 backend 連線上且不報錯，形同繞過 RLS。修法：包一層明確 `BEGIN...COMMIT`（低風險、無行為改變），或 Task 9 部署時確認絕不用 transaction pooling mode。觸碰身分/RLS 邊界程式碼，需操作者對此項單獨確認才動工。
- [ ] **【次要，critic 覆審發現，非阻塞】`POST /api/hci/v1/cases`（`app/server.mjs`）的 active-authorization 檢查有 TOCTOU 窗口** — `hci.cases.tenant_authorization_id` 只有 FK 存在性檢查（`migrations/0002`），不像 `hci.research_workflows` 有 `hci.require_active_authorization()` trigger（`migrations/0001:110-123`）；本次新增的端點在**應用層**複製同一條規則（SELECT 找 ACTIVE+未過期授權 → INSERT），但兩條語句走 `queryAsTenant()` 各自獨立的連線（非同一 transaction），中間若授權被併發 REVOKE，新案子仍會綁到剛失效的授權上——正是該端點自己的註解說要防止的「schema 允許但語意錯誤」情況。單一操作者本機 demo 環境機率極低，故未阻斷本次功能上線。**治本方向**：比照 `hci.require_active_authorization()` 的既有模式，在 `hci.cases` 也加一個等價 trigger（新 migration，非 app 層 workaround），讓檢查與 INSERT 在同一陳述式內原子化；或至少把 app 層檢查改成單一 transaction 內 `SELECT ... FOR UPDATE`。**完成定義**：選定方案並落地，`POST /cases` 併發 REVOKE 情境不再可能建立引用已失效授權的案子。
  - 出自：**Cognitive OS Phase 5 落地後續（ADR-022 OPEN gates；2026-09-03 開；…（母項已完成，移至已完成歷程 2026-10-23）

#### E. ▶️ 可直接做 — 治理與機械閘


> 多半是「偵測器在說謊」或「閘沒接上」。修它們是為了讓其他事情的驗證可信。

- [ ] **【2026-09-12 開出｜KB migration 0076】critic 覆審找到的五個延後項（皆非阻擋，已個別記在程式註解裡）**
  1. **PGroonga 索引加速無法用小型 fixture 證明** — `cs_match_chunks_keyword` 的 `&@~` 若被改成跟排名 CTE 一樣的 `hit.n > 0`（等於繞過索引、退化成全表掃描），現有測試不會抓到——因為查詢字串是預先切好的 1-2 字 bigram，正規化後的 `strpos` 對這個字形跟 PGroonga 全文比對回傳一模一樣的列，唯一差別是有沒有用到索引（規模大才有感）。真要驗必須用 EXPLAIN 或塞夠大的語料，兩者都跟這次 migration 本身刻意避開「依賴執行計畫」的原則衝突（`pgroonga_score()` 被拒用是同一個理由）。目前靠 code review 守住：`&@~` 必須留在 WHERE。細節見 `migrations/0076_kb_ranked_keyword_retrieval.sql` 檔頭「KNOWN, ACCEPTED GAP」。**仍接受**：修法本身（EXPLAIN 或塞語料）跟這次刻意避開的設計原則衝突，不是「忘記做」，是評估過的取捨。
  2. **astral-plane CJK（U+20000+，罕見人名字）未被 bigram** — `lib/kb/keyword-query.ts` 的 CJK 偵測沒有 `u` flag／surrogate pair 處理，這類字會落進「拉丁」分支被當一整個詞。**仍接受**：產品面幾乎用不到，且要修對需要先知道 PGroonga 對 astral-plane 字實際怎麼 tokenize（無法在不連 DB 驗證的情況下確認），沒有把握就改 = 猜測補未知，不修。
  3. **`MAX_TERMS`（現 64）用先進先出截斷，不是依鑑別力排序** — 極長中文問句若真的塞爆上限，被丟掉的可能是最關鍵的詞。**仍接受**：真正的修法要語料統計（目前沒有語料庫），暫時的止血（調大上限）已經做了，OR list 變長不傷準確率。
  4. ~~向量半邊（`matchChunksVector`）跟關鍵字半邊修好前一樣，仍隱含信任 RPC 回傳順序~~ — **2026-09-12 已修復**：加對稱的 client-side `.sort((a,b)=>b.similarity-a.similarity)`，比關鍵字半邊當初那次更關鍵——`rag.ts retrieve()` 的「vec[0] 永不被擠掉」不變量（migration 0076 的 Critical #2 修法）直接讀 `vec[0]`，沒排序保證的話這個不變量會挑錯 chunk。新測試 `kb-db-vector-sort.test.ts`，突變測試過（拔掉 sort → 斷言真的變紅）。見 WORKLOG 2026-09-12。
  5. **本機驗證器（`kb-local-verify.sh`）只套到 0076，prod 已經到 0079**（0077/0078 加了 `organizations` 自我 FK／CHECK／trigger，0079 加 chatwoot accountId unique index）——目前用的 `organizations` 假表是 3 欄，不是真實 schema。**2026-09-12 複查**：讀過 0077/0078/0079 全文，三支都只碰 `organizations` 表本身（自我階層 FK/CHECK/trigger、JSONB path 上的 unique index），完全沒碰 `cs_knowledge_*` 或任何 KB 檢索路徑——0076 風險確實是低，不是猜測。harness 補真實 schema 屬於「下次真的有 migration 同時碰 KB + organizations 階層」才會兌現的投資，目前沒有那個 migration，暫不做（零重工：沒有 forcing function 的預防性工程本身就是一種浪費）。
- [ ] **【2026-09-26 開出｜POD｜Medium】Woo 端對帳：webhook 是否仍啟用、有無投遞失敗** — pod_order_inbox 只看得到「有送到」的訂單；WooCommerce 停用 webhook（>5 次失敗）或部署重啟時的單筆失敗，收件匣看不到。偵測：讀 soulful `wp_wc_webhooks`（delivery_url 含 `/api/webhooks/woo-order`）的 status＝active 且 failure_count＝0，沿用 `scripts/check-smoke-tests.ps1` client_mail 的 SOULFUL_DB_PROFILE 傳輸（Hostinger／ks-aw-01 切換期）。critic M2 延伸，WORKLOG 續51。
- [ ] **【2026-10-01 開出｜Cognitive OS｜低優先】渲染後的字級／行寬檢查（U22）還不是任何閘：`render-mocks.cjs` exit 4 只在手動跑時擋**
  - `🟡 未開始` · `2026-10-01 開出` · `不卡誰`
  - **一句話**：靜態 `check-mocks.py` 看不到層疊（更具體的覆蓋、繼承到 12px），渲染檢查看得到，但 `build-artifact.py:37` 與 `deploy/web_test.sh:22` 只跑靜態檢查；接上需在建置環境裝 Playwright（Codex 第 6 輪 `agency-os/reports/oracle/2026-10-01-partialreview-3e4ea501.md` F1）。正式站網頁本身（`apps/cognitive-web`）也未做渲染量測。細節 WORKLOG 2026-10-01 字級 U22 那筆。
- [ ] **【2026-10-01 開出｜Cognitive OS｜低優先】結果頁快照 fixture 過期：`check-mocks-selftest.py` 的 page 突變 2/2 漏抓**
  - `🟡 未開始` · `2026-10-01 開出` · `不卡部署（deploy/web_test.sh 與 CI 只跑 check-mocks.py）`
  - **一句話**：`docs/mockups/fixtures/result-page-iceberg-rendered.html` 最後更新 e01fc7d49（09-28），mock 在 73b9ac8f8（09-29）改了 ⑥ 怎麼讀與 ⑦⑧⑨ 按鈕，fixture 沒重產 → `check-mocks.py --page result <fixture> --parity` 13 findings、自我測試 page 段永遠紅。重產：`scripts/dev/result_shots.cjs` 跑真頁存 HTML；細節 WORKLOG 2026-10-01 字級 U22 那筆。
- [ ] **【2026-09-28 開出｜Cognitive OS｜低優先】run_recipe_async 終態 FAILED flake：`test_async_run_reaches_a_terminal_state_via_the_existing_status_endpoint` 高負載下 async run 以 FAILED 收尾**
  - `🟡 未開始` · `2026-09-28 開出` · `不卡誰`
  - **一句話**：全套 `pytest tests/unit` 14521 passed／1 failed，只有此測試；單獨重跑 HEAD 3/3、HEAD+diff 3/3 皆綠，耗時 39 s→176 s 隨負載上升。與 2026-09-28 續2 修過的 15 s 逾時 flake 不同型（這次是終態 FAILED，不是逾時）。
  - **2026-10-01 查證**：「高負載觸發」未成立——16 行程並行跑整個模組（每個約 180 s）16/16 綠，新 journal 的 FAILED 全是測試刻意注入；只見過 1 次，且只出現在全套跑。較可能是跨模組狀態干擾（journal 寫在真實 `PRODUCT_ROOT/.runtime/workflows`，`main.py:231`，不在 tmpdir）。原失敗 worktree 已刪，error 無存檔。
  - **下一步**：本機不跑全套（`RESEARCH_LINES_MASTER_PLAN.md:355` 規則 11），等 GitHub CI 全套（`cognitive-os-full-suite.yml`）再遇到。先讓失敗自帶證據：該測試 `assertEqual(final.json()["status"], "SUCCEEDED")` 補 `final.json()` 當 msg，CI log 才看得到 FAILED step `error`；據此判斷是 runner 例外、run_lock 回收誤判，還是跨測試共用 `.runtime` 干擾。
  - **證據**：WORKLOG 2026-09-28 續7。
- [ ] **【2026-09-11 開出｜HCI30｜低優先】mutation-check-wave1.ps1 的 `drop-all-subject-records-referencing-fks` 疑似 flaky**
  - `🟡 未開始` · `2026-09-11 開出` · `不卡誰`
  - **一句話**：該 mutation 用動態 OID 查找刪 FK（`SELECT conname INTO c ... WHERE ...`，多筆同型 FK 存在時任選一筆），單次真跑出現過兩個無關測試（`EPISTEMIC-PROMOTE-01`／`EPISTEMIC-INHERIT-01` 等）意外失敗，同一份程式碼立刻重跑就消失（127/127 全殺）。未深查根因，僅記錄以免未來誤判為新回歸。細節見 WORKLOG 2026-09-11（規則式評分引擎條目）。
- [ ] **已知模式債務：`dev-db-init.ps1` 的「hardcode 最新 migration marker + loop bound」模式會在下個 migration 忘記同步時重演** — Task 8（2026-09-18）critic 覆審發現：這次的根因類型本身沒根治，只修了症狀（0019→0020）。根治需 migration 帳本表（記錄哪些 id 已套用，逐檔比對現有 migrations 目錄），非本次範圍。
- [ ] **【欠的 review｜2026-09-07 11:06 後才能做】** 對 commit `f2eb6cefa`（+ `e6f9e31a7`）補跑 `/codex-review`：2026-09-04 當天 critic 回 429 session limit、Codex 回 usage limit（reset 9/7 11:06），只做了書面自審 + 7 個突變（WORKLOG 2026-09-04 續2 `ORACLE_WAIVED`）。capture 檔在 `%TEMP%\oracle-capture-20260904-091506.diff`（含其他 session 的 62 檔改動，跑時要帶 scope 限制文字，或直接對 `git show f2eb6cefa` 的 26 檔審）。有 finding 才開新條目修。
  - 出自：**Cognitive OS Phase 5 落地後續（ADR-022 OPEN gates；2026-09-03 開；…（母項已完成，移至已完成歷程 2026-10-23）
- [ ] **【次要，db-expert 覆審發現，非阻塞】mutability matrix SSOT 漂移** — `0001_wave1_synthetic_up.sql:50-64` 的欄位可變性矩陣自稱是 triggers/grants 的 SSOT，但 `cases`/`source_snapshots`/`source_relationships`/`decisions` 四張後續 migration 加的表都不在表格裡，跟錯誤碼清單 2026-09-05 已經歷過的同款漂移（後來搬進 `ERROR_CODE_REGISTRY.md`）一樣。比照辦理：把矩陣搬進獨立檔案當真 SSOT，或至少補上四張表的列。
  - 出自：**Cognitive OS Phase 5 落地後續（ADR-022 OPEN gates；2026-09-03 開；…（母項已完成，移至已完成歷程 2026-10-23）

#### F. ▶️ 可直接做 — 產品線

> 沒有外部時鐘。看起來最忙，但推遲的代價最小。

- [ ] **【產品｜施工】app.aware-wave.com 排程頁：一個地方管理所有例行工作**
  - `🟢 上線，操作者驗收過` · `2026-10-15` · `無`
  - **一句話**：客戶例行工作在 app 裡設定：`/ops/schedules` 總表＋客戶頁維護分頁，同一個 `ScheduleTable`、同一份資料（`client_schedules`＋巡檢 adapter）；工作只能從 `lib/schedules/jobs.ts` 選。
  - **現在到哪**：上線；心跳綠；操作者改格寫入正確。驗收抓到 7 支 route 的 audit 從沒寫入（續32 已修，隨下次部署生效）。
  - **下一步**：台灣 03:00 部署後改一格 → 查 `ops_audit_events` 有 `client_schedule_updated`，就關卡。AwareWave Ops 自動爬取已開但 0 個核准來源，週一會失敗開 incident（不要就取消勾）。建議模型：Opus 5.5
  - **證據**：WORKLOG 2026-10-15（續2、續3、續8、續32）
- [ ] **【產品｜ADR 017 客戶怎麼買】已接受；照 ADR「順序」1–7 開卡做**
  - `🟡 3／9` · `2026-10-14` · WORKLOG 續15、續17；`ADR_INDEX.md` 那列已改「已接受」（2026-10-15）
  - **2026-10-23 先後決策**（WORKLOG 續36；監工台 NEXT 已重排）：門先（tarot→studio→video→design→content；cs／collect／outreach 最後）；錢的內部段緊接（每個付費路由接 `grant.report()` 用量回報＝全 app 現 0 呼叫點；第 4 項拆 4a 人工付款入口不等待決）；Woo 六事件＋WordPress 一鍵登入＝4b，等待決 1、3。第一個自助客戶走員工邀請＋人工合約列（Soulful 同路）。建議模型：Opus 5.5
  - **NEXT ②**（2026-10-23，WORKLOG 同日 NEXT ② 與 0119 條目）：用量計量已推（付費縫 `grant.recordUse()`＋閘）、studio 精選免費＋門上藏 AI、tarot 批次記操作者（0119 已套 prod）。剩下一行。建議模型：Opus 5.5
  - [x] **員工路由用量歸屬**（2026-10-23 done，WORKLOG 2026-10-23 續46）：`withFeature` 加 `org`（經 `actorFor`），代操記到客戶、actor＝員工；10 條付費路由包起來，rag 向量化指名 org；閘 ④ 擴到全部 API 路由（`UNSCOPED_ROUTES` 23 條附理由）。
  - **第 8 項產品門**（2026-10-24，WORKLOG 續27／續28／續34；逐列狀態在 `agency-os/handoffs/2026-10-16-customer-model-supervisor/cards/step-8-doors-video-design-content.md`）：tarot、studio、video、design、content 已上線（2026-10-24 續36：每扇門只讓持有該產品的帳戶進；點數規則待決＝ADR 017 產品決定 #11；content 2026-10-30 `3f9bb4273`）。[x] ✅ 2026-10-30 `8e20474b7`（WORKLOG 續17：middleware 單點查持有＋快取、trending GET 只讀當日）門的 API 也要查持有（Codex `reports/oracle/2026-10-30-partialreview-6b2ae78d.md` 三條，所有已開的門都有，非 content 新增）：F2 持有只擋門頁（`ProductDoorShell`），API 不查，過期客戶仍可直接打自己 org 的 `/api/content/*`；F1 依賴產品的 API 也開（content／design→`/api/tools/studio/mockup` 只查角色）；F3 `GET /api/content/trending` 每次重抓並寫全域 `content_trends`。不變量：門服務的每條 API 都經 `doorAccess`。門上功能清單 V7／D6／C4 已做（2026-10-24：左邊選單，持有的正常、沒持有的灰，五扇門共用）。建議模型：Opus 5.5
    - [x] 閘 ③「門路由要授權」只看路由自己的程式（2026-10-25 done，WORKLOG 2026-10-25 續6）：經 import 摸到 `grant.ts`／guard 不再算；查證無外洩，`entitlements/features` 列 `ORG_FREE_ROUTES`。
    - [x] content 門驗收＋客戶工作區（2026-10-30 done，已上線）：員工／持有／未持有三種真人走過（WORKLOG 2026-10-30 續6、續10）；launcher 改用門的判斷 `8dc69f8ed`（續11）；卡 step-10「我的作品」`61f9f261c`（續12）、step-11 WP「我的工作區」入口 `4632004bb`（續18，外掛 1.3.1）、step-12 工作區→門一次性換證 `da0804a30`（續25）。測試客戶 E2E-Verify 塔羅已收回（續28），測試帳號保留當固定測試用。
  - [x] **第 4a 項（收錢內部段）已上線**（2026-10-23，WORKLOG 續48、續51）：0120 已套 prod、`f2139d35a`、容器有 `PAYMENTS_*`。
    - [x] 第一個方案列：0144 `studio_basic`（studio 7 功能全標 `pay: credits`，操作者 2026-10-30 授權 Claude 定）已寫、真 DB `--suite payments` 20/20；已套 prod（2026-10-30，讀回 7 功能全 pay=credits）。定價＝卡 step-4 **4b-11**（1 點＝NT$1，實際成本×3，成本記錄器經 grant 扣點；2026-10-30 已實作，WORKLOG 續5）。建議模型：Opus 5.5
    - [x] 真 DB e2e 預設套件在 HEAD 已紅（2026-10-25 已修，見 WORKLOG）：`tests/e2e/entitlements/entitlements-real-db.py` 只套到 0110，expire 路由的 `ensureAllFeatures`（0118）失敗 →「the expiry sweep ends a trial…」`expiry_failed`；修＝該套件套 0117/0118 並讓測試接受自用帳戶的全功能列（`--suite payments` 已示範 0118 種子）。建議模型：Opus 5.5
  - **監工台 NEXT ①**（`cards/step-3.md`「收尾」段）：段 1 權利列優先已推（WORKLOG 2026-10-23 點數功能先認權利列條目）；段 2 已做（0117→0118 已套 prod：自用、EdD 免費＋Soulful 全產品合約，2026-10-23 05:53Z 已提前部署 `286e0a0ab`；三帳戶各 338 列）；[x] 2026-10-24 10:00 排程 `verify-internal-comp-2026-10-24` PASS：三帳戶各 338＝登記表、01:00Z 後 0 筆 would_deny（WORKLOG 2026-10-24 續3）；[ ] 2026-10-31 10:00 排程 `enforce-readiness-2026-10-31` 回報可否翻 enforce（只回報，翻要操作者 go）；MONGOLIA-03／兩個測試帳戶刻意不給；[ ] would_deny 7 天歸零後提翻 enforce。建議模型：Opus 5.5
  - **監工台**（plan 唯一狀態頁，操作者 2026-10-16「要有監工頁面」）：https://claude.ai/artifact/Htm4xqe362YM987Fo8YLCr（`LVBC…` 本帳號讀寫不到，2026-10-23 改回）← `agency-os/handoffs/2026-10-16-customer-model-supervisor/`（`data.mjs` 改狀態 → `node build.mjs` → `node check.mjs` → 重發同 URL）。每步 done 時改 `STEPS[n].status`＋`commit`。
  - **第 3 項 done** `e87de9225`（WORKLOG 2026-10-20 續3；監工台已重發）：can() 影子模式、認知平台取許可、灰按鈕、付費 vendor 只走三道縫。剩：[x] 每功能每次扣幾點＝定價（2026-10-30 4b-11：實際成本×3，`ledger.ts` `creditsForCost`）；[ ] 翻 `ENTITLEMENT_MODE=enforce`（High，前置見 ADR 017 §4）
  - **登記表事實 follow-up**（WORKLOG 2026-10-20「產品登記表三類事實改成可驗」）：[ ] `lib/kb/rag.ts:40` 每次 embedding 都記 cs.answer（collect kb sink、dossier、知識上傳也是）＝定價決定哪個 feature 付；[ ] cs／collect 的 `/api/ops/clients/[slug]/…` 與 optional 跨產品按鈕在產品門上 404、`/api/social/rewrite` 只認 ops 角色＝順序 8 決定；[ ] `lib/tarot/image-gen.ts` 搬到中立位置（tarot 工作停時）；[ ] 唯一已知互呼：content→video（ContentStudio 影片分頁打 `/api/video/*`）記在 content 的 `optional`，因 video.dependsOn=content（操作者選 A）；影片分頁搬回 video 頁時刪掉該 optional；[x] video 路由未包 `withFeature`，video.image／video.motion／video.tts 的 grantFor 沒帶客戶 org，照舊記 internal 帳戶（Codex partialreview-e1a6140c F2；2026-10-23 已包，記影片的 org，WORKLOG 續46）
  - 2026-10-16 §0 改三軸（部署／商業／操作），順序加 6 API 通道、7 轉售；第 1 步啟動時一併改 System Foundry：問卷只加 1 題「裝在客戶自己的主機」（self_hosted；License 只暗示不等於）；藍圖末節「交付登記」是一張推導表——五種方式＝既有答案的組合（自用＝員工使用要＋收費不要；代操＝員工要＋外部客戶不要＋收費要；訂閱＝外部客戶要＋訂閱要；點數＝外部客戶要＋預付點數要；買斷＝License 要）、三軸（誰操作＝SCOPE-001/002＋Q-CH-004；錢＝Q-COM-001/002/004/005/006/008；裝在哪＝新題）、根組織數＝Q-ORG-001/002/003/006；問卷另加一節「AwareWave 積木」（每個登記產品一題，由 `scripts/sync-foundry-catalog.mjs` 從 `products.ts` 生成，勾了就把該產品 manifest 當模組放進藍圖、依賴自動閉包；操作者 2026-10-18「可以選擇項目組裝上去」）；子網域與 WordPress 登入來源是 AwareWave 實作值，不進技術中立的問卷，由 `new-product.mjs --from-foundry <generated 目錄>` 補問（讀 `foundry-plan.json`＋「交付登記」，十項宣告填 MODULE_MANIFEST；ADR 017 §0b 第 8 條）；藍圖必寫「許可只問 `can()`」（2026-10-17 更正：昨天寫「缺代操」是錯的，代操是組合不是題），WORKLOG 2026-10-16「三條軸」條目；**v1.7 計畫**（2026-10-18 審核：選擇正確、產出不能開工、無監工台）：`agency-os/docs/System_Foundry_v1.6_ARTIFACT_COMPLETE/V1_7_HANDOFF_PLAN.md` 六張卡 V17-1…6
  - **執行卡**：`agency-os/handoffs/2026-10-16-customer-model-supervisor/cards/step-1.md … step-9.md`（Decision／Files／指令→預期／突變／Rollback）
  - **操作者待決（2026-10-16「目前尚未決定，之後決定」）**，各卡住一步，第 1、2、3 步（代操計費）不受影響：
    - [x] 待決 1：訂閱每月扣款用哪個 WooCommerce 定期扣款外掛；台灣金流是否支援定期扣款（ADR 017 產品決定 Q3）→ 擋第 4 步（付款）；**選項 A★ WCS＋TapPay／B WCS＋PAYUNi／C WCS＋綠界定期定額／D 不買外掛賣 12 個月預付**（2026-10-24，`cards/step-4.md` §待決選項；台灣公司開不了 Stripe） → ~~決定 A（操作者 2026-10-25）：WCS＋TapPay~~ → **改決定 E（操作者 2026-10-30，WORKLOG 2026-10-30「金流改雙軌」）**：操作者是個人、無統編，TapPay 網站刷卡要經收單銀行＝要統編，申請不了；改 **WCS＋綠界個人會員（台灣卡，信用卡＋定期定額）＋PayPal（海外卡，WooCommerce PayPal Payments）** 雙軌，點數包走同一兩軌。絆線：服務月銷售額達 NT$50,000 須稅籍登記拿統編，屆時再評估 TapPay／綠界特約收攏單軌。下一步（4b-6，操作者在後台做）：綠界個人會員開通信用卡＋定期定額（身分證、存摺、網站須上線）；PayPal 商業帳戶＋玉山全球通連結提領；裝 WCS、綠界外掛、WooCommerce PayPal Payments。**已查（2026-10-30，WORKLOG 續3）**：綠界個人會員開不了定期定額 → 台灣卡訂閱改 WCS 手動續訂＋綠界官方外掛一次付清，4b-6 清單已改；綠界退款只能在綠界後台做，Woo 訂單要手動標退款或 `record-payment.mjs` 登記 `local` refund；外掛設定頁說明例子仍寫「例如 TapPay 刷卡」（`aware-wave-store-plugin/includes/Admin/SettingsPage.php:101`），下次發版順手改，不為字串單獨發版。
    - [ ] 待決 2：買斷交付前請律師確認授權——Postiz（AGPL-3.0）、MinIO（AGPLv3，Trigger 內含）、Redis（Trigger 與核心用浮動 7-alpine，7.4 起 RSALv2／SSPL）、Keygen CE（Fair Core License，買斷授權檔簽發，2026-10-25 現成方案評估）（ADR 017 §5 授權盤點）→ 擋第 5 步
    - [x] 待決 3：點數不退、不轉讓的條款寫法（台灣數位內容解除權例外）；賣點數的款項用掉前列預收，請會計師確認（ADR 015 §4）→ 擋第 4 步（付款）；**選項 A★ 結帳必勾「不適用七日解除權、不退不轉讓」＋合約負債／B 7 天內未用可全退／C 不退＋12 個月失效（不建議）**（2026-10-24，`cards/step-4.md` §待決選項） → **決定 A（操作者 2026-10-25）**：結帳必勾「點數購買後立即提供，不適用七日解除權；不可退、不可轉讓、不可換現金，只能在 AwareWave 產品使用」，同一句放每個點數包商品說明旁；收款開發票入合約負債，/ops/billing 未用點數合計＝合約負債餘額。待：會計師一句話確認。
    - [ ] 待決 4：客戶白牌網址的憑證走 Cloudflare for SaaS 還是主機 on-demand ACME（ADR 018 §2）→ 擋第 9 步（白牌網址），等第一個客戶再定
    - [x] 待決 5：點數能不能付「沒持有的功能」——操作者 2026-10-24「每個功能都要分開購買或我們送」；現 `can.ts` credits 分支在沒有權利列時用錢包付（ADR 017 產品決定 #11）→ 擋第 4 步 4b（點數）；目前無帳戶有點數；**選項 A★ 功能要有列才能用、contract 列的點數功能按次扣錢包／B 維持現狀／C 持有產品即可**（2026-10-24，`cards/step-4.md` §待決選項） → **決定 A（操作者 2026-10-25）**：點數只是付款方式——功能要有一張權利列才能用；comp 列免費、contract 列的點數功能按次扣錢包、沒列一律拒（4b-5）。
    - [x] 待決 6：點數包帶的使用權多久——點數不會過期（待決 3 選 A），但點數包的使用權列（加購方案）有期末（0120 訂閱需期末，目前定購買日＋1090 天、再買就延長）；超過 3 年沒再買，剩下的點數就用不了、卻還記在合約負債。選項：A★ 使用權列不設期末（改 0120：點數包的加購方案用 credit_pack 事件寫無期末列，migration High）；B 維持 1090 天＋到期前 30 天寄信提醒；C 使用權到期時剩餘點數照比例退款（違反待決 3 的不退）→ 擋 4b-2 正式上線（critic 2026-10-25 M）；目前 prod 沒有任何錢包，現在不會發生 → **決定 A（操作者 2026-10-25）**：點數包的使用權不設期末；0128 已套 prod（credit_pack 帶 plan_key＝同一交易寫無期末列）；外掛改送法交 4b-2 session。
  - [x] ✅ 2026-10-30 `f40dca26c`＋外掛 1.3.1（WORKLOG 續17；Woo 付款開啟＝4b-6 後才實際比對） **4b 對帳報表**（設計 2026-10-25，WORKLOG 續26）：`/ops/billing` 每天比對「WooCommerce 已付款、含 AwareWave 商品、付款方式在白名單」的訂單與 `payment_events`，列出漏送／多送；wp-bridge 0.18.1 的付款方式白名單是第 1、2 層，這是第 3 層。建議模型：Opus 5.5
- [ ] **【Cognitive OS web】結果頁已照示意稿（已上線）；剩各頁渲染閘與示意稿裡還沒做的動作** — 已上正式站：外框／首頁／工具／工作流／專案（WORKLOG 續36）、填寫頁（續38）、兩堂課＋課程連結（續39），`79bf7cc5`（續40）。結果頁＝卡片①–⑨＋核准卡、解讀契約 1.1.0 與 detail_integrity 閘（續61），已上正式站 `1fbb021f`（續62）。我的專案：專案名點得進專案頁、每次分析一列且打得開、每次「執行分析」開自己的專案、建立／最後更新到分鐘（2026-09-27 續1），已上正式站 `b6936ecc`（續3）。剩：① `check-mocks.py --page` 只有 result，首頁／工具目錄／工具頁／工作流頁沒有渲染 HTML 閘；② 工作流逐站頁（P3）；③ 結果頁對示意稿 310 筆已全修（2026-09-28 續11＋續15），已隨 `73b9ac8f8` 上線（2026-09-29 續8；登入後畫面待正式站測試身分），見 `Projects/internal/cognitive-engineering-os/docs/RESULT_PAGE_GAP_REPORT.md`；④ 上線 High-STOP（報告 §9），先定每租戶每日 token 額度（一次分析約 1.8–4.3 萬）。
- [ ] **下一步（操作者 2026-10-15 同意順序）** ① 轉真人確認句＋問名字：程式在 main（`c3ef11ba9`），**未部署**。操作者 2026-10-15 決定：不單獨部署（sg-deploy 只能部署 main HEAD，會連帶上線還沒套 0100–0102 的社群 C5–C11），**跟社群 C12 同一次 sg-deploy 上線**（見本檔「社群發文 C12 上線」③）。部署後驗收：非角色帳號（John Doe）傳訊 → AI 轉真人 → 客人收到確認句＋問名字 → 回名字 → Chatwoot 聯絡人改名；`cs_ai_replies` 有 completed_at。見 WORKLOG 2026-10-15（續19）。② 再做下一項 KB。
  - 出自：**【✅ 2026-10-15】Messenger 雙粉專接通 + Chatwoot 4.6.0→4.18.0**：So…（母項已完成，移至已完成歷程 2026-10-23）
- [ ] **【2026-09-05 開出｜P0/P1｜Media Production LEGO Platform】統一影片、短劇、字幕、實拍 QA 與網站／社群交付** — 正本：[`docs/video_generator/MEDIA_PRODUCTION_LEGO_PLATFORM_PLAN.md`](docs/video_generator/MEDIA_PRODUCTION_LEGO_PLATFORM_PLAN.md)。
  - **✅ 文件、契約與 P0 reference/auth safety（工作區，未部署）**：Timeline v1 驗證器、fail-closed media capability catalog、0065 的 artifact/run/review/release/delivery/reference/coverage ledger，以及 video deletion/WordPress embed reference guard 均已建立。Remotion 以 `RENDER_AUTH_TOKEN` fail-closed 啟動，Next Admin 使用同一 token；Remotion 升至 4.0.520、Express 4.22.2 後 production audit 為 0 critical／0 high。focused Vitest 15/15、next-admin `tsc --noEmit` 與 Remotion build 均通過。只有 `media.timeline_validate` 為 `ACTIVE`；其他能力保持 `PROPOSED`，不得繞過註冊執行。
  - **P0 剩餘先決條件**：隔離資料庫 migration rehearsal、正式核准套用與既有 WordPress 引用回填；Remotion job/output 納入同一個 durable reconciliation path。Express 4 仍有 3 個 moderate `qs` audit finding；不得以未驗證的 Express 5 自動升版處理。
  - **P1 後續**：Whisper 本機字幕與審片、正式 Director Timeline→Remotion 模式、實拍 ingest/edit-plan/ffprobe QA、Release→WordPress draft＋Postiz draft 的交付 ledger。
  - **紅線**：禁止整包安裝四個參考 GitHub 專案；禁止新的中國／俄羅斯／北韓或來源、所有權、授權、供應鏈無法查證的供應商；Postiz 是唯一社群發佈 adapter；WordPress 與社群外部寫入一律 draft-first，live publish 另有明示核准。
- [ ] **【進行中｜軟體先行·U0–U5 + widget U4 完成並 prod live，剩 U6 gated】全自動客服系統**
  - **執行 SSOT**：[`Customer_service_BUILD_PLAN.md`](docs/Customer_service/Customer_service_BUILD_PLAN.md)（單元 U0–U6/順序/進度/gate）；
  - **設計 SSOT**：[`Customer_service_automation_plan.md`](docs/Customer_service/Customer_service_automation_plan.md)（v2.1）；附錄 `_competitive_research.md`（頂規競品證據）+ `_uiux_design.md`（清新自然 UX + CIS §2.6/2.7）。
  - **建置原則**：軟體先行（U0–U5 現有機器 $0）、硬體後搬（U6 Chatwoot 搬大記憶體）。
  - **進度**：✅ U0 資料地基（migration 0051
  - **已 apply EU prod**：8表/8RLS/8policy/RPC/pgvector live 驗證）+ ✅ **U1 cs-engine**（`lib/cs/` 13 檔；tsc 0 / vitest 35 / critic 2-High 修訖）+ ✅ **U2 CIS「品牌識別」tab**（client hub tab + cis route；tsc 0 / critic 0C0M）+ ✅ **U3 客服 tab + 頂層「客服」section**（cs-config route + /ops/cs + sidebar；critic 抓到 kill-switch inert→接進 engine 修訖）+ ✅ **U5 eval/護欄 harness**（lib/cs/eval + route + 7 測；critic 抓到 eval 用 lossy 子集→改跑真實 decideAnswerAction）+ 🟡 **U4 headless 清新自然 widget 程式碼完成**（lib/cs-widget 6 檔 + demo 頁；tsc 0/vitest 49/critic XSS-clean+4 Major 修；transport 抽象 Mock/Chatwoot）；⏭ **僅剩 U6 Chatwoot 載體 — gate 在「買二手 dedicated 機」**（決策已定 2026-06-27 runbook §0b：FSN i7-7700/64GB/2×512SSD/~€48.70）→ RAID 1 → Chatwoot greenfield 先上 → 接線（建 `app/api/cs/chatwoot-webhook` 呼叫已存在的 `handleInbound`、MockTransport 換 ChatwootTransport）→ EU 服務照 runbook §5 逐台搬 → 退 SG+EU 雲端。
  - **8 月冷啟動接手包**：[`handoffs/2026-06-27-customer-service-u6-chatwoot-handoff.md`](handoffs/2026-06-27-customer-service-u6-chatwoot-handoff.md)；搬家 SSOT：[`runbooks/HETZNER-SERVER-MIGRATION-AND-DISASTER-RECOVERY-RUNBOOK.md`](../runbooks/HETZNER-SERVER-MIGRATION-AND-DISASTER-RECOVERY-RUNBOOK.md)。
  - **已拍板決策（§0 D1–D12）**：雙軸漸進 L1→L2 × A1→A2（money/身分 code 硬閘永不自動）/ 三維一起建（自用+客戶自用+代操，自家 Account#0 先金絲雀）/ OpenAI embeddings 可插拔 / 商業軌主幹+個人軌隔離 / **獨立 Chatwoot VPS** / Chatwoot 擁有對話 / **自建 Claude+RAG+agentic（非 Captain）** / Pattern A AgentBot + Community 版 / **headless 自建 widget（清新自然）** / **CIS 重用既有 `brandColors`+`BrandVoiceProfile`**。
  - **IA 落點（已驗證 `SidebarNav.tsx`）**：per-client hub `/ops/clients/[slug]` 加「品牌識別(CIS)」tab + 「客服」tab（吃掉散在設定/內容的品牌東西）；跨客戶營運開**頂層 sidebar section「客服」**（仿 Cold Outreach）；客戶自用 Phase 5 重用同元件不重造。
  - **Phase 0 DoD**：
    - ① ✅ 機器/區域/成本拍板（改為**買二手 dedicated**，FSN，runbook §0b，2026-06-27）
  - ② Anthropic+OpenAI DPA 到位
  - ③ Phoenix/Langfuse tracing 選址
  - ④ 域名/備份策略。
  - **⚠️ 租 VPS = High risk，等操作者明示 go-ahead 才執行 provision。
  - ** 後續 Phase 1–9（載體+副駕→RAG+eval→唯讀行動→受閘寫入→Meta→LINE→產品化→進階→個人軌）見主計畫 §11。 **【狀態訂正 2026-08-25｜原標「U0 完成」為過期】**WORKLOG-archive/2026-06.md 2026-06-27 `feat(cs)`：「規劃→建置 U0–U5→操作 UI→prod 上線 + live 實測 ✅（U6 Chatwoot 待買機）」。本條標籤停在 U0，實際 U0–U5 + widget U4 均已上 prod 並 live 驗；剩餘全部集中在 U6，見下方獨立 gated 條目。
- [ ] **【進行中｜POD 一鍵自動上架】設計圖 → Woo + Printful 多款多色全自動** — 計畫 SSOT = `lobster-factory/docs/PLAN-pod-one-click-auto-publish-design-to-woo-printful.md`（5 階段）。目標：操作者**只做設計圖**、一鍵自動 合成商品圖(白背/2模特/平拍,分長短袖,<100KB) + 建 3 款 Woo 草稿(Gildan 2400 **長袖** id57 / Stanley-Stella STTU169 id456 / Gildan 5000 id438，各 4 色 × S-2XL) + Printful native 建品綁設計稿。
  - **對接用 hex(color_code) 不用顏色名**（同名 Sport Grey 跨款 hex 不同）。
  - **紅線**：止於 WP draft，開賣/扣款人工（守 A2 金流紅線）。
  - **現況**：研究完成（三款 Printful ID + 12 色 hex 已實機查證）、今日選圖器已修（WORKLOG 2026-06-20）。
  - **Phase 0** ✅ 上線（c3beb87c）：`pod-catalog-config.ts`（3 款 × 4 色 hex SSOT）— REALTEST Printful v2 API 12/12 colours resolve
  - **Phase 1** ✅ 上線（c3beb87c）：Printful **hex bind**（`getCatalogVariants` v2 雙比對 + `pfcreate` 多款 + `pod-product` 多色 + PublishWizard 選款下拉）— REALTEST hex bind 3 models × 4 hex × 5 sizes = 20/20
  - **Phase 2** ✅ 驗證 + 部署（a383ed73）：`batch-mockup.ts`（4 specs：白背+2模特+裝飾平拍，分長短袖）— vitest 5/5
  - **Phase 3** ✅ 驗證 + 部署（a383ed73）：`runAll` 批次合成串接（`genMockup` generate→存 designs + gallery white-bg=主圖 + all-fail fallback 設計圖原稿 + progress n/4）— critic Low 0c/0M、npm test 426 passed
  - **Phase 4**（剩）：真機端到端 — browser 跑 runAll 真生成驗 pipeline + **AI 圖品質操作者 review**（模特手/臉，plan §7 需人判斷）+ P4 試單（Printful 履約解析正確 variant + 設計稿）
- [ ] **wp-bridge plugin 補 `/product` dry_run 支援**：現只有 /option 有（RestController:167）；2026-06-11 一鍵上架測試因此真建了 draft #7164。plugin 端改 → bump AWBRIDGE_VERSION → release flow（WP-BRIDGE-RELEASE-RUNBOOK）。
- [ ] **wp-bridge 續做 operation：featured image** / update-existing-post / product update+delete（v0.7.0 只做 product CREATE，其餘端點仍待補）。
- [ ] **【POD Studio 自建動工】** plan=`.claude/plans/pod-studio-p2a-p4-execution-PLAN.md`；藍本=`lobster-factory/docs/POD_STUDIO_ROADMAP.md`。✅
  - ① 擬真合成驗證 PASS（nano-banana-2 白 ~95%/黑鎖色 ~90%，prompt 三鐵則進 plan §0）✅ 先決小修（REPLICATE token 回填 + vault doc drift）✅
  - ② **P2a 儲存層完成 2026-06-11**（`lib/storage/r2.ts`+route+My Designs 頁，REALTEST 全過，flag OFF **未部署**；deploy 時 SG 設 `POD_DESIGNS_ENABLED=true`+`POD_DESIGNS_DEFAULT_ORG_ID=2bf60452-…`）。✅
  - ③ P2b 生成器（facade+Studio 頁，fbc1b7b1）✅
  - ④ P2c 去背（851-labs，RGBA 驗證）✅ Printful 憑證落定（vault ×4；store 18314943 已綁 Woo — P2d 先決解除）。✅
  - ⑤ Mockup Studio（B9-S 雙模式+鎖色，REALTEST 目視 PASS）✅
  - ⑥ P2d PrintProvider（Woo 平台改道 sync API；讀路徑實測過）✅
  - ⑦ 一鍵上架鏈+Publish 頁（upscaler 誠實合約+Ed25519 client；兩輪部署 a4fd0e95 全上線）。
  - **下一步 = link 寫路徑首驗（見【明日優先】packet）→ P3 上架定案（主站 Woo 已可用）→ P4 試單對帳**
- [ ] **【POD 服飾 Phase 1-4 後續｜2026-06-15 已部署 37dfba85】** 服飾 POD 全功能（忠實印刷檔 / Printful 多風格+真人模特 mockup+存圖庫 / 平拍真實 overlay 雙軌 / 台灣本地印刷檔 seam / AI 商品文案 SEO-GEO-AEO-RankMath）已 **live on app.aware-wave.com**（smoke 24 pass）。剩餘未做：
  1. **台灣印刷廠實際規格未確認** — 現用 DTG 業界預設（透明底 PNG/300DPI/4800px）。拿到廠商實際規格（檔案類型/解析度/尺寸/CMYK 與否）後更新 SSOT `lobster-factory/infra/hetzner-phase1-core/apps/next-admin/lib/studio/apparel-print-destinations.ts`。
  2. **wp-bridge PHP 端 defense-in-depth**（另一 repo `aware-wave-wp-bridge` release）：`includes/Product/ProductCreator.php` short_description 加 `wp_kses_post`；`includes/Content/BlockLibrary.php::iconList` 加 `esc_html`。現非漏洞（WP kses 預設 + next-admin TS sanitizeProductHtml 雙重保護），屬縱深防禦強化。bump AWBRIDGE_VERSION → release flow（WP-BRIDGE-RELEASE-RUNBOOK）。
  3. **真實端對端開賣驗證**（與 line【明日優先】link 首驗同一件）：Publish 建草稿 → 操作者 Woo publish → Printful Dashboard 觸發匯入 → Claude 驗 link 綁定全綠 → P4 試單。
  4. **flatlay AI 裝飾背景 bgUrl 的 UI 選擇器**：`publish` route `flatlay` action 已支援 `bgUrl`（從 My Designs 選無圖案的 AI 背景圖當底），但 PublishWizard UI 只有純色背景；待補背景圖選擇器（`app/tools/publish/PublishWizard.tsx` runFlatlay）。
  5. **`copy` action LLM 成本 rate-limit**：`app/api/tools/publish/route.ts` 的 AI 文案 action 僅 role gate 無 rate-limit/每日 cap（內部 ops 用戶，blast=Anthropic 成本非資料）；規模大時加 token-bucket/daily cap。
- [ ] **🎨 Image Output Pipeline**（SSOT: `lobster-factory/docs/PLAN-tarot-pod-image-output-pipeline-plus.md`）Tarot/POD: 色調→WebP/CMYK PDF(Japan Color 2001 Coated)/Fabric.js Canvas；Printful 走 sRGB `upscaler.ts` 不動；Canva Phase 1.5 POC
  - [ ] **原檔直傳 R2**（SSOT: `lobster-factory/docs/PLAN-designs-direct-upload.md`，C1–C6；C1/C2 High 待 go）：「我的設計」存原始 PNG（印刷挑選來源），>~7.5 MB 原檔目前存不進（Next middleware 10 MiB）。WORKLOG 2026-11-15 續18/續19
  - **印刷積木 SSOT**：`PrintDestination` 矩陣（tw-local/mpc/tgc/printninja）；國際標準 70×121mm；TGC=sRGB PNG（CMYK 退件）；情境 A 直送印刷廠。**已查證**：pdf-lib 無 OutputIntent（PR#1512 closed）→ Ghostscript 套 ICC；Printful 走 sRGB upscaler.ts 不動
  - **Phase 0 POC（2/5 本機 PASS；證據 `d:\tmp\cmyk-poc\poc3.mjs`）**
  - [~] **[0-b]** Fabric.js + Next 15 — dynamic import ssr:false=文件化✓；R2 CORS taint **併入 [1-i]** integration test（真 R2+Playwright）。**Phase 0 技術風險已退（3 本機 PASS + 2 介面隔離/部署閘）→ Phase 1 程式碼可開始**
  - **發現（已修 plan SSOT）**：sharp 非直接 dep（Next transitive @0.34.3，須 pin）；base=node:20-alpine（apk 非 apt-get）
  - **Phase 1（Phase 0 全綠才開始）**
  - **Phase 1.5 / Phase 2**
  - [ ] **[5-a~d]** Canva API POC → OutputTrackBar 接線（plan §17）
  - [ ] **Phase 2** customer-facing Canvas + WooCommerce + Printful；整副牌多頁 PDF（PrintNinja offset）
- [ ] SEO/GEO 引擎產品化 + Soulful 定位/文章（2-Gem: onboarding+content；定位鎖定 Arts Practice for Self-Discovery / Arts-Based Reflective Pedagogy；填真資料→文章可發布；spec §49 errata 待補）→ handoffs/2026-06-06-2044-seo-geo-content.md
- [ ] wp-bridge 外掛：接進 app.aware-wave.com Ops Dashboard + aware-wave.com 展示頁 + 販售 → handoffs/2026-06-05-1948-wp-bridge-deploy-sell.md
- [ ] **【2026-06-05 開出】塔羅牌工具 → MEGA → WooCommerce 三階段路線圖**（操作者 2026-06-06 確認方向） — 終點：全部接 WooCommerce 賣貨（參考同事 jonjonesai 的 MEGA「Mass E-commerce Generator & Automator」Streamlit 工具：Research→Idea→Generate(多模型並行)→Select→Process(去背 removal.ai/Tinify)→Mockup(Printful)→Published(WooCommerce+Claude 文案+定價)）。
  - **Phase 1（現在）tarot 做到好用**：✅ 角色改造(貓取代人, buildCardPrompt 贏家結構, `e6a3a72a`) ✅ 中文自動翻英(haiku) ✅ friendly 錯誤+HTTP200 ✅ 「✨ 幫我想 prompt」按鈕(`suggest-prompt` route, Claude Haiku art-direction) ✅ batch skip-done(跳過已完成牌張, 加「重新生成全組」, `3c4fbcba`)。**待**：(a) 整副 78 張一致性實測微調（需操作者實際跑 batch 觀察）；(c) OpenAI gpt-image 待操作者加 billing；✅ (d-1) Trigger.dev 背景批次(`tarot-batch-generate` task + `/api/tools/tarot/batch`) ✅ (d-2) server quota(`TAROT_DAILY_LIMIT` env)。**✅ 前置全部就緒（2026-09-08 實測 `ks-aw-01`）**：`BATCH_INTERNAL_SECRET` / `TAROT_DAILY_LIMIT=300` / `TRIGGER_ACCESS_TOKEN`(tr_prod_*) / `TRIGGER_API_URL` / `REPLICATE_API_TOKEN` / `POD_DESIGNS_ENABLED=true` 皆已在 `lobster-next-admin` 容器內；`tarot-batch-generate` 已部署（`20260815.1` DEPLOYED）。**原「① SG `.env` + EU Trigger.dev env ② 重新 deploy workflows」兩項作廢，兩層理由**：(i) SG/EU 已於 2026-08-31 整併至 `ks-aw-01`（單機，無該二機）；(ii) secret 走 **trigger payload** 不走 Trigger.dev env var —— `batch/route.ts:72` 讀 `process.env` 塞進 payload → `tarot-batch-generate.ts:41-47` 取 `payload.batchSecret` 組 `Authorization: Bearer` → `card/route.ts:19-26` 比對自身 env，（2026-10-20 起已改走 worker env＋`/api/internal`，需 Trigger 重新部署，見資安項「BATCH_INTERNAL_SECRET 經 Trigger run payload」）。**剩下純操作者動作**：跑一次 78 張 batch 觀察 (a) 一致性 —— **但 batch 路徑無參考圖通道**（`card/route.ts:64` 呼叫 `generateTarotImage` 未傳 `referenceImages`，`BatchPayload`（`tarot-batch-generate.ts:17-25`）亦無該欄位），故僅 `flux-schnell` 等純 text2img 模型可跑；`nano-banana-2` 會付費卻拿不到其 character consistency（需 `image_input`），`ideogram-character` 直接 throw `character_reference_required`（`image-gen.ts:190`）。**接參考圖通道的工程已於 2026-09-08 由操作者判定「沒效益」不做**，本註記僅避免照原文跑 batch 時撞上非顯而易見的失敗。ComfyUI/本機 LoRA 同日評估後排除：閉源模型（nano-banana/imagen/ideogram/openai）權重不公開，本機永遠跑不出其風格；`flux-schnell` $3/1000 張，省錢理由不成立。(d-3) upscale 827×1417 — FLUX megapixels schema 只有 "0.25"|"1"（無 "4"），Ideogram v4/Seedream 原生已超過目標；Real-ESRGAN upscaler 另 PR。
  - **Phase 2 MEGA**：多商品 POD 流水線（多生成器、去背、Printful mockup、設計庫重用、多用戶用量限制）。工程量 ≈ 現 tarot 的 15-20×，需分期。
  - **Phase 3 WooCommerce**：商品 publish + Claude 文案 + 定價/尺寸表（taiwanmerch.co 模式）。
  - **證據**：WORKLOG 2026-06-05/06 tarot entries；MEGA 截圖(操作者提供)。
- [ ] **SearchContent vertical SC-Phase 1（Domain Foundation）：把 122 筆 PROPOSED registry 記錄逐一寫成 contract 並升入全域 registry**
  - `NOT_STARTED` · `2026-09-03 開` · `Phase 5 exit gate 已於 2026-09-03 通過（ADR-022，本機合成資料範圍）→ ② ③ ④ 契約撰寫可開工；OQ-SC-17（母文件 phase slot）仍待操作者`
  - **一句話**：SC-Phase 0（ownership／ID／path／event 收斂）已於 2026-09-02/03 完成並通過機械驗收閘（ADR-021 ACCEPTED；`tests/run_golden_tests.py` 2457/2457）；下一階段是把設計變成可執行契約。
  - **現在到哪**：`docs/architecture/search-content/` 12 份規格 + 3 份生成 YAML（122 registry 記錄／59 gate 記錄／21 個 OQ-SC-*）+ `tests/architecture/search_content_pack_check.py`（Gate H，1606 checks）全部落地；MVP 文件 §3 前 9 項前提已打勾，後 4 項未打勾。
  - **下一步**（依 `SEARCH_CONTENT_MVP_VERTICAL_SLICE.md` §3 後 4 項與 §12 SC-Phase 對照）：① 等 Phase 5 exit gate 通過；② 為 §5 Steps 2–16 實際用到的每個 Method/Capability 依 Registry §8 路徑寫 `methods/contracts/<id>.contract.yaml`／`capabilities/contracts/<id>.capability.yaml` + fixture（`EV-TESTS` 契約），**每寫一個就同批升入 `methods/registry/method-inventory.yaml` + `contract-backlog.yaml`**（`OQ-SC-19` promotion rule，不可先寫 Workflow IR 再補 registry）；③ 3 個 recipe 寫成 `recipes/validated/search-content-*-v1.recipe.yaml` 並編譯進 Workflow IR（`OQ-SC-18`）；④ 每個 BLOCK gate 補 validator + 5 個 fixture 後才填 threshold（`OQ-SC-6`，禁止先填數字）。
  - **完成定義**：MVP 驗收 #2（所有 Method/Capability ref resolve 到 ACTIVE 全域 registry）、#15（recipes compile to Workflow IR）、#16（golden tests 含 Gate H 全綠）三項同時成立；`SEARCH_CONTENT_MVP_VERTICAL_SLICE.md` §3 後 4 項打勾；WORKLOG `AUTO_TASK_DONE: SearchContent vertical SC-Phase 1`。
  - **卡點（2026-09-03 更新）**：Phase 5 exit gate **已通過**（`docs/adr/ADR-022-phase-5-runtime-landing.md`；runtime 在 `Projects/internal/cognitive-engineering-os/`，兩種 adapter 模式全過（round 2 時 99 tests，ADR-023 後 122），含同日 round 2 對抗式覆審 47 個 finding 全修）；為 SearchContent MVP 開正式 Program Plan phase slot 屬母文件修改，走 ADR-006 提案、只能由操作者推進（`OQ-SC-17`）——但 ② ③ ④ 的契約撰寫本身不被它卡住，可在 Phase 5 exit 後立即開工。
  - **⚠️ 禁止**：跳過 registry promotion 直接在 Workflow IR 引用 SearchContent id；為 gate 發明 threshold 數字；動 `MVP_VERTICAL_SLICE_PLAN.md`／`ADR-014`／任何母文件。
- [ ] **【2026-09-06 HCI_CONFIDENCE_SPEC.md critic 覆審 C1 揭露；同日第八輪，操作者「你做最完美的決定」授權，兩問中的一問已解——「dimension 層 cross-method disagreement 該不該往上傳」仍 OPEN】disagreement flag 從 dimension 層傳到 domain 層的路徑** — 原文揭露兩個不同問題混在一起：①「domain 內兩個維度自己互相不同意」（inter-dimension spread）②「dimension 層的 cross-method disagreement 該不該往上傳」（`combineMethodFindings` 輸出的 `disagreement` 欄位餵進 `rollupTrustDomains` 會被靜默丟棄）。**①已解**：`rollupTrustDomains` 新增 `dimension_disagreement: boolean`（同日第八輪，`packages/intelligence/rollup-trust-domains.mjs`），比較該 domain 兩個已賦值維度自己的 rank spread（獨立命名常數 `DOMAIN_DIMENSION_SPREAD_THRESHOLD=2`，故意不跟 `combineMethodFindings` 共用同一常數——兩者比較的對象結構不同，`dimension-score.mjs` 已有「不強行共用巧合相似的比較」先例）；gate 4 白名單同步加欄位（第二次修訂 gate 4 契約，第一次是 `9888bd5d7` 的 ADR-0032 band 修正；`HCI_CONFIDENCE_SPEC.md` 原文預期的「不會再碰」已不成立，已在該檔更新揭露，同時修正該檔一處把此次誤算成「第三次」的筆誤）。coverage=PARTIAL（只有一個維度）時公式自然回傳 `false`，無需特判。**②仍 OPEN，未被①解答**：`dimension_disagreement` 純粹從兩個維度已賦值的**值**計算，對任一維度自己的值是否來自互相矛盾的 method findings零可見性——一個 `combineMethodFindings` 回傳 `disagreement=true` 的維度，仍可能 roll up 進一個 `dimension_disagreement=false` 的 domain（反之亦然）。真正的「flag 本身要不要往上傳」設計問題留給下一次真有 trust-read endpoint consumer 逼出決定時處理。驗證：154→161 Node assertion（詳見同日 WORKLOG），mutation-check-node-gates.ps1 24→27 全殺。
  - 出自：**Cognitive OS Phase 5 落地後續（ADR-022 OPEN gates；2026-09-03 開；…（母項已完成，移至已完成歷程 2026-10-23）

#### G. ▶️ 可直接做 — 基礎建設與客戶站

- [ ] **【MainWP】建站自動接上 MainWP：bridge 已修好（2026-09-24），剩 next-admin 部署（DEPLOY_HOLD）＋真建站 E2E**
  - `🟡 等 E2E` · `2026-09-21` · `hold 已解除；剩真建站 E2E`
  - **2026-09-26**：DEPLOY_HOLD 解除，next-admin `b8c191698` 已上 prod（含 `3a985c042` 新 route）；自架 Trigger 20260926.1。剩：真建站 E2E（WORKLOG 續30、31）。
  - **2026-09-24**：新 route（`3a985c042`）未上 prod（hold 中，未覆寫）；主機側已全就緒：gate、key、`.env`、compose（`printenv HOSTING_BRIDGE_SSH_*` 5/5）、7 站已遷自己的 DB 帳號。hold 期間 prod 舊碼讀不到 `SG_SSH_PRIVATE_KEY_B64` → 建站仍 503（與先前同為壞，只是 fail-closed 更早）。**下一步**：hold 解除部署後跑一次真 create-wp-site → 驗 run output `DB: … (own account; created)`、MainWP connected、`/staging/<slug>/` 200；然後刪 `.env.bak.20260924-hosting-bridge`。
  - **2026-09-23**：`SG_SSH_HOST` 預設已清空（容器 `SG_SSH_HOST=[]` → 程式預設 145.239.195.47:22 root，fail-closed，不再對退租主機送 handshake）；建站仍會失敗直到 bridge 身分決定。
  - **現在到哪**：REST key（server env）＋Unique Security ID＋child 安裝全上線（Trigger v20260921.3、next-admin 33251522a）；真 MainWP 以同一份碼註冊 staging 成功（WORKLOG 續100）。真建站 E2E run_cmuatt4cc02a021lnlhrm5drl → `provisioning_failed: Timed out while waiting for handshake`（SG_SSH_HOST=5.223.93.113）。
  - **完成定義**：真實建站後 MainWP 出現該站且 connected；run output 無 unique id／secret。
- [ ] **【2026-09-11 開出｜KB K1】per-model partial HNSW 是否真的被用到，未經 EXPLAIN 證實** — 0072 加了 `idx_cs_chunks_hnsw_te3s`（`WHERE embed_model = 'text-embedding-3-small'`），0051 的全表 `idx_cs_chunks_embedding` 仍在，兩個 HNSW 同時維護 = 雙倍寫入成本；而 `p_model` 是 bind parameter，partial index 未必會被選中。塞 ~2000 列跑 `EXPLAIN (ANALYZE)` 確認後再決定刪哪一個。順帶：0051 的 `bm25_tsv` 欄與 `idx_cs_chunks_bm25` 至今無人寫也無人讀（死欄位＋死索引），一併處置。
- [ ] **已知債務：runner 端寫入 MinIO 但 DB 列因輪詢階段失敗而遺失時的孤兒物件** — Task 9（2026-09-18）critic 覆審指出架構層級取捨：若失敗發生在輪詢階段（例如 runner 重啟導致 job 狀態遺失），runner 可能已把內容寫進 MinIO，但呼叫端重新 enqueue 後找不到對應 DB 列可參照，形成孤兒物件；`object-storage-client.mjs` 沒有 TTL/GC。與既有「`jobs` Map 無 TTL」債務同源，Task 9 真實流量接上前應一併處理。 → 2026-10-23：job store TTL＋上限已合（40366864a，`fetch-runner/server.mjs:82`）。孤兒 GC 不可用 bucket lifecycle（會刪已引用的 append-only 證據）→ 需「先寫 DB pending 列 → 寫 MinIO → sweep 逾時 pending」；**觸發＝fetch-runner 接真實流量前**（現只在 `infra/local`）。
- [ ] **【部署 env｜續110 延後 ①–③】Trigger 部署 env 三個殘留：`TRIGGER_*` 同步不到、`triggerUrl` 型別、可選值不隨輪替傳播**
  - `🟡 潛伏` · `2026-09-23 發現；2026-09-26 補登` · `續110 寫了「開 TASKS G」但該條從未 commit（b443b77d3 只含 WORKLOG 與程式）`
  - ④（2026-09-26 補）parity 閘只驗「config 讀 == deploy 匯出」，不驗「task runtime 讀 ⊆ syncEnvVars」：32 個 runtime 讀不在 syncEnvVars（多為本機 CLI／手設），WC-P1-13 因此漏 `COLLECT_RESEARCH_EXECUTE_TOKEN`（已補，WORKLOG 續52）。修法：parity 測試加「task 讀 ⊆ 同步 ∪ 明列不同步（附理由）」並逐一分類。
  - ① `@trigger.dev/build` `dist/esm/extensions/core/syncEnvVars.js:49,101` 丟掉所有 `TRIGGER_*` 鍵 → `scripts/lobster-trigger-deploy.ps1` 的 `LOBSTER_TRIGGER_PUBLIC_API_URL` export 是死碼 ② `trigger.config.ts` 的 `triggerUrl` 不在 sdk 4.5.10 `TriggerConfig` 型別（既存 tsc 錯），CLI 是否採用未驗 ③ `$deployBash` 的 `LOBSTER_HOSTING_API_TOKEN`／`LOBSTER_WP_SSH_PRIVATE_KEY`／`LOBSTER_EXECUTE_MANIFEST_STEPS` 取自呼叫端 ambient `$env:`、不在 vault `-Names` → 輪替不會傳播。細節 WORKLOG 2026-09-23 續110。
- [ ] **【進行中｜app.aware-wave 一鍵架站總藍圖】MASTER PLAN = `docs/operations/APP_AWARE_WAVE_PROVISIONING_MASTER_PLAN.md`**（5 階段路線圖 SSOT）。✅ Stage 0 建站引擎閉環已驗（run 655197bf completed + curl 200，2026-06-06）。
  - ✅ **Stage 1 接通入口完成 2026-06-14**：trigger-build 403 修復（dual-path auth, 8b1d6d86）+ dispatcher kick fallback（TRIGGER_ACCESS_TOKEN, 000f068c）+ dispatch-action-run-schedule 部署（每分鐘 cron）。
  - ✅ **Stage 2 n8n 橋接完成 2026-07-03**（workflow `RbrHNu3BUEmpNWeT` active，e2e 驗過；剩 WP 端裝 Fluent Forms+建表單+webhook feed+FluentCRM）。✅ Stage 3 程式+migration 0055 均已套（剩前端報價頁）。
  - 🟡 **Stage 4 程式完成、idle 已驗（2026-07-03）**：開閘 = SG .env 三 flag + `HETZNER_STAGING_TOKEN`（vault 現無，需決定專用 token vs 主 token）+ 重啟 next-admin（High/billable，需明示 go-ahead）→ Stage 5 串接監控。
- [ ] `lobster-factory` A10-2 商業閉環實跑
  - **【未開始】**流程：新客戶建立 -> 驗收 -> production 觸發證據鏈
（依 [`BUG_HUNT_PROTOCOL.md`](docs/operations/BUG_HUNT_PROTOCOL.md)，2026-05-22 開出）

- [ ] Auto-Repair Post-Phase 4 (M2 per-source HMAC + M4 fingerprint) — Batch 3 已完成（9f862d82）→ handoffs/2026-05-28-1807-batch-3-post-phase.md
- [ ] M2/M4 Phase 1 code 完成；剩 Phase 2 rollout + Phase 3 constraint swap + 3 side item（Phase4Weekly 錯 repo / incidents API 藏 open / 5 webhook 零流量）→ handoffs/2026-06-05-2017-tomo-201752.md
- [ ] **Hetzner dispatcher 上線前 follow-up（啟用 LOBSTER_EXECUTE_* 前必做，現 gated OFF）**：
  - ① M10 orphan reaper（claim 後 trigger 前 crash→卡 running 終態；需 claimed_at 時戳+reaper `dispatch-action-run.ts:157-180`）
  - ② partial index `create index concurrently idx_ops_action_runs_pending_dispatch on ops_action_runs(started_at) where status='pending'` **【狀態訂正 2026-08-25】
  - ② partial index 已存在**，見 `lobster-factory/packages/db/migrations/0037_ops_action_runs_pending_dispatch_index.sql:18`（`create index concurrently if not exists idx_ops_action_runs_pending_dispatch`）→ 本條剩餘只有
  - ① M10 orphan reaper（`claimed_at` 時戳 + reaper），勿重複建 index。
- [ ] **【READY，未做】把 Hetzner 一鍵租機嵌進 app.aware-wave.com 一鍵架站按鈕（Phase 5）** — 程式+真機已驗過，**直接呼叫 `provisionClient()` 勿重寫**。recipe：`lobster-factory/docs/hosting/EMBED_PROVISION_INTO_APP.md`（app 端 `onboarding/trigger-build/route.ts` 頂部已留指標）。等 app 校正完再接。
- [ ] **【計畫完成，未實作】客戶機「開機後全棧部署+維護」層（provider 無關）** — 讓新機/客戶自帶機自動部署成 production 等級（Docker+Grafana/Loki/Netdata/Sentry+快取+swap+備份+限速/WAF/fail2ban）。
  - **料件 90%+ 現成**，缺一個編排器 `provision-stack.sh`（串既有腳本，純 SSH，Vultr/DO/客戶自帶機通用）+ BYO adapter + swap。完整 R0 計畫：`lobster-factory/docs/hosting/SERVER_STACK_DEPLOYMENT_PLAN.md`。
  - **禁止重寫既有 compose/腳本，只編排**。→ handoffs/2026-06-06-1925-postboot-stack-deploy.md
- [ ] app.aware-wave onboarding/provisioning IA 重整 — Phase 1 退役 ops-console（已規劃、Q1-Q3 已決、未動 code）+ verify intake 觸發建站 + Phase 2/3 → handoffs/2026-06-05-2028-onboarding-ia-consolidation.md

> **原屬區段**：`#### Auto-Repair audit follow-up — Critical patches **Errata 修正後**才可 apply`（依 audit report §Top-3 Ready-to-Apply Fix Patches + §Patch Errata）
> **⚠️ 2026-05-23 self-critic 更新**：原 report 三個「ready-to-apply」patch 經 R0+R4 鐵律 critic 自審後發現含 **5 個 Major + 7 個 Minor design defects**（patch 本身的 bug，非 audit 目標系統的 bug）。**任一 patch apply 前必須先把 [Patch Errata](reports/audit/auto-repair-2026-05-23.md#patch-errata-self-critic-2026-05-23) 折回 patch 設計**。Iron rule violation 的代價 = patch as-shipped 含 ship bugs。
>
> **Errata 必修清單**（apply 前內化）：
> - **Patch 1 (C1)**：(EMaj-2) 加 `save`-before-deploy + (EMaj-2) APPS array 過濾 `IMAGE_MAP` keys + (EMin-7) 補 `DEPLOYED_COMMIT` 變數賦值
> - **Patch 2 (C2)**：(EMaj-1) `B64_BLOB` regex 改 env-flag-gated 或加 prefix anchor + (EMaj-4) `MAX_DEPTH = 64` (非 32)
> - **Patch 3 (C4)**：(EMaj-3) reframe — primary fix = column allow-list，secondary = default_viewer guard（`canModifyIncidentStatus` 含 viewer 不夠緊）

- [ ] **【🟠 Major M2-M4/M7-M10 + 🟡 Minor m2-m6/m8-m11】**
  - **【未開始】** 剩餘 7 Major + 9 Minor — 排 Phase 4 觀察期後（2026-06-19+）
- **owner doc 參考**：[`docs/awarewave-auto-repair-plan-v3.2-final.md`](../docs/awarewave-auto-repair-plan-v3.2-final.md) + [`docs/awarewave-repair-center-app-architecture.md`](../docs/awarewave-repair-center-app-architecture.md) + [`docs/BRIEF_AWAREWAVE_REPAIR_CENTER_AI.md`](../docs/BRIEF_AWAREWAVE_REPAIR_CENTER_AI.md)
- **跨機**：所有檔案 repo 內，git pull 同步；harness 跑在筆電 / 桌機任一台都可


- [ ] **【2026-08-29 開出｜未開始】`status.aware-wave.com` = 現有 `uptime.aware-wave.com`（Uptime Kuma）對外開放 view** — 不重建，SSOT：`docs/edge-and-domains/PRODUCT_DOMAIN_IA_PLAN.md` §2。做法二選一：(a) Kuma 內建 public status page 功能開一個 group，另建 CNAME `status`→同一 Kuma；(b) 直接讓 `uptime.aware-wave.com` 兼公開用（需確認現有 dashboard 沒有機敏資訊外露）。

#### H. 🧊 已知風險（明確不處理，只記錄）

> **這一區不是待辦。**保留是為了「日後條件變了要看得見」，不是為了有天要做掉。

#### I. 📥 收件匣（`/tomo` 落地區，待分類）


> `/tomo` 自動寫入此分類
> **原名 `#### 待釐清 / 明日提醒`**（2026-08-26 更名並清空）。它原本裝了 86 條 —— 31 條開放項已歸入 A–H、55 條已完成項已移入歷程。
> 此區**刻意允許未分類**：`/tomo` 交接包落地時還不知道卡在誰身上，下一次 AO-RESUME 或整理時再分派到 A–H。空著是正常狀態。

- [ ] **【/tomo 2026-11-24｜平台：會員、目前客戶、登入後介面｜派工監工續做】**：第一階段（第 1–11 批）全部上線（40/62 張；正式站 next-admin＝`a8246c8e4`，migration 至 0184）；P2 程式卡全部併入（批 12–14）；W6（aware-wave.com 店面外掛 1.4.0 開啟）、M9（關訪客結帳）2026-11-28/29 完成（50/62；migration 至 0185）。SSOT：`agency-os/handoffs/2026-11-22-platform-membership-ux/DISPATCH.md`（§1 卡與「補：」、§4 批次）、同資料夾 `data.mjs`（監工台 https://claude.ai/artifact/8JTP9WVSTPBbpySpaCJykw）；工人共用 brief `D:\tmp\plat-briefs\COMMON.md`（派新卡前補一段最新上線內容）；每批經過在 `agency-os/WORKLOG.md` 2026-11-22～24「平台第 N 批」條目。**下一步**：① 正式站卡 M7（既有客戶代辦成會員）、M4（FluentCRM 標籤）、W7（操作者真人走查）——每張先問操作者（WORKLOG 2026-11-29 平台 W6／M9）；W6／M9／M7／M4／W7 動正式站，批 12 完後一次問操作者。plat-k3 工人改在 `D:\Worktrees\Work\plat-u16`，不再用整合樹：四個工人 session 先 `clear_session` 再 `SendMessage`（plat-k1-k2 `local_4147a8c3-b588-41ae-a8ac-31b937db6d34`、plat-k3 `local_9fc52771-b0ad-4c0c-b4a3-cb73db0f710e`〔它的 worktree `D:\Worktrees\Work\photo-pro-c8-return-f0b622` 就是整合樹〕、plat-u6 `local_8dd4e079-e6ee-4780-b723-152f9293d28e`、plat-supervisor-page `local_de875553-3d5e-4dee-a1fb-c40df7cfd1f8`）② 每批流程：工人在 detached HEAD commit 交回 hash（不能建分支）→ 逐條處理 RISKS（能現在修的退回補做）→ 整合樹 `git checkout --detach origin/main` 後 cherry-pick → `npx tsc --noEmit`＋全套 `npx vitest run`（單獨跑，0 失敗）→ 風險與處置先寫 `data.mjs`、`node build.mjs && node check.mjs`、發布監工台 → High 卡附風險問操作者 → 主機確認無其他部署（`cat /run/lock/lobster-compose-state.lock.holder`、`pgrep -af sg-deploy`）→ migration 先套用（`node scripts/apply-db-migration.mjs <號>`）→ `git push origin HEAD:main` → `sg-deploy.sh next-admin`（CI 閘 REFUSED＝別人又推了新版，等 `next-admin-test` 綠再跑；主機 `npm test` 紅要看是哪一項）→ curl 冒煙 → DISPATCH／README／`data.mjs` 標已併＋WORKLOG → push、重新發布監工台。未驗（要操作者在內建瀏覽器登入）：（app.aware-wave.com 的項目 2026-11-25 已用內建瀏覽器驗完；`window.confirm` 會被內建瀏覽器自動取消，要先在頁面設 `window.confirm=()=>true`）K12 影片工作台確認窗（要登入 video.aware-wave.com；驗過才 cherry-pick NA `3b942fe09` 刪 `VW_IGNORES_ORG_UNTIL_K12` 提示）；U11 新版面與 M3 的 訂閱／贈送 類別（登入 app.aware-wave.com）；U8／U10 無測試客戶帳號（W7）。規則：工人 RISKS 先處理完並寫上監工台才部署；能決定的自己決定（操作者兩次說「你決定」）；High（migration、auth、部署、WordPress 外掛啟用四步）才問；工人回報「有失敗沒看檔名」一律退回，工人常停在「等背景通知」要催它前景重跑。建議模型：Fable 5.2（監工）
- [ ] **ADR 017「賣家」4c：收銀台可裝在任何網站**（操作者 2026-10-25 定方向；設計卡 `agency-os/handoffs/2026-10-16-customer-model-supervisor/cards/step-4-seller.md`，commit 6726922eb）。**D1–D5 已決（操作者 2026-10-25，全部照★）**：每站 Ed25519 公鑰／AwareWave 目錄＋賣家自有方案／`<product>.resell` 權利列／月結報表人工發票／一站一帳戶；寫入 ADR 017 產品決定 #12 與順序 4「4c」。**4c-4 已推（38a8198fb）、4c-1 `0133_seller_sites` 已套 prod（WORKLOG 2026-10-25 續68、續70）；4c-2 已推（b22ce2277，0140／0141 已套 prod，WORKLOG 2026-10-29 續12）；4c-3 外掛 1.1.0 已發版並升級 aware-wave.com（2026-10-29，WORKLOG 續13）；4c-2 已部署（77fd74a72）。** **下一步**：第一個代理商站裝 1.1.0、設定頁產鑰匙 → `/ops/sellers` 登記公鑰 → 0 元試用訂單驗到 `/ops/billing`。待操作者裁決：aware-wave.com 是否也照 `loginSources` 限門（續12 C2）；月結改依付款時間需事件帶 `paid_at`（續12 剩餘①）。每張卡各自 commit、Acceptance 在卡上。回報操作者一律繁體中文。建議模型：Opus 5.5（卡寫死）→ 可派 `fullstack-engineer`／Codex。
- [ ] **oracle 算命站監工（續接）**：批 5–8 與 X1 已在 main、全部未部署；操作者定案門面改 WordPress（帳號用該站 WP 會員、每日寄信 FluentCRM、好友合盤要做、訂閱先不做、給全世界用、照客戶網站方式管理、她要用系統實際操作練習）。卡點：系統頁面只能建 `aware-wave.com/staging/<slug>/` 測試站（`agency-os/handoffs/2026-11-20-oracle-skills-supervisor/briefs/SYSTEM-OPERABILITY-AUDIT.md`）。**下一步**：① 讀 `agency-os/handoffs/2026-11-20-oracle-skills-supervisor/DISPATCH.md` 最後一節「現況快照」；② 查四個進行中工人回報並審查併入（W1 `local_51906081…`、X2 `local_53c300dd…`、P1 `local_2b695d16…`、E6c `local_f1c77b0b…`），做法寫在快照；③ 向操作者確認 `briefs/WP-front-door-plan.md` §4 五題與「先補系統建站缺口或先手動開站」；④ 依該計畫 §3 續派 W2、W3、P2–P4、S1–S6、G-ADR、G-GAP 與 `briefs/B8-accuracy-completeness.md` 的 L1、G1；⑤ 部署 oracle-web 需操作者明示。建議模型：Fable／Opus。
- [ ] **OwnVoice 工作區頁面：四個視窗合成一頁可停靠面板**（操作者 2026-11-24：「全部都要固定到一個完整頁面，但可以調整位置，就像 ADOBE 的工作區」）：OwnVoice 執行檔改不了（SAC 擋未簽章），所以把字幕／翻譯／回覆／講稿搬進 meeting-service 網頁。**下一步**：① 讀 `agency-os/handoffs/2026-11-24-0918-ownvoice-workspace-page.md` §5 列的檔 ② 交 8–12 張工作卡清單（分三段交付）給操作者看，她說開工才動手。建議模型：Fable／Opus 寫計畫，卡寫死後派 fullstack-engineer／Codex。tomo-marker: ownvoice-workspace-page
- [ ] **排程頁收尾＋社群成員修正上線（schedules-page-closeout）**：排程頁已上線 prod `38102e22f`（費用、伺服器詳細、修改紀錄修正 `7b5381d80`）；社群「成員」結果改在區塊內顯示 `888de6aad` 已推未部署。卡點：今晚 03:00 自動部署的測試閘會被 `lib/system-modes/__tests__/production-change-coverage.test.ts` 擋——`app/api/ops/clients/[slug]/cs-config/chatwoot-token/route.ts`（CS session `2abb9acd5`）沒呼叫 `checkProductionChangeAllowed`。**下一步**：① 操作者在 https://app.aware-wave.com/ops/schedules 改一格後跑 `ssh -p 58122 ubuntu@145.239.195.47 "sudo docker exec supabase-db psql -U supabase_admin -d postgres -tA -c \"select event_type, created_at from ops_audit_events where event_type='client_schedule_updated' order by created_at desc limit 3\""`，有列＝修改紀錄修正生效 ② 把 `agency-os/docs/operations/SCHEDULES_PAGE_PLAN.md` §0 與本檔「app.aware-wave.com 排程頁」條目改完成、移到已完成歷程（共享檔走 `scripts/git-partial-worktree-commit.py stage`）③ 確認 CS session 修好 chatwoot-token 的 gate 測試後，部署帶上 `888de6aad`，操作者在 social 設定→成員用 awarewaveai@gmail.com 加入再移除驗收 ④ 開帳號功能在 session local_108dbe7d 進行中，不重做。證據：WORKLOG 2026-10-16 續3、續6。建議模型：Opus 5.5
- [ ] **Soulful 客服：課程類考試第 3 次 25/30 沒過（危險誤答 0、該轉真人 10/10）**：剩 5 題＝檢索排序 4＋分類 1，逐題見 WORKLOG 2026-10-17（續20）。**下一步**：等網站內容做好 → 做下一條「每段加一句說明」→ 重考；#26「五生理論是誰提出」分到 other，可在 courses_services 說明加「課程背後的理論與由來」（操作者決定）。另：操作者在 `/ops/schedules` 勾 Soulful「Chatwoot 基本設定檢查」（自動結案目前關）。建議模型：Opus 5.5
- [ ] **（等 Soulful 網站內容做好才開工）知識庫：每段加一句說明後重建索引**：**原因**＝客人問「適合誰」「要用什麼材料」這種籠統問題時，系統在長頁面裡找不到對的那一段（例：五生頁 91 段，「適合對象」段排第 16，AI 只拿前 4 段，就回答「資料沒寫」）；課程類考試 #3 有 4 題因此失敗。**目的**＝讓 AI 找得到答案所在的段落，課程類考試過 95%，AI 才能直接回答客人，不必每題都轉真人。觸發＝操作者說網站內容做好、重新匯入之後。做法＝匯入時 Haiku 替每段寫「哪一頁、哪一節、講什麼」存 `contextual_prefix`，嵌入用「說明＋原文」，要給 `lib/cs/llm.ts` 加 prompt caching；Soulful 一次約 1 USD。完成＝程式＋測試、部署前問操作者、量考試 #3 那 4 題排名、重考逐題回報、確認保險／證照仍轉真人。細節 WORKLOG 2026-10-17（續20、續21）。建議模型：Opus 5.5

## Next — 已完成歷程（查詢用）

> 已完成項在 `agency-os/TASKS-archive/<年>.md`（新到舊，scripts/archive-completed-tasks.ps1 每次收工搬入；查舊項搜整個資料夾）。

## Backlog — 未完成
- [ ] 建立跨國稅務與法遵顧問審核流程（法律文件外部審核）

## Related Documents (Auto-Synced)
- `../lobster-factory/docs/MCP_TOOL_ROUTING_SPEC.md`
- `../lobster-factory/docs/ROUTING_MATRIX.md`
- `docs/architecture/agency-command-center-v1.md`
- `docs/compliance/leads-and-scraping-checklist.md`
- `docs/metrics/kpi-margin-dashboard-spec.md`
- `docs/operations/client-risk-scoring-model.md`
- `docs/operations/cursor-mcp-and-plugin-inventory.md`
- `docs/operations/outsourcing-vendor-scorecard.md`
- `docs/operations/system-operation-sop.md`
- `docs/operations/TOOLS_DELIVERY_TRACEABILITY.md`
- `docs/overview/30_YEAR_AI_CODING_EXEC_CHARTER.md`
- `docs/overview/REMOTE_WORKSTATION_STARTUP.md`
- `tenants/NEW_TENANT_ONBOARDING_SOP.md`

_Last synced: 2026-10-29 14:30:04 UTC_

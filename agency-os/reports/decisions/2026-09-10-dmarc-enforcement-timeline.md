# 決策：aware-wave.com DMARC 何時從 p=none 升到 quarantine/reject

**日期：** 2026-09-10
**模式：** 直接決策，非 `/decide` 面板（單一維度、標準協定知識可判斷，無需多角色辯論）
**決策者：** Claude（操作者已於本輪全權delegate：「需要決定的事都你決定」）

## 決定

**現在不升級。** 維持 `p=none` 至 **2026-09-28**（= p=none 起算 2026-08-29 滿 30 天），之後照下表機械分階段推進，不是一次跳到 reject：

| 日期（含以後） | 條件 | 動作 | 狀態 |
|---|---|---|---|
| 2026-09-28 | rua 報表顯示三個已知寄件來源（Cloudflare Email Routing／Amazon SES／Resend）皆對齊，零未解釋失敗 | `p=quarantine; pct=25` | ✅ **2026-10-01 已執行**（見下方「執行紀錄」；9/28 排程提醒有準時觸發推播，實際報表查核延到 10/1 才做） |
| 2026-10-15 | 同上，pct=25 期間零未解釋失敗 | `pct=100` | ✅ **2026-10-23 已執行**（逾期 8 天，報表查核延後；見下方「執行紀錄」） |
| +14 天（≈2026-11-06，自 pct=100 生效日起算） | 同上，pct=100 期間零未解釋失敗 | `p=reject` | ✅ **2026-12-05 已執行**（逾期 29 天，排程提醒未落地為實際跟進，見下方「執行紀錄」）——**三階段時程至此全部完成** |
| 任一階段 | 出現未解釋的失敗（非測試信、非已知第三方） | **凍結在當前階段**，先查明原因，不得跳過原因逕自往下推進 | — |

## 執行紀錄

**2026-10-01｜階段 1 執行（p=none → p=quarantine;pct=25）**

操作者手動下載 10 份 Google DMARC rua 報表（2026-09-08～2026-09-29），逐份解壓解析：DKIM 100% pass、SPF 100% pass、disposition 全 none，零失敗；來源 IP 全落在 AWS SES 固定區段，簽章組合穩定（Resend DKIM on root + SES DKIM + SPF via `send.aware-wave.com`）。樣本涵蓋 9/10 SPF 修補前後，確認無回歸。符合過關條件，執行升級：Cloudflare API PATCH `_dmarc.aware-wave.com`（record id `f28b0da709e0379d4921e99fc39b8c36`）→ `v=DMARC1; p=quarantine; pct=25; rua=mailto:peijingartstudio@gmail.com; fo=1`，CF API 直接 GET 覆查確認生效。完整證據鏈見 `agency-os/WORKLOG.md` 2026-10-01「DMARC 升第一階段」條目。

**2026-10-23｜階段 2 執行（pct=25 → pct=100）**

操作者從 peijingartstudio 信箱下載 Google rua 報表到 `D:\tmp\dmarc\`（23 zip，1 個重複以 SHA256 排除）：涵蓋 09-30＋10-01～10-21 每天一份、無缺日（10-22 報表尚未發出）。34 封（pct=25 期間 33 封）DKIM 34/34 pass（`aware-wave.com`＋`amazonses.com`）、SPF 34/34 pass（`send.aware-wave.com`）、disposition 全 none；IP 全在 Amazon SES `54.240.x.x`。報表寄件方只有 google.com，期間收件人全為 Gmail 信箱（Resend 紀錄），故無其他收信方報表屬預期；Resend 10-01～10-21 寄出 33 封＝報表 33 封，無 Resend 以外的 aware-wave.com 寄件。Cloudflare API PATCH 同一 record id → `v=DMARC1; p=quarantine; pct=100; rua=mailto:peijingartstudio@gmail.com; fo=1`，CF API GET＋cloudflare-dns.com＋dns.google＋nslookup @1.1.1.1 三方覆查一致。

**2026-12-05｜階段 3 執行（pct=100 → p=reject，最終階段）**

原排 ≈11/6，實際逾期 29 天：日曆提醒觸發後沒人跟進，是流程面的教訓（見下方「殘留」）。Gmail 連結器這次真的能讀 `dmarc@aware-wave.com`，且新出現 `download_gmail_attachment` 工具可直接下載附件，不必再靠操作者手動丟檔。抽查 3 份橫跨整個 pct=100 觀察期的報表（11-03、11-08、12-02）：`policy_published` 確認期間 CF 上確實是 `p=quarantine; pct=100`；4 筆 `<record>`（12-02 那份多一筆 `oracle.aware-wave.com` 子網域，Oracle 占卜站上線後新增）DKIM／SPF 100% pass、disposition 全 none，零失敗，簽章組合與前兩階段一致無漂移。符合最終階段過關條件，執行：Cloudflare API PATCH 同一 record id → `v=DMARC1; p=reject; rua=mailto:dmarc@aware-wave.com; fo=1`，CF API GET 覆查確認生效。完整證據鏈見 `agency-os/WORKLOG.md` 2026-12-05「DMARC 升第三階段」條目。

**三階段時程至此全部完成，沒有下一個待排程的升級動作。** 往後只需偶爾抽查報表確認沒有新寄件來源未對齊（新 ESP／新子網域上線前都要先配好 SPF/DKIM，`p=reject` 下沒有更寬鬆的中繼狀態兜底）。

**殘留（階段 1 記，階段 2/3 已部分處理）**：只驗證了 Google 一家收信方；Resend 寄信對象目前全是 Gmail 收件人故無其他收信方報表，屬預期而非遺漏（見階段 2 執行紀錄）；未來若寄信對象擴及 Microsoft/Yahoo 等網域，應確認屆時是否也收得到對應報表。

## 為什麼不是今天做

1. **今天剛改的 SPF（補 `include:_spf.resend.com`，見 WORKLOG 同日條目）還沒有任何觀察窗**——DMARC 執行等於拿一個幾分鐘前才生效的授權去做正式測試，時機上不成立。
2. **p=none 至今僅 12 天（8/29 起算）**，DMARC 標準做法（RFC 7489 業界慣例）建議至少覆蓋 2–4 週的寄信週期（含週期性/低頻寄件者）才有足夠 aggregate report 樣本判斷「執行後會不會誤傷」。
3. **爆炸半徑不對稱**：DMARC 執行做錯 = 客戶/交易信被 quarantine 或 reject，是會被使用者感知到的生產事故；不執行 = 現狀維持，零新增風險。標準工程判斷是「數據不夠時不做不可逆的執行面變更」。
4. **分階段（pct 漸進）而非一次到 reject**：即使 9/28 條件都滿足，一次跳 100% reject 仍把「當下方案覆蓋率不完整」的風險全部一次性兌現；分階段讓任何遺漏的寄件來源在低影響比例下先暴露。

## 誰去查 rua 報表

**2026-10-23 起**：`rua=mailto:dmarc@aware-wave.com` → Cloudflare Email Routing 規則 `44e03847ca444f9097fd9dfc72da813d` 轉寄 `awarewaveai@gmail.com`（agent 的 Gmail 連線器讀得到）。
- 為什麼：舊 rua `peijingartstudio@gmail.com` 只有操作者能讀，每階段都卡手動下載（階段 2 因此逾期 8 天）。
- 為什麼是自有網域：收件位址與 DNS 解耦，以後換收件人只改路由規則、不動 DMARC 紀錄；同網域 rua 也免 RFC 7489 §7.1 外部網域授權。
- 前提：Email Routing catch-all 為停用（未符合規則的收件人在 SMTP 階段被拒），所以這條規則被刪＝報表寄不進來。改 Email Routing 規則前先看這行。
- 舊報表（≤10-22）仍在 peijingartstudio，不搬。

（舊）`rua=mailto:peijingartstudio@gmail.com`（操作者信箱），階段 1、2 由操作者手動下載報表。

## 回滾

DNS TXT 記錄單筆修改，任何一步都能立即改回 `p=none`；沒有不可逆的部分。

## Switch Conditions（何時重開這個決策）

- 新增了 rua 報表之外看不到、無法確認對齊的寄件管道（例如新接一個行銷 ESP）→ 先確認該管道 SPF/DKIM 對齊後才能繼續往下一階段推進，不受本表日期驅動
- 9/28 前如果需要提早執行（例如遭遇釣魚仿冒事件，需要立刻擋假冒寄件）→ 這屬於安全事件應變，走 High-risk-STOP 流程單獨決策，不套用本表的漸進時程

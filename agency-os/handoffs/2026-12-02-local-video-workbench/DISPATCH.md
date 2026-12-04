# 影片工作台接筆電免費生成 派工表（監工用）

續接語：我是這條線的監工。讀本檔＋`PLAN.md`；工人交回照「驗收」做，不問操作者。操作者 2026-12-02 授權：監工派工、選模型、工人 context 過長自行 compact／clear、整批交回後一起判 RISKS、風險處理完才部署；回報繁中。狀態只寫在 `data.mjs`，改完 `node build.mjs && node check.mjs`，再發布到同一個網址。建議模型：Fable 5.2（監工）。

## 批次
| 批 | 卡 | 狀態 |
|---|---|---|
| B1 | L1、L2、L3 | 已併入 main（含租約修正 B1-fix2；測試：worker 6、codex-image 8、laptop-video 全 PASS） |
| B2 | L4、L5、L6 | 已併入 main（Codex 審 1 條不改，理由在風險表；gate、vitest、tsc 全綠） |
| B3 | L7 | 已併入 main（CI 閘修 96dcbfc62、工人引擎路徑 767219017；12-03 正式站實走 15 秒 240 格、NT$0） |
| B4 | L8 | 已併入 main（5843a6283：預設 fast 引擎 NVFP4＋Sage，一段 174 秒、原約 660 秒；退回 VIDEO_ENGINE=gguf） |
| B5 | L9a（lv-l2）、L9b（lv-l1） | 2026-12-03 派出：分鏡圖可選筆電本機生圖（三模型、只限本人、NT$0）；L9c 監工整合＋實跑＋部署；L9b 三列加 operatorOnly＋特色 note（banner R4-N，見 PLAN §L9 末行），合併後通知 banner 監工 |

## 驗收（每張卡）
1. 讀 FILES／TESTS／RISKS → 讀 diff；回報裡的 `file:line` grep 驗真。
2. 整合處 cherry-pick → `node tests/gate.cjs`＋卡片點名的測試；有畫面的卡在本機 4178 實看。
3. 整批交回後一起看 RISKS，處置寫進 `data.mjs` RISKS。
4. 併入 main；部署一批一次（L7）。
5. 要用顯示卡的步驟先看加速監工台（`local_8df374a3…`）有沒有在跑測試；有就排在它後面。

## 工人
同時最多 4 個；同條線下一張卡 SendMessage 給同一個閒置 session（先 clear）。整合工作區 `D:\Worktrees\Work\lv-int`（detached）：cherry-pick → 測試 → `git push origin HEAD:main`。文件也從 lv-int 提交（D:\Work 共用 index 不乾淨）。

## 現況快照（2026-12-02 操作者下班暫停；以此為準）
- 工人：lv-l1 `local_f1f95d3a…`（Opus，做到一半，收尾 commit 後停）、lv-l2 `local_58041d3c…`（Opus，已交回 c68657317 未 push，測試 6/6）、lv-l3 `local_b091acee…`（Sonnet，實跑最後一段後 commit 停）。
- L1 合約修正已入 PLAN §2 L7（60a6b0250）。L2 上傳格式 `complete?id=<id>`＋mp4 body；L1 須一致，交回時核對。
- 開工續做：讀三個工人的 progress-L*.md／最後回報 → 第一批全交回 → lv-int cherry-pick＋測試 → 一起判 RISKS → 推 main → 派第二批（L4 前問待決 2）。
- 顯示卡鎖：改 flock `/run/lock/gpu.lock`（與加速監工台對齊；殘鎖整類消失）。舊 `/mnt/d/AI/gpu.lock` 目錄不再用。
- L1 停於 9b021204b（未 push，自測 9/9、突變一次）。明天：補 `npm ci` 後跑既有 test:backend/flows/generate/modes＋gate。監工決定：heartbeat `progress` = L2 送的已跑秒數，L1 改存 `elapsedSec`（不換算百分比；L4 顯示「生成中 m 分」）。
- L3 停於 d10f87a29；實跑驗收監工補跑：FLF K04→K05 過（exit 0、81 格 832×480 16fps、鎖已放、seconds_total 741／sampling 725，比 12-02 早上 276 慢 2.6 倍，疑同時有下載讀寫 D 槽，待查）；I2V 被硬殺中斷（殘鎖 pid 1177，監工已清），明天重跑。殘鎖規則待與加速監工台對齊後回 L3 改。README 誤寫 `.wslconfig memory=21GB`，實為 32GB → 回 L3 修。
- 12-02 晚更新：L2 停於 81c02782b（5/5＋codex 8/8，不自查鎖、exit 4→gpu_busy）；L3 停於 88f8a48b0（flock、README 32GB；鎖兩項驗收工人已跑，監工 S2 後再跑一次＋I2V 實跑）；L1 停於 9b021204b（操作者叫停；剩既有測試＋elapsedSec）。S2（Ubuntu 搬 D 槽）進行中，搬完前任何 wsl -d Ubuntu 都禁止。
- L3 驗收全過（監工實跑）：FLF 81 格 741 s；I2V 81 格 832×480 exit 0 608 s；flock 被占 exit 4、放開可再拿。L3 卡完成待整合。

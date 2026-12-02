# 影片工作台接筆電免費生成 派工表（監工用）

續接語：我是這條線的監工。讀本檔＋`PLAN.md`；工人交回照「驗收」做，不問操作者。操作者 2026-12-02 授權：監工派工、選模型、工人 context 過長自行 compact／clear、整批交回後一起判 RISKS、風險處理完才部署；回報繁中。狀態只寫在 `data.mjs`，改完 `node build.mjs && node check.mjs`，再發布到同一個網址。建議模型：Fable 5.2（監工）。

## 批次
| 批 | 卡 | 狀態 |
|---|---|---|
| B1 | L1、L2、L3 | 進行中（brief：`briefs/L1.md`…`L3.md`） |
| B2 | L4、L5、L6 | 未開始 |
| B3 | L7 | 未開始 |
| — | L8 | 等加速監工台定案 |

## 驗收（每張卡）
1. 讀 FILES／TESTS／RISKS → 讀 diff；回報裡的 `file:line` grep 驗真。
2. 整合處 cherry-pick → `node tests/gate.cjs`＋卡片點名的測試；有畫面的卡在本機 4178 實看。
3. 整批交回後一起看 RISKS，處置寫進 `data.mjs` RISKS。
4. 併入 main；部署一批一次（L7）。
5. 要用顯示卡的步驟先看加速監工台（`local_8df374a3…`）有沒有在跑測試；有就排在它後面。

## 工人
同時最多 4 個；同條線下一張卡 SendMessage 給同一個閒置 session（先 clear）。整合工作區 `D:\Worktrees\Work\lv-int`（detached）：cherry-pick → 測試 → `git push origin HEAD:main`。文件也從 lv-int 提交（D:\Work 共用 index 不乾淨）。

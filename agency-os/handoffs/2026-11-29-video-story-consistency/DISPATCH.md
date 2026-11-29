# 影片工作台：故事片人物一致 派工表（監工用）

續接語：我是這條線的監工。讀本檔；`mcp__ccd_session_mgmt__list_sessions {linked:true}` 看工人；工人交回照「驗收」做，不問操作者。操作者 2026-11-29 授權：監工派工、選模型、工人 context 過長自行 compact／clear、整批交回後一起判 RISKS、風險處理完才部署；回報繁中、金額 NT$。建議模型：Fable 5.2（監工）。

目標：專案頁做「同一組角色連續演出」的故事片時，角色圖真的送進生圖與生影片，流程每一步有可見回饋。
來源：監工 2026-11-27／29 在 video.aware-wave.com 實際開專案走流程（專案「實測｜深夜的塔羅牌」，線上保留）；WORKLOG 2026-11-29（續4）。

## 批次

| 批 | 卡 | 內容 | 模型 | 狀態 |
|---|---|---|---|---|
| 0 | — | 生成檔全部 503（`shared/adapters.js:163`）＋許可偶發失敗（`backend/main-system.cjs:290`） | 監工 | main `ef7bbfc0e`；2026-11-29 05:49Z 起部署 video-workbench（`DEPLOY_HOLD_OVERRIDE=1`，橫幅維持暫停） |
| 0 | — | 多張參考圖（Gemini 6／Veo 3.1 3） | 前一段 | main `a4c29f2f5`；未對真供應商實測 → 部署後監工實測 |
| 1 | W1 | 專案角色帶入「我的角色」、分鏡綁角色、角色描述進提示詞、AI 輔助回饋 | Opus 5.5 | 驗收過；併入 main（`c3d1cd3ac`） |
| 1 | W3 | 角色頁：風格鈕看不到字、風格清單與專案同一份、下拉改按鈕、假表頭 | Sonnet 5.5 | 驗收過；併入 main（`937d9d4b6`＋`dacbac2ad`） |
| 1 | — | 批 1 部署＋線上實走 | 監工 | 06:29:12Z complete，deployed `ba2827f8b`，healthy，smoke 全 OK。線上：角色頁 0 個 select、115 風格、選剪紙後主圖為紅色剪紙風；「AI 生成設定圖」預填名稱與設定；專案「從我的角色帶入」小夜 → 名稱、設定、1 張圖一次帶入；`noAi` 0 處 |
| 2 | W2 | 讓這鏡動起來：用角色圖直接生（Gemini／Veo 3.1）、秒數照鏡頭、卡片上的進度、鏡頭數 2／3 | Opus 5.5 | 驗收過；併入 main（W2 `c8224e5d6`） |
| 2 | W4 | 生圖標價 NT$6.08 對實扣 NT$0.62–1.36；影片 job `costUsd` 為空（可能沒記帳）；素材庫同圖兩筆 | Opus 5.5 | 驗收過；併入 main（W4 `5686b6935`）。影片有記帳，只是 GET 沒回欄位 |
| 2 | — | 批 2 部署＋線上實走 | 監工 | 10:26:52Z complete，deployed `4e8f82849`。兩排按鈕、秒數、總價、標價 NT$2.24 皆生效；Gemini 6 秒 `8c3d7ed6`、Veo 3.1 8 秒 `aeb523d9`（2 張角色圖）succeeded |
| 3 | W5 | 接上一鏡：上一鏡影片最後一格當這一鏡第一格 | Opus 5.5 | 驗收過；併入 main（`e3e52d508`）；未部署 |
| 3 | W6 | 一致性比對也比影片：方案 `briefs/W6-plan.md` | Opus 5.5 | 收下（`2b5d3284c`） |
| 3 | W7 | 一致性比對也比影片：實作（卡在 `briefs/W6-plan.md` 後半） | Opus 5.5 | 驗收過；併入 main（`199b761b5`） |
| 3 | W8 | 用角色圖生影片：開頭不可出現參考圖與黑邊（Veo 3.1 實測缺陷） | Opus 5.5 | 驗收過；併入 main（`a3fa6e38d`） |
| 3 | — | 批 3 部署＋線上實走 | 監工 | 第一次 11:1xZ 被部署鎖拒絕（另一 session 的 next-admin 部署）；重跑 11:28:38Z complete，deployed `1fca08d76`。接上一鏡：鏡頭 4＝鏡頭 3 最後一格＋來源標示 ✓。一致性比對：無核准版 → 先存 r1 → 報價「6 組（4 個鏡頭，分 1 批）約 NT$3.16」→ 每鏡列中段／結尾結果 ✓。Veo 3.1 重測 `b9a05f2d`：開頭設定圖與黑邊消失 ✓，但畫風變實拍 ✗ → W9 |
| 4 | W9 | 用角色圖生影片：畫風照專案風格（風格句排最前，不丟參考圖的質感） | Opus 5.5 | 派出（線P） |

同線同檔不並行：W1 → W2 同一個 session（先 `clear_session`）。工人 worktree 由 app 建。brief 在 `briefs/`，派工訊息只指向檔案。

## 驗收（每張卡）
1. 讀 FILES／TESTS／RISKS → 讀 diff；回報裡的 `file:line` grep 驗真。
2. 整合處 cherry-pick → `node tests/gate.cjs`＋卡片點名的測試；有畫面的卡在本機 4178 實看。
3. 整批交回後獨立一步「一起看 RISKS」：會出錯貨／沒實看／main 紅 → 當輪處理；要改別的系統 → 掛下一張卡；理論性 → 記一行。結果寫本檔。
4. 併入 main（detached worktree → `git push origin HEAD:main`，D:\Work 共用 checkout 不動）；`clear_session` 工人；派下一批。
5. 部署一批一次：`sg-deploy.sh video-workbench`，之後監工在線上照「資產→角色→加入素材庫／帶入→專案→分鏡→生畫面→動起來」實走一遍。

## RISKS 紀錄
### 批 0（2026-11-29）— 已部署、已線上實走，兩項風險都關閉
- 部署：`sg-deploy.sh video-workbench` 05:52:48Z complete，容器 healthy，smoke 全 OK，deployed commit `3be932424`；橫幅 `DEPLOY_HOLD` 以 override 略過，只限 video-workbench，next-admin 未部署。
- 生成檔 503：線上 `/generated/b1491399…png` 200；專案頁鏡頭圖、素材選擇器縮圖都顯示。
- 多張參考圖對真供應商：Gemini Omni 送 3 張（`task: "reference_to_video"`）→ job `3ba1e88a` succeeded，8 秒。Veo 3.1 的 `reference_images` 未實測（NT$51，等 W2 接上按鈕後一起測）。
- 線上重走結果（專案「實測｜深夜的塔羅牌」）：角色頁建「小夜」＋主圖 → 加入素材庫 → 專案角色「從素材庫選擇」→ 鏡頭 2 綁角色後生畫面，請求帶 1 張參考圖（先前 0 張），臉與髮型照主圖；Runway 讓這鏡動起來 5 秒 succeeded（幾乎不動，畫風完全保留）；Gemini 3 張參考圖 8 秒（人物全程一致、動作多，畫風偏立體紙雕，不是平面剪紙）。抽格圖在監工 scratchpad，未入庫。
### 批 4（進行中）
- R15 W8 的開頭句讓 Veo 3.1 丟掉畫風（剪紙專案生出實拍，job `b9a05f2d`）→ W9；部署後先用 Gemini 測（約 NT$13），再測一支 Veo 3.1（NT$51）。
- R16 一致性比對的理由文字出現內部流水號（「與場景2相同畫面」），使用者看不懂是哪一格 → 小事，掛 W9 之後的收尾卡。
- 累計實測花費約 NT$155（至 2026-11-29 19:40）。

### 批 3（2026-11-29）— W5＋W7＋W8，一起看過
- R9 結果：開頭修好；副作用見 R15。
- R12 三張卡都沒有 Codex（額度鎖到 20:18）→ 書面自審＋W5／W7 守衛突變＋監工讀 `backend/video-frames.cjs` 全文；`ORACLE_WAIVED`。
- R13 W7 頁面未在本機走過 → 部署後線上走一次。
- R14 W7 的格進主系統素材帳冊（每格一列、成本 0）→ 接受。
- R9 Veo 3.1 角色圖路：第 0–2 秒是角色設定圖本身＋黑邊（job `aeb523d9`）→ W8；修好前每支 NT$51 有 3 秒不能用。
- R10 W5 無 Codex（額度鎖到 20:18）→ 書面自審＋守衛突變＋監工讀取格路由；`ORACLE_WAIVED`。
- R11 W6「取中段＋結尾 2 格」→ 監工看四支實測片抽格，人物兩處皆可見；接受。
- R5 關閉：Veo 3.1 `reference_images` 對真供應商成立。

### 批 2（2026-11-29）— W2＋W4，一起看過
- R6 用角色圖生影片的 job 沒有 `link.from`；執行中改綁角色，完成的影片仍放上鏡頭 → 60–120 秒的窗口，卡片此時顯示生成中；記錄不開卡。
- R7 生圖品質 auto → 固定 `medium`（`backend/generation-policy.cjs` `IMAGE_QUALITY`；按鈕 US$0.07＝NT$2.24）→ 線上實扣 NT$0.62–1.36 表示 auto 原本就在 medium 以下；一個常數可改回；已告知操作者。
- R8 既有素材庫重複筆不清 → 卡片規定，接受。
- R5 Veo 3.1 `reference_images` → 本批部署後實測。
- 整合處全綠：gate ok＋7 支 node 測試＋3 支瀏覽器測試。

### 批 1（2026-11-29）— W1＋W3，一起看過
- R1 名稱是別人姓名的子字串會綁錯（只有「阿明」、鏡頭寫「阿明媽媽」）→ 鏡頭卡可點掉；記錄不開卡。
- R2 舊專案已綁角色的鏡頭重新生圖多一行「角色：」→ W1 的目的，接受。
- R3 W3 補充一行未再跑 Codex → 監工讀 diff（`esc()` 包住的預設文字），接受。
- R4 verify-build-gates 324/325 → linked worktree 的 `check-claude-sync`，非產品問題。
- R5 Veo 3.1 `reference_images` 未實測 → W2 接上按鈕後測。
- 監工本機 4192 實看兩張卡的畫面，皆符合。整合處：`D:\Worktrees\Work\bold-hertz-da06b9`（線P 的工作樹）。

### 批 0 重走新發現
- 重走新發現（已併入卡片）：角色頁主圖不是剪紙風（風格被「預設（寫實）」蓋過；W3 第 2 項）；「延伸生成」五塊黑底看不到字、「AI 生成設定圖」不帶入已填的角色設定（已補給 W3）；素材庫同一張圖出現兩筆（生成結果＋加入素材庫）→ 掛 W4 一併看；影片 job 的 `costUsd` 交回時為空 → 掛 W4 查。

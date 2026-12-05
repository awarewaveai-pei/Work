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
| 4 | W9 | 用角色圖生影片：畫風照專案風格（風格句排最前，不丟參考圖的質感） | Opus 5.5 | 已部署（`64570864a`），未線上重測 |
| 5 | W10 | 接 Seedance 2.0 Mini／Kling 4.0 Flash（Replicate、有聲）＋特色價錢規則；Kling 3.0 Omni 操作者改「不接」（`--resume` 0 輪失敗 → 監工自己拿掉） | Opus 5.5（SDK US$3.74） | main `211d7890b` |
| 5 | W11 | 實測紀錄頁加「故事片・剪紙風／真人風」兩組＋破框結論改正 | Sonnet 5.5（SDK US$0.52） | main `bacadea25`＋說明改正 `41811907e` |
| 5 | — | 批 5 部署＋線上實走 | 監工 | 2026-11-29T18:44:03Z complete，deployed `41811907e`，healthy，smoke 全 OK。線上：每個鏡頭兩排都有 Seedance 2.0 Mini／Kling 4.0 Flash 與價錢；鏡頭 2「用角色圖直接生」Seedance 4 秒 job `3005a6ed` succeeded，實扣 US$0.36＝標價 NT$11.5，剪紙風、人物一致、有音軌 |

同線同檔不並行：W1 → W2 同一個 session（先 `clear_session`）。工人 worktree 由 app 建。brief 在 `briefs/`，派工訊息只指向檔案。

## 驗收（每張卡）
1. 讀 FILES／TESTS／RISKS → 讀 diff；回報裡的 `file:line` grep 驗真。
2. 整合處 cherry-pick → `node tests/gate.cjs`＋卡片點名的測試；有畫面的卡在本機 4178 實看。
3. 整批交回後獨立一步「一起看 RISKS」：會出錯貨／沒實看／main 紅 → 當輪處理；要改別的系統 → 掛下一張卡；理論性 → 記一行。結果寫本檔。
4. 併入 main（detached worktree → `git push origin HEAD:main`，D:\Work 共用 checkout 不動）；`clear_session` 工人；派下一批。
5. 部署一批一次：`sg-deploy.sh video-workbench`，之後監工在線上照「資產→角色→加入素材庫／帶入→專案→分鏡→生畫面→動起來」實走一遍。

## 續接點（2026-12-03，最新）
- 監工台頁面 https://claude.ai/artifact/HfkHz7w5VaimErKup3UqGL （slug 86fb2977-9e72-4d89-90e8-3c19adcdfbf1）：狀態只改 `data.mjs` → `node build.mjs` → publish_files 同 slug。
- 批 8 進行中（P0 session `local_4bb183de…`）：生圖標價照實扣、花錢前確認改頁面內、快速輸出鏡頭取影片與旁白較長者。
- 操作者 2026-12-03 決定：R42 付費重跑、運鏡能力表付費實測**不跑、不再提**；R43／R45 維持「未實測」。
- 12-03 實測花費：批 7 付費 NT$81＋P0 小額 NT$3.6＋Kling 4.0 30 秒 NT$151（累計見下方各續接點，未重新加總）。

## 2026-11-30 14:30 鏡頭之間轉場上線
- 四層：頁面 `shared/episode-spine.js quickRenderJobs`（W17 `b8bffac50`）→ VW quick-render.cjs → next-admin quick-render route（`9eb76e62b`，next-admin 部署 `c00cae188` 06:19Z）→ video-service `_xfade_scenes`（`7fff2b589`，05:35Z）。線上快速輸出 job `0b831ff9`（無片頭片尾、溶解）：鏡頭 1→2 在約 4.5 秒交叉溶解 ✓，片長 16.4 秒不變。W17（⑤ 設片頭片尾）已部署 `b8bffac50`。

- 審片「畫面凍結」：`49898bf03` 停最後一格造成 0.5 秒停格（審片 freezedetect d=0.5）→ `7ef895a6c` 影片短於旁白 ≤1.25 倍時放慢補足，超過才停格；video-service 06:55Z 部署。快速輸出 job `3bd8a65c`：freezedetect＋blackdetect 0 次。

## 續接點（2026-11-30 13:30，context 滿，最新）
- 剛做：鏡頭之間套用轉場（video-service `7fff2b589` `_xfade_scenes`；三層傳遞 `9eb76e62b`：VW quick-render.cjs、next-admin quick-render route、video-service `_validate_bookends`）。部署三服務背景進行中；部署完 → 專案「實測｜深夜的塔羅牌」按「快速輸出」（16:9、繁中女聲、溶解、免費）→ 抽格看鏡頭 1→2（約 4.1 秒）是否溶解。
- 待操作者：Replicate 儲值（402）→ 重跑鏡頭 1「從這張畫面開始·Seedance 2.0 Mini」驗剪紙風（frame 路修正 `6370a2a8a`）。
- 操作者問題待答：片頭／片尾在哪設（專案「快速輸出」對話框有片頭／片尾按鈕；網站預設在 sites）；快速輸出長鏡頭被旁白剪短（提議改成取影片與旁白較長者，未做）；30 秒需 Seedance 2.5／Kling 4.0（未接）。
- 未做：生圖標價（flare 實扣約 NT$0.64 對標 NT$2.24）、批次生成原生 confirm、WORKLOG 未記 2026-11-30 下午（正式流程、接縫、轉場三批）。

## 續接點（2026-11-29 20:00，監工額度用完時停在這裡）
- W9 `c478a1cce` 已驗收、併入 main（`64570864a`）、**已部署**：`sg-deploy.sh video-workbench` 11:56:55Z complete，healthy，smoke 全 OK，容器內 `story-cast.js` 含 `Art style:`。
- **未做**：線上重測畫風。順序：專案「實測｜深夜的塔羅牌」鏡頭 2 →「用角色圖直接生」→ 先 Gemini Omni（約 NT$13），抽格看是否剪紙風；對了再測 Veo 3.1（NT$51）。抽格法：主機容器內 ffmpeg `fps=1,scale=480:-1,tile=4x2`，檔在 `/data/orgs/39ad4149-…/generated/`。
- 未開卡：R16 一致性比對理由文字的內部流水號；素材庫既有重複筆；角色頁剪紙主圖畫成整張場景（非乾淨立繪）。
- 兩個工人 session 閒置（線P `local_f2091c26…`、線C `local_fa16d43b…`）。整合處 `D:\Worktrees\Work\bold-hertz-da06b9`＝main。本檔這一段與批 4 列的更新尚未 commit（D:\Work 工作區）。
- 累計實測花費約 NT$155。
- 2026-11-30 操作者取消「不用中國模型」、要有聲音。監工直呼 Replicate（未經工作台）鏡頭 2 同兩張角色圖、5 秒、720p：Seedance 2.0 Mini（剪紙、人物一致、最佳）、Kling 3.0 Omni（剪紙背景、人物偏立體、近景）、Kling 4.0 Flash（人物一致、動作好、無剪紙風；US$0.094/s）、Seedance 2.0 Fast（把風格參考圖當牆上掛畫、兩側黑 ✗）。四支皆有 aac 音軌。檔在 `D:\tmp\video-story-test\sound-test\`；prediction id 在 `runs.json`。實扣（操作者貼 Replicate 帳單）：Mini US$0.45、Kling 4 Flash 0.47、Seedance Fast 0.75、Kling 3 Omni 1.13（5 秒）→ 每秒 Mini 0.09／Gemini Omni 約 0.072。本輪 NT$90，累計約 NT$245。同提示詞 Gemini Omni 5 秒（直呼 Interactions API，`sound-test/gemini-omni.mp4`）：照描述最準（開窗、星星飄出）、人物一致、有聲，但畫風是柔和插畫＋少量剪紙裝飾，非紅色剪紙；usage 32419 tokens ≈ US$0.36（NT$11.5）。累計約 NT$257。
- 真人風（`D:\tmp\video-story-test\real-test\`）：flux-kontext-pro 把小夜立繪轉真人照（`ref-real.png`）→ 同鏡頭 2、1 張圖、5 秒：Gemini Omni 最佳（真人、照描述、人物一致、有聲，約 NT$11.4）；Kling 4.0 Flash 真人一致但開頭照抄立繪姿勢、最後一秒跳成背影換鏡（NT$15）；Seedance 2.0 Mini **拒絕真人臉參考圖**（E005 flagged as sensitive）→ 真人風不能用 Seedance。Replicate 餘額 < US$5（429 限流訊息）。累計約 NT$285。

## 批 6（2026-11-30）
| 卡 | 內容 | 模型 | 狀態 |
|---|---|---|---|
| W12 | 影片模型只留 Gemini／Seedance 2.0 Mini／Kling 4.0 Flash；Runway、Luma、Veo 3.1、Veo 3.1 Fast 全刪（含破框：操作者「破不了框就不留，之前有紀錄」） | Opus 5.5 SDK US$9.13（前兩次派出在動手前停掉：操作者兩度改範圍） | main `0979b4114`＋監工改比較頁速度為實測 `957d7a73f`；VW 部署 2026-11-29T19:40:15Z complete，healthy。線上：生成器只三顆、專案鏡頭卡只三個（從這張畫面開始＝Seedance、Kling）、破框只 Seedance NT$14.4／Kling NT$15＋生成音效／無聲 |
| W13 | 破框實測：兩張照片（小夜主圖、重新生成的拿鐵照；11-15 原拿鐵照已不在）× Gemini／Seedance 2.0 Mini／Kling 4.0 Flash，直呼 API | Opus 5.5 SDK US$0.89（找照片停下）＋US$2.18 | main `ef89913aa`（實測紀錄頁 6 列＋`public/guides/breakout-2026-11-30.jpg`）。結果：Gemini 兩張都衝出（小夜那支最乾淨；但非第一格，破框工具選不到）；Seedance 兩張都衝出但重畫愛心／導覽列（工具的鎖定還原能否蓋回待頁面實跑）；Kling 兩張都沒衝出。模型費約 NT$81.5 |

| W14 | 破框鎖定還原（重畫介面不算主角）；破框模型＝Gemini／Seedance 2.0 Fast／Seedance 2.0 Mini（Kling 拿掉）；每顆按鈕標價；實測紀錄補齊 | Opus 5.5 SDK US$9.71 | main `7855ab36d`。監工補 `1e3895104`：破框每模型特色說明（BREAKOUT_NOTES）、貼文愛心實心紅（操作者）、提示詞要主角手上的東西不消失（線上片最後塔羅牌不見）。VW 部署 2026-11-30T01:13:11Z healthy；破框清單＝Gemini NT$11.1／Seedance Mini NT$14.4／Seedance Fast NT$24.0。修前修後（同一支片離線重跑）：頭像、愛心、導覽列每格都是工具版。**未做**：線上再跑一支（Chrome 斷線、內建瀏覽器未登入） |

| W15 | 結果視窗按鈕依資料顯示；破框「重新生成」回破框工具；複製後備；檢視任務捲到視窗 | Opus 5.5 SDK US$5.27 | main `dd395fd16`；VW 部署 2026-11-30T02:04:35Z healthy。線上（內建瀏覽器）破框兩支只剩 4 顆可見：複製提示詞（剪貼簿被拒時跳出已選取文字的視窗 ✓）、重新生成（回破框工具、照片還原 ✓）、複製連結、送審與投遞 |
| W18 | 轉場長度 0.5／1／1.5／2 秒（預設 1、舊集數 0.5）＋轉場不得長於片頭片尾；路線圖 `ROADMAP.md` | Opus 5.5（side session，訂閱） | main `a28a581b9`；VW 部署 2026-11-30T07:57:36Z healthy。線上快速輸出溶解 1 秒（免費）：第 7 版 16.4 秒，freezedetect 0、硬切 0、3 個接縫約 1 秒溶解。路線圖操作者版 https://claude.ai/artifact/LX2zpbvUVWB7wDX5QFEkEe ；付費實測項等操作者決定 |
| W16 | 提示詞全文顯示在成品下方＋複製；素材庫看得到提示詞 | SDK 餘額不足（US$0.92、無改動）→ 操作者「用訂閱直接做」，監工做 | main `001343c4d`；VW 部署 2026-11-30T02:32:05Z。線上：破框結果視窗下方「提示詞」全文＋複製 ✓；素材庫預覽同一支有提示詞＋複製 ✓。607bf4fa 仍顯示「編輯片頭」（操作者先前按過、已連到一集，W15 RISK 已述）。操作者要求部署時一併部署其他 session 的：next-admin 2026-11-30T02:38:22Z complete，deployed `001343c4d`（含其他 session 的 F3 `832bfb50e` 與 bot 提交），healthy，smoke 全 OK |
| 接縫／轉場／凍結 | 正式流程測試（F1–F5）後：鏡頭不 loop 不閃黑、鏡頭之間轉場、短片放慢不凍結 | 監工 | main `49898bf03`、`7fff2b589`、`9eb76e62b`、`7ef895a6c`；VS／VW／NA 部署；線上 job `0b831ff9`／`3bd8a65c` 鏡頭間溶解、freezedetect 0。WORKLOG 2026-11-30 補記（12-03） |
| W17 | ⑤ 片頭與動畫直接設片頭片尾＋轉場，快速輸出／一鍵成片帶入同一份 | Opus 5.5 | main `b8bffac50`；WORKLOG 2026-11-30（續6） |
| Kling 30 秒 | Kling 4.0 Flash 一次 30 秒、照時間點切 4 段（session-2 直呼 fal） | 付費 NT$151 | 6.9／13.9／22.9 秒切（要求 7／14／22）；人物一致；剪紙只到背景。檔 `D:\tmp\video-story-test\kling4-30s\` |

### 正式流程實測（2026-11-30，操作者「我要最正式的測試」，全程在工作台頁面上操作）
資產→角色 小夜選剪紙＋「AI 生成設定圖」（job `998da0ec` 實扣 NT$0.72，紅色剪紙全身、乾淨背景）→ 拿掉舊插畫圖、儲存、加入素材庫 → 專案角色換圖 → 批次生成 4 張鏡頭畫面（實扣共約 NT$2.55，全部只用新角色圖，紅色剪紙一致）→ 4 鏡「從這張畫面開始」Seedance 2.0 Mini（`11937150`、`12cbc627`、`0772ed1a`、`bb1a6fd1`，共 NT$51.8）→ 快速輸出 16:9、繁中女聲、溶解轉場（`5e36c59c`，免費）→ 成片 16.4 秒 1920×1080，配音＋燒字幕。另：換圖前送出的鏡頭 1（`ce19177a`，舊兩張圖）NT$11.5 作廢。
- F1 專案角色已有參考圖時，「從我的角色帶入」不換圖（按了沒變化）；要先手動刪舊圖再帶入。
- F2 鏡頭 3 第一次被 Seedance 拒：英文原文「output audio may be related to copyright restrictions」直接顯示給使用者；重按一次就成功、沒扣錢 → 該進白話錯誤對照表（同 E005）。
- F3 鏡頭 1、2 的影片從第一格的紅色剪紙漸漸變成黑髮、米白毛衣的立體動畫；鏡頭 3、4 全程剪紙 → 「從這張畫面開始」的提示詞仍把畫風放最後（W9 只改了角色圖路）。
- F4 生圖按鈕標 NT$2.24／張，實扣約 NT$0.64（W4 已知：標價取 medium 上限）。
- F5 批次生成用瀏覽器原生 confirm 視窗問費用。
- 處理（main `6370a2a8a`，VW 部署 2026-11-30T04:01:26Z healthy）：F3 修（frame 路提示詞風格放最前、整支保持第一格畫風）；F2 修（Seedance 版權拒絕改白話）；F1 撤回（監工測試時點到側欄同名按鈕，程式每次重讀角色、帶入整組換圖）；F4、F5 未修（F4 要先實測 flare 低／高畫質價；F5 功能正常）。F3 線上重跑鏡頭 1（job `d24ca612`）**被 Replicate 402 擋：餘額不足**，未驗。成片在內建瀏覽器第一次顯示「格式錯誤」，重新載入播放器即可播（檔案 H.264/AAC 正常）。
- 接縫（操作者「很像又跑到上支片的頭，還閃爍」）：根因 `video-service/pipeline.py` 鏡頭影片 `-stream_loop -1`＋每鏡頭尾淡到黑 0.3 秒；影片比旁白短就跳回自己第一格再變暗。修 `49898bf03`：影片放一次後停在最後一格（tpad clone），影片鏡頭不淡黑；靜圖不變。video-service 部署 2026-11-30T05:01:55Z（新映像內 78 測試 OK），重做快速輸出 job `e6528a2b`：鏡頭 1→2 接縫停格後直接切，無跳回、無變暗。「溶解」轉場目前只用在片頭／片尾，鏡頭之間是直接切。

### 批 6 RISKS
- R32 W14 線上重跑（內建瀏覽器，job `607bf4fa`，US$0.45＝標價 NT$14.4）：頭像「A」、實心紅愛心、「個讚」、文字每格都是工具版 ✓；塔羅牌全程在手上 ✓；小夜從照片牆破洞走出來 ✓。主角腿經過的導覽列格子照影片（首頁圖示變實心、多進度條），屬已知取捨。Gemini、Seedance 2.0 Fast 尚未經工具實跑。
- R25 next-admin 端（比較頁、實測紀錄頁、價目、內容產線清單）未上線：主機 `DEPLOY_HOLD`（橫幅 R3）擋住 03:00 自動部署；舊 next-admin 的內容產線仍認得 Runway 等 id，直到下次部署。
- R26 Seedance 靜音價沿用有聲價（未實測）。
- R27 沒有 Gemini 金鑰時預設換 Seedance（不收真人角色圖，被拒不扣錢）。
- R28 `scripts/storyboards-0.js` 範例提示詞仍寫「Runway Gen-3」：給外部工具的範例文字、受分鏡靈感雜湊基準保護 → 不改。
- R30 W13 直呼 API，沒經破框工具的鎖定還原 → 2026-11-30 破框頁實跑 Seedance＋小夜（job `159f9465`，US$0.45＝標價 NT$14.4，有聲）：小夜第 60 格起越過按讚列、第 119 格近景蓋滿 ✓；但工具**沒有蓋回**模型改掉的介面：第 30 格起頭像換成她的臉、愛心變紅、底部導覽列圖示換了、多一條進度條 ✗ → 破框鎖定還原對 Seedance 不夠，待開卡。
- R31 W13 有 3 支在建立時被 Replicate 429（餘額 < US$5）擋下、未扣錢，工人間隔 15 秒重送（非生成失敗重試）→ 接受；儲值仍待操作者。
- R29 W12 第 2 輪 Codex 額度用完（至 12/01 05:51）→ 書面自審＋突變（舊無聲破框草稿保持無聲）；`ORACLE_WAIVED`。

## 批 7（2026-12-03）路線圖 P0 六項（`ROADMAP.md`）
監工兼工人（side session，訂閱）。操作者：「先做，但不花大錢測試」→ 每項最多一次最便宜付費、整批 ≤ NT$100。實花約 NT$3。

| 卡 | 內容 | 狀態 |
|---|---|---|
| P0-G1 | 一鍵成片改在主機跑（`backend/auto-run.cjs`，每 10 秒＋每次 PUT /state 推一步），關頁不停；頁面只留素材補位與草稿 | main `f5a6b76f6`。線上：關頁後主機把卡住的渲染標成停止（含原因、jobId）；按「從這裡繼續」由主機跑完 → job `9eff080c` succeeded、`autoRun.status=done`、成品進 outputs |
| P0-A1 | 動起來可「接上一鏡」（上一鏡最後一格當第一格） | 同 `f5a6b76f6`；付費實測等 Replicate 儲值 |
| P0-B2 | 影片模型依畫風自動選 | 同 `f5a6b76f6`；付費實測等 Replicate 儲值。筆電 lastFrame 模型不進自動選（需 endFrame） |
| P0-C1／A2 | 運鏡、景別、接法按鈕；AI 分鏡填入（只收已知值，第一鏡無接法） | `f5a6b76f6`＋`497d441b2`。線上 AI 分鏡呼叫一次（Gemini 文字 < NT$1）各鏡有值 |
| W19（E1＋E2） | 快速輸出／一鍵成片加素材庫配樂＋保留鏡頭原聲（VW → NA → VS） | `7a34e8078`＋`497d441b2`；live fix `bfca5a426`（無限 apad 讓 ffmpeg 隨機卡死 → 每段聲音收在鏡頭長度＋300 秒上限）。線上成品 16.4 秒：有音軌、0.3 秒以上無聲段 0（配樂墊滿）、結尾淡出 −38.7 dB、freezedetect 0 |
| W20／B1 | 角色三視圖＋表情表；近景帶表情表、遠／中景帶三視圖 | `68fdda5ad`＋`497d441b2`；live fix `bfca5a426`（第二個結果視窗蓋掉第一張 → 兩張直接落到卡片）。線上：小夜兩張都存好、進 references（約 NT$2.6） |
| — | live fix：停住的一鍵成片讓專案頁整頁空白（`STOP_STEP` 隨舊區塊被刪） | `dbca4e1c8`；gate 加「頁面用到的大寫常數必有宣告」，突變紅→綠 |
| — | 部署 | VS 04:52Z（`497d441b2`）、NA 04:58Z、VW 05:06Z；fix：VS 05:35Z、VW 05:39Z（`bfca5a426`）、VW 05:53Z（`dbca4e1c8`）。皆 healthy、smoke OK；一次 CI 未綠被拒（flaky 計數測試，重跑綠） |

| R42 | 圖為外觀唯一來源＋角色頁重寫按鈕＋運鏡能力表／後製運鏡／立體運鏡建議＋每支人物檢查 | main `985b80303`，VW 部署 11:12Z（smoke 全 OK）；NA 自 05:13Z 後無改動未重部署。線上容器用同一組函式＋線上資料免費走：Seedance Mini「環繞」→「需要立體視差…需實測」、「左右搖」→ 後製運鏡、「推」→ 實測做得到；小夜有圖且描述含外觀字 → 提示行會出現；重寫按鈕價 US$0.021（≈NT$0.7）。瀏覽器實看未做（Chrome 擴充未連、內建瀏覽器未登入） |

### 批 7 RISKS
- R33 部署前開著舊版頁面的人存檔會 409（revision 不同），重新整理即可 → 接受。
- R34 部署前已在跑的一鍵成片沒有 owner，要頁面開一次才被主機接手 → 接受（只影響當時那幾趟）。
- R35 素材補位（stock fill）與草稿步驟仍要頁面開著；其餘步驟主機跑 → 記一行，下一輪路線圖。
- R36 Gemini 不是首格模型：A1「接上一鏡」只給支援首格的模型。
- R37 運鏡句子對各模型的效果未實測（操作者禁 10×3 測試）。
- R38 「從這裡繼續」走 runPatch，與頁面同時改同一集時以後到者為準。
- R39 `tests/backend.cjs:244` 檔數 20 對 19 偶發（CI 重跑綠）→ 待修 flaky。
- R40 付費驗證 2026-12-03 07:56–08:04Z（操作者核准上限 NT$120，實扣 US$2.54 ≈ NT$81；06:28Z 首送 402 停，儲值後重跑）。以專案「實測｜深夜的塔羅牌」的資料＋線上頁面的同一組函式（`autoMotion`／`motionJob`／`shotImageJob`）送出，job 不掛到鏡頭（`link.step=p0-paid-*`），成品與抽格在 `D:\tmp\video-story-test\p0-paid\`：
  - A1 接上一鏡 ✓（`009e9e3f`，Seedance Mini 5 秒 NT$14.4）：第一格＝鏡頭 2 最後一格（SSIM 0.70，對無關畫面 0.09），窗簾、窗、星星接上，小夜走進畫面；有 aac 原聲。
  - B2 依畫風選模型 ✓（剪紙→Seedance Mini、寫實→Gemini Omni 角色圖路線）：寫實那支 `c064d360`（NT$9.4）人物一致、照描述星星飄出，但質感偏 3D 擬真、非照片級。
  - B1 三視圖／表情表 ✓：參考圖順序近景＝主圖、表情表、三視圖；遠景＝主圖、三視圖、表情表。近／遠景畫面（各 NT$1.4）臉、毛衣花紋、褲子、球鞋都對得上；遠景角色圖影片 `24dde355`（NT$11.5）全身一致。
  - C1 運鏡 △：推（`5243e1eb`）有推近、左右搖（`d1a475e1`）實際是推近加小幅橫移、環繞（`c1e63138`）沒有環繞而是推近；各 NT$14.4。**推與環繞的人物第 1 格後變成黑髮米白毛衣**（左右搖沒變）。原因：專案角色描述寫「黑色齊肩短髮，穿著米白色寬鬆毛衣，整體以紅色剪紙風格呈現」，畫面卻是全紅剪紙，Seedance 有時照文字改人。第一次「推」被 Seedance 以聲音版權拒絕、未扣錢，重送一次。→ R42。
- R42 角色描述的外觀（髮色、衣服顏色）與角色圖不一致時，從畫面開始的影片會照文字改人（C1 兩支）。不是運鏡程式的錯；要嘛描述跟著圖改，要嘛「從這張畫面開始」時描述只留身分不留外觀 → 待操作者決定方向後開卡。「環繞」「左右搖」Seedance Mini 做不到，運鏡按鈕要不要標「此模型效果有限」同一張卡一起決定。
- R41 Codex 額度至 12/01 05:51 鎖住期間做的審查 → 書面自審＋突變；`ORACLE_WAIVED`。
- R42 已處理（2026-12-03，操作者「都按最高規格」）：圖生影片提示詞不帶有圖角色的外觀字（`shared/story-cast.js` motionPrompt），純文字路線照舊；角色頁有圖＋描述含外觀字 → 提示一行＋「從角色圖重寫外觀描述」（標價、按了才跑，存檔要再按儲存）；舊資料不改，`tests/r42-camera.cjs` 用小夜原描述驗。
- R43 人物檢查（Gemini Flash-Lite 看片＋參考圖，每支約 US$0.001，併入影片費）**門檻未用 6 支實測片驗證**：免費像素法（直方圖／SSIM）已在 6 支上證明分不出走樣（數字在 `backend/person-check.cjs` 開頭註解），改用模型判斷；模型判斷本身要付費驗一次 → 付費清單。
- R44 後製運鏡（推／拉／左右搖／上下搖／緩慢推近）放大最多 1.15 倍，畫面略軟；輸出解析度＝原片，不降。模型實測做得到的運鏡（Seedance Mini「推」）不走後製。
- R45 環繞／升降／跟拍沒有任何模型實測做得到 → 頁面顯示「需實測」、不建議模型；Kling／Gemini 能力表待付費實測填。
- R46 「從角色圖重寫外觀描述」用 gpt-5.4-mini（`video.script` 價），只改草稿、不自動存。
- R47 鏡頭文字本身的外觀字（例：鏡頭 3「米白毛衣」）仍會進影片提示詞 → 不自動刪（是使用者寫的劇情），列下一輪。
- R48 偏離 brief：後製運鏡做在 VW（`backend/post-camera.cjs`，影片落地前），不是 VS；能力表放 VW `generation-policy.cjs`（模型清單本來就在這）。

## 批 8（2026-12-03）價格、確認框、鏡頭長度（操作者核准，不做付費測試）

| 卡 | 內容 | 狀態 |
|---|---|---|
| F4 | 生圖按鈕價＝實測每張成本：`backend/provider-cost.cjs` `IMAGE_RUN_ESTIMATE`（token 數：底 250 出圖 token＋每張參考圖 1550 圖片輸入 token）由計費用的 `imageUsd` 算價；`shared/paid-price.js` 依 `data-paid-refs` 加參考圖價，標「約」；批次、定裝照總價同一來源 | main `9378001a2`（合併 `a475d7caa`） |
| F5 | 批次生成、一致性比對改頁內確認框 `VideoWorkbench.confirmSpend`（張數、NT$ 總價、「確定生成」「取消」，焦點在取消，主題 token）；花錢前不再有瀏覽器 `confirm()`（gate `tests/b8-spend-confirm.cjs` 擋） | main `9378001a2`（合併 `a475d7caa`） |
| F3 | 快速輸出每顆鏡頭＝max(影片長, 旁白長)，影片上限 15 秒；字幕、轉場位置、總長檢查跟著走。VW 送 `shotLength: "longer"` → NA 驗 VS `/health` `shot_length` 才送 → VS `render_video_multiformat`；其他呼叫者（文章影片、舊單比例路徑）不變 | main `9378001a2`（合併 `a475d7caa`） |
| F6 | 監工線上實走：「批次生成」兩顆按鈕標約 NT$0.24／張（0 張參考圖），確認框總價按各鏡頭算 → 按鈕與確認框改用同一份鏡頭清單＋`paid-price.js` `batchUsd`，按鈕顯示「約 NT$x（N 張）」；改描述即更新；沒有可生成的鏡頭不標價 | main `89481b168`，VW 14:29Z（`3e415c60b`）。線上：4 鏡×1 參考圖＝約 NT$2.55（＝確認框） |
| F7 | 快速輸出狀態列寫「一鍵成片進行中」→ `autoRun.kind`（quick／oneClick）照按的那顆寫，舊的趟照舊；送出要等兩次整份存檔才關框（按鈕變灰）→ 先關框、同一集送出鎖、失敗只在同一集且沒別的框時開回 | 同上 |
| — | 部署 | VS 13:09Z、VW 13:14Z（`a475d7caa`，皆 healthy、smoke OK）。線上（容器內免費走）：VS `/health` `shot_length=True`；VW 按鈕價 0 張參考圖約 NT$0.24、1 張約 NT$0.64、3 張約 NT$1.43；頁面拿得到 `spend-confirm.css` 與 `confirmSpend`。NA 13:28Z（`7a71fdb17`，smoke OK；build 內 quick-render route 含 `shotLength`）。瀏覽器實看未做（Chrome 擴充未連、內建瀏覽器未登入） |

### 批 8 RISKS
- R49 next-admin 目錄 `openai-medium` US$0.07 仍在兩處：NA 編輯器自己的按鈕，與 VW 回應沒附用量時的記帳退路（`provider-cost.cjs` `imageUsd` 無 usage → 目錄價，偏高＝安全側）→ 接受；VW 按鈕已不用它。
- R50 實測估價只涵蓋 `gpt-image-2.5-flare` medium，由帳上 2 個點（1 張參考圖 US$0.0195–0.0225、3 張 US$0.04465）擬合；0 張參考圖（US$0.0075 ≈ NT$0.24）是外推、未實測。換模型或品質自動退回目錄價。
- R51 影片長於 15 秒（Codex r2 指出頁面原寫「播完」→ 文案已加「最多 15 秒」）的鏡頭在快速輸出裁到 15 秒。
- R52 舊專案重新快速輸出時，影片比旁白長的鏡頭會變長（照新規則播完）；素材補位的 stock 片也算在內（同樣上限 15 秒）。
- R53 VS 先部署、NA 後部署之間的空窗，NA 舊版不送 `shot_length`＝舊行為；NA 新版遇到舊 VS 會拒絕並說明 → 依序 VS → NA → VW。
- R54 已解決：NA 部署一度被平台線 `7c9a5fb5d` 的 sidebar-coverage 紅測試擋住；該線 `e088db3c0` 修好後 13:28Z 部署。
- R55 Codex 3 輪：r1 音軌比畫面長時鏡頭取到音軌長（已修 `_picture_seconds`，加測試＋突變）；r2 15 秒上限頁面沒寫（已補文案）；r3 NO FINDINGS。
- R56 F7 送出後重載：頁面送出後主機推一步會升版本，頁面下次存檔撞 409 → 「另一個分頁已更新」整頁重載。P0-G1 起就有，不在本批範圍，記一行。
- R57 F7 送出失敗時若已切到別集或開了別的框，只跳錯誤、不開回原框（要重新按快速輸出）。
- R58 F6／F7 Codex 5 輪：r1 空批次標價（已修）＋失敗開回蓋掉新框（改設計）；r2 打字後價舊（已修）；r3 兩次送出交錯（加鎖）；r4 開回到別集（不變量）；r5 capabilities 晚到（不成立：`scripts/projects-boot.js:3` 先載 capabilities 才載 projects-0.js）。CI 一次卡在 runner `apt-get install ffmpeg` 17 分鐘 → 取消重跑綠。

## 批 9（2026-12-03）使用教學（免費，無付費操作）

| 卡 | 內容 | 狀態 |
|---|---|---|
| G1 | 側欄「資產」最後一顆「使用教學」→ FRAMES 開 `pages/guide.html`：標題「製片流程教學」＋一句說明、`<video controls preload="metadata">`（`assets/guides/workflow-2026-12-03.mp4`，198 秒、15 MB、moov 在前）、16 顆章節鈕（跳到該秒並播放，正在播的章節標色、字幕顯示在影片下）。重做腳本 `docs/guide-video/make.py`（截圖來源寫在檔頭，截圖不進 repo）。gate `tests/g1-guide.cjs` | main `88b5285dd`（合併 `760601ca5`） |
| G1b | 教學片重做（補「三視圖＋表情」兩段）：233 秒、16.5 MB、18 章，同一路徑換檔。`assets/guides/chapters.json`＋字幕改寫表 `page-captions.json`（以原字幕文字為鍵）跟影片放一起，`docs/guide-video/make-page.py` 產頁面；測試改成頁面每章＝chapters.json（秒、標題、改寫後字幕），不寫死章數 | main `d62eba354`＋`ebfb2b307`，VW 15:47Z（`37cedf869`）。線上：mp4 206（16,512,802 bytes）、頁面 200、18 章、0 個 NT$ |

### 批 9 RISKS
- R59 15–16.5 MB 影片檔進 repo（12-03 已換過一次，舊版留在 git 歷史）（每次重錄再加一份）；換版時刪舊檔、改 `pages/guide.html` 的 src。
- R60 影片裡的金額是 12-03 錄製時的價格；頁首已寫「實際以按鈕上標的為準」，字幕不寫金額（paid-price gate 擋）。
- R61 06、07 兩段是雲端生圖畫面；L9 筆電本機生圖上線後要重錄（`make.py` 檔頭 TODO）。
- R62 章節寫死在 HTML，但由 `docs/guide-video/make-page.py` 從 `chapters.json` 產生，測試逐章比對；重錄後新出現帶價格的字幕要加進 `assets/guides/page-captions.json`，否則 make-page.py 直接停（G1b Codex 3 輪：r1 測試沒綁章節資料、r2 以秒數為鍵會漂移＋字幕沒比對、r3 多出章節的形狀——都已修；整頁 NT$ 由 `tests/paid-price.cjs` 擋，不重複）。
- R63 部署 gate 在 Docker 裡只有執行映像＋`tests/`（`Dockerfile.gate.dockerignore`），測試讀 `docs/` 會在本機與 CI 綠、部署時紅：`d62eba354` 部署因此中止（線上未動），資料改放 `assets/guides/` 後過。測試要讀的資料一律放執行映像內。

## 批 10（2026-12-04）G2「建立剪輯檔」停在工具清單（免費）

| 卡 | 內容 | 狀態 |
|---|---|---|
| G2 | 根因：`shared/runtime.js` `generations.get`（只是讀）每次都把整份 state 寫回並發 vw:changed，連沒持有的任務也寫；專案頁每次重畫都讀成片任務（`wireReviewLinks`，主系統的審片連結）→ 線上約 5 秒一次 PUT /api/vw/state（12-03 共 6762 次、版本號一直跳、內容沒變）→ 別的分頁下一次存檔 409＋整頁重載，「建立剪輯檔」就停在工具清單／舊工具。修：讀到的任務有變才存、才通知。測試 `tests/g2-read-no-write.cjs`（gate） | main `94c99d7e4`（合併 `a5ed510d3`，連同 `a9039114d` 表情表六格） |

### 批 10 RISKS
- R64 部署前已開著的分頁仍跑舊程式、繼續每幾秒寫一次；部署後要把所有影片工作台分頁重新整理一次，寫入才會停。
- R65 「全部 21／19」正常：TOOLS 共 21 個，專業剪輯、專業特效要等引擎檔 HEAD 檢查通過才顯示（`scripts/tools-engine-host.js` `engineToolVisible`），剛載入是 19。
- R66 線上「建立剪輯檔 → 時間軸帶入 4 個鏡頭」要用已登入的瀏覽器按一次確認（本 session 的瀏覽器沒登入）；本機用線上 state 複本兩分頁重現：修前 409×2＋重載、剪輯器沒開，修後 409×0、開出新檔。本機鏡頭圖 404，排時間軸逾時，所以本機看不到 4 段。
- R67 這一集線上已有剪輯檔 `a03f8f4d`（12-03 那次按下時其實建成了，但 0 個片段）；第 6 步現在會寫「開啟剪輯」，按下去用 arrange 排入鏡頭。

## 批 11（2026-12-04）G3 使用教學兩支影片（免費）

| 卡 | 內容 | 狀態 |
|---|---|---|
| G3 | 「使用教學」頁改兩個分頁：「完整流程（4 分鐘）」18 章＋「開專案後所有功能（10 分鐘）」43 章，各自的影片與章節；換分頁會暫停另一支。4 分鐘那支用 `make.py` 重出（02c 旁白改 6 種表情，之後章節 +3.3 秒），檔名改 `workflow-2026-12-04.mp4`；新片 `features-2026-12-04.mp4`。產生器 `slides_full.py` 收進 `docs/guide-video/`，`make-page.py` 改成多分頁（給 SRC 會先把影片與章節複製進 `assets/guides/`）。測試 `tests/g1-guide.cjs` 改為逐分頁比對 | main `88d96fe0b`，部署 `43b331656`（12-04 01:04）；線上：mp4 Content-Length 28219825、Range 206（兩支）、頁面 2 分頁 18＋43 章、0 個 NT$；Edge 點章節 → 跳到 75.7／440.0 秒並播放、另一支暫停 |

### 批 11 RISKS
- R68 repo 再多約 28 MB（10 分鐘那支）；兩支合計約 43 MB。之後重錄請換檔名（日期）並刪舊檔，不要同名覆蓋（瀏覽器快取）。
- R69 舊檔名 `workflow-2026-12-03.mp4` 已刪：部署前就開著的「使用教學」分頁會播不了，重新整理即可。
- R70 10 分鐘那支有 7 段字幕帶價格，頁面改寫成「價格標在按鈕上」（`assets/guides/page-captions.json`）；影片本身仍是錄製當天的價格（同 R60）。
- R71 壓縮參數照 `make.py` 檔頭（crf 28）；同事那邊原本的 `guide-small.mp4` 沒被覆蓋，重出的是 `D:\tmp\vw-guide\guide-small-new.mp4`。
- R72 Codex r1：章節剛按下就切分頁，播放可能在隱藏的分頁裡開始（實際上 `pause()` 會中止尚未完成的 `play()`）→ 仍加一條：隱藏分頁的影片一開始播就暫停。

## 批 12（2026-12-04）G4 生圖模型帶角色圖＋G5 時間與光線（免費，未付費實測）

| 卡 | 內容 | 狀態 |
|---|---|---|
| G4 | 每個生圖模型照 `lib/tarot/image-gen.ts` 的實際接法分：帶參考圖的＝FLUX Kontext Dev／Pro（1 張）、Ideogram Character（1 張，必須是出場角色）、Nano Banana 2.1／Pro、GPT-Image-2 低中高、Codex（最多 4 張）；不帶的＝FLUX schnell、FLUX 2 Max、Ideogram v2a–v4（純文字），FLUX dev 的圖是「起始畫面」（img2img 0.82）會把定裝照本身重畫，所以不送。正本 `next-admin/public/editor-shared/image-models.js` `VIDEO_SCENE_REFS`。工作台把鏡頭參考圖轉成 data URL 送 next-admin；next-admin 驗張數／格式／8 MB，存進 R2 給供應商讀，畫完（成功或失敗）就刪，模型不換。鏡頭卡每顆模型標「帶角色圖／不帶角色圖／要先選出場角色」；有出場角色又選不帶圖的模型 → 紅框警告；批次生成確認框列出這些鏡頭。標價＝單價＋每張參考圖的加價（OpenAI 照實測每張 1550 token；Gemini 用 1K 圖 token 數推算）。測試：`u4-scene-image.cjs` 3b、`u4-shot-card.cjs` 4、next-admin `scene-image/route.test.ts` | ✅ 已上線（next-admin `ec5cff756`、工作台 `b7b81fba8`）；線上看過：鏡頭卡 5 組模型每顆都標、Ideogram Character 沒出場角色時灰掉、有角色的鏡頭選 schnell → 紅框警告（role=alert）、改回預設後警告消失；未付費生成 |
| G5 | 場景加「時間與光線」：時間按鈕（多了「深夜」）＋光線按鈕（自然光、窗外自然光、陰天柔光、檯燈暖光、霓虹燈光、燭光）＋自填；鏡頭卡可覆寫（照場景／白天、窗外自然光／夜晚、檯燈暖光／回憶、暖色柔光／自填），卡上直接寫「送出：時間與光線：…」。生圖和兩種影片提示都多一行「時間與光線：…（整段保持同一個時間和光線）」。場景參考圖說明加「可以放一張室內配置圖」（走原本場景參考圖那條路）。測試 `tests/g5-time-light.cjs`（gate） | ✅ 已上線；線上看過：新增場景對話框有 7 個時間＋6 個光線按鈕＋自填、無下拉選單；鏡頭卡有「照場景／白天…／夜晚…／回憶…」與送出行；室內配置圖說明在線上 JS。「實際送出的內容」那行只在本機 Edge 驗過（線上測試專案沒有場景，沒改真專案） |

### 批 12 RISKS
- R73 舊專案沒填時間與光線：提示完全不變（`g5-time-light` 3、`w1-story-cast` 舊專案段）。有填舊「時間」按鈕的：原本寫在場景那行「時間 黃昏」，現在獨立一行「時間與光線：黃昏…」，意思一樣、字不同。
- R74 G4 沒付費實測：帶參考圖的模型畫出來人物像不像，只有程式測試證明「有送出」；第一次用時看一張再批次。
- R75 帶參考圖的價錢：OpenAI 每張約加 US$0.0124（工作台預設模型實測的 token 數，同一組 OpenAI 費率）；Nano Banana 2.1 每張約加 US$0.0017 是推算（沒實測）；Replicate 的（Kontext、Ideogram Character、Nano Banana Pro）按張計價不加錢。實扣照供應商回報的用量。
- R76 next-admin 與工作台要一起上：工作台先上、next-admin 舊版會忽略參考圖照畫（沒帶圖卻記成帶了）。本批兩邊一起部署。
- R77 Codex r1（G4）：存進 R2 的參考圖原本不刪，會留下公開網址的角色圖 → 已改成每次畫完（含失敗）就刪，測試鎖住。
- R78 `tests/scene-shots.cjs`（瀏覽器測試、不在 gate）本來就壞：`scripts/` 底下有資料夾，第 15 行讀檔 EISDIR；本批只改它的提示文字期望值。
- R80 部署後線上檢查（12-04）：「開啟剪輯」（同 `openEdit`，這集已有剪輯檔）打開的是「實測｜深夜的塔羅牌」自己的剪輯檔，沒停在工具列表；使用教學兩支片真人點擊都會播、切分頁另一支暫停、章節跳到 75.7／63.9 秒，features 28219825 bytes、兩支 Range 206。CI「Shared asset gates」紅：0186–0188 三個 migration 少 `scripts/*_down.sql`（別的 session 的工作，不是部署閘）。
- R79 Codex r2：刪不掉的 R2 暫存檔原本沒人知道 → 共用的 `cleanupVideoInputKeys` 改成寫 log（員工影片流程也受惠）；不是圖片的位元組 → 檢查 PNG／JPEG／WebP 檔頭，不對就 400。Codex r3：只有檔頭、內容壞掉的圖仍會過 → 不修：呼叫端只有我們自己的工作台（內部 token），送的是上傳時已收過的檔；供應商拒收時那次失敗、不扣錢。

## 批 13（2026-12-04）路線圖 P1 第一波（免費；工人不推 main、不部署；監工全波驗收後處理 RISKS → 合併 → 一次部署）
共用 brief：`briefs/P1-COMMON.md`。每條線一張卡做完 → 監工驗收 → clear → 下一張。

| 線 | session | 卡（順序） | 擁有的檔 | 模型 |
|---|---|---|---|---|
| L1 輸出 | vw-p1-render | D2 → D3 → E3 | VW `shared/episode-spine.js`、`backend/quick-render.cjs`、⑤ 接法 UI、AI 分鏡接法欄；VS `pipeline.py`、`server.py` `_validate_*`；NA quick-render route | Opus |
| L2 生成 | vw-p1-gen | C2 → H2 → I1 | VW `backend/generation-policy.cjs`、`backend/replicate-video.cjs`、`scripts/projects-0.js` 動起來區；NA `lib/ai/video-motion-models.ts` | Opus（H2 Sonnet） |
| L3 審片 | vw-p1-qc | H1 → B3 | VS `server.py` 審片函式（`:263-291` 一帶）；VW `scripts/projects-bible.js`、`backend/auto-run.cjs` | Opus |
第二波（第一波部署後）：A3、G2（動 `auto-run.cjs`＋`projects-0.js`，等 L2/L3 合併）、I2（第二家用 fal.ai：餘額 US$5.05，12-05 實測 Seedance 2.0 Mini 480p 4 秒可用；操作者：以後以本地端為主，I2 排在本地端工作後）。

| 卡 | 狀態 |
|---|---|
| C2 首尾幀 | b01ece74e（Seedance last_frame_image、Gemini 首尾幀；Kling 不收尾幀） |
| H2 已知不扣錢錯誤改送一次 | b88b8c439 |
| I1 草稿（480p／最短秒數） | 0b01b1ad8 |
| D2 每個接點各自接法 | 03b851c6f＋7f3972a84（plain cut 不讀長度；Docker VS 102/102） |
| H1 成片前審片四項＋-14 LUFS | 9177cc9d7＋14bba0a47（鏡頭區間唯一來源 `pipeline.cut_joins`） |
| G1b 一鍵 tick 自己問供應商 | 5e14a98ab |
| B3 低分自動重生一次＋畫中畫 | d69612426 |
| G2 | 免改：P0 已涵蓋（`episode-spine.js:533-616`、`tests/p0-auto-run.cjs:79-115`） |
| 合併 | 本機 73288538d（projects-0.js：rerunButton＋I1 草稿並存）；VW gate 全綠、NA tsc 0 |
| 第二批 | L1 D3、L3 E3（裁定 A：VW 唸好→NA 收 voiceAssetId→VS voice_url）；A3 等付費實測 F1 |

## 批 14（2026-12-05）免費、純程式：路線圖 P2 三項＋三條掛著的風險
卡片 `briefs/P2.md`，規則同 `briefs/P1-COMMON.md`。三條線各兩張，照順序；每張監工驗收後才給下一張。整批交回 → RISKS → 合併 → 一次部署（VS → NA → VW）→ 線上實走。

| 線 | session | 卡（順序） | 狀態 |
|---|---|---|---|
| L1 輸出 | vw-p1-render | B4 → D4 | 都併入：B4 88f3fff65、D4 bea91ff58 |
| L2 生成 | vw-p1-gen | E3b → R35 | 都併入：E3b 375cfc6b0、R35 73d260185 |
| L3 審片 | vw-p1-qc | I3 → R30 → T1 | I3 bc5b374ed、R30 db7174eee 併入；T1（VS 測試 1570 s，`tests/test_h1_review.py` 1214 s，疑 `:94` mandelbrot）進行中 |

**上線 12-05**：VS 12:11Z、NA 12:19Z、VW 12:35Z 皆 EXIT=0（WORKLOG 續26）。實走缺：J-cut 快速輸出、圖庫補位一鍵成片——工作台登出，等操作者重新登入（測試專案「實測｜深夜的塔羅牌」鏡頭 02 已設 J）。

下一批（操作者 12-05 提，排在批 14 後，卡片待寫）：W1 換裝送進鏡頭（角色頁 wardrobe 已存但專案沒讀：`scripts/characters-0.js:506`）；S1 場景定裝圖多角度；S2 3D 場景原型（Z-Image 畫家具 → `backend/sf3d-local.cjs` 轉 3D → `backend/blender/render.py` 擺房間渲染三角度，NT$0；重畫成畫風改用筆電 Qwen 改圖或 Codex，免費）；L9d 鏡頭卡筆電 Klein 送角色圖、Qwen 出現（`next-admin/public/editor-shared/image-models.js:98`）＋正式站實畫（local-video 監工台 L9c）。

## RISKS 紀錄
### 批 13 第一波（2026-12-05）
- R81 main CI 紅：0189 少 `scripts/*_down.sql`（389f46422，別線）→ 監工補檔 1a12f4cda，測試 2/2 綠。
- R82 C2 尾幀沒付費實測 → 部署後要操作者批（Seedance 4 秒約 NT$11.5＋Gemini 約 NT$13）。
- R83 I1 草稿沒付費實測 → 部署後要操作者批（Seedance 480p 約 NT$6）；Gemini 草稿估價 vs 實扣沿用既有「約」標示，接受。
- R84 B3 人物檢查準確度沒用真片驗（R43）→ 上限擋、只重生一次、卡片寫原因與價錢；接受。舊流程的低分片在「從這裡繼續」會重生一次（`mine`＝本流程任務，`episode-spine.js:589`）→ 接受，同上限。
- R85 D2 新 NA 送 cuts 給舊 VS 會被 render-client 拒（/health cut_joins）→ VS 必須和 NA、VW 同批先上；NA 每晚 03:00 自動部署 → 推 main 前先放 DEPLOY_HOLD 或當批手動依序 VS→NA→VW。
- R86 G2：大綱→鏡頭仍要人按「AI 分鏡」（有導演問答、付費）；一鍵成片「動起來」預設不要 → 產品決定，維持；記錄。
- R87 Codex 額度斷到 05:16 → C2/D2/I1 有 Codex；H1/G1b/B3 書面自審＋突變、ORACLE_WAIVED → 合併後整批 diff 補一次 Codex。
- R88 付費實測 12-05（操作者批）：Seedance 尾幀 job 76090c5a（Replicate fkh9brfa…，720p、last_frame_image 有送）實扣 US$0.3606＝標價 NT$11.5；第一格＝第 1 鏡圖，最後一格構圖＝第 2 鏡圖但剪紙畫風變寫實 → 尾幀能把結尾帶到下一鏡，畫風不保證；待辦：鏡頭卡尾幀說明加一句「兩鏡畫面差很多時畫風可能跑掉」。
- R89 草稿 job 0c165970（Replicate wwtaw3…）480p 864×496、target draft:，實扣 US$0.16＝標價 NT$5.12，剪紙畫風保留，沒蓋掉鏡頭正式影片 → 通過。
- R90 同一按鈕第一次回 Replicate 402「insufficient credit」，帳戶實有餘額（flux 小圖同時成功），幾分鐘後重送成功 → Replicate 端暫時性；未改程式。另：設好的尾幀在「另一個分頁已更新」重載後不見（`shots[0].endFrame` 變 null），重設才送出 → 待查是否多分頁存檔蓋掉。
- R91 Gemini 尾幀未測：鏡頭卡沒有 Gemini 首尾幀路（C2 設計：在生成器頁「首尾幀」）。
- R92 筆電免費首尾幀 12-05（job 0e25322e，187 秒，NT$0）：最後一格＝第 2 鏡圖、剪紙保留，但前 4 秒停在第 1 鏡、最後 1 秒才跳 → 等於硬切。結論：兩鏡畫面差很多時，任何模型 4–5 秒內都補不出自然動作（Seedance 畫風跑、筆電硬跳）；這種接點用 D2 溶解（程式、免費）。尾幀只給同一場景的連續動作。
- 批 13 第二部分上線 12-05：main `45e6da948`（D3 1f01d266a＋016be85bc、E3 7a9df56e3＋2ee1c28e2），VS 07:16Z（/health scene_voice、beat_sync）、NA 07:23Z、VW 07:27Z 全 healthy。測試：NA 777 files、VW gate、Docker VS 117 pass。
- C2b 上線 12-05：main `57f1a915b`（L2 d991a0aa1，我審過）VW 08:06Z healthy。修 R90 根因＝409 時 persist() 丟掉本分頁 db；改三方合併，撞同一處才點名「沒存到，請重做」。實測兩分頁同時設不同鏡頭尾幀 → 兩個都留、提示「兩邊的修改都已保存」；測完已拿掉。鏡頭卡尾幀列加「尾幀只適合同一場景…改用溶解（免費）」（R88/R92 待辦結清）。
### 批 5（2026-11-30）— W10＋W11，一起看過
- R18 Kling 只收 PNG／JPEG：WebP 圖送出前就擋、白話說明（Codex 第 1 輪）→ 接受；角色圖多為 PNG。
- R19 生成器頁參考圖上限 9，Kling 標 10 → 第 10 張加不進，不會送錯；記錄。
- R20 Kling 有第一格圖時比例跟圖走（同 Luma）→ 專案鏡頭圖照專案比例生；記錄。
- R21 `shared/breakout-rules.js` `CHINESE_ORIGIN` 仍把中國模型排除在破框工具外 → 舊規則殘留；實測紀錄頁寫「可以接，但還沒接進破框工具」；要接另開卡。
- R22 Seedance 每秒價只有 5 秒、4 秒兩筆實扣（0.09/s 一致）→ 其他長度假設線性。
- R23 W11 頁面未實看 → next-admin 部署（每天 03:00 自動，或 DEPLOY_HOLD）後看一次。
- R24 Replicate 餘額 < US$5（429 訊息寫明）→ 操作者儲值。
- W10 Codex 2 輪（`agency-os/reports/oracle/2026-11-30-review-88089fb7.md`、`-6c641a06.md`）；W11 無 Codex，監工讀 diff。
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

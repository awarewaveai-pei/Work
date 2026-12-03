# 橫幅 第四輪（R4）— T1 實測後的整合（操作者 2026-11-27 同意 t1/T1-measure.md「決定」1–4）

> B = `lobster-factory/infra/hetzner-phase1-core/apps/next-admin/app/(shell)/tools/banner/`。基準 main `d137012fa`。共同規則 `briefs/COMMON.md`。回報操作者一律繁體中文。
> 證據正本：`t1/T1-measure.md`（量測表＋出處＋決定全文）、`t1/safe-zones.md`、`t1/T1-compare.jpg`。DEPLOY_HOLD 擋到 R4-C 驗收過。

## 1. 要做的事 → 不變量

| # | 來源 | 不變量 |
|---|---|---|
| 1 | R3-E Codex F1–F3（reports/oracle/2026-11-27-partialreview-b1443f85.md） | 背景圖、bgImageHasProduct、bgProductArea 三者只經一個函式一起換；保留商品區看 bgImageHasProduct，不看 productImage |
| 2 | T1 決定 1 字級 | 每個尺寸有 displayW（手機 393／連結卡 500／內文 700／Hero 1920）；主標字級範圍 = 36–57 × 畫布寬 / displayW，自動字級只在範圍內取放得下的最大；副標 = 主標 / 1.25；16:9 拆「網站 Hero」與「社群／縮圖」兩個尺寸 |
| 3 | T1 決定 2 版面 | 構圖三群一張表（唯一來源，排版預設、AI 版面預設、合成 prompt 都讀它）：手機直式（9:16、2:3、3:4、4:5、1:1）文字上三分之一、商品下三分線交叉點，9:16 文字 ≥14%、商品整個 ≤65%；卡片橫式（4:3、16:9 社群、1.91:1、2:1）左文約 55%、右側商品；網頁（16:9 Hero、3:1、3:2）左文右商品、字小 |
| 4 | T1 決定 3 合成 | 橫式商品區 = 右欄全高、prompt 要求高度約 50%；只靠水平分區；3:1 若模型支援 21:9 就用 21:9 生成，否則上下當裁切區 |
| 5 | T1 決定 4 驗收 | 同素材再實打一次（約 NT$20）：11 張商品×文字重疊 0、主標都在範圍內、縮到 25% 標題可讀 |

## 2. 卡

### R4-A 排版引擎＋尺寸資料（1、2、3）— Opus 5.5，worker banner-r2a
檔案：`B/banner-layout.ts`、`B/field-ranges.ts`、`B/banner-state.ts`（PRESETS 加 displayW、16:9 拆兩個、構圖群代號；背景三欄單一寫入函式）、`B/composition.ts`（新，三群表）、`B/banner-canvas-return.ts`、`B/banner-design.ts`（只改 shapeLayout 改讀三群表）、其他寫 bgImage 的呼叫點（只改成呼叫單一函式）、對應測試。
- 16:9 拆分：舊 key `r16x9` 的設計（URL `?ratio=16:9`、片頭）對應「社群／縮圖」；新 key 給 Hero。寫進測試。
- 點名測試：R3-E F1–F3 各一；11+1 個尺寸主標字級都在範圍內、副標 = 主標/1.25；三群歸屬；9:16 文字框 ≥14%、商品區 ≤65%；重疊矩陣照舊全綠。

### R4-B 合成 prompt（4）— 先研究後施工，worker banner-r2b1
- 階段一（現在，唯讀）：查 Nano Banana 2（及畫面步驟可選、會合成商品的模型）是否支援 21:9；查 `app/api/tools/studio/generate/route.ts:62` 比例清單的來源與上游供應商文件。回報結論＋出處，不改檔。
- 階段二（R4-A 合併後）：合成 prompt 依三群表與 T1 實測改（橫式商品區右欄全高、高度約 50%；直式商品在下三分線交叉點）；3:1 依階段一結論。檔案：`B/banner-design.ts`（合成 prompt 函式）、`B/steps/StepCanvas.tsx`（只限 compositeSizes 比例選擇）、比例清單所在檔（若要加 21:9）、對應測試。

### R4-C 驗收實打（5）— worker banner-r2b1，R4-A＋R4-B 合併後
同 T1 素材與步驟再實打一次（約 NT$20，按前記下按鈕總價）；產出同 T1 格式的量測表與對照圖到 `t1/` 旁邊的 `t2/`；三個標準逐張判定。

### R4-D AI 生圖流程重整（操作者 2026-11-27「照三點改」）— Opus 5.5，worker banner-r2b1
不變量：花錢只在標價的按鈕上；同一組設計各尺寸是同一個場景；兩個入口共用一套流程。
1. 點候選縮圖＝免費預覽主尺寸；另一顆按鈕「生成其他 N 個尺寸（約 NT$x）」才付費。換候選不自動重生。
2. 其他尺寸以選中的圖為參考圖延伸成該尺寸比例（商品與場景保持一致），不再用文字重新生成；商品區照該尺寸 reservedAreas。
3. 「AI 一鍵設計」與畫面步驟「AI 合成進場景」共用同一個流程模組（候選 N 張標價 → 挑一張 → 按鈕生成其他尺寸標價），程式一份。
4. R4-C 驗收時「延伸」與「重新生成」各實打一次比較一致性與商品完整度，依結果定預設（理由寫進 PLAN）。

### R4-E 一張底圖裁全部尺寸，事後可改（操作者 2026-11-29「做進工具,但還是要維持可以事後改」）— Opus 5.5，worker banner-r4e
證據：`t2/run2/`（run.json、crops-sheet.jpg、before-after.jpg、mock-vertical-sheet.jpg、mock-916-reels.jpg）。實測：AI 畫的商品高是要求的 2～2.4 倍（T1；run1 32%→68%、run2 35%→84%），所以位置一律量、不信要求。
不變量：
1. 一組場景一張 16:9 底圖；每個尺寸的背景＝同一張底圖＋該尺寸的 bgImgScale／bgImgX／bgImgY（由裁切框換算，畫法同 `B/banner-layers.ts:300`、`B/banner-state.ts:810`），不存裁好的圖 → 每個尺寸事後可拖／縮放；文字、商品、徽章、Logo 圖層照舊每個尺寸可改。
2. 商品框在圖上量（新 route，Gemini flash box_2d，約 NT$0.1 內，記帳），不用要求區。
3. 底圖框在商品 x 75%／y 57%／高 45%（`B/master-crop.ts` MASTER_TARGET）；框超出圖 → bria-expand（既有 `app/api/tools/studio/genfill/route.ts` 擴圖）往外補，標價。寬尺寸商品中心 x：16:9 75%、3:2 73%、4:3 70%（WIDE_PRODUCT_X）；直式／方形置中。
4. 9:16 限時動態＋Reels 共用一張：商品約 30% 高、在 33～63%，文字 14～31%，下方 35% 不放字／按鈕；做法＝底圖取商品那一條往上下擴（標價），該尺寸自己的背景（`withSizeBackgrounds`），同樣可拖／縮放。
5. 裁不進的尺寸（masterCrop ok:false）→ 該尺寸用 R4-D 的延伸單獨畫，標價。
6. 花錢只在標價按鈕；新步驟全在 `B/scene-flow.ts` 的 paid() 同一筆裡（R4-D 不變量）。
檔案：`B/master-crop.ts`（已在 main，4 個測試）＋ placementOf（裁切框 → bgImgScale/X/Y，欄位範圍 `B/field-ranges.ts:20`）、新 locate-product route、`B/scene-flow.ts`（候選改畫 16:9；點選＝免費預覽；按鈕「套用到所有尺寸（約 NT$x）」＝量＋必要的擴圖＋9:16 擴圖＋寫入各尺寸位置）、`B/steps/SceneFlow.tsx`、`B/banner-state.ts`（寫入位置的單一函式）、`B/composition.ts`（9:16 safe 已有 top .14／bottom .35，排版要守）、對應測試。
舊資料：已存的設計（各尺寸自己的背景、位置欄位 1/0/0）照舊載入、畫面不變——寫舊設計測試。
點名測試：placementOf 畫出來的範圍＝裁切框（±1px）；每個尺寸的商品框完整在畫面內；9:16 商品與文字都在 14～65%；量不到商品／擴圖失敗＝不扣第二次、說明已計費；舊設計載入不變；付費中拒絕第二筆（沿用 R4-D 測試形狀）。
實打驗收（併入 R4-C）：同 t2 素材從「AI 一鍵設計」與「AI 合成進場景」各走一次，12 尺寸截圖＋每尺寸事後拖一次背景確認可改；記花費。

### R4-L banner 頁內「GPT 訂閱生圖」＋對話調整（操作者 2026-11-30）— SDK 工人 banner-r4l
操作者原話：「目前我們新加一個用chatgp聊天模式(訂閱) 自設mcp 生文生圖, banner 是否也可以加一個這個? 如果可以用 SDK API」→「要」→ 改正：「應該要在 banner 工具頁 加一個用 gpt聊天生成 如果沒問題 用SDK」。（先前寫的 MCP 版已作廢：不在 ChatGPT App 裡做。）
沿用：訂閱生圖通道 `codex-image`（`NA/public/editor-shared/image-models.js:63-66`：操作者專用、0 元、筆電工人、47–115 s、maxRefs 4）；`NA/lib/tarot/codex-bridge.ts`（202＋輪詢，`deferIfCodex` 擁有者判斷，離線／額度錯誤訊息）；banner 已用 `fetchAwaitingCodex`（`B/scene-flow.ts` generateBgPicture）。
不變量：
1. 只畫 16:9 底圖，不擴圖、不補邊（記憶 feedback-banner-no-outpaint；R4-H）。GPT 出的圖不是 16:9 → 置中裁成 16:9（只裁切）。
2. 「GPT 訂閱生圖」只有操作者本人看得到、用得到（operatorOnly；伺服器端 `deferIfCodex` 已擋他人）。其他人照舊只有付費模型。
3. 0 元：訂閱圖價錢顯示「訂閱，0 元」，不記成本；付費模型照舊標價。仍走 `scene-flow.ts` 的一次一筆（`paid()` 同一條，避免同時兩張蓋來蓋去）。
4. 對話調整：選中的候選圖下方一個輸入框＋「送出」。一句話＝以「選中的圖＋商品照」為參考、照這句話重畫一張 16:9，成為新的候選格（舊的保留、可點回）；免費預覽、裁切、事後可改都和現在一樣，不開第二套流程。用付費模型時按鈕標價。
5. 商品合成：banner 只在本工具把 `codex-image` 當成可合成商品的模型（不改全域 `PRODUCT_COMPOSITE_MODELS`，以免影響其他工具）。
6. 筆電工人沒開／額度用完：立刻顯示原因（沿用 codex-bridge 的 friendly error），不扣錢、不卡住按鈕。
7. 帶入條件和「AI 一鍵設計」相同（操作者 2026-11-30：「生圖帶入條件要和 【AI一鍵生成】相同」）：GPT 訂閱生圖的場景來源＝AI 一鍵設計畫候選時的同一個來源（`B/steps/StepAi.tsx:113-114`：`sceneTextOf(applied)`＋商品圖＋同一套 `compositePrompt`／16:9 版面與保留區），抽成一個共用函式，兩邊都呼叫它；只有模型不同。對話調整＝同一個來源＋使用者那一句＋參考圖[選中的圖, 商品照]。
檔案：`B/scene-flow.ts`（模型選擇、對話重畫、置中裁 16:9）、`B/steps/SceneFlow.tsx`（對話框）、`B/steps/StepCanvas.tsx`／`B/steps/StepAi.tsx`（圖片模型列出現「GPT 訂閱生圖」給操作者）、`B/banner-design.ts`（對話重畫的 prompt：沿用場景、只改使用者說的、16:9、無字、商品位置不變）、對應測試。
點名測試：GPT 訂閱生圖送出的 prompt／參考圖／比例和 AI 一鍵設計同一組輸入時完全相同（只差模型）；非操作者看不到這個模型；訂閱圖不扣錢、價錢寫 0 元；非 16:9 只被裁切（沒有 genfill／bria 呼叫）；對話一句＝一次生成、參考圖＝[選中的圖, 商品照]、結果成為新候選格且舊格保留；生成中再送出被拒（一次一筆）；工人離線＝訊息、不扣錢；舊流程（Nano Banana 候選、點選、裁切）測試照舊綠。
實測（監工＋操作者）：部署後筆電工人開著，操作者用「GPT 訂閱生圖」出候選、用對話改一次；記解析度與時間，寫 `t2/r4l/`。
邊界：不部署、不改 DEPLOY_HOLD、不合進 main（監工合併）；不改 codex-bridge 與其他工具的行為。

### R4-N banner 加入筆電本機生圖（全部模型，註明特色）（操作者 2026-12-03）— 等 L9 合併後做
操作者原話：「本機生圖的所有模型都要加入, 並註明其特色」。
前提：影片工作台 L9（`agency-os/handoffs/2026-12-02-local-video-workbench/PLAN.md` §L9）把 `laptop-zimage`／`laptop-klein`／`laptop-qwen-edit` 接上 codex-bridge（tool `comfy`）與 `image-models.js`。banner 不另做第二條路，L9 合併後才動工。
不變量：
1. 模型出現在「畫面」圖片模型的「筆電（免費）」分組，只限擁有者（同 GPT 訂閱），NT$0，按鈕標「筆電，0 元」。
2. 每顆按鈕下寫特色（操作者 2026-12-03 排名，`content/model-bakeoff/local-image/`）：Z-Image Turbo＝寫實照片最好、只能文字生圖（不能放商品照）；FLUX.2 klein 4B＝參考圖顏色最接近、可放商品照（參考圖 ≤2）；Qwen-Image-Edit＝人像保持好、一定要參考圖（改圖用）。GPT 訂閱生圖同列特色：打光照片、參考圖細節、人像不變最好。
3. 一律畫 16:9 再裁切（R4-E）；不擴圖（R4-H）；有商品照時只列能吃參考圖的模型，並沿用比例位置圖（`layoutGuide`，362a2a0ea）。
4. 單一顯示卡：筆電模型逐張送（同 codex `eachPicture`）；顯示卡忙／記憶體不足＝按鈕旁說原因、不扣錢。
點名測試：非擁有者看不到筆電分組；Z-Image 在有商品照時不出現；三顆的特色字出現；送出走 16:9。
實測：L9 合併後同一主題＋商品，三個模型各一張，量商品大小位置，截圖給操作者。

## 3. 狀態

| 卡 | 狀態 | worker | commit |
|---|---|---|---|
| R4-A | 已合併 886160b54；Codex 修正中 | banner-r2a | b863443c4 |
| R4-B | 已合併 5d6fd3407；Codex 修正 1058130aa 待合併 | banner-r2b1 | bc298e469 |
| R4-E | 已合併 5af149510（f7396e5ee：Codex 9 輪＋critic 3 Major/2 Minor 全修）；RISK 處理見 §4 | banner-r4e → 監工 | f7396e5ee |
| R4-C | 實打 cc1915a91：合成進場景 12 尺寸全過、事後改只動該尺寸，約 NT$7.4（`t2/r4c/R4C-live.md`）；AI 一鍵設計本機缺金鑰未跑完（非 R4-E） | 監工 | cc1915a91 |
| R4-F/G | 已推 main 8a25406fc、83e717c80（操作者 11-30 截圖 7 點：候選＝完成的 16:9 底圖、點選即成品；斷行；縮圖列；產品縮圖；尺寸背景互不連動） | SDK W1/W2/W3 → 監工 | 83e717c80 |
| R4-H..K | 已推 main 729e7898d：H 不擴圖、只畫 16:9、場景帶主題；I 改一張只動那張；J 文字垂直連續；K 拖曳不改大小、逗號後換行、價格／按鈕大小、按鈕間距、拿掉已微調 | SDK W5–W8 → 監工 | 729e7898d |
| R4-N | 等 L9（筆電本機生圖）合併；卡已寫（操作者 2026-12-03：本機生圖全部模型加入並註明特色） | 監工 | — |
| R4-L | 已合併 33258f787（b4fbf22f3 工人＋1f555ba60 訂閱圖每條路只裁切＋86926ea16 critic 修正）；tsc 綠、banner／video／studio／entitlements 970 過。ORACLE_WAIVED：Codex 額度到 12-01 05:51，改由獨立 critic（0c/1M/4m，全修）。**下一步**：隨 12-01 03:00 部署上線後，操作者開筆電工人用「GPT 訂閱生圖」出候選＋對話改一句，記解析度與時間到 `t2/r4l/` | SDK banner-r4l → 監工 | 86926ea16 |
| R4-C2 | **下一步**：12-01 03:00 部署後正式站實打（合成進場景＋AI 一鍵設計，約 NT$20，已核准）；看 16:9 候選、主題、拖曳只動那張、標題換行、按鈕間距；結果寫 `t2/r4c/` | 監工 | — |
| R4-JK-review | Codex 額度到 12-01 05:51；之後 `codex-oracle -DiffRef 969a13e73..729e7898d` 補審 R4-J/K（現只有書面自審） | 監工 | — |
| R4-D | 已合併 bf434bd19（ff368f78b＋Codex 7 輪修正：付費同一時間只一筆直到套用、AI 一鍵設計整段在同一筆、復原不動進行中旗標、復原紀錄以整張圖雜湊比對；最後一輪誤報） | banner-r2b1 → 監工 | d26ad5929 |

## 4. R4-E 工人 RISKS 處理（監工 2026-11-29，部署前）

| RISK | 處理 | 證據 |
|---|---|---|
| 卡片邊界外改了 genfill 路由、generative-fill.ts、route-features.ts | 接受：擴圖要能指定任意畫布、新路由要登記權限；三檔都在 critic 範圍內（M3 修在 generative-fill） | f7396e5ee |
| Codex 第 9 輪（加尺寸後重套用丟掉付費補畫） | 已修：PaidWork 按圖保存 | `scene-flow.test.ts`「第九輪」「critic M1/m1」 |
| 方案有 studio.image 沒 studio.fill：先扣量商品、擴圖才 403 | 已修：按鈕先查兩項權限，缺就停用並說明，不先扣錢 | `SceneFlow.tsx` blockedBy；`scene-flow.test.ts`「worker RISK」 |
| genfill 需 POD_DESIGNS_ENABLED=true | 已驗：正式站容器 `printenv POD_DESIGNS_ENABLED` → true；locate-product 也加同一開關 | critic m2 |
| bria 實際大小／畫質未實測 | 已驗：R4-C 正式程式擴圖 2 次 200、12 尺寸畫面正常 | `t2/r4c/` |
| （R4-C 發現）GPT-6.2 sol 做 12 尺寸設計回傳格式錯誤兩次 | 非 R4-E；設計預設仍是 Opus（11-26 比較定案），sol 只在操作者手動選時用；文案預設 sol／Sonnet 仍待操作者決定 | `t2/r4c/R4C-live.md` |

## 5. R4-L RISKS 與 critic 處理（監工 2026-11-30）
- 工人：訂閱圖只在候選裁 16:9 → 修 1f555ba60（裁切放 generateBgPicture，所有路徑只裁到要的比例，無擴圖）。
- 工人：非操作者打開含 codex-image 的舊設計 → 接受：伺服器 deferIfCodex 擋、卡片顯示原因、未計費。
- 工人：對話重畫的新格不自動選中；有商品時再量一次（約 NT$0.1，按鈕標價）→ 接受。
- critic M1：對話調整固定送 2 張參考圖，FLUX Kontext／dev／schnell 會被 400 擋又寫「已計費」→ 修：改用 otherSizesModel 規則（吃不下 2 張改 Nano Banana 2，按鈕價跟著換）；路由自己擋下（4xx 無供應商 code）標「未計費」。
- critic m1：中文直通讓舊卡片露出供應商代碼 → 修：只翻 codex_/sub_ 代碼，其餘「生成失敗」。
- critic m2：「畫面」入口帶風格參考圖、AI 一鍵設計沒帶 → 修：sceneSourceOf 從 state 讀（styleRefsOf），兩入口完全相同。
- critic m3：筆電工人一次一張、排隊上限 4 分鐘 → 修：訂閱圖逐張送（eachPicture），付費模型照舊並行。
- critic m4：失敗也清空輸入框、格子越加越窄 → 修：只有新格出來才清空；格線最多 3 欄換行。
- critic m5：關掉訂閱一律切回 nano-banana-2 → 接受（按鈕顯示新價格，不會誤扣）。

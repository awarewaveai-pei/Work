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

### R4-L 「交給 ChatGPT 畫」— 訂閱生圖 0 元的 16:9 候選（操作者 2026-11-30「要」）— SDK 工人 banner-r4l
操作者原話：「目前我們新加一個用chatgp聊天模式(訂閱) 自設mcp 生文生圖, banner 是否也可以加一個這個? 如果可以用 SDK API」→ 設計確認後「要」。
沿用：MCP `apps/aw-image-probe`（`mcp.aware-wave.com`；原生圖檔參數 `_meta.openai/fileParams`，`server.mjs:105-121` submit_article 的寫法）；next-admin 內部路由與 `intakeAuthorized`（`NA/lib/content/topics/intake-sites.ts:18`，Bearer `CONTENT_INTAKE_SECRET`，走 `http://next-admin:3000`）；R2 `DESIGN_KEY_RE`（`NA/lib/storage/r2.ts:325`）。
不變量：
1. 只畫 16:9 底圖，不擴圖、不補邊（記憶 feedback-banner-no-outpaint；R4-H）。交來的圖不是 16:9 → 置中裁成 16:9（只裁切）；圖上不要字。
2. 只有操作者本人看得到、用得到（她個人的 ChatGPT 訂閱；比照 `codex-image` 的 operatorOnly：`NA/public/editor-shared/image-models.js` 與 `deferIfCodex` 的擁有者判斷）。其他人與客戶看不到按鈕、內部路由也不讓他們的工作進佇列。
3. 0 元：訂閱圖不經 `paid()`、不記成本（或記 0 元「訂閱」），按鈕寫「交給 ChatGPT 畫（訂閱，0 元）」。
4. 交回的圖＝一般候選格（與 Nano Banana 候選同一個 ScenePicker、同一套裁切、事後可改）；不新開第二套流程。
5. 不加 DB migration：banner 工作與交回的圖存 R2（JSON＋圖，前綴在 DESIGN_KEY_RE 內），以 `job_id`／`request_id` 冪等。
檔案：
- next-admin：`app/api/tools/banner/gpt-jobs/route.ts`（新：頁面建立工作〔主題、場景文字、商品圖 → R2〕、查詢工作狀態與交回的圖；只限操作者）；`app/api/internal/banner/jobs/route.ts`（新：MCP 讀待畫工作）、`app/api/internal/banner/picture/route.ts`（新：MCP 交圖 → 裁 16:9 → 壓 WebP → R2 → 工作完成）；`lib/entitlements/route-features.ts` 登記；`B/scene-flow.ts` 加「外部候選格」（免費、不進 paid()）、`B/steps/SceneFlow.tsx` 按鈕＋輪詢顯示。
- aw-image-probe：`server.mjs` 加 `get_banner_jobs`（回主題、場景、商品圖網址、要求：16:9、無字、商品偏右 x≈75%）與 `submit_banner_picture`（`image` 原生檔＋`job_id`＋`request_id`），轉呼叫上面兩條內部路由；照 submit_article 的錯誤／log 寫法；版本號 +1；README 工具表。
點名測試：非操作者看不到按鈕、內部路由拒絕其工作；內部路由沒 Bearer → 401；同一 request_id 交兩次只成一張；非 16:9 的圖只被裁切（沒有呼叫 genfill／bria）；交回的圖成為候選格且沒有扣錢；舊流程（Nano Banana 候選、點選、裁切）測試照舊綠；probe 兩個新工具的 http 測試。
實測（監工＋操作者）：部署後操作者在 ChatGPT 說「畫 banner」一次：商品圖能否經 MCP 給 ChatGPT 當參考（不行＝操作者手動附上）、ChatGPT 能否出 16:9、解析度；結果寫 `t2/r4l/`。
邊界：不部署、不改 DEPLOY_HOLD、不合進 main（監工合併）；不動 Nano Banana 付費流程的行為。

## 3. 狀態

| 卡 | 狀態 | worker | commit |
|---|---|---|---|
| R4-A | 已合併 886160b54；Codex 修正中 | banner-r2a | b863443c4 |
| R4-B | 已合併 5d6fd3407；Codex 修正 1058130aa 待合併 | banner-r2b1 | bc298e469 |
| R4-E | 已合併 5af149510（f7396e5ee：Codex 9 輪＋critic 3 Major/2 Minor 全修）；RISK 處理見 §4 | banner-r4e → 監工 | f7396e5ee |
| R4-C | 實打 cc1915a91：合成進場景 12 尺寸全過、事後改只動該尺寸，約 NT$7.4（`t2/r4c/R4C-live.md`）；AI 一鍵設計本機缺金鑰未跑完（非 R4-E） | 監工 | cc1915a91 |
| R4-F/G | 已推 main 8a25406fc、83e717c80（操作者 11-30 截圖 7 點：候選＝完成的 16:9 底圖、點選即成品；斷行；縮圖列；產品縮圖；尺寸背景互不連動） | SDK W1/W2/W3 → 監工 | 83e717c80 |
| R4-H..K | 已推 main 729e7898d：H 不擴圖、只畫 16:9、場景帶主題；I 改一張只動那張；J 文字垂直連續；K 拖曳不改大小、逗號後換行、價格／按鈕大小、按鈕間距、拿掉已微調 | SDK W5–W8 → 監工 | 729e7898d |
| R4-L | 派工中（SDK，監工 2026-11-30） | banner-r4l | — |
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

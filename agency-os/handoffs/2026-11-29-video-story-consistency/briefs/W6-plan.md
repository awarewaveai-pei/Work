# W6-plan 一致性比對也比影片：查證結果＋實作卡

查證基準：main `b4f48d904`（含 `4e8f82849`）。VW＝`lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/`；NA＝`…/apps/next-admin/`。W5（取最後一格）**尚未併入 main**：`grep sseof|extractFrame|frameAt` 在 `VW/backend/` 0 筆。

## 額外發現（五題之外，實作卡要一起處理）
- F1 只走「角色圖」路（cast）生出來的影片，鏡頭可以沒有畫面：`VW/scripts/projects-0.js:875` 只有 frame 路要求 `shot.image`，`:896` cast 路送角色圖；`VW/shared/episode-spine.js:191-198` `land` 照樣寫 `shot.video`。`runCheck` 要求 `s.image`（`VW/scripts/projects-bible.js:107`）→ 這種鏡頭**現在完全不會被比對**。
- F2 超過 12 對時 NA 默默只取前 12 對（`NA/.../visual-consistency-check/route.ts:50` `.slice(0, MAX_PAIRS)`），報價也只算 12（`NA/lib/content/video/video-cost.ts:193` clamp）；VW 確認框寫「比對 N 個鏡頭」（`projects-bible.js:116`），不說後面的沒比。今天 13 鏡以上的集數已經會漏。
- F3 `VW/tests/u9-bible.cjs` 不在 `VW/tests/gate.cjs:7-` 的清單裡（grep `u9` 0 筆）→ 「比對基準必須是核准版」那個測試（`u9-bible.cjs:85-104`）gate 不跑。
- F4 結果只存在記憶體 `checks` Map（`projects-bible.js:14`、`:119`），重新整理就沒了。維持（不新增持久欄位），但卡上要寫明。

## Q1 取幾格、取哪幾格
- 結論：**每支鏡頭影片取 2 格：中段（50%）＋最後一格（片長 − 0.05 s）**；有影片的鏡頭只比這 2 格，不再比靜態畫面；沒影片的鏡頭照舊比畫面。
- 理由：
  - frame 路的影片第一格＝鏡頭畫面（`projects-0.js:896` `references.images=[shot.image]`），比第一格＝重比畫面，白花錢。
  - 人物漂移隨時間累積，最後一格最容易變；中段抓「中途換臉又變回來」。
  - 最後一格與 W5「接上一鏡」取的是同一格 → 可共用同一個取格函式與同一個已登記素材。
  - 片長 5–8 s（Runway 5 s／Gemini 8 s），2 格間隔 2.5–4 s，夠分開。
  - cast 路沒有第一格基準（F1），但中段＋結尾已涵蓋大部分片長；不為它加第 3 格（成本見 Q3）。
- 某格沒有人物（轉身、出鏡）：NA prompt 會回 `consistent:null`（`route.ts:93`），VW 已顯示「無法判斷」（`projects-bible.js:50`），不需另處理。
- **未實測**：兩支線上實測片（`/generated/698f19b5-…mp4`、`/generated/07937366-…mp4`）只在 ks-aw-01，本機沒有，本卡沒取。監工要驗格數，在主機跑（免費、本機 ffmpeg）：
  `ffmpeg -ss <片長*0.5> -i <檔> -frames:v 1 mid.jpg` 與 `ffmpeg -sseof -0.05 -i <檔> -frames:v 1 last.jpg`，看人物在兩格是否都可見。

## Q2 取出的格怎麼變成 NA 收得下的公開網址
- NA 只收 designs／video 兩個 R2 公開桶的網址：`route.ts:46-51` → `NA/lib/storage/r2.ts:73` `isPublicBucketAsset`。
- VW `/bible/public-urls`（`VW/backend/api.cjs:2030`）→ `VW/backend/story-bible.cjs:78-82` `publicUrls` → `resolve`（`:52-62`）：本機檔只有**已登記到主系統**的（`main.entryOf`，`VW/backend/main-system.cjs:374`）才有 `objectUrl`；一次上限 60 個網址（`story-bible.cjs:80`）。
- 結論：**取出的格必須登記成主系統素材**。走既有 `register(url, { kind: "render" }, { sources: [影片網址], costUsd: 0, jobId })`（`VW/backend/api.cjs:133-138`）——同封面候選圖的做法（`api.cjs:220-225`，`jobId: cover:<job>:<i>`）。
  - `render` → `workbench_render` domain（`main-system.cjs:155`），權利來源繼承影片（`main-system.cjs:110-121`），`parentAssetIds`＝影片的 assetId（`main-system.cjs:159-160`）→ 血緣完整，符合全系統 origin 規矩。
  - 鏡頭影片本身在生成成功時已登記（`api.cjs:193`），所以 parent 一定找得到。
- 代價：
  - 儲存：存 JPEG（不是 PNG），長邊 1280（照 `VW/backend/cover.cjs:153-157` `framePng` 的尺寸規則，改輸出 .jpg）≈ 150–300 KB／格。100 支影片 × 2 格 ≈ 60 MB，R2 月費不到 NT$1。
  - 帳冊：每格 1 列 asset（`costUsd: 0`，不扣點）。
  - 重複：同一支影片再比一次不可再取再登記 → 後端以「影片網址＋時間點」記住已取的格（影片網址本身唯一：`/generated/<uuid>`、`/media/<sha>/`），第二次直接回原網址。`main.ingest` 對同網址已會回 `existing`（`main-system.cjs:152`），但新 uuid 檔不同網址，所以 memo 一定要有。
- 沒選的路：讓 NA 收 base64 圖。省儲存，但要改 NA 的 confused-deputy 守衛契約（`route.ts:46-48`）且格不進帳冊、沒血緣 → 不採用。

## Q3 MAX_PAIRS 12 對夠不夠、費用
- 計價（`video-cost.ts:191-196`）：一次呼叫 input＝對數×2×1600＋400 tokens，output 以上限 1024 計；模型 `claude-opus-5-5`（`NA/lib/ai/claude-params.ts:21`）＝ US$4／M in、US$20／M out（`NA/lib/ai/cost-model.ts:61`）；匯率 32（`NA/public/editor-shared/image-models.js:18`）。
  - 一次呼叫＝ NT$0.71 固定＋ NT$0.41／對。
  - 1 對 NT$1.12；6 對 NT$3.16；12 對 NT$5.62（上限）。
- 依 Q1（有影片 → 2 格、不比畫面）：6 鏡全有影片＝12 對＝**1 次 NT$5.62**，剛好在閘內；12 鏡＝24 對 → 不夠。
- 三個選項：
  - A 提高上限到 24：要一起把 `maxOutputTokens` 1024 調高（24 筆結果×每筆約 60–70 tokens ≈ 1,600 > 1024 → `claudeIncomplete` 502，`route.ts:79`、`:83-84`），還有 45 s 逾時風險（`route.ts:27`）；24 對單次約 NT$11.2。要改 NA。
  - **B 分批（建議）**：VW 端每 12 對一批，先逐批報價（`quote:true` 免費）加總給一次確認，再逐批跑。NA 不改；24 對＝2 次＝ NT$11.24，跟 A 差不到 NT$0.1。也順便修掉 F2（13 鏡以上被默默截掉）。
  - C 只比影片不比畫面：已含在 Q1 的規則裡（有影片的鏡頭不比畫面），單獨不足以解決 >6 鏡。
- 結果對回哪一格：NA 結果只認 `sceneIndex`（數字，`route.ts:29`、`:92`）。VW 給每一對一個**流水號**當 `sceneIndex`（1..N，每批內唯一），自己記「流水號 → {鏡頭, 畫面／中段／結尾, 格網址}」，NA 不改。

## Q4 結果怎麼呈現
- 現況：步驟 3 區塊底下每對一行「鏡頭 N：像同一個角色／不像／無法判斷（說明）」（`projects-bible.js:45-52` `checkLines`，由 `mount` 插入 `[data-step="3"]`，`:56-58`）；存在記憶體（F4）。
- 建議（同一個位置，不另開面板）：
  - 每個鏡頭一行，列出比了哪幾格：`鏡頭 03　影片中段 2.5 秒：像｜影片結尾 4.9 秒：不像（髮色變金）`；沒影片的鏡頭寫 `畫面：像`。
  - 每格前一張小縮圖（取出的那格本機網址），點開看原圖 → 使用者看得到「是哪一格不像」。
  - 確認框改寫成「比對 N 組（M 個鏡頭，分 K 批）…NT$x」，不再把「對」說成「鏡頭」（`projects-bible.js:116`）。
  - 有鏡頭沒比到（沒綁角色、角色沒參考圖、格登記失敗）在結果最後一行列出鏡頭編號＋原因，不默默略過。

## Q5 沒有核准版時
- 現況：直接擋並提示（`projects-bible.js:100-101`）；基準必須是核准版由 `u9-bible.cjs:85-104` 守（F3：gate 沒跑它）。
- 結論：**規則維持**（拿未核准的本機編輯當基準，等於自己跟自己比）。把死路改成一步路：
  - 沒核准版 → `confirm("還沒有核准版本。先把目前的角色存成核准版本，再用它比對？")` → 同意就跑既有 `saveApproved`（`projects-bible.js:70-86`：存草稿＋核准，一次完成）→ 核准成功才接著 `runCheck`。
  - 核准要 owner／admin（`NA/app/api/video/story-bibles/[id]/approve/route.ts:8` 403）：非 owner／admin 存成草稿後停下，提示「要由 owner／admin 核准後才能比對」（沿用 `saveApproved` 既有訊息），不比。
  - 基準仍然只來自核准版：使用者明確同意「存成核准版本」那一刻才成為基準，不違反規則。

---

# W7 一致性比對也比影片（實作卡）

背景：repo `D:\Work`；VW＝`lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/`；NA＝`…/apps/next-admin/`。先讀 `CLAUDE.md`、`agency-os/AGENTS.md`。在自己的 worktree commit；不 push、不動 `main`、不改 `WORKLOG.md`／`TASKS.md`／本目錄的 `DISPATCH.md`；部署不是你的事。回報操作者一律繁體中文，金額 NT$。先 `git fetch origin`，確認工作樹乾淨且 HEAD＝`origin/main`（不是就 `git checkout --detach origin/main` 後開新分支，不要 reset）。**W5 併入 main 後才開工**（共用取格函式）。行號是 main `b4f48d904` 的；查證全文 `briefs/W6-plan.md`。

任務一句：一致性比對現在只比鏡頭的靜態畫面；改成有影片的鏡頭比影片的中段與最後一格，超過 12 對分批，結果標出是哪一格。

## 問題
1. 影片裡人物變了抓不到：`runCheck` 只送 `s.image`（`VW/scripts/projects-bible.js:107`）。
2. 只走角色圖生影片、沒有畫面的鏡頭完全不比（`projects-0.js:875`、`:896`；`episode-spine.js:191-198`）。
3. 超過 12 對被 NA 默默截掉（`NA/.../visual-consistency-check/route.ts:50`），確認框說「N 個鏡頭」（`projects-bible.js:116`）。
4. 沒核准版是死路（`projects-bible.js:101`）。
5. `tests/u9-bible.cjs` 不在 `tests/gate.cjs` 清單。

## 已知事實
- NA 只收 R2 公開桶網址（`route.ts:46-51`、`NA/lib/storage/r2.ts:73`）；結果只認數字 `sceneIndex`（`route.ts:29`、`:92`）；上限 12 對（`NA/lib/content/video/video-cost.ts:191`）；output 上限 1024 tokens。
- 公開網址：`/bible/public-urls`（`VW/backend/api.cjs:2030`）→ `VW/backend/story-bible.cjs:78-82`，只認已登記的本機檔（`main-system.cjs:374`），一次 ≤ 60 個。
- 登記：`register(url, origin, { sources, costUsd, jobId })`（`api.cjs:133-138`）；範本＝封面候選圖登記（`api.cjs:220-225`）。
- 取格尺寸規則：`VW/backend/cover.cjs:153-157` `framePng`（長邊 1280）；W5 的「取最後一格」後端操作（併入後以實際檔名為準）。
- 計價：NT$0.71／次＋NT$0.41／對（`video-cost.ts:192-196`、`cost-model.ts:61`、匯率 32）。

## 要做的
1. 後端 `POST /bible/video-frames { videos: [url] }`（≤ 30 支；只收本組織本機影片，照 W5／既有 `localFile` 檢查）：每支取 50% 與「片長 − 0.05 s」兩格，存 JPEG（長邊 1280），以 `register(frameUrl, { kind: "render" }, { sources: [影片網址], costUsd: 0, jobId: "frame:<影片 id>:<mid|last>" })` 登記；回 `{ frames: { [影片網址]: [{ at, label: "mid"|"last", url }] } }`。以「影片網址＋label」記在 dataDir 一個 json（原子寫，照 `main-system.cjs:98-102` `saveIndex`），同一支影片第二次直接回舊格，不再取、不再登記。最後一格與 W5 取的是同一格時共用 W5 的函式。不呼叫供應商、不計費。
2. `runCheck`（`projects-bible.js:99-121`）：
   - 有 `shot.video` 的鏡頭 → 比中段＋結尾兩格（不比畫面）；沒影片有畫面 → 比畫面（現況）；兩者都沒有 → 列為未比。
   - 每對給流水號當 `sceneIndex`，VW 記流水號 → {鏡頭, 格類別, 秒數, 本機網址}。
   - 每 12 對一批；逐批 `quote:true` 加總，一次確認：「比對 N 組（M 個鏡頭，分 K 批），約 NT$x」；確認後逐批跑，某批失敗照記該批錯誤，其餘照常顯示。
   - `public-urls` 一次 ≤ 60：多於 60 個網址分次查。
3. `checkLines`（`projects-bible.js:45-52`）：每鏡一行，列每一格的結果與秒數，前面一張小縮圖（本機網址）可點開；最後一行列出沒比到的鏡頭編號＋原因（沒綁角色／角色沒參考圖／格沒登記成功）。
4. 沒核准版（`projects-bible.js:101`）：改成 confirm「還沒有核准版本。先把目前的角色存成核准版本，再用它比對？」→ 同意跑既有 `saveApproved`，核准成功（重讀 `load(true)` 有 approved）才接著比；403 停在草稿並沿用既有提示。
5. `tests/gate.cjs` 清單加 `u9-bible`。

## 既有資料
舊專案沒有任何新欄位：比對結果仍只存在記憶體 `checks`（不新增持久欄位）；舊鏡頭只有 `image` 沒 `video` 照舊比畫面。dataDir 沒有 memo 檔時視為空。測試：舊形狀的鏡頭（只有 `image`、沒 `video`、沒 `id`）照舊送一對畫面。

## 不要做
- 不改 NA（route、計價、上限、output tokens 都不動）。
- 不改「比對基準必須是核准版」：基準只從核准版文件解出（`projects-bible.js:102-104`）。
- 不把結果存進專案資料；不自動比對（一定使用者按、先報價再確認）。
- 不動角色頁、影片模型清單、W5 的「接上一鏡」行為。

## 測試
不做無效益測試：只寫卡片／finding 點名的測試；突變只做在隱私／可見範圍／擦除／同意／擁有權的守衛，一個守衛一次。
點名的：
- `/bible/video-frames` 只收本組織本機影片（別的網址、`..`、別組織的檔 → 拒絕；擁有權守衛，做一次突變）。
- ffmpeg 產一支 2 秒測試片（前後畫面不同）：回兩格，最後一格≠中段；同一支第二次呼叫回同網址、`register` 只被呼叫 2 次。
- `runCheck`（照 `u9-bible.cjs` 的假 fetch 寫法）：有影片的鏡頭送 2 對且不送畫面、沒影片的送畫面；13 對 → 2 批、確認框總價＝兩批報價相加；流水號對回正確鏡頭與格。
- 沒核准版 → 不同意則不送任何比對；同意且核准成功才送；核准 403 則不送（同意守衛，做一次突變）。
- 既有資料那條舊形狀測試。

## 驗收指令
`node tests/gate.cjs`（含新加入的 `u9-bible`）；你新增的測試照既有清單加入 gate；頁面在本機實看（被佔就換埠）：一集 2 鏡（一鏡有影片、一鏡只有畫面）按比對 → 確認框文字與分組數正確（不必真的按確認、不跑付費）。然後 `/codex-review`，最多兩輪。

## 回報格式
`FILES:`／`TESTS:`／`RISKS:` 三行加一句結論。

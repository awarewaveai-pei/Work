# 影片工作台接筆電免費生成 — 計畫（監工用）

建議模型：監工 Fable 5.2；各卡見下。回報操作者一律繁體中文，金額 NT$。

## 0. 目標與不變量
目標：video.aware-wave.com 的「動起來」多一個「筆電（免費）」來源，跟 Gemini／Replicate 並排；可做照片動（只給首幀）與首尾幀（首幀＋尾幀）。分鏡圖可選 Codex 免費生圖。操作仍在網站，生成在筆電顯示卡（WSL ComfyUI，見記憶 project-local-video-wsl-comfyui）。

不變量：
- I1 一個供應商介面：筆電＝`VIDEO_VENDORS` 的第三個成員，實作同一組 `{ MODELS, token, create, status, download, cancel }`（`backend/generation-policy.cjs:34`，介面範例 `backend/gemini-video.cjs:80`）。工作建立、輪詢、下載、取消都走既有路徑（`backend/api.cjs:1009`、`:1112-1120`、`:1795`、重啟接手 `:346`），不另開一條影片流程。
- I2 佇列要能撐 10 分鐘以上的工作、可排很多段、重開不丟：**不重用** next-admin 的記憶體佇列（`next-admin/lib/tarot/codex-bridge.ts:36` 租期 4 分鐘、存在記憶體）。筆電佇列存在 video-workbench 的資料目錄（跟 jobs 同一處持久化）。
- I3 筆電只往外連：工人向 video.aware-wave.com 的內部端點領工作、回報心跳、上傳 mp4；主機從不連筆電。密鑰獨立一把（`LAPTOP_VIDEO_SECRET`），不跟 Codex 生圖共用。
- I4 引擎可換：工人只呼叫一個「生成一段」接口（契約見 §2 L3）；加速監工台（`local_8df374a3…`）定案後只換接口內部，不動工人與網站。
- I5 只限本人：筆電來源只對擁有者顯示與接受（同 Codex 生圖 `image-models.js:66` operatorOnly 的規則）。
- I6 費用 NT$0：價格列 `usdPerSec: 0`、帳本照記一筆 0；「available」＝工人 60 秒內有心跳。
- I7 顯示卡一次一個：工人一次只跑一段；加速監工台在跑 GPU 測試時，工人不接工作（判準＝與加速監工台共用的flock 鎖 `/run/lock/gpu.lock`（WSL 內；`exec 9>/run/lock/gpu.lock; flock -n 9` 拿不到＝忙；拿到後寫 `/run/lock/gpu.owner`「pid 工作 時間」只供顯示；不用 trap、不用 rm：程序被硬殺／睡眠／重啟時 kernel 自動放鎖，ComfyUI 子程序繼承 fd 9 故顯示卡真在用時鎖還在；加速監工台 run-bench.sh 同一把，2026-12-02 與其對齊）。鎖只由引擎 `clip.sh` 拿；工人跑在 Windows，不自己檢查，引擎 exit 4 → 回 `gpu_busy`（退回佇列不算次數）並等 60 秒再領）。

## 1. 已有、直接沿用
- 首尾幀畫面：`scripts/generator-controls.js:120`（firstFrame／lastFrame 欄位）、`:253`。後端目前在 `backend/generation-policy.cjs:103` 擋「尾幀控制需要專用服務，尚未接入」→ 筆電來源要讓這條只對不支援尾幀的模型成立。
- 接上一鏡（上一鏡最後一格當第一格）、角色參考、一致性比對、轉場、快速輸出：都已上線（`agency-os/handoffs/2026-11-29-video-story-consistency/DISPATCH.md`）。
- 接片：video-service `pipeline.py:660-671`（bookends／xfade；`none` = 直接切）。

## 2. 卡
### L1 工作台：筆電佇列＋供應商（Opus 5.5）
- 新檔 `backend/laptop-video.cjs`：實作 I1 介面；`create` 把工作寫進持久佇列（id、首幀、尾幀、描述、秒數、比例、建立時間），回 providerId；`status` 讀佇列（queued／running＋已跑秒數／succeeded／failed）；`download` 讀上傳的 mp4；`cancel` 標記取消（工人下次心跳收到就停）。
- `api.cjs` 加三個內部端點（只收 `LAPTOP_VIDEO_SECRET`）：`claim`（長輪詢 25 秒）、`heartbeat`（帶 jobId、進度）、`complete`（multipart 上傳 mp4 或錯誤碼）。工作租期＝最後心跳後 3 分鐘，逾時退回佇列一次，第二次標失敗。
- `generation-policy.cjs`：`VIDEO_VENDORS` 加 `Laptop`；`videoModels` 加兩列 `laptop-wan22-i2v`（只首幀）、`laptop-wan22-flf`（首＋尾幀），`usdPerSec 0`、`firstFrame true`、`audio false`、`available` 依心跳、只給擁有者（I5）；`:103` 尾幀檢查改成「模型不支援尾幀才擋」。
- 驗收：單元測試涵蓋 claim／heartbeat 逾時退回／complete／cancel／重啟後佇列還在；擁有者以外看不到兩列；既有 Gemini／Replicate 測試不改全過；`node tests/gate.cjs`。

### L2 筆電工人（Opus 5.5）
- 新檔 `scripts/laptop-video-worker.mjs`（不塞進 `codex-image-worker.mjs`：不同主機、不同密鑰、工作長度差 10 倍）。只往外連 `VW_BASE`（預設 https://video.aware-wave.com）；單一實例鎖；30 分鐘沒工作自己停；每 30 秒心跳；收到取消就停掉引擎。
- 下載首尾幀 → 呼叫 L3 接口 → 上傳 mp4。錯誤碼：`engine_failed`、`engine_oom`、`gpu_busy`（I7）。
- 跟 Codex 生圖同一個「啟動筆電」：改 `scripts/codex-image-worker-install.ps1` 的啟動器，同時拉起兩支工人（各自有鎖，已在跑就不重開）。
- 驗收：`scripts/__tests__/laptop-video-worker.test.mjs`（假伺服器＋假引擎：領工作→心跳→上傳；取消中途停；引擎失敗回錯誤碼；GPU 鎖存在時不領）；筆電實跑一次對本機假端點。

### L3 引擎接口 v1（Sonnet 5.5）
- 進 repo：`scripts/local-video-engine/`：`clip.sh`（WSL 內執行）＋`flf.py`（自 `D:\AI\flf.py` 搬入，加 I2V 分支：沒有尾幀時用 `WanImageToVideo`）＋`run-seg.sh` 的「每段一個新 ComfyUI」做法。
- 契約（給加速監工台的唯一介面）：`clip.sh --start A.png [--end B.png] --prompt-file P.txt --seconds 5 --out OUT.mp4` → exit 0＋OUT.mp4；exit 3＝記憶體不足；其他＝失敗；stdout 最後一行 JSON `{seconds_total, seconds_sampling}`。
- 驗收：同一段 K04→K05（`D:\AI\full3min`）跑出 81 格 mp4；無尾幀跑一次照片動。

### L4 工作台畫面（Opus 5.5）
- 「動起來」模型按鈕多「筆電（免費）」兩顆，標 NT$0、標「筆電要開著，一段約 9 分鐘」；離線時可選但顯示「筆電離線」＋「啟動筆電」鈕（沿用 Codex 生圖的 awarewave-codex:// 連結）。
- 首尾幀模式：選了筆電首尾幀時，尾幀可「用下一鏡的分鏡圖」一鍵帶入（專案頁鏡頭卡）。
- 進度：卡片顯示「排隊第 n／生成中 m 分」。
- 驗收：本機 4178 實看；其他帳號看不到；無下拉（`check-mocks.py`）。

### L5 分鏡圖可選 Codex 免費生圖（Sonnet 5.5）
- `next-admin/public/editor-shared/image-models.js:73` `VIDEO_SCENE_MODELS` 的 OpenAI 組加 `codex-image`（operatorOnly）；`api/internal/video/workbench/scene-image` 對 codex-image 走 `deferIfCodex`（`codex-bridge.ts:362`）回 202，`video-workbench/backend/scene-image.cjs` 收到 202 就輪詢結果。
- 驗收：既有付費模型路徑不變；codex-image 筆電離線時回明確錯誤；scene-image 測試加一條 202 輪詢。

### L6 一鏡到底接縫（改在源頭；併入 L3 引擎，Sonnet 5.5）
- 首尾幀片段的最後一格＝下一段的第一格，接起來會停一格。2026-12-02 監工改設計：不在快速輸出（跨 video-workbench／next-admin／video-service）加旗標，改由引擎在有 `--end` 時只輸出前 80 格（剛好 5.0 秒 @16fps），任何接法都不重複；照片動（無尾幀）維持 81 格。
- 驗收：K04→K05 輸出 80 格；只給首幀 81 格；README 寫明。

### L7 部署＋線上實走（監工）
- 一批一次部署：`sg-deploy.sh video-workbench`＋`next-admin`。主機設定（待決 1，皆經 `safe-infra-patch.sh`）：video-workbench 容器加 `LAPTOP_VIDEO_SECRET`、`CODEX_IMAGE_OWNER_USER_ID`（擁有者規則同 `next-admin/lib/tarot/codex-bridge.ts:124` codexAllowed）；nginx `video.aware-wave.com` 加 `location /api/laptop-video/` → video_workbench、`client_max_body_size` 夠 mp4（否則落到 `nginx/default.conf:715` 的 next-admin，上限 50M）。
- L1 合約修正（2026-12-02 工人回報、監工核對 `server.cjs:62-66,153`）：正式環境每 org 一個 createApi，`/api/laptop-video/*` 不經 tenant 解析 → 佇列放 server 根 `dataDir/laptop-video`（全程序一份），端點由 `laptop-video.cjs handle()` 在 `server.cjs` tenant 判斷前處理。
- 線上實走：開專案 → Codex 生 4 張分鏡圖 → 每鏡選「筆電（免費）首尾幀」→ 快速輸出 15 秒 → 對照 `D:\AI\test15\一鏡到底_15秒.mp4`。

### L8 換成加速版引擎（Sonnet 5.5）
- 等加速監工台定案（它的 S 系列結果）。只改 `scripts/local-video-engine/` 內部；契約不變；同一段回歸並記秒數。

### L9 分鏡圖可選筆電本機生圖（2026-12-03 操作者開；拆 L9a／L9b，檔案不重疊）
依據：`agency-os/reports/model-bakeoff/2026-12-local-image/`（27 張實測＋操作者排名）。三個本機模型：`laptop-zimage`（只文字）、`laptop-klein`（文字＋參考圖 ≤2）、`laptop-qwen-edit`（一定要參考圖，1–2 張）。只限擁有者（I5）、NT$0（I6）、顯示卡鎖（I7）。
- 合約（兩卡共用）：Codex 生圖橋（`NA/lib/tarot/codex-bridge.ts`）的 `SubTool` 加 `"comfy"`；圖片工作加 `engine: "zimage"|"klein"|"qwen-edit"`（tool＝comfy 時必有）。工人 claim 的 `tools` 列出 `comfy` 才領得到 comfy 工作；claim 回傳的圖片工作帶 `engine`、`refRole`（現況 `codex-bridge.ts:280` 漏傳 `refRole`，一併修：回傳由 `CodexJobInput` 全欄位組成，不再逐欄挑）。錯誤碼：`laptop_gpu_busy`（引擎 exit 4）、`laptop_oom`（exit 3）、`laptop_engine_failed`（其他）、`laptop_bad_refs`（張數不符）。
- L9a（筆電端，Opus）：`scripts/local-image-engine/`（`image.sh`＋`run.py`＋`graphs/`，自 `D:\AI\bench\graphs` 與 `D:\AI\bench\U1\run.py` 收進 repo；鎖與 ComfyUI 起停照 `scripts/local-video-engine/clip.sh`）；`scripts/codex-image-worker.mjs` 偵測 WSL＋引擎在 → claim 帶 `comfy`，comfy 工作改呼叫 `image.sh`。
- L9b（主系統端，Opus）：`codex-bridge.ts`（comfy 工具、engine、refRole）、`image-gen.ts`（三個模型）、`image-models.js`（三列＋`VIDEO_SCENE_MODELS` 新組「筆電（免費）」）、`scene-image/route.ts`（擁有者判斷與延後執行改用「訂閱／筆電生圖模型」集合，不再寫死 `"codex-image"`）。
- L9c（監工）：整合、實跑三模型各一張（等加速監工台空出顯示卡）、部署 next-admin（＋影片工作台若有改）、正式站實走。
- 給 banner（R4-N，`2026-11-26-banner-pro-design/PLAN-R4.md`；操作者 2026-12-03「本機生圖的所有模型都要加入, 並註明其特色」）：`image-models.js` 三列加 `operatorOnly: true` 與 `note`＝特色（laptop-zimage「寫實照片最好；只能文字生圖，不能放商品照」、laptop-klein「參考圖顏色最接近；可放商品照（參考圖 ≤2）」、laptop-qwen-edit「人像保持好；一定要給參考圖（改圖用）」）；banner 共用同一條 codex-bridge comfy 路，不另開路由。L9 合併後通知 banner 監工接 R4-N。

## 3. 順序
B1：L1、L2、L3 同時（檔案不重疊）。B2：L4、L5、L6 同時。B3：L7。L8 等加速監工台。
GPU：L3、L2 實跑、L7 實走都要顯示卡 → 先在加速監工台登記空檔（I7）。

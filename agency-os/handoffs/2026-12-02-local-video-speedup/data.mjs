// 本機免費 AI 監工台 -- 唯一的狀態來源。改這裡，然後 `node build.mjs` 重生 supervisor.html，`node check.mjs` 驗規則，再發布到同一個網址。
// 範圍：筆電本機免費生成圖片、影片、文字、語音、音樂（兩個討論 session 的結論合併）。研究數字正本在共用筆記；測試結果只寫在 RESULTS。
// 狀態：未開始＝not_started；進行中＝in_progress；完成＝done（必有 commit）。

export const META = {
  title: '本機免費 AI 監工台',
  updated: '2026-12-03',
  self: 'agency-os/handoffs/2026-12-02-local-video-speedup/',
  notes: 'C:\\Users\\user1115\\AppData\\Roaming\\Claude\\side-session-notes\\local_d93b8384-d380-48c2-829d-df590ccb06b3\\',
  scripts: 'D:\\AI\\flf.py、D:\\AI\\run-seg.sh、D:\\AI\\full3min\\run-all.py',
  bench: 'D:\\AI\\bench\\',
};

export const COPY = {
  sub: '目標：在筆電上免費生成圖片、影片、文字、語音、音樂，能用本機就用本機，訂閱補上本機做不好的。顯卡只有一張，共 {total} 項測試一次只跑一項；每項量改之前和改之後，沒變好就退回。',
  updated: '更新於 {date}',
  nav: { now: '現況', tools: '每一類用什麼', results: '測試結果', steps: '測試順序', risks: '工人回報的風險', license: '商用授權', safe: '怎麼還原', open: '要你做的事', paths: '檔案' },
  now: { h: '現況', lead: '現在真的是什麼樣子。' },
  tools: { h: '每一類用什麼', lead: '目前的決定。測試結果出來後再改。', count: '{n} 類' },
  results: { h: '測試結果', lead: '每做完一項就填一列：改之前、改之後、畫質、決定。', count: '{n} 列', cols: { before: '改之前', after: '改之後', quality: '品質', verdict: '決定' } },
  steps: { h: '測試順序', lead: '先做影片加速（新版 PyTorch 等設定圖片也會用到），再測圖片、影片接法、成片處理，最後是文字、語音、音樂和接上影片工作台。', count: '{done}／{total} 完成' },
  risks: { h: '工人回報的風險', lead: '每條都有處置：現在處理、做到那一步時處理，或記下不處理的理由。', count: '{n} 條' },
  license: { h: '商用授權', lead: '要拿去賣或放上客戶網站前看這裡。真的商用前，再逐一讀官方授權條款。' },
  safe: { h: '怎麼還原', lead: '每一項都能退回，舊的東西一律保留到確定不用。' },
  open: { h: '要你做的事', lead: '只有這幾件需要你，做到那一步才問。', none: '目前沒有需要你做的事。', count: '{n} 件', before: '在 {code} 之前', src: '出處' },
  paths: { h: '檔案', self: '本頁來源', notes: '研究筆記', scripts: '現在的影片腳本', bench: '每項測試的輸出', howto: '改 data.mjs 後執行 node build.mjs 和 node check.mjs，再發布到同一個網址。' },
  label: { yes: '是', no: '還沒', todo: '未開始', doing: '進行中', done: '完成', risk: '風險', who: '執行', evidence: '完成的樣子', details: '細節', depends: '需先完成', none: '無', files: '檔案', card: '紀錄', doneAt: '完成於', decided: '決定', group: '可同時做：', item: '第 {n} 項' },
};

export const NOW = [
  { what: '顯卡可以拿來測試。', state: 'yes', ev: '3 分鐘影片 2026-12-02 19:11 手動停在第 23 段，前 23 段已接成「橘貓的一個下午_前23段.mp4」。B0 已量完。' },
  { what: '全部測試用的模型已同意下載（S4–S7 與 127 GB 清單）。', state: 'yes', ev: '你 2026-12-02、12-03 同意。輕量 VAE、NVFP4 high 已核對 sha256。2026-12-03 起改用 hf download（多段平行，約 1.8 MB/s；單線 curl 只有約 0.1 MB/s），NVFP4 low 和 127 GB 清單下載中，每個檔對上 sha256 才改正式檔名。' },
  { what: 'Ubuntu 在 D 槽，正式影片用的模型在 Ubuntu 自己的硬碟。', state: 'yes', ev: 'S2 完成 2026-12-02：C 槽剩餘 24 → 80 GB；一段影片約 660 → 428 秒。' },
  { what: '顯卡共用規則。', state: 'yes', ev: '所有用顯卡的工作先拿 WSL 裡的 /run/lock/gpu.lock（flock）；程式結束時自動放開，不會殘留。影片工作台的 clip.sh 也用同一把。' },
  { what: '本機能生影片。', state: 'yes', ev: 'WSL 裡的 ComfyUI＋Wan 2.2 14B，首尾幀 832×480，5 秒一段：加速前約 11 分鐘（664 秒），S7 定案後約 2.5 分鐘（154–167 秒）。' },
  { what: '影片加速 S2–S7 做完。', state: 'yes', ev: '採用：模型放 Ubuntu 硬碟、ComfyUI 常駐、CUDA 13 新環境、SageAttention、NVFP4 主模型。不採用：輕量 VAE（畫質變軟偏色）。S1 散熱要你在場。指令已交影片工作台（L8）。' },
  { what: '本機能生圖片。', state: 'yes', ev: '2026-12-03 測完三種：文字生圖 klein 9–15 秒；參考圖生圖 Qwen-Image-Edit 75–141 秒（草稿 klein 21–33 秒）；人像不變 klein 15–30 秒（1344×768）。影片工作台接入中（L9）。' },
  { what: '本機能生文字。', state: 'no', ev: 'Ollama 已裝好，但還沒下載模型，也沒測過會不會被「智慧型應用程式控制」擋。平常寫字用 Claude／ChatGPT 訂閱。' },
  { what: '本機能語音轉文字。', state: 'yes', ev: '會議服務已經有 faster-whisper，不用另外裝。' },
  { what: '本機能生語音、音樂。', state: 'no', ev: '還沒裝。' },
  { what: '加速用的模型檔確認存在。', state: 'yes', ev: 'Hugging Face 查證：NVFP4 版 Wan 2.2 I2V high／low 各 8.38 GB；輕量 VAE lighttaew2_1 45 MB。' },
];

// 每一類的決定（兩個討論 session 的結論）
export const TOOLS = [
  { h: '圖片', t: '本機三種模式：文字生圖用 FLUX.2 klein 4B；參考圖生圖用 Qwen-Image-Edit 2511（要快用 klein）；人像不變用 klein。圖裡要中文字用 Qwen-Image 2512（I2 實測三張全對，klein 全錯）。Codex 訂閱留作對照和本機做不好的。', small: 'Z-Image Turbo 當文字生圖備用。SD 1.5、SDXL Lightning 已淘汰；FLUX.1 Dev 不能商用。' },
  { h: '影片', t: '本機 Wan 2.2 I2V 14B（現在用的），加速後再比 SVI 接片和首尾幀。只有要 1080p、對嘴或趕時間，才按段租雲端顯卡。', small: 'AnimateDiff、SVD、Wan 2.1 1.3B 都比現在用的差。' },
  { h: '文字', t: '主力是 Claude／ChatGPT 訂閱。本機 Ollama＋qwen3.5:9b 只當離線備援。', small: 'LM Studio、Jan、Open WebUI 不必裝。' },
  { h: '語音合成', t: '本機 Qwen3-TTS 或 CosyVoice 3，中文比較好。', small: 'Kokoro 中文弱。聲音複製只用自己或對方同意的聲音。' },
  { h: '語音轉文字', t: '用會議服務已有的 faster-whisper。', small: '不必另裝 Buzz。' },
  { h: '音樂', t: '本機 ACE-Step 1.5，顯示記憶體不到 4 GB 就能跑。', small: 'MusicGen 的模型檔不能商用。' },
  { h: '電費', t: '滿載約 NT$0.6–0.9／小時。例：3 分鐘影片約 5.4 小時，電費約 NT$5。', small: '真正的成本是等待時間、硬碟空間，以及跑的時候顯卡不能做別的事。' },
];

export const LICENSE = [
  { h: '可以商用', t: 'Wan 2.2、Z-Image、FLUX.2 klein 4B、Qwen-Image 2512、Qwen-Image-Edit 2511、Qwen3-TTS、CosyVoice、ACE-Step 1.5、Qwen3.5。' },
  { h: '不能商用', t: 'FLUX.1 Dev、MusicGen 模型檔、F5-TTS。' },
  { h: '先讀條款', t: 'LTX-2／LTX-2.3 是自家授權，小公司免費。Qwen-Image 不同版本授權不同：2512 可商用，2.1 只能研究用。' },
];

// 測試結果：每做完一項加一列。code 對應下面的步驟。
export const RESULTS = [
  { code: 'R1', what: '後面各項測試的流程檔與下載清單', before: '沒有', after: '各項流程檔都通過語法檢查並印得出流程；用到的節點名稱和欄位全部對照過原始碼，沒有未確認的', quality: '—', verdict: '完成。下載合計約 127 GB，等你同意（要你做的事第 5 件）。8 條風險已列在「工人回報的風險」。' },
  { code: 'B0', what: '正式基準：K04→K05、seed 42，跑兩次（第二次時背景在下載模型）', before: '總 664 秒、656 秒', after: '生成 273 秒、283 秒；開 ComfyUI 11 秒；其餘（讀模型、載入、編碼解碼、存檔）380 秒、362 秒', quality: '基準畫面：D:\\AI\\bench\\results\\B0-1-f01／f40／f81.png', verdict: '一半以上的時間在等，顯卡平均使用率只有 49–52%。先做 S2、S3 省等待。' },
  { code: 'B0', what: '改之前的參考（3 分鐘影片 seg04–seg20 的實際紀錄）', before: '每段 526–677 秒，平均約 571 秒', after: '—', quality: '—', verdict: '參考用。正式基準在 B0 用同一段、同一個 seed 重跑兩次。' },
  { code: 'B0', what: '改之前的顯卡狀態（生成中取樣約 4 分鐘）', before: '使用率 97–100%；功耗 57–73 W；溫度 77–80°C；時脈 1200–2650 MHz（最高 3090）', after: '—', quality: '—', verdict: '瓶頸是運算；熱了會降速，所以加了 S1 散熱。' },
  { code: 'S2', what: 'Ubuntu 搬到 D 槽、6 個模型複製進 Ubuntu 硬碟（同一段、同 seed，跑三次）', before: 'B0：總 664、656 秒；其餘 380、362 秒', after: '總 428、605、406 秒；生成 279、289、284 秒（不變）；其餘 140、290、112 秒', quality: '同 seed 對照圖在 D:\\AI\\bench\\results\\S2-*', verdict: '採用。取中位數約省 35%，省的全在讀模型。605 秒那次原因未查明（那次沒有記錄記憶體），第三次記錄顯示沒有用到 swap。ComfyUI 的 fast_disk 只認實體 NVMe，在 WSL 永遠是 False，不能拿來判斷。' },
  { code: 'S3', what: 'ComfyUI 常駐（同一段、同 seed，連跑三次，每段做完呼叫 /free）', before: 'S2：總 428、605、406 秒', after: '總 361、358、352 秒；生成約 277 秒（不變）；其餘 72–81 秒；第 2、3 次沿用同一個 ComfyUI', quality: '同 seed 對照圖在 D:\\AI\\bench\\results\\S3-*', verdict: '採用。比 S2 再快約 15\\。第 1 次還沒沿用就已 361 秒，部分改善可能來自系統檔案快取。連跑時 swap 最多 9.4 GB，跑完歸零。' },
  { code: 'S4', what: '輕量 VAE lighttaew2_1 解碼（在 S3 上，跑兩次）', before: 'S3：總約 357 秒；其餘 72–81 秒', after: '總 325、319 秒；生成 271、272 秒；其餘 47 秒', quality: '畫面變軟、細節少；第 81 格偏藍（藍色平均 +9）；對照圖 D:\\AI\\bench\\results\\cmp-S3-S4-f40.png', verdict: '不進正式流程，只當草稿模式選項。省約 35 秒（10\\），但它是預覽用解碼器，畫質掉得看得出來。S5 起沿用原 VAE。' },
  { code: 'S5', what: 'CUDA 13 版 PyTorch 新環境 venv-comfy-cu130（在 S3 上、原 VAE，跑兩次）', before: 'S3：總約 357 秒；生成約 277 秒；其餘 72–81 秒', after: '總 359、347 秒；生成 265、264 秒；其餘 85、83 秒；最高溫 87°C', quality: '同 seed、同模型，畫面與 S3 相同等級', verdict: '採用，當 S6、S7 的基礎。總秒數持平：生成快約 12 秒，載入慢約 10 秒。cu130 警告消失，NVFP4 運算（scaled_mm_nvfp4）顯示可用。舊環境保留。' },
  { code: 'S6', what: 'SageAttention（KJNodes 節點、sageattn_qk_int8_pv_fp16_cuda），在 S5 上跑兩次', before: 'S5：總 359、347 秒；生成 265、264 秒', after: '總 367、327 秒；生成 226、234 秒；第 1 次其餘 131 秒（同時有背景下載在寫硬碟）', quality: '沒有黑畫面；色彩平均與 S5 相差不到 1；對照圖 D:\\AI\\bench\\results\\cmp-S5-S6-f40.png', verdict: '採用。生成約少 13\\。' },
  { code: 'S7', what: 'NVFP4 主模型（4 步加速已內建，LoRA 強度設 0 跳過），疊在 S6 上跑兩次', before: 'S6：總 367、327 秒；生成 226、234 秒', after: '總 167、154 秒；生成 93、107 秒；其餘 64、47 秒', quality: '畫質同等級，沒有糊或黑；中段鏡頭位置與 S6 不同、首尾一致；對照圖 D:\\AI\\bench\\results\\cmp-S6-S7-small.jpg', verdict: '採用，定案為正式引擎。B0 664 秒 → 154–167 秒，約快 4 倍。指令已交影片工作台（L8）：ComfyUI 用 venv-comfy-cu130 啟動，flf.py 加 --patch S6-sage.json --patch S7-nvfp4.json。' },
  { code: 'I1', what: '文字生圖：Z-Image Turbo（NVFP4）和 FLUX.2 klein 4B，同三句提示詞，832×480 和 1344×768 各一輪', before: '本機沒有；Codex 一張約 45 秒', after: '1344×768：Z-Image 15.0、11.9、9.0 秒，klein 15.0、12.2、9.0 秒（第一張含載入）；832×480 兩個都 6–15 秒', quality: '兩個都清楚。Z-Image 毛的細節略好；klein 比較照提示詞（例如「傍晚檯燈」）。對照圖 D:\\AI\\bench\\results\\cmp-I1-1344.jpg', verdict: '主力 klein：速度相同、較聽提示詞，而且和「人像不變」同一個模型，不用換模型。Z-Image 當備用。' },
  { code: 'T3', what: '參考圖生圖：兩張貓的關鍵畫面（K01、K04）當參考，提示「同一隻貓睡在沙發上」，1344×768，Qwen-Image-Edit 2511 和 klein 各 3 個 seed', before: '本機沒有；Codex 一張約 45 秒', after: 'Qwen：第一張 99–141 秒，之後 75–96 秒；klein：第一張 33 秒，之後 21–24 秒', quality: '兩個都保住貓和房間。Qwen 三張都準確睡在沙發上、三張很一致；klein 有兩張把貓放在腳凳上，一張頭的姿勢怪。對照圖 D:\\AI\\bench\\results\\cmp-T3.jpg（第 1 列參考、第 2 列 Qwen、第 3 列 klein）', verdict: '主力 Qwen（準、穩）；要快的草稿用 klein。Qwen 會把約 7.5 GB 放到記憶體，做完要呼叫 /free 再跑影片。' },
  { code: 'I4', what: '人像不變生圖：先用 Z-Image 生一張虛構人臉（不用真人照片），再當參考生 3 個場景（夜市、辦公室、海邊），1344×768', before: '本機沒有', after: '生臉 18 秒；Qwen 74.8、65.7、60.0 秒；klein 29.9、17.8、15.0 秒', quality: 'klein 三個場景都認得出是同一人。Qwen 也像，但辦公室那張出現兩個同樣的女人。對照圖 D:\\AI\\bench\\results\\cmp-I4.jpg（上 Qwen、下 klein）', verdict: '主力 klein，快約 4 倍。PuLID／InstantID 不需要。三種模式的模型、sha256、流程檔已交影片工作台（L9），在 D:\\AI\\bench\\graphs\\。' },
  { code: 'I2', what: '圖裡放中文字：招牌「東西方命理」、海報「本機免費 AI 工作室」、繪本封面「橘貓的一個下午」，Qwen-Image 2512 和 klein 各一輪，1344×768', before: '本機沒有', after: 'Qwen 2512：96、48、45 秒（第一張含載入）；klein：24、9、9 秒', quality: 'Qwen 2512 三張字都對，錯字 0（海報多了一個標點）；klein 三張全是看不懂的字。對照圖 D:\\AI\\bench\\results\\cmp-I2.jpg（上 Qwen、下 klein）', verdict: '圖裡要有中文字一律用 Qwen-Image 2512，流程檔 graphs\\t2i-text-qwen2512.json 已交影片工作台。' },
  { code: 'I3', what: '貓的專屬 LoRA 要不要做', before: '—', after: '—', quality: 'T3 參考圖生圖三張貓的花紋、臉都和參考一致', verdict: '不需要，不做。之後角色跑掉再重開。' },
];

const ME = 'Opus 5.5（本 session）';
const STEP_LIST = [
  // 影片加速
  { code: 'R1', title: '準備後面測試的流程檔與下載清單', plain: '不用顯卡，和顯卡測試同時做：替圖片、接片、成片、文字、語音、音樂各項寫好可直接跑的流程檔，列出要下載的檔案、大小和授權。',
    what: '輸出：D:\\AI\\bench\\<代碼>\\run.py 與 D:\\AI\\bench\\MANIFEST.md。不下載、不安裝、不碰顯卡。',
    gate: 'MANIFEST.md 每項有檔名、大小、授權、節點來源；每支 run.py 通過語法檢查並能印出流程。', risk: 'Low', model: 'Opus 5.5（另一個 session：本機免費生成討論）', status: 'done', commit: 'bbb50c69ee', depends: [] },
  { code: 'B0', title: '量基準', plain: '影片：還沒改任何東西前，用同一段（K04→K05、seed 42、832×480、81 格）跑兩次，記總秒數、生成秒數、載入秒數、時脈和溫度。',
    gate: '兩次的數字都填進測試結果；第 1、40、81 格存成對照圖。', risk: 'Low', model: ME, status: 'done', commit: 'bbb50c69ee', depends: [], files: ['D:\\AI\\bench\\bench.py', 'D:\\AI\\bench\\run-bench.sh'] },
  { code: 'S1', title: '散熱與效能模式', plain: '影片：插電、墊高或散熱墊、切效能模式，看時脈能不能少掉降速。',
    gate: '同一段再跑兩次，時脈、溫度、秒數跟 B0 比。', risk: 'Low', model: ME, status: 'not_started', depends: ['B0'], before: '待決 1' },
  { code: 'S2', title: 'Ubuntu 虛擬硬碟搬到 D 槽，模型放 ext4', plain: '影片：C 槽只剩約 31 GB，先把 Ubuntu 的虛擬硬碟搬到 D 槽，再把模型複製進 Ubuntu 自己的硬碟，載入不再走 Windows 檔案共享。',
    what: '關 WSL 後把 ext4.vhdx 複製到 D:\\WSL\\backup\\ubuntu-20261202；wsl --manage Ubuntu --move 搬到 D:\\WSL\\Ubuntu；to-ext4.sh 把模型複製到 ~/ComfyUI/models（ComfyUI 先找這裡，設定檔不用改）。D 槽原檔保留。',
    gate: 'log 顯示模型從 /home/pei/ComfyUI/models 讀；其餘秒數比 B0 少。', risk: 'Medium', model: ME, status: 'done', commit: '53cc71c7e7', depends: ['B0'], files: ['D:\\AI\\bench\\to-ext4.sh'] },
  { code: 'S3', title: 'ComfyUI 常駐', plain: '影片：不再每段重開 ComfyUI；每段做完呼叫 /free 卸掉模型，避免記憶體不足。',
    gate: '連跑三段沒有記憶體不足；每段總秒數比 S2 少。', risk: 'Low', model: ME, status: 'done', commit: 'bb4bc93b7e', depends: ['S2'] },
  { code: 'S4', before: '待決 4', title: '輕量 VAE', plain: '影片：編碼和解碼改用 lighttaew2_1（45 MB），只加快頭尾，不影響生成步驟。',
    gate: '解碼秒數變少；同 seed 對照圖沒有色偏。有色偏就退回原 VAE。', risk: 'Low', model: ME, status: 'done', commit: 'bb4bc93b7e', depends: ['S3'] },
  { code: 'S5', title: '新環境裝 PyTorch cu130', plain: '影片和圖片共用：另建 venv-comfy-cu130，裝 CUDA 13 版 PyTorch。舊環境不動。本身不一定變快，是 S7 的前提。',
    gate: 'ComfyUI 啟動時不再出現 cu130 警告；加速後端顯示可用；同一段能跑完。', risk: 'Medium', model: ME, status: 'done', commit: 'bb4bc93b7e', depends: ['S4'] },
  { code: 'S6', title: 'SageAttention', plain: '影片和圖片共用：加快「注意力」那一半。用 KJNodes 的 Patch Sage Attention（sageattn_qk_int8_pv_fp16_cuda），不用 --use-sage-attention（在 Wan 上會出黑畫面）。',
    gate: '生成秒數比 S5 少；畫面不黑、同 seed 對照沒有明顯差異。', risk: 'Low', model: ME, status: 'done', commit: 'bb4bc93b7e', depends: ['S5'] },
  { code: 'S7', title: 'NVFP4 模型（原 T1）', plain: '影片：主模型換成 NVFP4 版（RTX 50 系列有 FP4 硬體），加快「模型本身」那一半。這個版本已內含 4 步加速，要拿掉現在的 lightx2v LoRA。',
    what: '檔案：lightx2v/Wan2.2-NVFP4-Sparse 的 Wan2.2-I2V-A14B_NVFP4_Sparse_high_comfy 與 low_comfy。它是 safetensors，能用 ComfyUI 的動態載入，GGUF 不能。',
    gate: '生成秒數比 S6 少；同 seed 對照，畫質不比 Q4 GGUF 差。差就退回 GGUF。', risk: 'Medium', model: ME, status: 'done', commit: 'bb4bc93b7e', depends: ['S6'] },
  // 圖片
  { code: 'T3', before: '待決 5', title: 'Qwen-Image-Edit 2511 生關鍵畫面', plain: '圖片：同提示詞、同一組參考圖，本機生的關鍵畫面跟 Codex 比：角色一不一致、畫質、秒數。',
    gate: '兩邊的關鍵畫面並排放進測試結果，寫出選哪一邊。', risk: 'Low', model: ME, status: 'done', commit: '0e494a94b5', depends: ['S7'] },
  { code: 'I1', title: 'Z-Image Turbo／FLUX.2 klein 4B 文生圖', plain: '圖片：不用參考圖的一般生圖，兩個本機模型跟 Codex 比畫質和秒數，選一個當本機主力。',
    gate: '同一句提示詞三邊並排；寫出每張秒數和選哪一個。', risk: 'Low', model: ME, status: 'done', commit: '0e494a94b5', depends: ['T3'] },
  { code: 'I4', title: '人像不變生圖', plain: '圖片：同一個人換場景（夜市、辦公室、海邊），臉要認得出是同一人。測試用 Z-Image 生的虛構人臉，不用真人照片。比 Qwen-Image-Edit 2511 和 FLUX.2 klein 4B；都不像才試 PuLID／InstantID。',
    gate: '每個候選 3 個場景並排，寫出像不像、秒數、授權。', risk: 'Low', model: ME, status: 'done', commit: '0e494a94b5', depends: ['I1'] },
  { code: 'I2', title: 'Qwen-Image 2512 圖中文字', plain: '圖片：圖裡要放中文字（標題、招牌）時，看 Qwen-Image 2512 的字對不對、清不清楚。',
    gate: '三種中文字樣張；錯字數和秒數寫進測試結果。', risk: 'Low', model: ME, status: 'done', commit: 'd0aa06c934', depends: ['I4'] },
  { code: 'I3', title: '貓的專屬 LoRA（視 T3 結果）', plain: '圖片：只有 T3 的角色不夠穩才做。用十幾到三十張貓的圖訓練一個小型 LoRA，讓本機生圖時貓自動長得一樣。',
    gate: 'T3 夠穩就記下「不需要」並結束；要做的話，同提示詞有 LoRA 和沒有 LoRA 並排。', risk: 'Low', model: ME, status: 'done', commit: 'd0aa06c934', depends: ['I2'] },
  // 影片接法
  { code: 'T2', title: 'SVI 2.0 Pro 接片', plain: '影片：同場景 15 秒，SVI 從上一段最後幾格往下接，跟現在的首尾幀比。SVI 不能指定結尾畫面，要看接縫改善值不值得；可能的最佳解是兩種混用。',
    gate: '兩種做法的 15 秒影片並排；寫出接縫、動作、角色有沒有跑掉。', risk: 'Low', model: ME, status: 'not_started', depends: ['I3'] },
  { code: 'X1', title: 'TurboDiffusion／Radial Attention 試跑', plain: '影片：稀疏注意力，理論上能再快，但 TurboDiffusion 外掛寫要 12 GB 顯存、沒提首尾幀；Radial Attention 在 480p 沒有資料。跑得動、畫質不變才採用。',
    gate: '一段跑完並對照；跑不動就記下原因，不採用。', risk: 'Low', model: ME, status: 'not_started', depends: ['T2'] },
  { code: 'X2', title: 'LTX-2.3 首尾幀試跑', plain: '影片：換模型的對照。LTX-2.3 有官方首尾幀範本、還能同時出聲音，大顯卡上快很多，但寫實動作和手部通常比 Wan 差，8 GB 沒有實測。只試，不換主力。',
    gate: '同一段 K04→K05 的秒數和畫面並排。', risk: 'Low', model: ME, status: 'not_started', depends: ['X1'] },
  // 成片處理
  { code: 'P1', title: '接縫調色', plain: '影片：每兩段交接的地方用 Color Match 對齊顏色，減少段與段之間的色差。',
    gate: '交接前後各一格並排，色差變小。', risk: 'Low', model: ME, status: 'not_started', depends: ['X2'], before: '待決 2' },
  { code: 'P2', title: '放大到 720p', plain: '影片：SeedVR2（3B GGUF、分塊、BlockSwap）和 FlashVSR 各放大一段，比畫質和秒數，選一個做整片。8 GB 全網沒有計時，要自己量。',
    gate: '一段的秒數乘以段數，估出整片時間；畫面不閃。', risk: 'Low', model: ME, status: 'not_started', depends: ['P1'] },
  { code: 'P3', title: 'RIFE 補幀 16→32 fps', plain: '影片：放大之後再補幀，動作更順。',
    gate: '快動作的地方沒有明顯殘影；不行就試 GIMM-VFI。', risk: 'Low', model: ME, status: 'not_started', depends: ['P2'] },
  // 文字、語音、音樂
  { code: 'L1', title: '本機文字備援', plain: '文字：Ollama 下載 qwen3.5:9b，先確認會不會被「智慧型應用程式控制」擋，再寫三段繁體中文看品質和速度。',
    gate: '能跑或被擋，結果寫進測試結果；能跑的話附每秒字數和三段樣文的評語。', risk: 'Low', model: ME, status: 'not_started', depends: ['P3'] },
  { code: 'A1', title: '本機語音合成', plain: '語音：Qwen3-TTS 和 CosyVoice 3 各念同一段中文旁白，比自然度和秒數。',
    gate: '兩段音檔並排；寫出選哪一個。', risk: 'Low', model: ME, status: 'not_started', depends: ['L1'] },
  { code: 'A2', title: '本機音樂', plain: '音樂：ACE-Step 1.5 生一段 30 秒配樂，看能不能直接當影片背景音樂。',
    gate: '音檔和秒數寫進測試結果。', risk: 'Low', model: ME, status: 'not_started', depends: ['A1'] },
  // 接上工作台
  { code: 'W1', title: '接上影片工作台', plain: '整合：選定的做法接到 video.aware-wave.com。所有生成工作都從網頁送出、排隊，由筆電工人一件一件做，不用碰 WSL，也不會搶顯卡。',
    what: '筆電工人 scripts/codex-image-worker.mjs 加上影片、本機生圖、語音、音樂的工作類型。',
    gate: '從網頁送出一段影片工作，筆電跑完、網頁看得到成品。', risk: 'Medium', model: ME, status: 'not_started', depends: ['A2'], before: '待決 3' },
];

// 編號依順序自動給，插入一步不用手改後面的編號
export const STEPS = STEP_LIST.map((s, i) => ({ n: i + 1, ...s }));

export const OPEN = [
  { n: 1, before: 'S1', what: '測散熱那天：筆電插電，墊高或放散熱墊；有廠商控制軟體的話切到效能模式。', src: 'nvidia-smi 實測熱了會降速' },
  { n: 2, before: 'P1', what: '看完 T3、I1、T2、X2 的對照，選定關鍵畫面和接片的做法，再處理成片。', src: '畫質取捨由你決定' },
  { n: 3, before: 'W1', what: '看完全部測試結果，確認每一類的最終做法，再接上影片工作台。', src: '最終流程由你決定' },
  { n: 5, before: 'T3', what: '（已同意 2026-12-03）同意下載後面測試的模型，合計約 127 GB，全部放 D 槽。每項的檔名、大小、授權在 D:\\AI\\bench\\MANIFEST.md。', src: 'R1 的下載清單' },
  { n: 4, before: 'S4', what: '（已同意 2026-12-02）同意下載 S4–S7 要用的檔案：輕量 VAE lighttaew2_1（約 45 MB，Hugging Face lightx2v/Autoencoders）、CUDA 13 版 PyTorch（約 3–4 GB，download.pytorch.org）、KJNodes 與 SageAttention 原始碼（GitHub，數 MB）、NVFP4 主模型 high／low（約 16.8 GB，Hugging Face lightx2v/Wan2.2-NVFP4-Sparse）。都放 D 槽或 WSL 裡。', src: '下載要先問你' },
];

// 工人回報的風險：card＝哪一步；act＝處置（必填）
export const RISKS = [
  { card: 'X2', risk: 'LTX-2.3 走 GGUF 時，三個載入節點（影片 VAE、聲音 VAE、文字編碼器）的接法還沒確認。', act: '做到 X2 時處理：失敗就改抄 unsloth/LTX-2.3-GGUF 範例影片裡內嵌的流程。X2 只是試跑，不影響主線。' },
  { card: 'X2', risk: 'ComfyUI 的模型路徑設定（extra_model_paths.yaml）缺 checkpoints 和 frame_interpolation 兩個資料夾。', act: '已處理：下載清單直接把檔案放進 ~/ComfyUI/models 底下對應資料夾（ComfyUI 先找這裡），設定檔不用改。' },
  { card: 'P2', risk: 'FlashVSR 外掛找不到模型時會自己下載，下載的位置不受控。', act: '做到 P2 時先把 4 個檔放進 ~/ComfyUI/models/FlashVSR-v1.1，再啟動；它的稀疏注意力要等 S6 裝好 SageAttention。' },
  { card: 'L1', risk: 'Ollama 預設把模型存在 C 槽，C 槽只剩約 30 GB。', act: '做到 L1 時先設 OLLAMA_MODELS=D:\\AI\\ollama，再下載 qwen3.5:9b。' },
  { card: 'T2', risk: 'SVI 接片時，交接處可能重複一格畫面。', act: '做到 T2 時先用 --trim 0 跑，看到重複格再改 --trim 4。' },
  { card: 'I3', risk: '貓的 LoRA 訓練流程，資料集到訓練節點的自動接法還沒確認。', act: '只有 T3 角色不夠穩才做；出錯就改用 ComfyUI 官方訓練範例。' },
  { card: 'I1', risk: 'Z-Image 的 NVFP4 版要 CUDA 13 版 PyTorch。', act: '順序已排在 S5 之後；S5 不成功就改用 bf16 版（多下載約 12.3 GB）。' },
  { card: 'R1', risk: '後面所有測試的模型合計約 127 GB（I3 另加約 7.8 GB）。', act: '全部放 D 槽（剩約 334 GB），C 槽不放。下載前列清單問你，見「要你做的事」第 5 件。' },
  { card: 'S7', risk: 'NVFP4 low 第一次下載是壞檔：大小正確但 sha256 不對（續傳時程式被強制結束）。', act: '已處理：壞檔刪除重下；dl-s4-s7.sh 改成 sha256 對上 Hugging Face 才改正式檔名，對不上就刪掉並報錯（實測兩種情況都對）。' },
  { card: 'T3', risk: '127 GB 下載清單（MANIFEST.md）只有大小，沒有 sha256。', act: '已處理：hf-get.sh 下載每個檔都對 Hugging Face 的 sha256，對不上就刪掉並報錯；dl-s4-s7.sh 已併入它。' },
  { card: 'S3', risk: 'S2 有一次比另外兩次慢約 180 秒，原因未查明。', act: '從 S3 起，每次量測同時記錄記憶體、swap、磁碟讀取；再出現就依記錄查原因。' },
  { card: 'S2', risk: '顯卡鎖原本是一個資料夾，程式被強制結束時會留下來，擋住別人（影片工作台遇過兩次）。', act: '已處理：兩邊都改用 flock，程式一結束系統自動放開；ComfyUI 也接手同一把鎖，還在用顯卡時鎖不會先放掉（實測）。' },
  { card: 'S3', risk: 'ComfyUI 常駐時 swap 最多到 9.4 GB。', act: '正式長片連跑前先看 S3 的記憶體記錄；swap 一直上升就改成每 N 段重開一次 ComfyUI。' },
  { card: 'S4', risk: '輕量 VAE 要放 vae_approx 資料夾，放 vae 會找不到（ComfyUI nodes.py:854）。第一次跑因此失敗。', act: '已處理：複製一份到 ~/ComfyUI/models/vae_approx，sha256 與原檔相同，重跑成功。' },
  { card: 'S6', risk: 'GitHub、Hugging Face 連線常中斷；SageAttention 原始碼用 git 抓失敗 5 次。', act: '已處理：改抓固定版本（cd00653）的壓縮檔；模型改用 hf download。建置用 NVIDIA 的 pip 版 nvcc，只裝在 venv-comfy-cu130。' },
  { card: 'S6', risk: '裝 KJNodes 後，舊環境的 ComfyUI 可能啟動失敗（影片工作台在用舊環境）。', act: '已實測：舊環境開 ComfyUI 正常（/system_stats 200），KJNodes 載入成功。' },
  { card: 'S7', risk: '下載工具 hf-get.sh：伺服器不理分段請求時會把整檔寫進每一段；一段失敗時其他段還在寫；連線半斷會永遠卡住（critic 2026-12-03）。', act: '已處理：限制每段大小、超過就重下該段；失敗時停掉其他段；60 秒沒資料就重連；同一個檔一次只准一個下載（實測 PART_OVERSIZE、BUSY 都對）。' },
  { card: 'S6', risk: 'mk-sage.sh 的 KJNodes 抓取全部失敗時，會裝上舊版本；編譯沒拿顯卡鎖，和出片同時跑會記憶體不足。', act: '已處理：改成切到釘選的版本並核對，不符就停；整支腳本在顯卡鎖底下跑。' },
  { card: 'S7', risk: '舊出片腳本 run-seg.sh 不拿顯卡鎖，會和量測搶同一個 ComfyUI；WSL 裡還有一份副本。', act: '已處理：run-seg.sh 改成先等顯卡鎖（實測會等）；WSL 的副本改成指向 D 槽同一份，舊檔留 ~/run-seg.sh.bak-20261203。' },
  { card: 'S7', risk: '量測用的流程（D:\\AI\\flf.py＋patch 檔）和影片工作台的正式流程（repo 的 flf.py engine=fast）是兩份。', act: '已核對兩者等價（LoRA 強度 0 會被跳過，ComfyUI nodes.py:741）。正式流程以 repo 那份為準；之後改加速設定要兩邊一起改。' },
];

export const SAFE = [
  { h: '一次只改一項', t: '沒變快或品質變差，就退回上一項的設定。' },
  { h: '舊環境保留', t: 'venv-comfy 不動；cu130 裝在新的 venv-comfy-cu130，切回舊的就還原。' },
  { h: '模型原檔保留', t: 'D:\\AI\\models 不刪；路徑改回 /mnt/d 就還原。新模型都放 D 槽，C 槽不再加東西。' },
  { h: '腳本先備份', t: 'run-seg.sh、flf.py 改之前各存一份 .bak。' },
  { h: 'WSL 先備份', t: '搬之前的虛擬硬碟原檔在 D:\\WSL\\backup\\ubuntu-20261202；Ubuntu 壞了可以用它還原。複製進 Ubuntu 的模型刪掉，ComfyUI 就改回讀 D 槽原檔。' },
  { h: '顯卡排隊', t: '一次只跑一項測試，生圖、生影片、語音、音樂都不同時跑，數字才準。' },
];

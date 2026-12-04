# L9a 筆電本機生圖：引擎＋工人（Opus 5.5）

先讀 `COMMON.md`、`../PLAN.md`（§0 I5–I7、§2 L9 合約）。回報操作者一律繁體中文。不做無效益測試：只寫本卡點名的測試；突變只做在隱私／可見範圍／擦除／同意／擁有權的守衛，一個守衛一次。

## 問題
影片工作台要能用筆電顯示卡免費畫分鏡圖（三個本機模型）。主系統端由 L9b 做（同時進行，檔案不重疊）；本卡做筆電端：引擎指令＋工人接上。

## 已知事實（已查證）
- 實測腳本：`D:\AI\bench\U1\run.py`（上傳 `/upload/image` → `/prompt` → 輪詢 `/history/{id}`；替換 PROMPT／REF1.png／REF2.png／FACE.png、seed／noise_seed、filename_prefix）。
- Graph：`D:\AI\bench\graphs\`：`t2i-zimage.json`、`t2i-klein.json`、`face-klein.json`（1 張參考，節點 `ref1_*`，圖名 FACE.png）、`ref-klein-2ref.json`（REF1／REF2）、`ref-qwen-1ref.json`、`ref-qwen-2ref.json`。寬高都寫死 1344×768。
- 實測用 venv：`~/venv-comfy-cu130`（`run.py:2`）。
- 影片引擎的鎖與 ComfyUI 起停寫法：`scripts/local-video-engine/clip.sh:11-75`（flock fd 9、exit 4＝忙、exit 3＝OOM 判斷、每次起一個新 ComfyUI、結束關掉）。照它做，不另寫一套。
- 工人：`scripts/codex-image-worker.mjs`。claim body 由 `claimBody(available)`（`:363`）組；`detectTools()` 決定 tools；圖片工作走 `draw(job)`（`:186`）；啟動器 `scripts/codex-image-worker-install.ps1`。
- 合約（PLAN §2 L9）：claim 的 `tools` 加 `"comfy"` 才會領到 comfy 工作；comfy 圖片工作帶 `engine`（`zimage`／`klein`／`qwen-edit`）、`aspectRatio`、`refs`（`{mime,b64}`）、`prompt`。回傳 `{ ok: true, image }`（同 Codex 生圖的上傳格式）或 `{ ok: false, error }`，錯誤碼 `laptop_gpu_busy`／`laptop_oom`／`laptop_engine_failed`／`laptop_bad_refs`。

## 已排除
- 不常駐 ComfyUI（會跟影片引擎搶顯示卡記憶體）；每張圖起一次，跟 `clip.sh` 一樣。
- 不做 LoRA、不加新模型。

## 檔案
- 新：`scripts/local-image-engine/image.sh`、`run.py`、`graphs/*.json`（只收用得到的 6 個；`t2i-text-qwen2512.json` 不收）、`README.md`（短）。
- 改：`scripts/codex-image-worker.mjs`、`scripts/__tests__/codex-image-worker.test.mjs`（或既有同名測試檔）。

## 要點
1. 契約：`image.sh --model zimage|klein|qwen-edit --prompt-file P.txt --aspect 16:9 [--ref A.png]... --out OUT.png` → exit 0＋OUT.png；2＝參數錯（含張數不符：zimage 0 張、klein 0–2 張、qwen-edit 1–2 張）；3＝OOM；4＝顯示卡忙；1＝其他。stdout 最後一行 JSON `{seconds_total}`。
2. 圖的選法：zimage→t2i-zimage；klein 0 張→t2i-klein、1 張→face-klein、2 張→ref-klein-2ref；qwen-edit 1 張→ref-qwen-1ref、2 張→ref-qwen-2ref。
3. 比例→寬高（約 1 MP、64 的倍數）：16:9 1344×768、9:16 768×1344、1:1 1024×1024、4:3 1152×864、3:4 864×1152、3:2 1248×832、2:3 832×1248、4:5 896×1120。其他比例 exit 2。替換 graph 裡所有 width／height。
4. seed：每次隨機（不是 42），寫進 stdout JSON。
5. 工人：`detectTools()` 在 Windows 上確認 `wsl.exe` 存在且 `scripts/local-image-engine/image.sh` 在 → tools 加 `comfy`。comfy 工作：refs 寫到暫存資料夾 → `wsl.exe -d Ubuntu -e bash <WSL 路徑>/image.sh ...` → 讀 OUT.png 轉 b64 回傳；exit 碼照要點 1 對到錯誤碼。逾時＝`job.timeLeftMs`。環境變數傳遞照 `scripts/laptop-video-worker.mjs` 的 `childEnv`（WSLENV）做法，不自己發明。
6. 不改 Codex 生圖與文字工作的行為。

## 驗收
- `node --test scripts/__tests__/codex-image-worker.test.mjs`（或該檔實際的跑法）：加 3 條：有引擎時 claim 帶 comfy；comfy 工作把 exit 4 回成 `laptop_gpu_busy`；codex 工作照舊走 Codex。
- 筆電實跑：先看加速監工台（`local_8df374a3…`）是否在用顯示卡（`/run/lock/gpu.owner`）；空著才跑。三個模型各一張 16:9（klein、qwen-edit 用 `D:\AI\output\bench\I4\face_00001_.png` 當參考），記秒數；鎖被占時 exit 4。產物放 `$env:TEMP`。

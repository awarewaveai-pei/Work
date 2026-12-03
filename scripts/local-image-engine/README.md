# local-image-engine

WSL 內執行：`bash image.sh --engine zimage|klein|qwen-edit --prompt-file P.txt [--ref A.png [--ref B.png]] [--aspect 16:9] [--seed N] --out OUT.png`。一張 PNG。計畫：`agency-os/handoffs/2026-12-02-local-video-workbench/PLAN.md` §L9。

| engine | 參考圖 | 圖（`graphs/`） | 特色（2026-12-03 實測＋操作者排名） |
|---|---|---|---|
| `zimage` | 0 | `t2i-zimage`（Z-Image Turbo NVFP4，8 步） | 寫實照片最好；只能文字生圖 |
| `klein` | 0–2 | `t2i-klein`／`ref-klein-1ref`／`ref-klein-2ref`（FLUX.2 klein 4B，4 步） | 參考圖顏色最接近；可放商品照 |
| `qwen-edit` | 1–2 | `ref-qwen-1ref`／`ref-qwen-2ref`（Qwen-Image-Edit-2511 Q4_K_M＋Lightning，4 步） | 人像保持好；一定要給參考圖（改圖用） |

- 比例 `--aspect`：16:9（1344×768，實測尺寸）、9:16、1:1、4:3、3:4、3:2、2:3、4:5、5:4，都約 1 MP、邊長 16 的倍數。種子沒給就隨機（stdout 會回）。
- exit：0＝成功（stdout 最後一行 `{"seconds_total":N,"seconds_sampling":N,"seed":N}`）／1＝失敗／2＝參數錯（含參考圖張數不符）／3＝記憶體不足（ComfyUI log 有 `out of memory`，或伺服器死了且 dmesg 有新的 oom-kill）／4＝GPU 忙。
- 取消：`image.sh --cancel --out OUT.png` 讀 `OUT.png.pid` 送 TERM，最多等 30 秒；沒在跑也 exit 0。
- GPU 鎖：與影片引擎 `../local-video-engine/clip.sh` 同一把 `/run/lock/gpu.lock`（`GPU_LOCK` 可改），`flock -n` fd 9，拿不到 exit 4；owner 檔寫 `laptop-image <engine>`。
- 每張開新 ComfyUI（`~/ComfyUI`，`--input-directory`／`--output-directory` 都在一次性暫存夾，用完刪），venv 預設 `~/venv-comfy-cu130`（NVFP4 要 CUDA 13）；`COMFY_DIR`／`COMFY_VENV`／`COMFY_PORT` 可覆蓋。冷啟動＋載模型約數十秒，取樣 8–170 秒（qwen-edit 最慢）。
- 模型檔經 `~/ComfyUI/extra_model_paths.yaml` 指向 `D:\AI\models`（清單 `D:\AI\bench\MANIFEST.md` 的 I1、T3）；qwen-edit 要 ComfyUI-GGUF 節點。
- 呼叫者：`scripts/codex-image-worker.mjs`（工具 `comfy`）：只在擁有者的 Windows 筆電、WSL 看得到本檔時才向 app 領 comfy 工作；exit 4→`laptop_gpu_busy`（claim 的 tools 不變，忙時只花一次 flock 嘗試）、3→`laptop_oom`、其他→`laptop_engine_failed`，張數不符在工人端就回 `laptop_bad_refs`。
- 不碰 GPU 的檢查：`python run.py --engine klein --ref A.png --prompt-file P.txt --input-dir IN --out-dir OUT --dry-run` 印出填好的圖。

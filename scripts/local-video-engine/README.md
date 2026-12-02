# local-video-engine

WSL 內執行：`bash clip.sh --start A.png [--end B.png] --prompt-file P.txt --seconds 5 --out OUT.mp4`（有尾幀＝首尾幀 `WanFirstLastFrameToVideo`，沒有＝`WanImageToVideo`；832×480、81 格、16 fps）。
- exit：0＝成功（stdout 最後一行 `{"seconds_total":N,"seconds_sampling":N}`）／1＝失敗／2＝參數錯（`--seconds` 只收 5）／3＝記憶體不足／4＝GPU 忙。
- L2 把 exit 4 當 `gpu_busy`、3 當 `engine_oom`、其餘非 0 當 `engine_failed`。
- GPU 鎖 `/mnt/d/AI/gpu.lock`（`GPU_LOCK` 可改）：`mkdir` 成功才跑，owner 寫在 `owner`，任何結束路徑都刪；拿不到就 exit 4、不動別人的鎖。
- 每段開新 ComfyUI（`~/ComfyUI`、`~/venv-comfy`，可用 `COMFY_DIR`／`COMFY_VENV`／`COMFY_PORT` 覆蓋），同一程序連跑會在 WSL 21 GB 上限被 OOM 殺掉。
- 模型檔在 ComfyUI `extra_model_paths.yaml` 指向 `D:\AI\models`：Wan2.2 I2V A14B High/Low `Q4_K_M` GGUF、lightx2v 4 步 LoRA、`umt5_xxl_fp8_e4m3fn_scaled`、`wan_2.1_vae`；安裝見 `D:\AI\wsl-setup.sh`。
- 記憶體：`%UserProfile%\.wslconfig` 的 `memory=21GB`；加速版只換 `clip.sh` 內部，契約不變。

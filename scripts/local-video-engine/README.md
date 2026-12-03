# local-video-engine

WSL 內執行：`bash clip.sh --start A.png [--end B.png] --prompt-file P.txt --seconds 5 --out OUT.mp4`（有尾幀＝首尾幀 `WanFirstLastFrameToVideo`，沒有＝`WanImageToVideo`；832×480、16 fps；首尾幀輸出 80 格＝5.0 秒（去掉最後一格，因為它就是下一段的第一格，接起來才不重複），照片動 81 格）。
- exit：0＝成功（stdout 最後一行 `{"seconds_total":N,"seconds_sampling":N}`）／1＝失敗／2＝參數錯（`--seconds` 只收 5）／3＝記憶體不足（ComfyUI log 有 `out of memory`／`OutOfMemoryError`，或伺服器死了且 dmesg 有新的 oom-kill）／4＝GPU 忙。
- 取消：`clip.sh --cancel --out OUT.mp4` 讀 `OUT.mp4.pid`（跑的時候存在，結束即刪）送 TERM，最多等 30 秒；沒有 pid 檔或已結束也 exit 0。收到 INT/TERM/HUP 會連 ComfyUI 一起關、exit 130。
- L2 把 exit 4 當 `gpu_busy`、3 當 `engine_oom`、其餘非 0 當 `engine_failed`。
- GPU 鎖 `/run/lock/gpu.lock`（`GPU_LOCK` 可改）：`flock -n` fd 9，拿不到 exit 4（stderr 印 `/run/lock/gpu.owner`，只供顯示）；不用 trap／rm，程序被殺 kernel 自動放鎖，ComfyUI 繼承 fd 9。
- 引擎 `VIDEO_ENGINE`：`fast`（預設，NVFP4 sparse＋SageAttention，`~/venv-comfy-cu130`，81 格約 154–167 秒）／`gguf`（原 Q4_K_M＋lightx2v LoRA，`~/venv-comfy`，約 656–664 秒，退回用；在 Windows 設給工人即可，工人經 `WSLENV` 傳進 WSL）。量測與安裝在 `agency-os/handoffs/2026-12-02-local-video-speedup/`。
- 每段開新 ComfyUI（`~/ComfyUI`，可用 `COMFY_DIR`／`COMFY_VENV`／`COMFY_PORT` 覆蓋），同一程序連跑會在 WSL 32 GB 上限被 OOM 殺掉。
- 模型檔：fast 的 NVFP4 high/low 在 `~/ComfyUI/models/unet`；gguf 的 High/Low `Q4_K_M`、lightx2v LoRA 與共用的 `umt5_xxl_fp8_e4m3fn_scaled`、`wan_2.1_vae` 經 `extra_model_paths.yaml` 指向 `D:\AI\models`（`D:\AI\wsl-setup.sh`）。
- 記憶體：`%UserProfile%\.wslconfig` 的 `memory=32GB`；換引擎只動 `clip.sh`／`flf.py` 內部，契約不變。

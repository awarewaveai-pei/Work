# B1 風險修正（監工 2026-12-02 實測後）

不變量：**從 Windows 取消或停止一段生成，WSL 裡所有顯示卡工作（clip.sh、flf.py、ComfyUI）都要在 30 秒內停掉，鎖跟著放開。** 引擎自己管自己的程序；工人只透過引擎的契約下指令。

實測證據（監工，K04 照片動）：
- 工人現行取消 = `taskkill /T /F` 殺 wsl.exe（`scripts/laptop-video-worker.mjs:66-69`）→ 8 秒後 Linux 裡 clip.sh、`python main.py`、flf.py 都還在，`flock -n` 回 HELD。
- 直接對 clip.sh 送 TERM，也停不下來：bash 在等前景的 `RES=$(... flf.py ...)` 時不處理 trap（`clip.sh` 的 `RES=$(COMFY_BASE=... python "$HERE/flf.py" ...)`）。

## L3（clip.sh，Sonnet）
1. flf.py 改到背景跑，輸出寫到 `$WORK` 裡的檔案，用 `wait $!` 等它（等的時候 trap 能打斷）。trap INT/TERM/HUP → 殺 flf.py 和 ComfyUI（`$SRV`），exit 130。
2. clip.sh 拿到鎖後，把 `$$` 寫進 `"$OUT.pid"`，正常結束與被取消都要刪。
3. 契約加一種用法：`clip.sh --cancel --out OUT.mp4` → 讀 `OUT.pid`，送 TERM，最多等 30 秒程序消失；成功 exit 0，沒有 pid 檔或程序已不在也 exit 0。README 補一行。
4. exit 3 只給真正的記憶體不足：ComfyUI log 出現 `out of memory`／`OutOfMemoryError`，或伺服器死掉而且 `dmesg` 有 oom-kill 紀錄（讀不到 dmesg 就當不是）。其他情況一律 exit 1。拿掉現在的 `Killed`／`OOM` 寬鬆比對。
5. 驗收（不用跑整段生成）：
   - 假 ComfyUI：`COMFY_DIR` 指到一個暫存目錄，裡面的 `main.py` 開好 `/system_stats` 後印出 `CUDA out of memory` 就結束 → exit 3；印別的錯誤就結束 → exit 1。
   - 真實取消：用真的 ComfyUI 跑 K04 照片動，等 `/system_stats` 回 200 後執行 `clip.sh --cancel --out <同一個 OUT>` → 30 秒內 `pgrep -af 'main.py|clip.sh|flf.py'` 為空、`flock -n` 拿得到。先拿 flock 鎖才能跑（COMMON）。

## L2（工人，Opus）
1. 取消（heartbeat 回 `cancel: true`）與工人自己被停時：先執行引擎的 `--cancel --out <這段的 OUT>`（路徑照 `engineCommand` 的方式轉換），再 `killTree` wsl.exe。
2. 測試：假引擎記下收到的 `--cancel --out` 參數；斷言取消時一定送出、而且 OUT 跟啟動時同一個。

## 回報
照 COMMON：FILES／TESTS／COMMITS／RISKS＋一句結論。

#!/usr/bin/env bash
# Local video engine contract v1 (run inside WSL):
#   clip.sh --start A.png [--end B.png] --prompt-file P.txt --seconds 5 --out OUT.mp4
# exit 0 ok (stdout last line {"seconds_total":N,"seconds_sampling":N}) | 1 failed | 2 bad args
#      3 out of memory | 4 GPU busy (lock held, nothing started)
# One fresh ComfyUI per clip: back-to-back runs in one process get OOM-killed at the 32 GB WSL limit.
set -u
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LOCK="${GPU_LOCK:-/run/lock/gpu.lock}"; OWNER="${GPU_OWNER:-/run/lock/gpu.owner}"
COMFY_DIR="${COMFY_DIR:-$HOME/ComfyUI}"
VENV="${COMFY_VENV:-$HOME/venv-comfy}"
PORT="${COMFY_PORT:-8188}"
START="" END="" PF="" SEC="" OUT=""
while [ $# -gt 0 ]; do
  case "$1" in
    --start) START="${2:-}"; shift 2;; --end) END="${2:-}"; shift 2;;
    --prompt-file) PF="${2:-}"; shift 2;; --seconds) SEC="${2:-}"; shift 2;;
    --out) OUT="${2:-}"; shift 2;; *) echo "bad arg: $1" >&2; exit 2;;
  esac
done
[ -n "$START" ] && [ -n "$PF" ] && [ -n "$OUT" ] || { echo "need --start --prompt-file --out" >&2; exit 2; }
[ "$SEC" = "5" ] || { echo "--seconds only 5 (81 frames)" >&2; exit 2; }
[ -f "$START" ] && [ -f "$PF" ] && { [ -z "$END" ] || [ -f "$END" ]; } || { echo "input file missing" >&2; exit 2; }

# flock, no rm/trap for the lock: the kernel frees it on any exit; ComfyUI inherits fd 9, so it stays held while the GPU is in use.
exec 9>"$LOCK"
flock -n 9 || { echo "gpu_busy: $(cat "$OWNER" 2>/dev/null)" >&2; exit 4; }
echo "$$ laptop-video $(date -Is)" > "$OWNER"
SRV=""
cleanup() { [ -n "$SRV" ] && kill "$SRV" 2>/dev/null && wait "$SRV" 2>/dev/null; }
trap cleanup EXIT
trap 'exit 130' INT TERM HUP

T0=$(date +%s)
WORK="$(mktemp -d)"; LOG="$WORK/comfy.log"
cd "$COMFY_DIR" && . "$VENV/bin/activate" || exit 1
python main.py --listen 127.0.0.1 --port "$PORT" --output-directory "$WORK/out" > "$LOG" 2>&1 &
SRV=$!
until curl -s -o /dev/null "http://127.0.0.1:$PORT/system_stats"; do
  sleep 2; kill -0 "$SRV" 2>/dev/null || { echo "comfy server died at start" >&2; exit 1; }
done
ARGS=(--start "$START" --prompt-file "$PF" --out-dir "$WORK/out")
[ -n "$END" ] && ARGS+=(--end "$END")
RES=$(COMFY_BASE="http://127.0.0.1:$PORT" python "$HERE/flf.py" "${ARGS[@]}"); RC=$?
if [ $RC -ne 0 ]; then
  grep -qiE "out of memory|OOM|Killed" "$LOG" && RC=3
  [ $RC -eq 3 ] && exit 3
  exit 1
fi
F=$(echo "$RES" | tail -1 | python -c 'import sys,json;print(json.load(sys.stdin)["file"])')
mkdir -p "$(dirname "$OUT")" && cp "$F" "$OUT" || exit 1
SS=$(echo "$RES" | tail -1 | python -c 'import sys,json;print(json.load(sys.stdin)["seconds_sampling"])')
echo "{\"seconds_total\":$(( $(date +%s) - T0 )),\"seconds_sampling\":$SS}"

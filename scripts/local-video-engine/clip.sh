#!/usr/bin/env bash
# Local video engine contract v1 (run inside WSL):
#   clip.sh --start A.png [--end B.png] --prompt-file P.txt --seconds 5 --out OUT.mp4
# frames: with --end 80 (last frame dropped, it is the next clip's first), without 81
# exit 0 ok (stdout last line {"seconds_total":N,"seconds_sampling":N}) | 1 failed | 2 bad args
#      3 out of memory | 4 GPU busy (lock held, nothing started)
#   clip.sh --cancel --out OUT.mp4   TERM the run that wrote OUT.mp4.pid, wait <=30 s; exit 0 (also when nothing runs)
# One fresh ComfyUI per clip: back-to-back runs in one process get OOM-killed at the 32 GB WSL limit.
set -u
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LOCK="${GPU_LOCK:-/run/lock/gpu.lock}"; OWNER="${GPU_OWNER:-/run/lock/gpu.owner}"
COMFY_DIR="${COMFY_DIR:-$HOME/ComfyUI}"
# fast = NVFP4 + SageAttention, needs the CUDA 13 venv; gguf = original Q4_K_M, the rollback (VIDEO_ENGINE=gguf)
ENGINE="${VIDEO_ENGINE:-fast}"
case "$ENGINE" in fast) DEF_VENV="$HOME/venv-comfy-cu130";; gguf) DEF_VENV="$HOME/venv-comfy";; *) echo "bad VIDEO_ENGINE: $ENGINE" >&2; exit 2;; esac
VENV="${COMFY_VENV:-$DEF_VENV}"
PORT="${COMFY_PORT:-8188}"
START="" END="" PF="" SEC="" OUT="" CANCEL=0
while [ $# -gt 0 ]; do
  case "$1" in
    --start) START="${2:-}"; shift 2;; --end) END="${2:-}"; shift 2;;
    --prompt-file) PF="${2:-}"; shift 2;; --seconds) SEC="${2:-}"; shift 2;;
    --out) OUT="${2:-}"; shift 2;; --cancel) CANCEL=1; shift;; *) echo "bad arg: $1" >&2; exit 2;;
  esac
done
if [ "$CANCEL" = 1 ]; then
  [ -n "$OUT" ] || { echo "--cancel needs --out" >&2; exit 2; }
  P=$(cat "$OUT.pid" 2>/dev/null) || exit 0
  [ -n "$P" ] && kill -TERM "$P" 2>/dev/null || exit 0
  for _ in $(seq 30); do kill -0 "$P" 2>/dev/null || exit 0; sleep 1; done
  echo "cancel: $P still alive after 30 s" >&2; exit 1
fi
[ -n "$START" ] && [ -n "$PF" ] && [ -n "$OUT" ] || { echo "need --start --prompt-file --out" >&2; exit 2; }
[ "$SEC" = "5" ] || { echo "--seconds only 5 (81 frames)" >&2; exit 2; }
[ -f "$START" ] && [ -f "$PF" ] && { [ -z "$END" ] || [ -f "$END" ]; } || { echo "input file missing" >&2; exit 2; }

# flock, no rm/trap for the lock: the kernel frees it on any exit; ComfyUI inherits fd 9, so it stays held while the GPU is in use.
exec 9>"$LOCK"
flock -n 9 || { echo "gpu_busy: $(cat "$OWNER" 2>/dev/null)" >&2; exit 4; }
echo "$$ laptop-video $(date -Is)" > "$OWNER"
SRV="" FP=""
echo "$$" > "$OUT.pid"
stop() { # TERM, then KILL after 10 s; never leave the GPU holder behind
  [ -n "$1" ] && kill "$1" 2>/dev/null || return 0
  for _ in $(seq 20); do kill -0 "$1" 2>/dev/null || return 0; sleep 0.5; done
  kill -9 "$1" 2>/dev/null; wait "$1" 2>/dev/null; return 0
}
cleanup() { stop "$FP"; stop "$SRV"; rm -f "$OUT.pid"; }
trap cleanup EXIT
trap 'exit 130' INT TERM HUP
OOM0=$(dmesg 2>/dev/null | grep -ciE "oom-kill|out of memory: kill")

T0=$(date +%s)
WORK="$(mktemp -d)"; LOG="$WORK/comfy.log"
cd "$COMFY_DIR" && . "$VENV/bin/activate" || exit 1
python main.py --listen 127.0.0.1 --port "$PORT" --output-directory "$WORK/out" > "$LOG" 2>&1 &
SRV=$!
until curl -s -o /dev/null "http://127.0.0.1:$PORT/system_stats"; do
  sleep 2; kill -0 "$SRV" 2>/dev/null || { echo "comfy server died at start" >&2; exit 1; }
done
ARGS=(--start "$START" --prompt-file "$PF" --out-dir "$WORK/out" --engine "$ENGINE")
[ -n "$END" ] && ARGS+=(--end "$END")
COMFY_BASE="http://127.0.0.1:$PORT" python "$HERE/flf.py" "${ARGS[@]}" > "$WORK/flf.out" &
FP=$!
wait "$FP"; RC=$?   # wait (not a foreground child) so INT/TERM/HUP traps fire at once
FP=""
if [ $RC -ne 0 ]; then
  # exit 3 only for real OOM: ComfyUI says so, or the server died and the kernel logged an oom-kill since start
  grep -qiE "out of memory|OutOfMemoryError" "$LOG" && exit 3
  kill -0 "$SRV" 2>/dev/null || { [ "$(dmesg 2>/dev/null | grep -ciE "oom-kill|out of memory: kill")" -gt "$OOM0" ] && exit 3; }
  exit 1
fi
RES=$(cat "$WORK/flf.out")
F=$(echo "$RES" | tail -1 | python -c 'import sys,json;print(json.load(sys.stdin)["file"])')
mkdir -p "$(dirname "$OUT")" && cp "$F" "$OUT" || exit 1
SS=$(echo "$RES" | tail -1 | python -c 'import sys,json;print(json.load(sys.stdin)["seconds_sampling"])')
echo "{\"seconds_total\":$(( $(date +%s) - T0 )),\"seconds_sampling\":$SS}"

#!/usr/bin/env bash
# Local image engine (run inside WSL), same shape as ../local-video-engine/clip.sh:
#   image.sh --engine zimage|klein|qwen-edit --prompt-file P.txt [--ref A.png [--ref B.png]] [--aspect 16:9] [--seed N] --out OUT.png
# refs: zimage 0, klein 0-2, qwen-edit 1-2 (otherwise exit 2)
# exit 0 ok (stdout last line {"seconds_total":N,"seconds_sampling":N,"seed":N}) | 1 failed | 2 bad args
#      3 out of memory | 4 GPU busy (lock held, nothing started)
#   image.sh --cancel --out OUT.png   TERM the run that wrote OUT.png.pid, wait <=30 s; exit 0 (also when nothing runs)
# One fresh ComfyUI per picture (it shares the GPU with the video engine; nothing stays loaded between jobs).
set -u
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LOCK="${GPU_LOCK:-/run/lock/gpu.lock}"; OWNER="${GPU_OWNER:-/run/lock/gpu.owner}"
COMFY_DIR="${COMFY_DIR:-$HOME/ComfyUI}"
VENV="${COMFY_VENV:-$HOME/venv-comfy-cu130}"   # Z-Image NVFP4 needs the CUDA 13 venv
PORT="${COMFY_PORT:-8188}"
ENG="" PF="" OUT="" ASPECT="16:9" SEED="" CANCEL=0 REFS=()
while [ $# -gt 0 ]; do
  case "$1" in
    --engine) ENG="${2:-}"; shift 2;; --prompt-file) PF="${2:-}"; shift 2;;
    --ref) REFS+=("${2:-}"); shift 2;; --aspect) ASPECT="${2:-}"; shift 2;;
    --seed) SEED="${2:-}"; shift 2;; --out) OUT="${2:-}"; shift 2;;
    --cancel) CANCEL=1; shift;; *) echo "bad arg: $1" >&2; exit 2;;
  esac
done
if [ "$CANCEL" = 1 ]; then
  [ -n "$OUT" ] || { echo "--cancel needs --out" >&2; exit 2; }
  # the run writes OUT.pid right after its argument checks; give a just-started run (WSL boot) 5 s to get there
  for _ in $(seq 10); do [ -s "$OUT.pid" ] && break; sleep 0.5; done
  P=$(cat "$OUT.pid" 2>/dev/null) || exit 0
  [ -n "$P" ] && kill -TERM "$P" 2>/dev/null || exit 0
  for _ in $(seq 30); do kill -0 "$P" 2>/dev/null || exit 0; sleep 1; done
  echo "cancel: $P still alive after 30 s" >&2; exit 1
fi
[ -n "$ENG" ] && [ -n "$PF" ] && [ -n "$OUT" ] || { echo "need --engine --prompt-file --out" >&2; exit 2; }
N=${#REFS[@]}
case "$ENG" in
  zimage) [ "$N" -eq 0 ];; klein) [ "$N" -le 2 ];; qwen-edit) [ "$N" -ge 1 ] && [ "$N" -le 2 ];;
  *) echo "bad engine: $ENG" >&2; exit 2;;
esac || { echo "$ENG: wrong reference count $N" >&2; exit 2; }
case "$ASPECT" in 16:9|9:16|1:1|4:3|3:4|3:2|2:3|4:5|5:4) ;; *) echo "bad aspect: $ASPECT" >&2; exit 2;; esac
[ -z "$SEED" ] || [[ "$SEED" =~ ^[0-9]+$ ]] || { echo "bad seed: $SEED" >&2; exit 2; }
[ -f "$PF" ] || { echo "input file missing: $PF" >&2; exit 2; }
grep -q '[^[:space:]]' "$PF" || { echo "empty prompt" >&2; exit 2; }
for R in "${REFS[@]}"; do [ -f "$R" ] || { echo "input file missing: $R" >&2; exit 2; }; done

echo "$$" > "$OUT.pid"   # before the lock, so a cancel right after the start finds this run
# flock, no rm/trap for the lock: the kernel frees it on any exit; ComfyUI inherits fd 9, so it stays held while the GPU is in use.
exec 9>"$LOCK"
flock -n 9 || { echo "gpu_busy: $(cat "$OWNER" 2>/dev/null)" >&2; rm -f "$OUT.pid"; exit 4; }
echo "$$ laptop-image $ENG $(date -Is)" > "$OWNER"
SRV="" RP=""
stop() { # TERM, then KILL after 10 s; never leave the GPU holder behind
  [ -n "$1" ] && kill "$1" 2>/dev/null || return 0
  for _ in $(seq 20); do kill -0 "$1" 2>/dev/null || return 0; sleep 0.5; done
  kill -9 "$1" 2>/dev/null; wait "$1" 2>/dev/null; return 0
}
WORK="$(mktemp -d)"; LOG="$WORK/comfy.log"
cleanup() { stop "$RP"; stop "$SRV"; rm -f "$OUT.pid"; rm -rf "$WORK"; }
trap cleanup EXIT
trap 'exit 130' INT TERM HUP
OOM0=$(dmesg 2>/dev/null | grep -ciE "oom-kill|out of memory: kill")

T0=$(date +%s)
cd "$COMFY_DIR" && . "$VENV/bin/activate" || exit 1
python main.py --listen 127.0.0.1 --port "$PORT" --input-directory "$WORK/in" --output-directory "$WORK/out" > "$LOG" 2>&1 &
SRV=$!
until curl -s -o /dev/null "http://127.0.0.1:$PORT/system_stats"; do
  sleep 2; kill -0 "$SRV" 2>/dev/null || { echo "comfy server died at start" >&2; tail -5 "$LOG" >&2; exit 1; }
done
ARGS=(--engine "$ENG" --prompt-file "$PF" --aspect "$ASPECT" --input-dir "$WORK/in" --out-dir "$WORK/out")
for R in "${REFS[@]}"; do ARGS+=(--ref "$R"); done
[ -n "$SEED" ] && ARGS+=(--seed "$SEED")
COMFY_BASE="http://127.0.0.1:$PORT" python "$HERE/run.py" "${ARGS[@]}" > "$WORK/run.out" &
RP=$!
wait "$RP"; RC=$?   # wait (not a foreground child) so INT/TERM/HUP traps fire at once
RP=""
if [ $RC -ne 0 ]; then
  [ $RC -eq 2 ] && exit 2
  # exit 3 only for real OOM: ComfyUI says so, or the server died and the kernel logged an oom-kill since start
  grep -qiE "out of memory|OutOfMemoryError" "$LOG" && exit 3
  kill -0 "$SRV" 2>/dev/null || { [ "$(dmesg 2>/dev/null | grep -ciE "oom-kill|out of memory: kill")" -gt "$OOM0" ] && exit 3; }
  tail -5 "$LOG" >&2
  exit 1
fi
RES=$(tail -1 "$WORK/run.out")
F=$(echo "$RES" | python -c 'import sys,json;print(json.load(sys.stdin)["file"])')
# no mkdir -p: a missing folder means the caller gave up and removed it
[ -d "$(dirname "$OUT")" ] && cp "$F" "$OUT" || exit 1
SS=$(echo "$RES" | python -c 'import sys,json;d=json.load(sys.stdin);print(d["seconds_sampling"],d["seed"])')
echo "{\"seconds_total\":$(( $(date +%s) - T0 )),\"seconds_sampling\":${SS% *},\"seed\":${SS#* }}"

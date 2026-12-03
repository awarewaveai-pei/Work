# DISPATCH — 本機免費 AI 監工台

Supervisor = session local_d93b8384 (this file's author). Page: https://claude.ai/artifact/BVLhDqBJ1s1dcSi1KK3uFm . State SSOT: data.mjs (only supervisor edits) → `node build.mjs && node check.mjs` → republish supervisor.html.

## Lanes
- GPU lane (serial, supervisor runs): B0→S7, then T3…A2 in data.mjs order. One GPU job at a time; nobody else touches ~/ComfyUI, ~/venv-comfy, GPU.
- Prep lane (no GPU): R1 → session local_df3e64dd (Opus 5.5). Writes D:\AI\bench\<code>\run.py + D:\AI\bench\MANIFEST.md. Returns FILES/TESTS/RISKS.

## Measure (every GPU step)
`MSYS_NO_PATHCONV=1 wsl.exe -d Ubuntu -- bash /mnt/d/AI/bench/run-bench.sh <CODE> 2 [--keep] [--comfy-args '...']` → D:\AI\bench\results\<CODE>-<run>.json (+ frames f01/f40/f81). Fixed clip K04→K05, seed 42, 832×480×81. Compare run 2 (warm) vs previous step's run 2. Not faster or worse frames → revert, record why.

## Gates
- Downloads (S4 VAE, S5 torch cu130, S6 KJNodes+SageAttention, S7 NVFP4 ×2, R1 MANIFEST list) need operator yes = OPEN 4 / MANIFEST approval.
- Each batch end: triage every worker RISK (handle / verify / record why not) on the page before the next batch.
- Rollback rules: data.mjs SAFE.

## RESUME (2026-12-03, operator shutting down)
- Done: S3 adopt (~357 s), S4 reject (draft-only, soft/blue), S5 adopt (347–359 s, cu130 base). Results D:\AI\bench\results; S3–S5 rows already in data.mjs (status done, commit field missing → check.mjs fails until bench commit).
- Sage (S6) 5th build was interrupted: pip was re-downloading a 61.6 MB wheel. Nothing installed (pip installs only after a full build). Fixes in mk-sage.sh: per-file source via gh-get.py (sha1), cccl added, nvvm/crt pinned 13.0 (13.5 emitted PTX 9.5).
- NVFP4 low: ~0.5 / 8.38 GB as parts /mnt/d/AI/models/unet/Wan2.2-I2V-A14B_NVFP4_Sparse_low_comfy.safetensors.part0-7; no final file (hf-get.sh renames only after sha256 = lfs.oid). Manifest (127 GB) not started.
- Link ceiling ~617 KB/s Wi-Fi (Windows Update also downloading); hf_xet stalled here → hf-get.sh = 8 parallel resumable curl ranges.
- First steps after boot (WSL): 1) `bash /mnt/d/AI/bench/mk-sage.sh > /mnt/d/AI/bench/sage.log 2>&1` → expect SAGE_OK; 2) `bash /mnt/d/AI/bench/hf-get.sh /mnt/d/AI/bench/lists/s4-s7.list && bash /mnt/d/AI/bench/hf-get.sh /mnt/d/AI/bench/lists/manifest.list` (resumes parts); 3) S6: `wait-run.sh S6 2 --keep --venv /home/pei/venv-comfy-cu130 --patch /mnt/d/AI/bench/patches/S6-sage.json`; 4) S7 after low OK (patch not yet written: UNETLoader NVFP4, delete 3/4); 5) /verify-recent + commit bench repo, fill commit fields, republish page; 6) send L8 engine command + old/new seconds to local_d93b8384.

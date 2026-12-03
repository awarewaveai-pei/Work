"""One picture via a running ComfyUI (API at $COMFY_BASE, default 127.0.0.1:8188). Called by image.sh, not by hand.

python run.py --engine zimage|klein|qwen-edit --prompt-file P.txt [--ref A.png [--ref B.png]] --aspect 16:9
              --input-dir IN --out-dir OUT [--seed N] [--dry-run]
Graphs: graphs/*.json (measured 2026-12-03, D:\\AI\\bench\\graphs; placeholders PROMPT, REF1.png, REF2.png, seed 0).
The refs are copied into --input-dir (ComfyUI started with --input-directory IN), so LoadImage finds them by name.
Prints one JSON line {status, seconds_sampling, seed, file}; exit 0 ok, 2 bad arguments, 3 out of memory / server gone, 1 other.
"""
import argparse, json, os, random, shutil, sys, time, urllib.error, urllib.request

BASE = os.environ.get("COMFY_BASE", "http://127.0.0.1:8188")
HERE = os.path.dirname(os.path.abspath(__file__))
# ~1 MP, every side a multiple of 16 (the 16:9 size is the one measured in the bake-off)
SIZES = {"16:9": (1344, 768), "9:16": (768, 1344), "1:1": (1024, 1024), "4:3": (1152, 864), "3:4": (864, 1152),
         "3:2": (1216, 832), "2:3": (832, 1216), "4:5": (928, 1152), "5:4": (1152, 928)}
REFS = {"zimage": (0, 0), "klein": (0, 2), "qwen-edit": (1, 2)}  # allowed reference-image count per engine
SIZE_NODES = {"EmptySD3LatentImage", "EmptyFlux2LatentImage", "Flux2Scheduler"}


def graph_name(engine, n):
    if engine == "zimage":
        return "t2i-zimage"
    if engine == "klein":
        return "t2i-klein" if n == 0 else f"ref-klein-{n}ref"
    return f"ref-qwen-{n}ref"


def build(engine, prompt, refs, aspect, seed):
    """Graph with prompt, reference names (REF1.png → refs[0] …), size and seed filled in."""
    g = json.load(open(os.path.join(HERE, "graphs", graph_name(engine, len(refs)) + ".json"), encoding="utf-8"))
    w, h = SIZES[aspect]
    names = {f"REF{i + 1}.png": r for i, r in enumerate(refs)}
    for node in g.values():
        i = node["inputs"]
        for k, v in list(i.items()):
            if v == "PROMPT":
                i[k] = prompt
            elif isinstance(v, str) and v in names:
                i[k] = names[v]
            elif k in ("seed", "noise_seed"):
                i[k] = seed
        if node["class_type"] in SIZE_NODES:
            i["width"], i["height"] = w, h
    return g


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--engine", required=True, choices=sorted(REFS))
    p.add_argument("--prompt-file", required=True)
    p.add_argument("--ref", action="append", default=[])
    p.add_argument("--aspect", default="16:9", choices=sorted(SIZES))
    p.add_argument("--input-dir", required=True); p.add_argument("--out-dir", required=True)
    p.add_argument("--seed", type=int, default=None)
    p.add_argument("--dry-run", action="store_true", help="print the graph only (no ComfyUI)")
    a = p.parse_args()
    lo, hi = REFS[a.engine]
    if not lo <= len(a.ref) <= hi:
        print(f"{a.engine} takes {lo}-{hi} reference images, got {len(a.ref)}", file=sys.stderr); sys.exit(2)
    prompt = open(a.prompt_file, encoding="utf-8").read().strip()
    if not prompt:
        print("empty prompt", file=sys.stderr); sys.exit(2)
    os.makedirs(a.input_dir, exist_ok=True)
    names = []
    for i, r in enumerate(a.ref):
        name = f"ref{i + 1}{os.path.splitext(r)[1].lower() or '.png'}"
        shutil.copyfile(r, os.path.join(a.input_dir, name))
        names.append(name)
    seed = a.seed if a.seed is not None else random.randrange(2**31)
    g = build(a.engine, prompt, names, a.aspect, seed)
    if a.dry_run:
        print(json.dumps(g, ensure_ascii=False, indent=1)); return
    t0 = time.time()
    try:
        req = urllib.request.Request(BASE + "/prompt", json.dumps({"prompt": g}).encode(), {"Content-Type": "application/json"})
        pid = json.load(urllib.request.urlopen(req))["prompt_id"]
        while True:
            time.sleep(2)
            h = json.load(urllib.request.urlopen(f"{BASE}/history/{pid}"))
            if pid in h:
                break
    except urllib.error.HTTPError as e:
        print(e.read().decode()[:2000], file=sys.stderr); sys.exit(1)
    except (urllib.error.URLError, ConnectionError, OSError) as e:
        print(f"server gone (likely OOM-killed): {e}", file=sys.stderr); sys.exit(3)
    st = h[pid].get("status", {})
    files = [f for n in h[pid]["outputs"].values() for f in n.get("images", []) if isinstance(f, dict) and "filename" in f]
    f = files[0] if files else None
    path = os.path.join(a.out_dir, f.get("subfolder", ""), f["filename"]) if f else None
    print(json.dumps({"status": st.get("status_str"), "seconds_sampling": round(time.time() - t0), "seed": seed, "file": path},
                     ensure_ascii=False))
    if st.get("status_str") != "success" or not f:
        msg = json.dumps(st.get("messages", [])[-3:], ensure_ascii=False)
        print(msg[:3000], file=sys.stderr)
        sys.exit(3 if "out of memory" in msg.lower() else 1)


if __name__ == "__main__":
    main()

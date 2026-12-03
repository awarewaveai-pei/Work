"""Wan 2.2 clip via a running ComfyUI (API at $COMFY_BASE, default 127.0.0.1:8188).

python flf.py --start A.png [--end B.png] --prompt-file P.txt --out-dir DIR [--engine fast|gguf] [--w 832 --h 480 --len 81]
With --end: first-last-frame (WanFirstLastFrameToVideo), output len-1 = 80 frames. Without: image-to-video (WanImageToVideo).
Prints one JSON line {status, seconds_sampling, file}; exit 0 ok, 3 out of memory / server gone, 1 other.
"""
import argparse, json, time, urllib.request, urllib.error, uuid, mimetypes, os, sys

BASE = os.environ.get("COMFY_BASE", "http://127.0.0.1:8188")

NEG = "色调艳丽，过曝，静态，细节模糊不清，字幕，画面，静止，最差质量，低质量，JPEG压缩残留，丑陋的，残缺的，多余的手指，画得不好的手部，画得不好的脸部，畸形的，毁容的，形态畸形的肢体，手指融合，静止不动的画面，杂乱的背景，三条腿，背景人很多，倒着走"


def upload(path):
    boundary = uuid.uuid4().hex
    name = os.path.basename(path)
    data = open(path, "rb").read()
    body = (f"--{boundary}\r\nContent-Disposition: form-data; name=\"image\"; filename=\"{name}\"\r\n"
            f"Content-Type: {mimetypes.guess_type(name)[0] or 'image/png'}\r\n\r\n").encode() + data + \
           f"\r\n--{boundary}\r\nContent-Disposition: form-data; name=\"overwrite\"\r\n\r\ntrue\r\n--{boundary}--\r\n".encode()
    req = urllib.request.Request(BASE + "/upload/image", body, {"Content-Type": f"multipart/form-data; boundary={boundary}"})
    return json.load(urllib.request.urlopen(req))["name"]


def models(engine, q):
    """Nodes 1-4: the two Wan 2.2 experts ending at 3 (high) / 4 (low), fed to ModelSamplingSD3 5/6.
    fast (needs ~/venv-comfy-cu130): NVFP4 sparse weights (4-step distilled, no lightx2v LoRA) + SageAttention int8,
    measured 154-167 s vs 656-664 s per 81-frame clip, same quality (agency-os/handoffs/2026-12-02-local-video-speedup).
    gguf: the original Q4_K_M + lightx2v LoRA, runs in ~/venv-comfy; the rollback."""
    if engine == "fast":
        sage = {"sage_attention": "sageattn_qk_int8_pv_fp16_cuda", "allow_compile": False}
        return {
            "1": {"class_type": "UNETLoader", "inputs": {"unet_name": "Wan2.2-I2V-A14B_NVFP4_Sparse_high_comfy.safetensors", "weight_dtype": "default"}},
            "2": {"class_type": "UNETLoader", "inputs": {"unet_name": "Wan2.2-I2V-A14B_NVFP4_Sparse_low_comfy.safetensors", "weight_dtype": "default"}},
            "3": {"class_type": "PathchSageAttentionKJ", "inputs": {"model": ["1", 0], **sage}},
            "4": {"class_type": "PathchSageAttentionKJ", "inputs": {"model": ["2", 0], **sage}},
        }
    return {
        "1": {"class_type": "UnetLoaderGGUF", "inputs": {"unet_name": f"Wan2.2-I2V-A14B-HighNoise-{q}.gguf"}},
        "2": {"class_type": "UnetLoaderGGUF", "inputs": {"unet_name": f"Wan2.2-I2V-A14B-LowNoise-{q}.gguf"}},
        "3": {"class_type": "LoraLoaderModelOnly", "inputs": {"model": ["1", 0], "lora_name": "wan2.2_i2v_lightx2v_4steps_lora_v1_high_noise.safetensors", "strength_model": 1.0}},
        "4": {"class_type": "LoraLoaderModelOnly", "inputs": {"model": ["2", 0], "lora_name": "wan2.2_i2v_lightx2v_4steps_lora_v1_low_noise.safetensors", "strength_model": 1.0}},
    }


def graph(a, start, end):
    q = a.quant
    common = {"positive": ["8", 0], "negative": ["9", 0], "vae": ["10", 0], "start_image": ["11", 0],
              "width": a.w, "height": a.h, "length": a.len, "batch_size": 1}
    if end:
        cond = {"class_type": "WanFirstLastFrameToVideo", "inputs": {**common, "end_image": ["12", 0]}}
    else:
        cond = {"class_type": "WanImageToVideo", "inputs": common}
    g = {**models(a.engine, q),
        "5": {"class_type": "ModelSamplingSD3", "inputs": {"model": ["3", 0], "shift": 5.0}},
        "6": {"class_type": "ModelSamplingSD3", "inputs": {"model": ["4", 0], "shift": 5.0}},
        "7": {"class_type": "CLIPLoader", "inputs": {"clip_name": "umt5_xxl_fp8_e4m3fn_scaled.safetensors", "type": "wan", "device": "default"}},
        "8": {"class_type": "CLIPTextEncode", "inputs": {"clip": ["7", 0], "text": a.prompt}},
        "9": {"class_type": "CLIPTextEncode", "inputs": {"clip": ["7", 0], "text": NEG}},
        "10": {"class_type": "VAELoader", "inputs": {"vae_name": "wan_2.1_vae.safetensors"}},
        "11": {"class_type": "LoadImage", "inputs": {"image": start}},
        "13": cond,
        "14": {"class_type": "KSamplerAdvanced", "inputs": {"model": ["5", 0], "positive": ["13", 0], "negative": ["13", 1], "latent_image": ["13", 2],
               "add_noise": "enable", "noise_seed": a.seed, "steps": 4, "cfg": 1.0, "sampler_name": "euler", "scheduler": "simple",
               "start_at_step": 0, "end_at_step": 2, "return_with_leftover_noise": "enable"}},
        "15": {"class_type": "KSamplerAdvanced", "inputs": {"model": ["6", 0], "positive": ["13", 0], "negative": ["13", 1], "latent_image": ["14", 0],
               "add_noise": "disable", "noise_seed": a.seed, "steps": 4, "cfg": 1.0, "sampler_name": "euler", "scheduler": "simple",
               "start_at_step": 2, "end_at_step": 10000, "return_with_leftover_noise": "disable"}},
        "16": {"class_type": "VAEDecode", "inputs": {"samples": ["15", 0], "vae": ["10", 0]}},
        "17": {"class_type": "CreateVideo", "inputs": {"images": ["16", 0], "fps": 16}},
        "18": {"class_type": "SaveVideo", "inputs": {"video": ["17", 0], "filename_prefix": a.prefix, "format": "mp4", "codec": "h264"}},
    }
    if end:
        # the last frame equals the next clip's first frame: drop it before encoding (80 frames = 5.0 s at 16 fps)
        g["19"] = {"class_type": "ImageFromBatch", "inputs": {"image": ["16", 0], "batch_index": 0, "length": a.len - 1}}
        g["17"]["inputs"]["images"] = ["19", 0]
        g["12"] = {"class_type": "LoadImage", "inputs": {"image": end}}
    return g


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--start", required=True); p.add_argument("--end")
    p.add_argument("--prompt-file", required=True); p.add_argument("--out-dir", required=True)
    p.add_argument("--prefix", default="clip")
    p.add_argument("--w", type=int, default=832); p.add_argument("--h", type=int, default=480)
    p.add_argument("--len", type=int, default=81); p.add_argument("--seed", type=int, default=42)
    p.add_argument("--quant", default="Q4_K_M")
    p.add_argument("--engine", choices=["fast", "gguf"], default="fast")
    a = p.parse_args()
    a.prompt = open(a.prompt_file, encoding="utf-8").read().strip()
    t0 = time.time()
    try:
        g = graph(a, upload(a.start), upload(a.end) if a.end else None)
        req = urllib.request.Request(BASE + "/prompt", json.dumps({"prompt": g}).encode(), {"Content-Type": "application/json"})
        pid = json.load(urllib.request.urlopen(req))["prompt_id"]
        while True:
            time.sleep(5)
            h = json.load(urllib.request.urlopen(f"{BASE}/history/{pid}"))
            if pid in h:
                break
    except urllib.error.HTTPError as e:
        print(e.read().decode()[:2000], file=sys.stderr); sys.exit(1)
    except (urllib.error.URLError, ConnectionError, OSError) as e:
        print(f"server gone (likely OOM-killed): {e}", file=sys.stderr); sys.exit(3)
    st = h[pid].get("status", {})
    files = [f for n in h[pid]["outputs"].values() for k in n.values() if isinstance(k, list) for f in k if isinstance(f, dict) and "filename" in f]
    f = files[0] if files else None
    path = os.path.join(a.out_dir, f.get("subfolder", ""), f["filename"]) if f else None
    print(json.dumps({"status": st.get("status_str"), "seconds_sampling": round(time.time() - t0), "file": path}, ensure_ascii=False))
    if st.get("status_str") != "success" or not f:
        msg = json.dumps(st.get("messages", [])[-3:], ensure_ascii=False)
        print(msg[:3000], file=sys.stderr)
        sys.exit(3 if "out of memory" in msg.lower() else 1)


if __name__ == "__main__":
    main()

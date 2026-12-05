#!/usr/bin/env python3
"""
pipeline.py — 文章 → 卡通影片 → 多尺寸輸出 → YouTube + WordPress 全自動

安裝依賴：
  pip install -r requirements.txt
系統依賴：
  Ubuntu/Debian: sudo apt install ffmpeg fonts-noto-cjk
  Windows: 下載 ffmpeg 加入 PATH

設定：複製 .env.example 為 .env 後填值（見 README）。

輸出尺寸（依長寬比）：
  16x9.mp4   1920x1080  （橫式）
  9x16.mp4   1080x1920  （直式）
  4x5.mp4    1080x1350  （直式 4:5）
"""

import os
import re
import json
import math
import base64
import asyncio
import requests
import textwrap
import subprocess

import anthropic
from openai import OpenAI
from PIL import Image, ImageDraw, ImageFont

# Pillow>=10 移除了 Image.ANTIALIAS，但 moviepy 1.x 的 resize fx 仍引用它（resize→crash）。
# requirements 同時鎖 pillow>=10 + moviepy<2，故必須在 import moviepy 前補回相容別名。
# 守 hasattr 保證冪等，未來換 Pillow<10 時自動無作用。
if not hasattr(Image, "ANTIALIAS"):
    # getattr 守 Resampling：未來若放寬 pin 到 Pillow<9.1（無 Resampling）也優雅降級不二次崩
    Image.ANTIALIAS = getattr(Image, "Resampling", Image).LANCZOS

import edge_tts
# 合成走純 ffmpeg（per-scene + concat，比 moviepy 逐幀嚼影片快 10-50x）；
# moviepy 僅用 AudioFileClip 取配音長度（即開即關）。
from moviepy.editor import AudioFileClip

# 影片片段（Pexels B-roll）與靜圖（Flux）的副檔名判別 — 混合 render 用
_VIDEO_EXTS = (".mp4", ".mov", ".webm", ".m4v", ".mkv")
_IMAGE_EXTS = (".png", ".jpg", ".jpeg", ".webp", ".bmp")

# Google / YouTube
from google.oauth2.credentials import Credentials
from google_auth_oauthlib.flow import InstalledAppFlow
from google.auth.transport.requests import Request
from googleapiclient.discovery import build
from googleapiclient.http import MediaFileUpload

import config
import captions as caption_utils

config.OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
config.TEMP_DIR.mkdir(parents=True, exist_ok=True)


def _claude() -> anthropic.Anthropic:
    config.require("CLAUDE_API_KEY")
    return anthropic.Anthropic(api_key=config.CLAUDE_API_KEY)


# Opus 5.5 always thinks (thinking counts toward max_tokens) and effort is its only control; models without
# effort (Haiku) reject it. A safety-classifier decline is re-run by the API on the model it picks.
NO_EFFORT_MODEL_PREFIXES = ("claude-haiku-",)
FALLBACK_MODELS = ("claude-opus-5-5", "claude-opus-5", "claude-fable-5-1")


def _claude_text(prompt: str) -> str:
    """One Claude call -> the answer text (read by block type: a thinking block comes first on Opus 5.5)."""
    model = config.CLAUDE_MODEL
    extra: dict = {}
    if not model.startswith(NO_EFFORT_MODEL_PREFIXES):
        extra["output_config"] = {"effort": "medium"}
    if model in FALLBACK_MODELS:
        extra.update(betas=["server-side-fallback-2026-07-01"], fallbacks="default")
    response = _claude().beta.messages.create(
        model=model,
        max_tokens=16000,
        messages=[{"role": "user", "content": prompt}],
        **extra,
    )
    if response.stop_reason in ("refusal", "max_tokens"):
        raise RuntimeError(f"Claude 未完成回答（stop_reason={response.stop_reason}）")
    return "".join(b.text for b in response.content if b.type == "text")


def _openai() -> OpenAI:
    config.require("OPENAI_API_KEY")
    return OpenAI(api_key=config.OPENAI_API_KEY)


# ═══════════════════════════════════════════
# STEP 1A：模式 A — 全新生成文章 + 影片腳本
# ═══════════════════════════════════════════
def generate_from_topic(topic: str) -> dict:
    print("\n[1/6] Claude 全新生成文章 + 影片腳本...")
    prompt = f"""
你是專業的繁體中文 SEO 文章寫手與 YouTube 腳本師。

根據主題「{topic}」同時生成文章和影片腳本。

只輸出 JSON，格式如下：
{{
  "article": {{
    "title": "文章標題",
    "content": "文章正文（Markdown，約800字，含小標）",
    "seo_title": "SEO標題（60字內）",
    "meta_description": "Meta描述（150字內）",
    "tags": ["標籤1","標籤2","標籤3"],
    "category": "分類",
    "slug": "url-slug-english"
  }},
  "video": {{
    "title": "YouTube影片標題",
    "description": "YouTube影片描述（200字，含關鍵字）",
    "tags": ["tag1","tag2","tag3"],
    "scenes": [
      {{
        "id": 1,
        "narration": "口語化旁白（約35字）",
        "image_prompt": "詳細的英文圖片描述，用於生成卡通場景圖",
        "duration": 8
      }}
    ]
  }}
}}
scenes 需要 6-8 個，每個 image_prompt 要描述具體的卡通場景畫面。
不要輸出任何其他文字。
"""
    data = _parse_json(_claude_text(prompt))
    print(f"   article: {data['article']['title']}")
    print(f"   scenes : {len(data['video']['scenes'])}")
    return data


# ═══════════════════════════════════════════
# STEP 1B：模式 B — 沿用已有文章，只生成影片腳本
# ═══════════════════════════════════════════
def generate_from_existing(article_title: str, article_content: str) -> dict:
    print("\n[1/6] Claude 根據現有文章生成影片腳本...")
    prompt = f"""
你是專業的 YouTube 腳本師。

根據以下已有文章，生成影片腳本和 SEO 補充資訊。
不要重新寫文章，直接沿用原文。

文章標題：{article_title}
文章內容：
{article_content}

只輸出 JSON，格式如下：
{{
  "article": {{
    "title": "{article_title}",
    "content": {json.dumps(article_content, ensure_ascii=False)},
    "seo_title": "SEO標題（60字內，根據文章內容）",
    "meta_description": "Meta描述（150字內）",
    "tags": ["標籤1","標籤2","標籤3"],
    "category": "分類",
    "slug": "url-slug-english"
  }},
  "video": {{
    "title": "YouTube影片標題（根據文章）",
    "description": "YouTube影片描述（200字，含關鍵字）",
    "tags": ["tag1","tag2","tag3"],
    "scenes": [
      {{
        "id": 1,
        "narration": "根據文章改寫的口語化旁白（約35字）",
        "image_prompt": "詳細的英文圖片描述，用於生成卡通場景圖",
        "duration": 8
      }}
    ]
  }}
}}
scenes 需要 6-8 個，內容要忠實反映文章重點。
不要輸出任何其他文字。
"""
    data = _parse_json(_claude_text(prompt))
    print(f"   reuse article: {data['article']['title']}")
    print(f"   scenes       : {len(data['video']['scenes'])}")
    return data


def _parse_json(raw: str) -> dict:
    """穩健解析 LLM 回傳的 JSON（去 code-fence，必要時抓第一個 {...}）。"""
    cleaned = raw.replace("```json", "").replace("```", "").strip()
    try:
        return json.loads(cleaned)
    except json.JSONDecodeError:
        m = re.search(r"\{.*\}", cleaned, re.DOTALL)
        if not m:
            raise
        return json.loads(m.group())


# ═══════════════════════════════════════════
# STEP 2：gpt-image-2 生成卡通場景圖
# ═══════════════════════════════════════════
def generate_scene_image(prompt: str, scene_id: int) -> str:
    full_prompt = config.CARTOON_STYLE + prompt
    path = str(config.TEMP_DIR / f"scene_{scene_id}.png")
    try:
        response = _openai().images.generate(
            model=config.IMAGE_MODEL,
            prompt=full_prompt,
            size=config.IMAGE_SIZE,
            quality="low",
            n=1,
        )
        # gpt-image models return base64 only (no url).
        with open(path, "wb") as f:
            f.write(base64.b64decode(response.data[0].b64_json))
        return path
    except Exception as e:
        print(f"   [warn] {config.IMAGE_MODEL} 失敗 scene {scene_id}: {e}，改用純色背景")
        w, h = (int(x) for x in config.IMAGE_SIZE.split("x"))
        Image.new("RGB", (w, h), (30, 40, 80)).save(path)
        return path


def generate_all_images(scenes: list) -> list:
    print(f"\n[2/6] {config.IMAGE_MODEL} 生成卡通場景圖...")
    image_files = []
    for scene in scenes:
        print(f"   scene {scene['id']}: {scene['image_prompt'][:50]}...")
        image_files.append(generate_scene_image(scene["image_prompt"], scene["id"]))
    return image_files


# ═══════════════════════════════════════════
# STEP 3：Edge TTS 配音
# ═══════════════════════════════════════════
async def _tts(text: str, path: str, voice: str = "") -> list:
    """Edge TTS to `path`; returns sentence cues [{startMs,endMs,text}] relative to this clip (D11: script_tts).
    stream() instead of save(): save() drops the SentenceBoundary events that carry the voice's own timing."""
    comm = edge_tts.Communicate(text, voice or config.TTS_VOICE, boundary="SentenceBoundary")
    cues = []
    with open(path, "wb") as f:
        async for chunk in comm.stream():
            if chunk["type"] == "audio":
                f.write(chunk["data"])
            elif chunk["type"] == "SentenceBoundary":
                start = chunk["offset"] // 10_000  # 100 ns ticks -> ms
                cues.append({"startMs": start, "endMs": start + chunk["duration"] // 10_000, "text": chunk["text"]})
    return cues


def _tts_openai(text: str, path: str, model: str = "tts-1", voice: str = "alloy") -> None:
    """OpenAI TTS (tts-1 / tts-1-hd) — better prosody for English and multi-language."""
    config.require("OPENAI_API_KEY")
    resp = _openai().audio.speech.create(model=model, voice=voice, input=text)
    with open(path, "wb") as f:
        f.write(resp.content)


def generate_audio(scenes: list, tts_provider: str = "edge", tts_voice: str = "", cues_out: "list | None" = None) -> list:
    """Returns the audio files. cues_out, when given, receives one cue list per scene (ms from the scene audio start):
    Edge = the voice's own sentence times; OpenAI returns none, so cues are spread over the clip by character count."""
    print(f"\n[3/6] {tts_provider.upper()} TTS 生成配音...")
    # OpenAI TTS requested but OPENAI_API_KEY not set → graceful fallback to Edge TTS.
    if tts_provider == "openai" and not config.OPENAI_API_KEY:
        print("   [WARN] OPENAI_API_KEY not set — falling back to Edge TTS")
        tts_provider, tts_voice = "edge", ""
    audio_files = []
    for scene in scenes:
        path = str(config.TEMP_DIR / f"audio_{scene['id']}.mp3")
        if scene.get("voice_path"):
            # Card E3: a line already spoken in its character's voice (server.py materialized voice_url): used as it is,
            # no TTS; no sentence times come with it, so its captions are spread by character count below.
            subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", scene["voice_path"], "-vn", "-ac", "1", "-c:a", "libmp3lame",
                            "-b:a", "128k", path], check=True, capture_output=True, timeout=120)
            scene_cues = []
        elif tts_provider == "openai":
            # tts_voice format: "MODEL:VOICE" e.g. "tts-1:nova" or "tts-1-hd:shimmer"
            if ":" in (tts_voice or ""):
                model, voice_name = tts_voice.split(":", 1)
            else:
                model, voice_name = "tts-1", tts_voice or "alloy"
            _tts_openai(scene["narration"], path, model=model, voice=voice_name)
            scene_cues = []
        else:
            scene_cues = asyncio.run(_tts(scene["narration"], path, voice=tts_voice))
        if cues_out is not None:
            if not scene_cues:
                scene_cues = caption_utils.proportional_cues(_split_narration(scene["narration"]), round(_audio_duration(path) * 1000))
            cues_out.append(scene_cues)
        audio_files.append(path)
        print(f"   scene {scene['id']} done")
    return audio_files


# ═══════════════════════════════════════════
# STEP 4：合成基礎影片（BASE_WIDTH x BASE_HEIGHT）
# ═══════════════════════════════════════════
def _split_narration(text: str, max_len: int = 28) -> list:
    """Split narration into short display segments (~max_len chars each).
    Priority: sentence endings → clause boundaries → word boundaries → hard cut."""
    import re as _re

    def _hard_split(s: str) -> list:
        """Split s into ≤max_len chunks at word boundaries, falling back to hard cut."""
        words = s.split()
        chunks, buf = [], ''
        for w in words:
            candidate = (buf + ' ' + w).strip() if buf else w
            if len(candidate) <= max_len:
                buf = candidate
            else:
                if buf:
                    chunks.append(buf)
                # a word longer than a segment (a URL) is split, never cut short
                chunks.extend(w[k:k + max_len] for k in range(0, len(w) - max_len, max_len))
                buf = w[(len(w) - 1) // max_len * max_len:]
        if buf:
            chunks.append(buf)
        return chunks or [s[:max_len]]

    # 1. Split at sentence endings
    parts = _re.split(r'(?<=[。！？\.!?])\s*', text.strip())
    parts = [p.strip() for p in parts if p.strip()]

    result = []
    for part in parts:
        if len(part) <= max_len:
            result.append(part)
        else:
            # 2. Split at clause boundaries (CJK and Latin)
            subs = _re.split(r'(?<=[，,、；;])\s*', part)
            subs = [s.strip() for s in subs if s.strip()]
            for sub in subs:
                if len(sub) <= max_len:
                    result.append(sub)
                else:
                    # 3. Word-boundary + hard cut fallback
                    result.extend(_hard_split(sub))

    return result or [text[:max_len]]


# ── Text drawn into the picture (title cards, captions): one helper for every drawtext ──
# Sized from the frame's SHORT side and wrapped to its width by real glyph widths. Sizing by height and splitting by a
# character count drew 96 px captions and a one-line 106 px title on 1080-wide 9:16 / 4:5 frames, cut at both edges
# (2026-11-18 Soulful). 16:9 keeps its sizes: its short side is the height.
_FONT_FILES = ("/usr/share/fonts/truetype/noto/NotoSansCJK-Regular.ttc",
               "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
               "/usr/share/fonts/truetype/noto/NotoSansCJK-Bold.ttc")
_SAFE_MARGIN = 0.05  # of the frame, each side
_LINE_GAP = 0.25     # extra space between wrapped lines, of the font size
_MIN_SHRINK = 0.6    # a word wider than a line shrinks the text at most to this, then is broken
_CJK = "\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af\uf900-\ufaff"
_FULLWIDTH = "\u3000-\u303f\uff00-\uffef"
# a CJK character with the punctuation that must not start a line / a full-width mark / a Latin word / whitespace
_TEXT_TOKEN = re.compile(f"[{_CJK}][{_FULLWIDTH}]*|[{_FULLWIDTH}]+|[^\\s{_CJK}{_FULLWIDTH}]+|\\s+")


def _font_path() -> str:
    return next((fp for fp in _FONT_FILES if os.path.exists(fp)), "")


def _font(size: int):
    path = _font_path()
    return ImageFont.truetype(path, size) if path else ImageFont.load_default(size)


def _break_word(word: str, font, max_w: int) -> list:
    if font.getlength(word) <= max_w:
        return [word]
    out, cur = [], ""
    for ch in word:
        if cur and font.getlength(cur + ch) > max_w:
            out.append(cur)
            cur = ""
        cur += ch
    return out + [cur]


def _wrap(text: str, font, max_w: int) -> list:
    lines = []
    for para in text.split("\n"):
        line = ""
        for tok in _TEXT_TOKEN.findall(para.strip()):
            if tok.isspace():
                line += " " if line else ""
                continue
            for piece in _break_word(tok, font, max_w):
                if line.strip() and font.getlength(line + piece) > max_w:
                    lines.append(line.rstrip())
                    line = piece
                else:
                    line += piece
        if line.strip():
            lines.append(line.rstrip())
    return lines


def _fit_text(text: str, size: int, max_w: int, max_h: int) -> tuple:
    """(lines, size): text wrapped at word boundaries (CJK between characters) into lines no wider than max_w px. The
    size shrinks only when one word is wider than a line (down to _MIN_SHRINK, then the word is broken) or the
    lines are taller than max_h."""
    font = _font(size)
    widest = max((font.getlength(t) for t in _TEXT_TOKEN.findall(text) if not t.isspace()), default=0)
    if widest > max_w:
        size = max(int(size * max_w / widest), math.ceil(size * _MIN_SHRINK))
        font = _font(size)
    lines = _wrap(text, font, max_w)
    while size > 12 and _text_height(len(lines), font, size) > max_h:
        size = int(size * 0.9)
        font = _font(size)
        lines = _wrap(text, font, max_w)
    return lines, size


def _text_height(n_lines: int, font, size: int) -> int:
    ascent, descent = font.getmetrics()
    return n_lines * (ascent + descent) + (n_lines - 1) * round(size * _LINE_GAP)


def _text_box(kind: str, w: int, h: int) -> dict:
    """Style of a text kind on a w x h frame, and the room its text may take (max_w / max_h, borders included)."""
    short, side = min(w, h), round(min(w, h) * _SAFE_MARGIN)
    if kind == "caption":
        st = {"size": max(48, short // 20), "border": 3, "box": max(4, short // 270)}
        # 16:9 keeps its old bottom margin; portrait frames keep the box itself inside the safe margin
        st["bottom"] = max(40, h // 30) if w > h else max(h // 30, side + st["box"])
        st["max_h"] = h // 2 - st["bottom"]  # captions keep to the lower half
    else:  # title card
        st = {"size": max(36, short // 18), "border": 2, "box": 0}
        st["max_h"] = h - 2 * side
    st["max_w"] = w - 2 * side - 2 * (st["box"] + st["border"])
    return st


def _drawtext(in_tag: str, out_tag: str, text: str, text_path: str, w: int, h: int, kind: str, enable: str = "") -> str:
    """One drawtext filter for text inside the picture, wrapped and sized to stay within the frame's safe margin."""
    st = _text_box(kind, w, h)
    lines, size = _fit_text(text, st["size"], st["max_w"], st["max_h"])
    with open(text_path, "w", encoding="utf-8") as f:
        f.write("\n".join(lines))
    font = _font_path()
    opts = ([f"fontfile={font.replace(':', '\\:')}"] if font else []) + [
        f"textfile={text_path.replace(chr(92), '/').replace(':', '\\:')}", f"fontsize={size}",
        f"line_spacing={round(size * _LINE_GAP)}", "text_align=C", "expansion=none", "fontcolor=white",
        f"borderw={st['border']}", "bordercolor=black", "x=(w-text_w)/2"]
    if kind == "caption":
        opts += ["box=1", "boxcolor=black@0.45", f"boxborderw={st['box']}", f"y=h-text_h-{st['bottom']}"]
    else:
        opts += ["alpha='if(lt(t,0.8),t/0.8,1)'", "y=(h-text_h)/2"]
    if enable:
        opts.append(f"enable='{enable}'")
    return f"{in_tag}drawtext={':'.join(opts)}{out_tag}"


def _audio_duration(audio_path: str) -> float:
    """配音長度 + 0.5s 收尾。用 moviepy AudioFileClip 即開即關（不留 reader），避免依賴 ffprobe。"""
    a = AudioFileClip(audio_path)
    try:
        return a.duration + 0.5
    finally:
        a.close()


def _ken_burns_zoom(frames: int, out: bool) -> str:
    """zoompan z expression spread over the WHOLE scene (a fixed per-frame step capped at 1.12 froze the picture after ~4.4s;
    freezedetect then reports it). Per-frame step never drops below the old 0.0009 (which was proven not to read as a freeze)
    until the total zoom reaches 1.45, i.e. scenes up to ~20s at 24fps move to the last frame."""
    total = min(max(0.0009 * frames, 0.12), 0.45)
    if out:
        return f"{1 + total:.4f}-{total:.4f}*on/{frames}"
    return f"1+{total:.4f}*on/{frames}"


# ── One color signature for every segment that is later concatenated ──
# A joined stream whose frames change colorspace/range mid-way makes ffmpeg rebuild the filtergraph there; in a
# multi-input graph (xfade/acrossfade) the rebuilt graph finds the intro already at EOF and the output ends early with
# exit 0 (2026-11-18: an HLG stock shot cut a 31.9 s join to 22.5 s video / 9.5 s audio). So every segment encoder emits
# bt709 tv-range SDR, converting HDR and other matrices/ranges first so the label matches the pixels.
_BT709_TAG = "setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709"
_HDR_TRC = {"arib-std-b67", "smpte2084"}
_SWS_MATRIX = {"bt709": "bt709", "fcc": "fcc", "bt470bg": "bt470", "smpte170m": "smpte170m", "smpte240m": "smpte240m",
               "bt2020nc": "bt2020", "bt2020c": "bt2020"}
_ZIMG_MATRIX = {"bt709", "fcc", "bt470bg", "smpte170m", "bt2020nc", "bt2020c"}
_MATRIX_OF_PRIMARIES = {"bt2020": "bt2020nc", "bt470bg": "bt470bg", "smpte170m": "smpte170m"}


def _probe_streams(path: str) -> list:
    res = subprocess.run(["ffprobe", "-v", "error", "-show_entries",
                          "stream=codec_type,width,height,duration,color_space,color_transfer,color_primaries,color_range",
                          "-of", "json", path], capture_output=True, text=True, timeout=60)
    if res.returncode != 0:
        raise RuntimeError(f"ffprobe failed ({os.path.basename(path)}): {res.stderr[-300:]}")
    return json.loads(res.stdout or "{}").get("streams", [])


def _fit_bt709(src: str, w: int, h: int, fps: int) -> str:
    """Cover-fit a video source to w x h at fps, converted to the one color signature above."""
    v = next((s for s in _probe_streams(src) if s.get("codec_type") == "video"), {})
    known = lambda k, default: v[k] if v.get(k) not in (None, "", "unknown", "reserved") else default
    prim, trc, space = known("color_primaries", ""), known("color_transfer", ""), known("color_space", "")
    fit = f"scale={w}:{h}:force_original_aspect_ratio=increase,crop={w}:{h},fps={fps},setsar=1"
    if trc in _HDR_TRC or prim not in ("", "bt709"):
        prim = prim or "bt2020"
        tags = (f"pin={prim}:min={space if space in _ZIMG_MATRIX else _MATRIX_OF_PRIMARIES.get(prim, 'bt709')}:"
                f"rin={'pc' if v.get('color_range') == 'pc' else 'tv'}")
        # Another gamut (BT.2020 SDR, SD primaries) and HLG keep an SDR curve and only have their gamut mapped: HLG is made
        # to be watched on SDR as is (BT.2100); a tone curve on it came out visibly darker on the 2026-11-18 phone clip.
        # PQ has no SDR reading and is tone-mapped.
        conv = (f"zscale=tin={trc}:{tags}:t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,"
                "tonemap=tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv,format=yuv420p" if trc == "smpte2084" else
                f"zscale=tin=bt709:{tags}:t=bt709:p=bt709:m=bt709:r=tv,format=yuv420p")
        return f"{fit},{conv},{_BT709_TAG}"
    # bt709 or untagged gamut: untagged matrix = bt709 in and out (no change), only other matrices / full range convert
    return (f"scale={w}:{h}:force_original_aspect_ratio=increase:in_color_matrix={_SWS_MATRIX.get(space, 'bt709')}:"
            f"out_color_matrix=bt709:out_range=tv,crop={w}:{h},fps={fps},setsar=1,{_BT709_TAG}")


def _scene_seconds(audio_path: str, fps: int) -> float:
    """A scene's length = its voice + tail, on the frame grid. concat places each scene at its file length (the longer
    stream), so a picture one part-frame longer than its sound pushed every later scene and caption (~30 ms each)."""
    return round(_audio_duration(audio_path) * fps) / fps


SHOT_CLIP_MAX_S = 15.0  # shot_length "longer": a clip counts up to this (a long stock clip never makes a long shot); the workbench page copy (video-workbench scripts/projects-0.js 快速輸出) says 15


def _shot_seconds(audio_path: str, visuals: list, fps: int, shot_length: str = "voice") -> float:
    """A shot's length. "voice" (default, every caller before 2026-12-03) = its voice (_scene_seconds). "longer" (the
    workbench's 快速輸出, operator 2026-12-03: a 6 s clip under 3 s of voice was cut to 3 s) = the longer of the voice and
    its video clip (up to SHOT_CLIP_MAX_S), on the frame grid. visuals = the shot's asset in every ratio rendered: the
    longest clip sets it, so every ratio shares one timeline (captions, music). A still, or a clip shorter than its voice,
    keeps the voice's length (the clip is slowed / held in _render_scene_ffmpeg)."""
    voice = _scene_seconds(audio_path, fps)
    if shot_length != "longer":
        return voice
    clips = [_picture_seconds(v) for v in visuals if os.path.splitext(v)[1].lower() in _VIDEO_EXTS]
    return max([voice] + [math.floor(min(c, SHOT_CLIP_MAX_S) * fps) / fps for c in clips])


def _picture_seconds(path: str) -> float:
    """A clip's picture length: its video stream's duration (the container's is its longest stream -- a sound track
    longer than the picture would hold the last frame; Codex 2026-12-03); the container's when the stream has none."""
    v = next((s for s in _probe_streams(path) if s.get("codec_type") == "video"), {})
    try:
        d = float(v.get("duration") or 0)
    except (TypeError, ValueError):
        d = 0.0
    return d if d > 0 else _media_info(path)[0]


def _ffmpeg_t(seconds: float) -> str:
    """-t rounded down to the microsecond: 61/24 printed as 2.542 would let frame 61 (2.5417) through as a 62nd frame."""
    return f"{math.floor(seconds * 1e6) / 1e6:.6f}"


_MAX_SLOW = 1.25  # how much a shot's clip may be slowed to fill its voice (_render_scene_ffmpeg)

# ── Card D3 剪輯點對齊音樂節拍: each cut between shots moved onto the music's nearest beat ──
BEAT_SNAP_S = 0.3          # a cut moves to a beat at most this far away, else it stays where it was
BEAT_BPM = (60.0, 180.0)   # the tempi looked for (a faster / slower pulse reads as its double / half in this range)
BEAT_MIN_PULSE = 4.0       # the beat's pulse over chance (noise / an ambient bed measured 1.9-2.9, a steady beat ~ the root
                           # of its beat count): below this no cut is moved
BEAT_ANALYSE_S = 90.0      # the track's first seconds read for its tempo and phase (library music keeps one tempo)


def music_beat_grid(path: str) -> "tuple | None":
    """(beat period s, first beat s, track length s) of a steady-tempo track, or None when it has no clear beat. Free and
    local: the sound decoded by ffmpeg, spectral-flux onsets, tempo from their autocorrelation (weighted toward 120 BPM so
    a half / double pulse is not taken), then period and phase refined together as the strongest pulse near that tempo
    (one Fourier coefficient of the onsets per candidate period -- its angle is the phase)."""
    import numpy as np  # in the image through moviepy (requirements.lock); only beat sync needs it
    sr, win, hop = 22050, 512, 128
    res = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-t", f"{BEAT_ANALYSE_S:g}", "-vn", "-ac", "1", "-ar", str(sr),
                          "-f", "s16le", "-"], capture_output=True, timeout=_FFMPEG_TIMEOUT_S)
    x = np.frombuffer(res.stdout, dtype="<i2").astype(np.float32) / 32768.0 if res.returncode == 0 else np.zeros(0)
    if len(x) < sr * 4:  # under 4 s of sound: too few beats to trust
        return None
    frames = np.lib.stride_tricks.sliding_window_view(x, win)[::hop] * np.hanning(win).astype(np.float32)
    mag = np.log1p(100.0 * np.abs(np.fft.rfft(frames, axis=1)))
    flux = np.maximum(0.0, np.diff(mag, axis=0)).sum(axis=1)
    k = max(1, int(0.5 * sr / hop))
    onset = np.maximum(0.0, flux - np.convolve(flux, np.ones(k) / k, mode="same"))
    if onset.sum() <= 0:
        return None
    rate = sr / hop  # onset frames per second; flux i rises into frame i + 1, whose window peaks a quarter in
    times = (np.arange(len(onset)) + 1) / rate + win / (4 * sr)
    ac = np.fft.irfft(np.abs(np.fft.rfft(onset - onset.mean(), 2 * len(onset))) ** 2)[: len(onset)]
    lags = np.arange(int(rate * 60 / BEAT_BPM[1]), int(rate * 60 / BEAT_BPM[0]) + 1)
    bpm = 60 * rate / lags
    coarse = 60 / bpm[np.argmax(ac[lags] * np.exp(-0.5 * np.log2(bpm / 120.0) ** 2))]
    periods = coarse * np.linspace(0.97, 1.03, 241)
    coef = np.array([np.dot(onset, np.exp(-2j * np.pi * times / p)) for p in periods])
    best = int(np.argmax(np.abs(coef)))
    # random onsets sum to about the root of their squares at any period; a real beat adds up in phase, beat after beat
    if float(np.abs(coef[best]) / np.sqrt((onset ** 2).sum())) < BEAT_MIN_PULSE:
        return None
    period = float(periods[best])
    first = float((-np.angle(coef[best]) / (2 * np.pi) * period) % period)
    return period, first, _media_info(path)[0]


def beat_times(grid: tuple, until_s: float) -> list:
    """Every beat of the music bed up to until_s on the main video's timeline: the bed starts with the first shot and
    loops (_mix_music -stream_loop), so the grid restarts each time the track does."""
    period, first, length = grid
    out, loop = [], 0.0
    while loop <= until_s and length > 0:
        j = 0
        while first + j * period < length and loop + first + j * period <= until_s:
            out.append(loop + first + j * period)
            j += 1
        loop += length
    return out


def beat_align(shot_s: list, beats: list, shortest: list, longest: list, fps: int) -> list:
    """Card D3: the shots' lengths with each cut between shots moved to its nearest beat within BEAT_SNAP_S, on the frame
    grid. A shot takes the move only inside [shortest, longest] (its voice's tail may be trimmed, its clip slowed up to
    _MAX_SLOW); a cut whose beats all fall outside stays where it was. The last shot keeps its length."""
    out, start = list(shot_s), 0.0
    for i in range(len(out) - 1):
        cut = start + out[i]
        for b in sorted((b for b in beats if abs(b - cut) <= BEAT_SNAP_S), key=lambda b: abs(b - cut)):
            d = round((b - start) * fps) / fps
            if shortest[i] - 1e-9 <= d <= longest[i] + 1e-9:
                out[i] = d
                break
        start += out[i]
    return out

# ── Card W19 快速輸出的聲音: a shot clip's own sound kept under the narration, and one music bed for the whole film ──
NATIVE_SOUND_LU = -18.0  # a clip's own sound (steps, ambience) sits this far below the narration's loudness
MUSIC_BED_LUFS = -26.0   # the music where nobody speaks; under the narration it is pressed further (sidechaincompress)
MUSIC_FADE_S = 2.0       # the music fades out over the last seconds of the main video


def _integrated_lufs(path: str) -> "float | None":
    """A file's first audio stream's integrated loudness (EBU R128); None = no audio or (near) silence."""
    res = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", path, "-map", "0:a:0", "-af", "ebur128",
                          "-f", "null", "-"], capture_output=True, timeout=_FFMPEG_TIMEOUT_S)
    found = re.findall(r"\bI:\s+(-?[0-9.]+|-inf) LUFS", res.stderr.decode("utf-8", "ignore"))
    if res.returncode != 0 or not found or found[-1] == "-inf" or float(found[-1]) < -60:
        return None
    return float(found[-1])


def _native_gain_db(clip_path: str, voice_path: str) -> "float | None":
    """The gain that puts a clip's own sound NATIVE_SOUND_LU below its shot's narration; None = nothing to keep."""
    native = _integrated_lufs(clip_path)
    if native is None:
        return None
    voice = _integrated_lufs(voice_path)
    return max(-40.0, min(12.0, (voice if voice is not None else -16.0) + NATIVE_SOUND_LU - native))


def _mix_music(video_path: str, music_path: str, out_path: str, start_s: float, length_s: float) -> str:
    """One music bed under [start_s, start_s + length_s] of a finished video: looped or cut to that length, brought to
    MUSIC_BED_LUFS, pressed down while the video's own sound speaks (sidechaincompress keyed on it: the narration, the
    clips' sound sits far below the threshold) and faded out over its last MUSIC_FADE_S. Picture copied untouched, the
    video's metadata (stills tag) kept; the sound keeps the video's length exactly."""
    music_lufs = _integrated_lufs(music_path)
    gain = MUSIC_BED_LUFS - music_lufs if music_lufs is not None else 0.0
    fade = min(MUSIC_FADE_S, length_s / 2)
    stereo = "aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo"
    graph = (f"[1:a]{stereo},volume={gain:.2f}dB,atrim=duration={length_s:.6f},asetpts=PTS-STARTPTS,"
             f"afade=t=out:st={length_s - fade:.6f}:d={fade:.6f},adelay={round(start_s * 1000)}:all=1[bed];"
             f"[0:a]{stereo},asplit=2[base][key];"
             "[bed][key]sidechaincompress=threshold=0.025:ratio=10:attack=20:release=400[ducked];"
             "[base][ducked]amix=inputs=2:duration=first:normalize=0[a]")
    _run_ffmpeg(["ffmpeg", "-y", "-i", video_path, "-stream_loop", "-1", "-i", music_path, "-filter_complex", graph,
                 "-map", "0:v", "-map", "[a]", "-map_metadata", "0", "-c:v", "copy",
                 "-c:a", "aac", "-b:a", "128k", "-ar", "44100", "-ac", "2", out_path], "music mix failed")
    return out_path


# ── Card B4 全片色調統一 ──
# Each shot's picture is moved onto a reference shot's colour before the cut: per Y', Cb, Cr plane its mean and spread
# (Reinhard-style transfer in the video's own BT.709 TV-range YCbCr, one lutyuv, no RGB round trip). A spread is scaled
# at most COLOR_SPREAD_LIMIT either way, so a near-flat shot (a dark room, a sky) is never blown into noise.
COLOR_SPREAD_LIMIT = 1.5
_STATS_W = 160  # the picture is measured this wide (its rendered framing, scaled down): enough for a mean and a spread


def picture_stats(path: str, w: int, h: int, seconds: float = SHOT_CLIP_MAX_S) -> "tuple | None":
    """((mean, sd) of Y', (mean, sd) of Cb, (mean, sd) of Cr) of a shot's picture as the render frames it (cover-fit to
    w:h; a clip through _fit_bt709, at 2 frames a second over its first `seconds` = what the shot shows of it: a clip
    plays from its start and is cut at the shot's end, never sped up), 8-bit codes; None = no frame read."""
    import numpy as np
    sw = _STATS_W
    sh = max(2, round(_STATS_W * h / w / 2) * 2)
    if os.path.splitext(path)[1].lower() in _VIDEO_EXTS:
        cmd = ["ffmpeg", "-v", "error", "-t", f"{max(0.5, min(seconds, SHOT_CLIP_MAX_S)):.3f}", "-i", path, "-vf", f"{_fit_bt709(path, sw, sh, 2)},format=yuv420p"]
    else:  # a still: as _render_scene_ffmpeg frames it before its zoompan
        cmd = ["ffmpeg", "-v", "error", "-i", path, "-frames:v", "1",
               "-vf", f"scale={sw}:{sh}:force_original_aspect_ratio=increase,crop={sw}:{sh},format=yuv420p"]
    res = subprocess.run(cmd + ["-an", "-f", "rawvideo", "-pix_fmt", "yuv420p", "-"], capture_output=True, timeout=300)
    if res.returncode != 0:
        raise RuntimeError(f"color stats failed ({os.path.basename(path)}): {res.stderr.decode('utf-8', 'ignore')[-300:]}")
    luma, chroma = sw * sh, (sw // 2) * (sh // 2)
    n = len(res.stdout) // (luma + 2 * chroma)
    if n == 0:
        return None
    frames = np.frombuffer(res.stdout[: n * (luma + 2 * chroma)], dtype=np.uint8).reshape(n, luma + 2 * chroma).astype(np.float64)
    planes = (frames[:, :luma], frames[:, luma:luma + chroma], frames[:, luma + chroma:])
    return tuple((float(p.mean()), float(p.std())) for p in planes)


def color_grade(src: tuple, ref: tuple) -> "str | None":
    """The filter moving a picture of stats src onto ref (picture_stats), or None when it is already there (within half
    a code and 1 % spread: a graph with nothing to do is left out)."""
    exprs, moved = [], False
    for name, (ms, ss), (mr, sr), top in zip("yuv", src, ref, (235, 240, 240)):
        k = 1.0 if ss < 1.0 else min(COLOR_SPREAD_LIMIT, max(1 / COLOR_SPREAD_LIMIT, sr / ss))
        moved |= abs(k - 1) > 0.01 or abs(mr - ms) > 0.5
        exprs.append(f"{name}='clip((val-{ms:.3f})*{k:.4f}+{mr:.3f},16,{top})'")
    # 8-bit first: lutyuv's codes are 8-bit ones (a 10-bit clip would read 4x); the BT.709 tags set again after it
    return f"format=yuv420p,lutyuv={':'.join(exprs)},{_BT709_TAG}" if moved else None


def color_grades(visual_files: list, reference: int, w: int, h: int, shot_s: list) -> list:
    """Card B4: one entry per shot -- the grade onto shot `reference`'s colour (color_grade), None for the reference itself,
    a shot already on it, or a picture with no readable frame (left as it is). Per ratio: each framing is measured, each
    clip over the part its shot shows (shot_s = the shots' lengths; Codex 2026-12-05: a long clip's unseen tail skewed it)."""
    ref = picture_stats(visual_files[reference], w, h, shot_s[reference])
    if ref is None:
        print("   色調統一：參考鏡頭讀不到畫面，全片不調色")
        return [None] * len(visual_files)
    out = []
    for i, path in enumerate(visual_files):
        src = None if i == reference else picture_stats(path, w, h, shot_s[i])
        out.append(color_grade(src, ref) if src is not None else None)
    return out


def _render_scene_ffmpeg(asset_path, narration, audio_path, duration, out_path, w, h, fps, scene_id=0, burn_captions=True,
                         native_sound=False, voice_s=None, grade=None, mute_voice=False):
    """單場景 → 統一參數 mp4。字幕改用 drawtext+textfile（timed per segment，取代 PIL PNG overlay）。
    native_sound=True: a video clip's own sound track is mixed under the narration (NATIVE_SOUND_LU), slowed with the
    picture (atempo = the setpts factor) so sound and picture stay together; False = the narration only (as before).
    voice_s = the voice's own length when the shot is longer (a clip longer than its voice, _shot_seconds): captions
    follow the voice, the picture plays on to its end; None = the shot is the voice's length.
    grade = card B4's colour grade (color_grades) put on the picture before its fades and captions; None = as before.
    mute_voice = card D4: the narration is laid over the joined film instead (_lay_voice), so the scene keeps only its
    clip's own sound (still pitched against the voice, _native_gain_db); False = as before."""
    # Split narration into timed segments
    segments = _split_narration(narration)
    n = len(segments)
    # Distribute time proportionally by char count
    char_counts = [max(len(s), 1) for s in segments]
    total_chars = sum(char_counts)

    # Calculate timing: leave 0.1s gap before first, 0.2s at end
    spoken = min(duration, voice_s) if voice_s else duration
    usable = max(spoken - 0.3, spoken * 0.9)
    times = []  # list of (start, end)
    t = 0.1
    for c in char_counts:
        seg_dur = (c / total_chars) * usable
        times.append((t, t + seg_dur))
        t += seg_dur

    frames = max(1, int(round(duration * fps)))
    # 5 Ken Burns variants (rotated per scene_id): zoom-in from 4 corners + zoom-out center
    zin, zout = _ken_burns_zoom(frames, out=False), _ken_burns_zoom(frames, out=True)
    _KB = [
        (zin,  "iw/2-(iw/zoom/2)", "ih/2-(ih/zoom/2)"),   # zoom-in center
        (zin,  "0",                 "0"),                   # zoom-in top-left
        (zin,  "iw-(iw/zoom)",      "0"),                   # zoom-in top-right
        (zin,  "0",                 "ih-(ih/zoom)"),        # zoom-in bottom-left
        (zout, "iw/2-(iw/zoom/2)", "ih/2-(ih/zoom/2)"),  # zoom-out center
    ]
    kb_z, kb_x, kb_y = _KB[scene_id % len(_KB)]
    fade_dur = min(0.3, duration * 0.15)  # cap at 15% of scene duration
    fade_out_st = max(0.0, duration - fade_dur)

    is_video = os.path.splitext(asset_path)[1].lower() in _VIDEO_EXTS
    if is_video:
        # A shot's clip plays once, never loops, never fades to black (2026-11-30: a loop jumped back to its own first
        # frame and the fades dipped to black at every join). Voice longer than the clip: the clip is slowed to fill it,
        # up to 1.25x (unnoticeable), so no still span reaches the review's freeze check (freezedetect d=0.5); only a
        # longer gap holds the last frame for the rest -- a real still the check is right to flag.
        clip_s, clip_audio = _media_info(asset_path)
        slow = min(_MAX_SLOW, duration / clip_s) if 0 < clip_s < duration else 1.0
        native_gain = _native_gain_db(asset_path, audio_path) if native_sound and clip_audio else None
        inputs = ["-i", asset_path, "-i", audio_path]
        vchain = (f"[0:v]setpts={slow:.6f}*PTS,{_fit_bt709(asset_path, w, h, fps)},{grade + ',' if grade else ''}"
                  f"tpad=stop_mode=clone:stop_duration={duration:.3f}[bg0]")
    else:
        native_gain = None
        inputs = ["-loop", "1", "-i", asset_path, "-i", audio_path]
        vchain = (f"[0:v]scale={w * 2}:{h * 2}:force_original_aspect_ratio=increase,crop={w * 2}:{h * 2},"
                  f"zoompan=z='{kb_z}':d={frames}:"
                  f"x='{kb_x}':y='{kb_y}':s={w}x{h}:fps={fps},format=yuv420p,{_BT709_TAG},{grade + ',' if grade else ''}"
                  f"fade=t=in:st=0:d={fade_dur:.3f},"
                  f"fade=t=out:st={fade_out_st:.3f}:d={fade_dur:.3f}[bg0]")

    dt_filters = [_drawtext(f"[bg{i}]", f"[bg{i + 1}]", seg, str(config.TEMP_DIR / f"sub_{scene_id}_{i}.txt"), w, h,
                            "caption", f"between(t,{start:.3f},{end:.3f})")
                  for i, (seg, (start, end)) in enumerate(zip(segments, times))] if burn_captions else []

    # Every sound chain ends at the shot's length (apad whole_dur), never an endless pad cut by -t: an endless pad under
    # amix stalled ffmpeg at 99% CPU at random (live 2026-12-03, 3 of 9 runs of the same shot; finite 13 of 13 fine).
    pad = f"apad=whole_dur={_ffmpeg_t(duration)}"
    mute = "volume=0," if mute_voice else ""
    achain = f"[1:a]{mute}{pad}[aud]"
    if native_gain is not None:
        # the clip's sound past its (slowed) end is silence, as the held last frame is still; -t cuts both at the shot
        stereo = "aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo"
        achain = (f"[0:a]atempo={1 / slow:.6f},volume={native_gain:.2f}dB,{stereo}[nat];[1:a]{mute}{stereo}[voi];"
                  f"[voi][nat]amix=inputs=2:duration=longest:normalize=0,{pad}[aud]")
    if burn_captions:
        final_v_tag = f"[bg{n}]"
        filter_complex = f"{vchain};{';'.join(dt_filters)};{achain}"
    else:  # caption-less clean scene (V4.8); captions are burned onto the joined video afterwards
        final_v_tag = "[bg0]"
        filter_complex = f"{vchain};{achain}"

    cmd = [
        "ffmpeg", "-y", *inputs, "-map_metadata", "-1",  # an asset's own tags never reach our files (see _STILLS_PREFIX)
        "-filter_complex", filter_complex,
        "-map", final_v_tag, "-map", "[aud]",
        "-t", _ffmpeg_t(duration), "-r", str(fps),
        "-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "fast", "-crf", "21",
        "-c:a", "aac", "-b:a", "128k", "-ar", "44100", "-ac", "2",
        out_path,
    ]
    _run_ffmpeg(cmd, f"scene render failed ({os.path.basename(asset_path)})")  # bounded: a stall fails the job, not the host


def _render_intro_scene(title: str, duration: float, out_path: str, w: int, h: int, fps: int) -> None:
    """Render a title card: black background + white text that fades in over 0.8s."""
    dt_filter = _drawtext("[0:v]", "", title, str(config.TEMP_DIR / "intro_title.txt"), w, h, "title") + \
        f",format=yuv420p,{_BT709_TAG}[v]"

    cmd = [
        "ffmpeg", "-y",
        "-f", "lavfi", "-i", f"color=c=black:size={w}x{h}:r={fps}",
        "-f", "lavfi", "-i", "anullsrc=channel_layout=stereo:sample_rate=44100",
        "-filter_complex", dt_filter,
        "-map", "[v]", "-map", "1:a",
        "-t", f"{duration:.2f}",
        "-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "fast", "-crf", "21",
        "-c:a", "aac", "-b:a", "128k", "-ar", "44100", "-ac", "2",
        out_path,
    ]
    res = subprocess.run(cmd, capture_output=True)
    if res.returncode != 0:
        raise RuntimeError(f"intro render failed: {res.stderr.decode('utf-8', 'ignore')[-400:]}")


def compose_base_video(scenes: list, visual_files: list, audio_files: list, out_name: str,
                       w: "int | None" = None, h: "int | None" = None, fps: "int | None" = None,
                       intro_title: str = "", intro_duration: float = 3.0, burn_captions: bool = True,
                       bookends: "dict | None" = None, native_sound: bool = False,
                       shot_seconds: "list | None" = None, grades: "list | None" = None, mute_voice: bool = False) -> str:
    """shot_seconds = each shot's length (_shot_seconds over every ratio, so all ratios share one timeline); None = each
    shot's voice (as before). grades = card B4's colour grade per shot (color_grades); None = no grading (as before).
    純 ffmpeg 合成：每場景獨立 render 成統一參數 mp4，再 concat demuxer (-c copy) 秒級合併。
    靜圖走 zoompan Ken Burns、實拍走 cover-fit；混合由 _render_scene_ffmpeg 依副檔名派發。
    w/h/fps 省略 → config 預設（BASE_WIDTH/HEIGHT/FPS）= 舊單格式行為；多格式入口傳各格式尺寸，
    per-scene render 直接以該尺寸 cover-fit/zoompan 填滿 → 原生比例、無 letterbox。"""
    w = config.BASE_WIDTH if w is None else w
    h = config.BASE_HEIGHT if h is None else h
    fps = config.FPS if fps is None else fps
    print(f"\n[4/6] 合成基礎影片（{w}x{h}，ffmpeg per-scene + concat）...")
    scene_paths = []

    # Optional intro title card
    if intro_title:
        intro_path = str(config.TEMP_DIR / "scene_intro.mp4")
        _render_intro_scene(intro_title, intro_duration, intro_path, w, h, fps)
        scene_paths.append(intro_path)
        print(f"   intro ({intro_duration:.1f}s): {intro_title[:40]}")

    scene_s = [float(intro_duration)] if intro_title else []
    for i, (scene, asset_path, audio_path) in enumerate(zip(scenes, visual_files, audio_files)):
        duration = shot_seconds[i] if shot_seconds is not None else _scene_seconds(audio_path, fps)
        sp = str(config.TEMP_DIR / f"scene_{i:03d}.mp4")
        _render_scene_ffmpeg(asset_path, scene["narration"], audio_path, duration, sp, w, h, fps, scene_id=i, burn_captions=burn_captions,
                             native_sound=native_sound, voice_s=_scene_seconds(audio_path, fps),
                             grade=grades[i] if grades else None, mute_voice=mute_voice)
        scene_paths.append(sp)
        scene_s.append(duration)
        print(f"   scene {scene.get('id', i)} ({duration:.1f}s)")

    # 所有場景同編碼參數 → concat demuxer -c copy（無重新編碼，秒級）
    base_path = str(config.TEMP_DIR / f"{out_name}_base.mp4")
    if bookends is None:
        return _concat_uniform(scene_paths, "concat.txt", base_path,
                               _stills_tag([(0.0, float(intro_duration))] if intro_title else []))
    return _join_bookends(scene_paths, scene_s, bookends, base_path, w, h, fps)


# ── Plan U5.4 片頭／片尾接成一支 ──
# bookends = {"intro": seg | None, "outro": seg | None, "transition": "none" | an FFmpeg xfade transition name,
# "transition_s": float, "cuts"?: [{"transition", "transition_s"}] one per cut between shots (card D2; absent = every cut
# is "transition", as before D2)}; seg = {"title": str, "duration": float} (a title card) or {"asset": local path} (a rendered
# template video; "duration" is filled by resolve_bookends). bookends None = the old path, untouched (concat only).
# Card R2: the name is the one the transitions module gives every transition (next-admin
# public/editor-shared/transitions.js xfade), checked against FFmpeg's own list (xfade_names), so every choice the
# editor offers joins here too. Names sent before card R2 (a job already queued, an older main system) still read.
_LEGACY_TRANSITIONS = {"crossfade": "fade", "fade-black": "fadeblack"}
_xfade_list: "list | None" = None


def xfade_kind(transition) -> "str | None":
    """The xfade transition a bookends transition joins with; None = no transition (a plain cut)."""
    if transition in (None, "", "none"):
        return None
    return _LEGACY_TRANSITIONS.get(transition, transition)


def xfade_names() -> list:
    """The transitions this FFmpeg's xfade filter has (its own help, read once): the renderer decides, not a list here."""
    global _xfade_list
    if _xfade_list is None:
        res = subprocess.run(["ffmpeg", "-hide_banner", "-h", "filter=xfade"], capture_output=True, timeout=60)
        text = res.stdout.decode("utf-8", "ignore") + res.stderr.decode("utf-8", "ignore")
        block = text.split(" transition ", 1)[1] if " transition " in text else ""
        names = []
        for line in block.splitlines()[1:]:
            m = re.match(r"^ {5}([a-z0-9]+)\s+-?\d+\s", line)
            if not m:
                if names:
                    break
                continue
            names.append(m.group(1))
        names = [n for n in names if n != "custom"]
        if not names:
            return []  # could not read FFmpeg's help: not kept, asked again next time (/health reports it false meanwhile)
        _xfade_list = names
    return _xfade_list

# ── Intended stills: spans a render made still on purpose (title cards, template intro / outro) ──
# Written into the video's own `comment` tag by the step that makes them, and ONLY there: every step that reads an
# outside file (scene asset, template, footage) drops its metadata, so an upload cannot claim a still span (Codex
# 2026-11-18). ffmpeg keeps global metadata through every later copy (caption burn, reburn of the clean video, format
# export), so the signal QA reads them from the very file it measures. Freeze / black wholly inside them is not a
# defect (2026-11-18 Soulful: the 3 s title card warned "picture.freeze" on every ratio, and a black title card counts
# as black frames).
_STILLS_PREFIX = "awarewave:stills="


def _stills_tag(windows: list) -> list:
    return ["-metadata", "comment=" + _STILLS_PREFIX + ";".join(f"{a:.3f}-{b:.3f}" for a, b in windows)] if windows else []


def _spans(text: str) -> list:
    return [(float(a), float(b)) for a, b in (part.split("-") for part in text.split(";"))] if text else []


def _tag_fields(probe: dict) -> dict:
    """The comment tag as {"stills": str, "shots": str, "lufs": str}. Card H1 appends "|shots=...|lufs=-14" after the
    stills list (master_audio); a tag written before it is the stills list alone."""
    comment = str(((probe.get("format") or {}).get("tags") or {}).get("comment") or "")
    if not comment.startswith(_STILLS_PREFIX):
        return {}
    stills, *rest = comment[len(_STILLS_PREFIX):].split("|")
    return {"stills": stills, **dict(part.split("=", 1) for part in rest if "=" in part)}


def still_windows(probe: dict) -> list:
    """[(start_s, end_s)] read back from a probe that includes format_tags=comment; [] when absent or malformed."""
    try:
        return _spans(_tag_fields(probe).get("stills", ""))
    except ValueError:
        return []


def shot_windows(probe: dict) -> list:
    """Card H1: [(start_s, end_s)] of shot 1..n where its own picture shows (no transition blending in), so the review
    can name the shot; [] for a render made before H1 (the review then names none)."""
    try:
        return _spans(_tag_fields(probe).get("shots", ""))
    except ValueError:
        return []


def loudness_target(probe: dict) -> "float | None":
    """The integrated loudness master_audio brought this file to; None = not mastered (the review keeps its wide range)."""
    try:
        return float(_tag_fields(probe)["lufs"])
    except (KeyError, ValueError):
        return None


def _join(spec: dict) -> tuple:
    """(xfade kind, seconds) of one join -- the bookends' transition or one cut. A plain cut is (None, 0.0): it has no
    length, so none is read (a bookends dict with transition "none" may carry no transition_s); a transition's length
    is always read, never defaulted."""
    kind = xfade_kind(spec.get("transition"))
    return (kind, float(spec["transition_s"])) if kind else (None, 0.0)


def cut_joins(bookends: "dict | None", scene_s: list) -> list:
    """The join of each cut between shots as the render makes it: [(xfade kind | None = a plain cut, seconds)], one per
    cut. Card D2: bookends["cuts"] gives each its own; without it every cut is the bookends' transition (as before D2).
    W18: a transition longer than half the shortest shot is shortened to that; a plain cut lasts 0.
    Card D3: with bookends["beat_s"] (the music's beat, set only when beat sync is on) a transition lasts 1 or 2 beats,
    whichever is nearer its chosen length among those within the W18 limit, so it starts and ends on a beat; when not
    even one beat fits in half the shortest shot, the transition keeps its W18 length (as with beat sync off).
    The one source for _join_bookends / _xfade_scenes and for the shot spans the review reads (clean_shot_spans)."""
    b = bookends or {}
    raw = [_join(c) for c in b["cuts"]] if "cuts" in b else [_join(b)] * (len(scene_s) - 1)
    half = min(scene_s) / 2 if scene_s else 0.0
    beat = b.get("beat_s")
    if beat:
        fits = [m * beat for m in (1, 2) if m * beat <= half + 1e-9]
        if fits:
            raw = [(k, min(fits, key=lambda s: abs(s - t)) if k else t) for k, t in raw]
    return [(k, min(t, half) if k else 0.0) for k, t in raw]


def clean_shot_spans(shot_s: list, lead_s: float, bookends: "dict | None") -> list:
    """Card H1: each shot's span on the finished timeline minus the join that blends into it -- its cut (cut_joins: the
    next shot's first t seconds blend with the held last frame, _xfade_scenes), the intro's transition into shot 1 and
    the last shot's into the outro (_join_bookends: the bookends' own transition, a plain cut when it has none)."""
    b = bookends or {}
    t = _join(b)[1]
    blend_in = [t if b.get("intro") else 0.0] + [s for _, s in cut_joins(bookends, shot_s)]
    spans, start = [], lead_s
    for i, d in enumerate(shot_s):
        a = start + blend_in[i]
        end = start + d - (t if i == len(shot_s) - 1 and b.get("outro") else 0.0)
        spans.append((a, max(a, end)))
        start += d
    return spans


LOUDNESS_LUFS = -14.0   # card H1: every mastered film lands here (the review fails it outside +-1 LU)
LOUDNESS_TP = -2.0      # dBTP ceiling for loudnorm; leaves room for AAC so the review's -1 dBTP holds


def master_audio(path: str, shots: list) -> str:
    """Card H1: the finished film's sound brought to LOUDNESS_LUFS (two-pass loudnorm: measured, then applied linearly;
    loudnorm itself falls back to dynamic when the peak forbids linear), picture copied. The comment tag is rewritten
    with the stills already in it + shots + lufs, so the review measures against the target only on mastered files.
    A silent film is left as it is (nothing to normalize) and gets no lufs mark. Replaces path in place."""
    res = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format_tags=comment", "-of", "json", path],
                         capture_output=True, text=True, timeout=60)
    stills = still_windows(json.loads(res.stdout or "{}")) if res.returncode == 0 else []
    norm = f"loudnorm=I={LOUDNESS_LUFS}:TP={LOUDNESS_TP}:LRA=20"
    run = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", path, "-map", "0:a:0", "-af", norm + ":print_format=json",
                          "-f", "null", "-"], capture_output=True, timeout=_FFMPEG_TIMEOUT_S)
    m = re.search(r"\{[^{}]*\"input_i\"[^{}]*\}", run.stderr.decode("utf-8", "ignore"))
    measured = json.loads(m.group(0)) if run.returncode == 0 and m else {}
    try:
        audible = float(measured.get("input_i", "-inf")) > -60
    except ValueError:
        audible = False
    tag = _STILLS_PREFIX + ";".join(f"{a:.3f}-{b:.3f}" for a, b in stills) + "|shots=" + \
        ";".join(f"{a:.3f}-{b:.3f}" for a, b in shots) + (f"|lufs={LOUDNESS_LUFS:g}" if audible else "")
    if audible:
        keys = ("input_i", "input_tp", "input_lra", "input_thresh", "target_offset")
        norm += ":" + ":".join(f"{k}={measured[v]}" for k, v in zip(("measured_I", "measured_TP", "measured_LRA",
                                                                       "measured_thresh", "offset"), keys)) + ":linear=true"
    out = path[:-4] + ".master.mp4"
    _run_ffmpeg(["ffmpeg", "-y", "-i", path, "-map", "0:v", "-map", "0:a", "-map_metadata", "-1", "-metadata", "comment=" + tag,
                 "-c:v", "copy", *(["-af", norm + ",aresample=44100"] if audible else []),
                 "-c:a", "aac", "-b:a", "128k", "-ar", "44100", "-ac", "2", out], "loudness master failed")
    os.replace(out, path)
    return path


def _media_info(path: str) -> tuple:
    """(duration s, has audio) from ffmpeg's own input banner, so no ffprobe is needed."""
    res = subprocess.run(["ffmpeg", "-hide_banner", "-i", path], capture_output=True, timeout=60)
    err = res.stderr.decode("utf-8", "ignore")
    m = re.search(r"Duration: (\d+):(\d+):(\d+(?:\.\d+)?)", err)
    if not m:
        raise RuntimeError(f"片頭／片尾影片讀不到長度: {os.path.basename(path)}")
    return int(m.group(1)) * 3600 + int(m.group(2)) * 60 + float(m.group(3)), bool(re.search(r"Stream #[^\n]*: Audio:", err))


def resolve_bookends(bookends: "dict | None") -> "dict | None":
    """Fills each asset segment's duration (once per render, shared by every ratio). Returns the same dict."""
    for key in ("intro", "outro"):
        seg = (bookends or {}).get(key)
        if seg and seg.get("asset") and "duration" not in seg:
            seg["duration"], seg["has_audio"] = _media_info(seg["asset"])
    return bookends


def bookend_lead_s(bookends: "dict | None") -> float:
    """Where the main video starts on the finished timeline: the intro's length, less the transition into it."""
    seg = (bookends or {}).get("intro")
    if not seg:
        return 0.0
    return max(0.0, float(seg["duration"]) - _join(bookends)[1])


def _bookend_segment(seg: dict, name: str, w: int, h: int, fps: int) -> str:
    """A bookend in the scenes' encoding (w x h, fps, h264 yuv420p, aac 44100 stereo), so it joins like a scene.
    Both streams last exactly its duration (last frame held, silence added), as the join's length check expects."""
    out = str(config.TEMP_DIR / f"scene_{name}.mp4")
    if seg.get("title"):
        _render_intro_scene(seg["title"], float(seg["duration"]), out, w, h, fps)
        return out
    silent = [] if seg.get("has_audio") else ["-f", "lavfi", "-i", "anullsrc=channel_layout=stereo:sample_rate=44100"]
    d = float(seg["duration"])
    _run_ffmpeg([
        "ffmpeg", "-y", "-i", seg["asset"], *silent, "-map_metadata", "-1",
        "-filter_complex", f"[0:v]{_fit_bt709(seg['asset'], w, h, fps)},tpad=stop_mode=clone:stop_duration={d:.3f}[v];"
                           f"[{0 if seg.get('has_audio') else 1}:a]apad=whole_dur={d:.3f}[a]",
        "-map", "[v]", "-map", "[a]",
        "-t", f"{d:.3f}", "-r", str(fps),
        "-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "fast", "-crf", "21",
        "-c:a", "aac", "-b:a", "128k", "-ar", "44100", "-ac", "2",
        out,
    ], f"{name} normalize failed")
    return out


def _join_bookends(scene_paths: list, scene_s: list, bookends: dict, out_path: str, w: int, h: int, fps: int) -> str:
    """intro -> main -> outro as one video. No transition: one concat (every part has the scenes' encoding). With one:
    the scenes are concatenated as before, then xfade joins the bookends to that main video. Audio: the intro's music
    fades out inside the transition while the narration plays at full volume from the first shot (acrossfade c2=nofade);
    into the outro the narration stays full and the outro fades in. scene_s = each scene's planned length."""
    intro, outro = bookends.get("intro"), bookends.get("outro")
    parts = ([_bookend_segment(intro, "intro", w, h, fps)] if intro else []) + scene_paths + \
            ([_bookend_segment(outro, "outro", w, h, fps)] if outro else [])
    kind, t = _join(bookends)
    main_s = sum(scene_s)
    planned = (float(intro["duration"]) if intro else 0.0) + main_s + (float(outro["duration"]) if outro else 0.0)
    stills = lambda length: ([(0.0, float(intro["duration"]))] if intro else []) + \
        ([(length - float(outro["duration"]), length)] if outro else [])
    # Card D2: each cut between shots has its own join; without "cuts" every one is the bookends' transition, which
    # joins the shots too (operator 2026-11-30: 轉場就是片子之間).
    cuts = cut_joins(bookends, scene_s)
    between = any(k for k, _ in cuts)
    if not between and (not kind or not (intro or outro)):
        _concat_uniform(parts, "concat.txt", out_path, _stills_tag(stills(planned)))
        return _check_joined_length(out_path, planned)
    if not (intro or outro):
        return _xfade_scenes(scene_paths, scene_s, cuts, out_path, fps)
    main_path = (_xfade_scenes(scene_paths, scene_s, cuts, str(config.TEMP_DIR / "bookend_main.mp4"), fps) if between
                 else _concat_uniform(scene_paths, "concat.txt", str(config.TEMP_DIR / "bookend_main.mp4")))
    if not kind:  # D2: shots joined by their own cuts, 片頭／片尾 by a plain cut (every part has the scenes' encoding)
        _concat_uniform(parts[:1] * bool(intro) + [main_path] + parts[-1:] * bool(outro), "concat.txt", out_path,
                        _stills_tag(stills(planned)))
        return _check_joined_length(out_path, planned)
    main_audio = _concat_audio_exact(scene_paths, scene_s, str(config.TEMP_DIR / "bookend_main_audio.wav"))
    segs = ([(parts[0], float(intro["duration"]), "intro")] if intro else []) + [(main_path, main_s, "main")] + \
           ([(parts[-1], float(outro["duration"]), "outro")] if outro else [])
    if any(d <= t for _, d, _ in segs):
        raise RuntimeError(f"轉場 {t:.1f} 秒比片頭、片尾或主片還長")
    # every audio is cut to its planned length: acrossfade counts samples, so AAC padding would push the outro late
    inputs, chain, src = [], [], []
    for n, (p, d, name) in enumerate(segs):
        vi = len(inputs) // 2
        inputs += ["-i", p] + (["-i", main_audio] if name == "main" else [])
        chain.append(f"[{vi + (name == 'main')}:a]atrim=end={d:.6f},asetpts=PTS-STARTPTS[s{n}]")
        src.append((f"[{vi}:v]", f"[s{n}]"))
    (v, a), length = src[0], segs[0][1]
    for i in range(1, len(segs)):
        curves = "c1=tri:c2=nofade" if segs[i - 1][2] == "intro" else "c1=nofade:c2=tri"
        chain.append(f"{v}{src[i][0]}xfade=transition={kind}:duration={t:.3f}:offset={length - t:.3f}[v{i}]")
        chain.append(f"{a}{src[i][1]}acrossfade=d={t:.3f}:{curves}[a{i}]")
        v, a, length = f"[v{i}]", f"[a{i}]", length + segs[i][1] - t
    _run_ffmpeg([
        "ffmpeg", "-y", *inputs, "-filter_complex", ";".join(chain), "-map", v, "-map", a, "-r", str(fps),
        "-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "fast", "-crf", "21",
        "-c:a", "aac", "-b:a", "128k", "-ar", "44100", "-ac", "2",
        *_stills_tag(stills(planned - t * (len(segs) - 1))), out_path,
    ], "bookend join failed")
    return _check_joined_length(out_path, planned - t * (len(segs) - 1))


def _xfade_scenes(scene_paths: list, scene_s: list, cuts: list, out_path: str, fps: int) -> str:
    """The shots joined cut by cut (card D2: cuts = [(xfade kind | None = a plain cut, seconds)], one per cut), without
    moving the narration: a shot before a transition holds its last frame for that transition's length, and the next
    shot starts at exactly its planned time, so the video lasts sum(scene_s) like the plain concat and the narration
    (joined exactly, _concat_audio_exact) stays under its shot. cuts come from cut_joins (the W18 clamp is applied there)."""
    audio = _concat_audio_exact(scene_paths, scene_s, str(config.TEMP_DIR / "scenes_xfade_audio.wav"))
    n = len(scene_paths)
    pad = [t for _, t in cuts] + [0.0]
    inputs = sum((["-i", p] for p in scene_paths), []) + ["-i", audio]
    chain = [f"[{i}:v]trim=end={d:.6f},setpts=PTS-STARTPTS,fps={fps},settb=AVTB,format=yuv420p" + (f",tpad=stop_mode=clone:stop_duration={pad[i]:.6f}" if pad[i] else "") +
             f"[p{i}]" for i, d in enumerate(scene_s)]
    v, length = "[p0]", scene_s[0] + pad[0]
    for i in range(1, n):
        kind, t = cuts[i - 1]
        chain.append(f"{v}[p{i}]" + (f"xfade=transition={kind}:duration={t:.6f}:offset={length - t:.6f}" if kind else "concat=n=2:v=1:a=0") + f"[x{i}]")
        v, length = f"[x{i}]", length + scene_s[i] + pad[i] - t
    _run_ffmpeg([
        "ffmpeg", "-y", *inputs, "-filter_complex", ";".join(chain), "-map", v, "-map", f"{n}:a", "-r", str(fps),
        "-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "fast", "-crf", "21",
        "-c:a", "aac", "-b:a", "128k", "-ar", "44100", "-ac", "2", out_path,
    ], "scene transition join failed")
    return _check_joined_length(out_path, sum(scene_s))


def _concat_audio_exact(paths: list, lengths: list, out_path: str) -> str:
    """The scenes' audio as one PCM track of exactly sum(lengths). Decoding a -c copy concat keeps every AAC segment's
    priming and end padding (~31 ms per scene), which the join would turn into narration drifting late."""
    graph = ";".join(f"[{i}:a]atrim=end={d:.6f},asetpts=PTS-STARTPTS[a{i}]" for i, d in enumerate(lengths))
    graph += ";" + "".join(f"[a{i}]" for i in range(len(paths))) + f"concat=n={len(paths)}:v=0:a=1[a]"
    _run_ffmpeg(["ffmpeg", "-y", *sum((["-i", p] for p in paths), []), "-filter_complex", graph, "-map", "[a]",
                 "-c:a", "pcm_s16le", "-ar", "44100", "-ac", "2", out_path], "main audio join failed")
    return out_path


_JOIN_TOLERANCE_S = 0.15


def _check_joined_length(path: str, expected_s: float) -> str:
    """Both streams of a joined video must last intro + main + outro - transitions. ffmpeg can end a join early and still
    exit 0 (filtergraph rebuilt mid-stream), so a short video is an error here, never a finished render."""
    got = {s.get("codec_type"): float(s.get("duration") or 0) for s in _probe_streams(path)}
    bad = {k: round(got.get(k, 0.0), 2) for k in ("video", "audio")
           if abs(got.get(k, 0.0) - expected_s) > _JOIN_TOLERANCE_S}
    if bad:
        raise RuntimeError(f"片頭片尾接合長度不符：應為 {expected_s:.2f} 秒，實際 {bad}")
    return path


def _concat_uniform(segment_paths: list, list_name: str, out_path: str, extra: "list | None" = None) -> str:
    """concat demuxer -c copy。呼叫端保證所有 segment 已是同編碼參數（codec/尺寸/取樣率一致），
    否則 -c copy 會產出壞檔或直接失敗。"""
    list_path = config.TEMP_DIR / list_name
    with open(list_path, "w", encoding="utf-8") as f:
        for sp in segment_paths:
            # concat demuxer 單引號跳脫：path 內的 ' → '\'' （TEMP_DIR 為 env 可控，硬化防斷）
            safe = sp.replace("\\", "/").replace("'", "'\\''")
            f.write("file '%s'\n" % safe)
    try:
        res = subprocess.run(
            ["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", str(list_path), "-c", "copy", *(extra or []), out_path],
            capture_output=True, timeout=_FFMPEG_TIMEOUT_S,
        )
    except subprocess.TimeoutExpired:
        raise RuntimeError(f"concat failed: 逾時（>{_FFMPEG_TIMEOUT_S}s）")
    if res.returncode != 0:
        raise RuntimeError(f"concat failed: {res.stderr.decode('utf-8', 'ignore')[-400:]}")
    return out_path


# ═══════════════════════════════════════════
# STEP 5：FFmpeg 輸出多平台尺寸
# ═══════════════════════════════════════════
def export_all_formats(base_video: str, out_dir) -> dict:
    """Export base video (16:9 1920x1080) to all platform formats.
    Uses scale+pad (letterbox) instead of scale+crop — no content is cut."""
    print("\n[5/6] 輸出多平台尺寸...")
    # vf filter per format: scale to fit content, pad to exact target size with black bars
    FORMAT_FILTERS = {
        "16x9": f"scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2:black,setsar=1",
        "9x16": f"scale=1080:-2,pad=1080:1920:0:(oh-ih)/2:black,setsar=1",
        "4x5":  f"scale=1080:-2,pad=1080:1350:0:(oh-ih)/2:black,setsar=1",
    }
    output_files = {}
    for name, vf in FORMAT_FILTERS.items():
        w, h = config.FORMATS[name]
        out_path = str(out_dir / f"{name}.mp4")
        cmd = [
            "ffmpeg", "-y",
            "-i", base_video,
            "-vf", vf,
            "-c:v", "libx264", "-crf", "23", "-preset", "fast",
            "-c:a", "aac", "-b:a", "128k",
            out_path,
        ]
        result = subprocess.run(cmd, capture_output=True)
        if result.returncode == 0:
            print(f"   {name} ({w}x{h})")
            output_files[name] = out_path
        else:
            print(f"   [fail] {name}: {result.stderr.decode()[:120]}")
    return output_files


# ═══════════════════════════════════════════
# STEP 6a：上傳 YouTube
# ═══════════════════════════════════════════
def get_youtube_service():
    scopes = ["https://www.googleapis.com/auth/youtube.upload"]
    creds = None
    if os.path.exists(config.YOUTUBE_TOKEN_FILE):
        creds = Credentials.from_authorized_user_file(config.YOUTUBE_TOKEN_FILE, scopes)
    if not creds or not creds.valid:
        if creds and creds.expired and creds.refresh_token:
            creds.refresh(Request())
        else:
            flow = InstalledAppFlow.from_client_secrets_file(config.YOUTUBE_CLIENT_SECRETS, scopes)
            creds = flow.run_local_server(port=0)
        with open(config.YOUTUBE_TOKEN_FILE, "w") as f:
            f.write(creds.to_json())
    return build("youtube", "v3", credentials=creds)


def upload_youtube(video_path: str, video_meta: dict) -> tuple:
    print("\n[6/6] 上傳 YouTube...")
    youtube = get_youtube_service()
    body = {
        "snippet": {
            "title": video_meta["title"],
            "description": video_meta["description"],
            "tags": video_meta.get("tags", []),
            "categoryId": "22",
            "defaultLanguage": "zh-TW",
        },
        "status": {
            "privacyStatus": config.YOUTUBE_PRIVACY,
            "selfDeclaredMadeForKids": False,
        },
    }
    media = MediaFileUpload(video_path, chunksize=-1, resumable=True, mimetype="video/mp4")
    request = youtube.videos().insert(part="snippet,status", body=body, media_body=media)
    response = None
    while response is None:
        status, response = request.next_chunk()
        if status:
            print(f"   進度 {int(status.progress() * 100)}%")
    video_id = response["id"]
    url = f"https://www.youtube.com/watch?v={video_id}"
    embed = (
        '<div style="position:relative;padding-bottom:56.25%;height:0;">'
        f'<iframe src="https://www.youtube.com/embed/{video_id}" '
        'style="position:absolute;top:0;left:0;width:100%;height:100%;border:0;" '
        'allowfullscreen loading="lazy"></iframe></div>'
    )
    print(f"   YouTube: {url}")
    return url, embed


# ═══════════════════════════════════════════
# STEP 6b：發佈 WordPress
# ═══════════════════════════════════════════
def publish_wordpress(article: dict, embed_code: str, youtube_url: str) -> str:
    print("\n發佈 WordPress...")
    config.require("WP_URL", "WP_USERNAME", "WP_PASSWORD")
    content = f"""{embed_code}

{article['content']}

---
[觀看完整影片]({youtube_url})
"""
    api = f"{config.WP_URL}/wp-json/wp/v2"
    auth = (config.WP_USERNAME, config.WP_PASSWORD)

    cat_id = 1
    r = requests.get(f"{api}/categories", params={"search": article.get("category", "")}, auth=auth)
    if r.ok and r.json():
        cat_id = r.json()[0]["id"]
    elif article.get("category"):
        r2 = requests.post(f"{api}/categories", json={"name": article["category"]}, auth=auth)
        if r2.ok:
            cat_id = r2.json()["id"]

    tag_ids = []
    for tag in article.get("tags", []):
        r = requests.post(f"{api}/tags", json={"name": tag}, auth=auth)
        if r.ok:
            tag_ids.append(r.json()["id"])
        else:
            s = requests.get(f"{api}/tags", params={"search": tag}, auth=auth)
            if s.ok and s.json():
                tag_ids.append(s.json()[0]["id"])

    post = {
        "title": article["title"],
        "content": content,
        "status": config.WP_STATUS,
        "slug": article.get("slug", ""),
        "categories": [cat_id],
        "tags": tag_ids,
        "meta": {
            "_yoast_wpseo_title": article.get("seo_title", ""),
            "_yoast_wpseo_metadesc": article.get("meta_description", ""),
        },
    }
    r = requests.post(f"{api}/posts", json=post, auth=auth)
    if r.ok:
        url = r.json().get("link", "")
        print(f"   WordPress: {url}")
        return url
    print(f"   [fail] WordPress {r.status_code}: {r.text[:120]}")
    return ""


# ═══════════════════════════════════════════
# 清理暫存
# ═══════════════════════════════════════════
def cleanup():
    import shutil
    shutil.rmtree(config.TEMP_DIR, ignore_errors=True)
    config.TEMP_DIR.mkdir(parents=True, exist_ok=True)


# ═══════════════════════════════════════════
# Render-only 入口（給 next-admin video/pipeline 積木呼叫）
# ═══════════════════════════════════════════
def _caption_result(sink: "dict | None", scene_cues: list, audio_files: list, intro_title: str, intro_duration: float,
                    lead_s: "float | None" = None, shot_seconds: "list | None" = None) -> None:
    """Fill sink with absolute cues + SRT/VTT for the finished video (same timeline in every ratio). lead_s = where the
    main video starts when bookends are joined (bookend_lead_s); None = the old title-card offset. shot_seconds = each
    shot's length (_shot_seconds: a clip longer than its voice moves every later cue); None = the voices' own."""
    if sink is None:
        return
    lengths = shot_seconds if shot_seconds is not None else [_scene_seconds(a, config.FPS) for a in audio_files]
    cues = caption_utils.assemble(scene_cues,
                                  [s - caption_utils.SCENE_TAIL_S for s in lengths],
                                  lead_s if lead_s is not None else (intro_duration if intro_title else 0.0))
    sink.update({"cues": cues, "srt": caption_utils.to_srt(cues), "vtt": caption_utils.to_vtt(cues)})


def _beat_sync(shot_s: list, music: str, audio_files: list, visuals: list, bookends: "dict | None") -> tuple:
    """Card D3: (shot lengths with every cut between shots on a beat of the music bed, bookends with beat_s so cut_joins
    makes each transition 1 or 2 beats). A shot is shortened at most into its voice's tail (never the words) and
    lengthened only while its clip -- in every ratio -- stays within _MAX_SLOW; a track with no steady beat changes
    nothing. visuals[i] = shot i's asset in every ratio."""
    grid = music_beat_grid(music)
    if grid is None:
        print("   配樂沒有穩定節拍：剪輯點不移動")
        return shot_s, bookends
    shortest = [_scene_seconds(a, config.FPS) - caption_utils.SCENE_TAIL_S for a in audio_files]
    longest = []
    for d, files in zip(shot_s, visuals):
        clips = [_picture_seconds(v) for v in files if os.path.splitext(v)[1].lower() in _VIDEO_EXTS]
        # never past SHOT_CLIP_MAX_S either: a long clip is cut there (_shot_seconds), a beat may not stretch it on
        longest.append(max(d, min(min(clips) * _MAX_SLOW, SHOT_CLIP_MAX_S)) if clips else math.inf)
    # each cut may sit up to a snap (plus half a frame) past where it was, and the shifts add up shot after shot
    reach = sum(shot_s) + (BEAT_SNAP_S + 1 / config.FPS) * len(shot_s)
    aligned = beat_align(shot_s, beat_times(grid, reach), shortest, longest, config.FPS)
    print(f"   剪輯點對齊配樂節拍（{60 / grid[0]:.1f} BPM）")
    return aligned, ({**bookends, "beat_s": grid[0]} if bookends is not None else None)


# ── Card D4 J-cut／L-cut ──
# The picture cuts stay where they are (their lengths, D3's beats); only the narration moves: at each cut between shots
# the next shot's voice starts `o` seconds off the picture cut -- o < 0 = before it (J-cut), o > 0 = after it, the
# previous shot's sound running on under the new picture (L-cut). A shot's voice then spans [cut_k + o_k, cut_k+1 + o_k+1].
SPEECH_CUT_MAX_S = 1.0


def speech_offsets(shot_s: list, words_s: list, wanted: list, fps: int) -> list:
    """Each cut's offset as it can be made: [0, o_1 .. o_n-1, 0]. A J-cut only eats into the shot before's tail (its
    words, words_s, always whole), an L-cut only into its own shot's, leaving room for the next cut's J; an offset that
    does not fit is shortened (never turned the other way), on the frame grid toward 0 (the onset lands on a frame)."""
    n, o = len(shot_s), [0.0] * (len(shot_s) + 1)
    for k in range(1, n):
        want = float(wanted[k - 1])
        if want < 0:  # span k-1 = shot_s[k-1] - o[k-1] + o[k] keeps its words
            v = max(want, words_s[k - 1] - shot_s[k - 1] + o[k - 1])
        else:  # span k = shot_s[k] - o[k] + o[k+1] keeps its words even when the next cut is the J it asks for
            nxt = min(0.0, float(wanted[k])) if k < n - 1 else 0.0
            v = min(want, max(0.0, shot_s[k] + nxt - words_s[k]))
        o[k] = math.trunc(round(v * fps, 6)) / fps
    return o


def speech_track(audio_files: list, spans: list, out_path: str) -> str:
    """The narration of the main video as one PCM track: each shot's voice from its span's start, padded or cut to it."""
    stereo = "aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo"
    graph = ";".join(f"[{i}:a]{stereo},apad=whole_dur={_ffmpeg_t(d)},atrim=end={d:.6f},asetpts=PTS-STARTPTS[a{i}]"
                     for i, d in enumerate(spans))
    graph += ";" + "".join(f"[a{i}]" for i in range(len(spans))) + f"concat=n={len(spans)}:v=0:a=1[a]"
    _run_ffmpeg(["ffmpeg", "-y", *sum((["-i", p] for p in audio_files), []), "-filter_complex", graph, "-map", "[a]",
                 "-c:a", "pcm_s16le", "-ar", "44100", "-ac", "2", out_path], "speech track failed")
    return out_path


def _lay_voice(video_path: str, voice_path: str, start_s: float, out_path: str) -> str:
    """The narration track (speech_track) laid over a joined video from start_s, summed with its own sound as each scene
    summed them before D4 (amix normalize=0); picture copied, metadata (stills tag) kept, the video's length kept."""
    stereo = "aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo"
    graph = (f"[1:a]{stereo},adelay={round(start_s * 1000)}:all=1[v];[0:a]{stereo}[b];"
             "[b][v]amix=inputs=2:duration=first:normalize=0[a]")
    _run_ffmpeg(["ffmpeg", "-y", "-i", video_path, "-i", voice_path, "-filter_complex", graph, "-map", "0:v", "-map", "[a]",
                 "-map_metadata", "0", "-c:v", "copy", "-c:a", "aac", "-b:a", "128k", "-ar", "44100", "-ac", "2", out_path],
                "narration lay failed")
    return out_path


def render_video(scenes: list, visual_files: list, out_name: str,
                 tts_provider: str = "edge", tts_voice: str = "",
                 intro_title: str = "", intro_duration: float = 3.0, caption_sink: "dict | None" = None):
    """只做合成：scenes(含 narration) + 已備妥的視覺素材 → 配音 → 合成 → 多尺寸輸出。

    visual_files 每項可為「靜圖（Flux）」或「實拍影片片段（Pexels B-roll）」，
    由 _render_scene_ffmpeg 依副檔名自動派發（ffmpeg 混合 render：靜圖 zoompan / 實拍 cover-fit）。
    刻意「不」生腳本、不生圖/抓素材、不發佈 —— 那些由 next-admin 既有能力負責
    （article core / image-gen / Pexels fetch / wp-bridge），本服務只保留影片合成價值。
    回傳 (output_files: dict, base_video: str, out_dir: Path)。呼叫端負責 cleanup()。
    """
    if len(scenes) != len(visual_files):
        raise ValueError(f"scenes({len(scenes)}) 與 visual_files({len(visual_files)}) 數量不一致")
    safe_name = re.sub(r"[^\w一-鿿]", "_", out_name)[:40] or "video"
    out_dir = config.OUTPUT_DIR / safe_name
    out_dir.mkdir(parents=True, exist_ok=True)

    scene_cues = []
    audio_files = generate_audio(scenes, tts_provider=tts_provider, tts_voice=tts_voice, cues_out=scene_cues)
    _caption_result(caption_sink, scene_cues, audio_files, intro_title, intro_duration)
    base_video = compose_base_video(scenes, visual_files, audio_files, safe_name,
                                    intro_title=intro_title, intro_duration=intro_duration)
    output_files = export_all_formats(base_video, out_dir)
    return output_files, base_video, out_dir


def render_video_multiformat(scenes: list, format_assets: dict, out_name: str,
                             tts_provider: str = "edge", tts_voice: str = "",
                             intro_title: str = "", intro_duration: float = 3.0, caption_sink: "dict | None" = None,
                             clean_sink: "dict | None" = None, bookends: "dict | None" = None,
                             main_sink: "dict | None" = None, music: "str | None" = None, native_sound: bool = False,
                             shot_length: str = "voice", beat_sync: bool = False, color_match: "int | None" = None,
                             speech_cuts: "list | None" = None):
    """多格式「原生」輸出：每個比例用『自己那組視覺素材』+『自己的目標尺寸』各跑一次 compose
    （per-scene cover-fit/zoompan 直接填滿目標比例）→ 無 export_all_formats 的 pad letterbox、無黑邊。

    format_assets：{ "16x9": [...visual_files], "9x16": [...], "4x5": [...] }；每組長度須等於 scenes
    （與舊 render_video 的 visual_files 同規約，只是 per-format）。audio 與比例無關 → 只生一次三格式
    共用（省 2/3 TTS）；多格式主要增量成本在 ffmpeg per-scene render（每格式一輪）。
    回 (outputs: {fmt: path}, out_dir)。呼叫端負責 cleanup()。
    W19: music = a local audio file laid under the main video (_mix_music); native_sound = keep shot clips' own sound
    (_render_scene_ffmpeg). Both off = the sound exactly as before. shot_length "longer" = a shot lasts the longer of its
    voice and its clip (_shot_seconds); "voice" = as before. beat_sync (card D3, needs music) = cuts on the music's beats
    (_beat_sync); False = the timeline exactly as before. color_match (card B4) = the index of the shot every other shot
    is colour-matched to, measured per ratio (color_grades); None = no grading, the graph exactly as before.
    speech_cuts (card D4) = one offset per cut between shots (speech_offsets: < 0 J-cut, > 0 L-cut): the narration is laid
    over the joined video on those times and the captions follow it; None / all 0 = the sound exactly as before."""
    import shutil
    formats = list(format_assets.keys())
    if not formats:
        raise ValueError("format_assets 不可為空")
    for fmt, files in format_assets.items():
        if fmt not in config.FORMATS:
            raise ValueError(f"未知格式 {fmt}（合法：{list(config.FORMATS)}）")
        if not isinstance(files, list) or len(files) != len(scenes):
            n = len(files) if isinstance(files, list) else "N/A"
            raise ValueError(f"format_assets[{fmt}] 長度（{n}）須等於 scenes（{len(scenes)}）")
    if color_match is not None and not (isinstance(color_match, int) and 0 <= color_match < len(scenes)):
        raise ValueError(f"color_match 須是 0–{len(scenes) - 1} 的鏡頭序號")
    if speech_cuts is not None and len(speech_cuts) != len(scenes) - 1:
        raise ValueError(f"speech_cuts 須是 {len(scenes) - 1} 個（每兩個鏡頭之間一個）")
    safe_name = re.sub(r"[^\w一-鿿]", "_", out_name)[:40] or "video"
    out_dir = config.OUTPUT_DIR / safe_name
    out_dir.mkdir(parents=True, exist_ok=True)

    # 配音與比例無關 → 只生一次，三格式共用。
    scene_cues = []
    audio_files = generate_audio(scenes, tts_provider=tts_provider, tts_voice=tts_voice, cues_out=scene_cues)
    resolve_bookends(bookends)
    # one length per shot for every ratio: the longest clip of that shot across the ratios, or its voice
    shot_s = [_shot_seconds(a, [format_assets[f][i] for f in formats], config.FPS, shot_length) for i, a in enumerate(audio_files)]
    if beat_sync and music:
        shot_s, bookends = _beat_sync(shot_s, music, audio_files, [[format_assets[f][i] for f in formats] for i in range(len(scenes))], bookends)
    # Card D4: after the cuts are final (D3 included): the voice spans; none moved = the old path (speech = None).
    spans, speech = shot_s, None
    if speech_cuts and any(speech_cuts):
        o = speech_offsets(shot_s, [_scene_seconds(a, config.FPS) - caption_utils.SCENE_TAIL_S for a in audio_files], speech_cuts, config.FPS)
        if any(o):
            spans = [d - o[i] + o[i + 1] for i, d in enumerate(shot_s)]
            speech = speech_track(audio_files, spans, str(config.TEMP_DIR / f"{safe_name}_speech.wav"))
            caption_sink = caption_sink if caption_sink is not None else {}  # captions follow the voice: burned after the join
            print(f"   旁白接點（J/L）：{', '.join(f'{x:+.2f}s' for x in o[1:-1])}")
    _caption_result(caption_sink, scene_cues, audio_files, intro_title, intro_duration,
                    lead_s=bookend_lead_s(bookends) if bookends is not None else None, shot_seconds=spans)

    # V4.8: with script captions and a clean_sink, keep the caption-less video per ratio ({fmt}.clean.mp4) and burn the
    # cues onto a copy, so an edited caption can be burned again (burn_script_captions) without re-rendering.
    keep_clean = clean_sink is not None and bool(caption_sink and caption_sink.get("cues"))
    # D4: a scene's own burned captions would follow its picture, not its moved voice -- burned onto the join instead
    late_burn = speech is not None and not keep_clean and bool(caption_sink.get("cues"))
    # W19: the music lies under the main video only (its shots, on the finished timeline), not under 片頭／片尾: a
    # template bookend brings its own sound, and two musics over each other clash; the bed fades out where the shots end.
    main_lead = bookend_lead_s(bookends) if bookends is not None else (float(intro_duration) if intro_title else 0.0)
    main_s = sum(shot_s) if music else 0.0
    outputs = {}
    for fmt in formats:
        w, h = config.FORMATS[fmt]
        # ⚠️ 必須序列執行，禁止並行此迴圈：compose 的 per-scene temp（scene_NNN.mp4 / concat.txt /
        # sub_*.txt / scene_intro.mp4）為固定名，序列下後格式覆蓋前格式 temp 無害（前格式 base 已
        # 產出並搬出）；out_name 帶 fmt 後綴使各格式 base 檔名互不衝突。並行化會 silently 損毀輸出。
        base_video = compose_base_video(
            scenes, format_assets[fmt], audio_files, f"{safe_name}_{fmt}", w, h, config.FPS,
            intro_title=intro_title, intro_duration=intro_duration, burn_captions=not (keep_clean or late_burn),
            bookends=bookends, native_sound=native_sound, shot_seconds=shot_s, mute_voice=speech is not None,
            grades=color_grades(format_assets[fmt], color_match, w, h, shot_s) if color_match is not None else None,
        )
        if speech:  # D4: before the music, whose bed ducks under the narration
            base_video = _lay_voice(base_video, speech, main_lead, base_video[:-4] + ".voice.mp4")
        if music:  # before the clean / captioned split, so both copies carry the same sound
            base_video = _mix_music(base_video, music, base_video[:-4] + ".music.mp4", main_lead, main_s)
        master_audio(base_video, clean_shot_spans(shot_s, main_lead, bookends))  # card H1: before the split too
        # U5.5: keep the exact already-voiced main cut before its bookends. Rejoining must never call TTS again.
        if main_sink is not None and (bookends is not None or intro_title):
            main_path = str(out_dir / f"{fmt}.main.mp4")
            raw_main = str(config.TEMP_DIR / f"{safe_name}_{fmt}_main.mp4")
            _concat_uniform([str(config.TEMP_DIR / f"scene_{i:03d}.mp4") for i in range(len(scenes))], "main_concat.txt", raw_main)
            if speech:
                raw_main = _lay_voice(raw_main, speech, 0.0, raw_main[:-4] + ".voice.mp4")
            if music:
                raw_main = _mix_music(raw_main, music, raw_main[:-4] + ".music.mp4", 0.0, main_s)
            master_audio(raw_main, clean_shot_spans(shot_s, 0.0, None))
            if keep_clean or late_burn:
                lead = bookend_lead_s(bookends) if bookends is not None else intro_duration if intro_title else 0
                cues = [{**c, "startMs": max(0, c["startMs"] - round(lead * 1000)),
                         "endMs": max(0, c["endMs"] - round(lead * 1000))} for c in caption_sink["cues"]]
                caption_sink["mainCues"] = cues
                burn_script_captions(raw_main, cues, main_path)
            else:
                shutil.move(raw_main, main_path)
            main_sink[fmt] = main_path
        out_path = str(out_dir / f"{fmt}.mp4")
        if keep_clean:
            clean_path = str(out_dir / f"{fmt}.clean.mp4")
            shutil.move(base_video, clean_path)
            burn_script_captions(clean_path, caption_sink["cues"], out_path)
            clean_sink[fmt] = clean_path
        elif late_burn:
            burn_script_captions(base_video, caption_sink["cues"], out_path)
        else:
            # base_video 已是目標尺寸 + 統一編碼（per-scene 已 crf 21 / yuv420p）→ 直接搬，免二次轉碼。
            shutil.move(base_video, out_path)
        outputs[fmt] = out_path
        print(f"   {fmt} ({w}x{h}) 原生輸出 ✓")
    return outputs, out_dir


# ═══════════════════════════════════════════
# 實拍剪輯入口（給 next-admin footage/render 積木呼叫）
# ═══════════════════════════════════════════
def _probe_has_audio(path: str) -> bool:
    """ffprobe 是否有音訊流（Pexels 等 B-roll 素材常無音軌，需補靜音才能 concat 對齊）。"""
    res = subprocess.run(
        ["ffprobe", "-v", "error", "-select_streams", "a",
         "-show_entries", "stream=index", "-of", "json", path],
        capture_output=True, text=True, timeout=15,
    )
    if res.returncode != 0:
        return False
    try:
        return bool(json.loads(res.stdout or "{}").get("streams"))
    except json.JSONDecodeError:
        return False


_FFMPEG_TIMEOUT_S = 300  # 單一 ffmpeg 呼叫上限；卡住會釋放 server._render_lock（見 subprocess.TimeoutExpired 處理）


def _run_ffmpeg(cmd: list, on_fail_prefix: str) -> None:
    """統一的 subprocess.run 包裝：bound timeout，逾時/失敗都丟 RuntimeError（讓呼叫端 job 標記
    error 並釋放 _render_lock，而不是無限期卡住整個服務——這是唯一有 timeout 的路徑之一，
    _render_scene_ffmpeg 也走這裡（2026-12-03：無限 apad 曾卡死整個服務）；_render_intro_scene/concat 沿用舊行為。"""
    try:
        res = subprocess.run(cmd, capture_output=True, timeout=_FFMPEG_TIMEOUT_S)
    except subprocess.TimeoutExpired:
        raise RuntimeError(f"{on_fail_prefix}: 逾時（>{_FFMPEG_TIMEOUT_S}s）")
    if res.returncode != 0:
        raise RuntimeError(f"{on_fail_prefix} (exit={res.returncode}): {res.stderr.decode('utf-8', 'ignore')[-500:]}")


def _trim_clip_video(src: str, start_ms: float, duration_ms: float, out_path: str, w: int, h: int, fps: int) -> None:
    """單一 clip 依 [start_ms, start_ms+duration_ms) 剪出畫面（無音軌），cover-fit 填滿目標尺寸。"""
    start_s, dur_s = start_ms / 1000.0, duration_ms / 1000.0
    cmd = [
        "ffmpeg", "-y", "-ss", f"{start_s:.3f}", "-i", src, "-t", f"{dur_s:.3f}", "-map_metadata", "-1",
        "-vf", _fit_bt709(src, w, h, fps),
        "-an", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "fast", "-crf", "21",
        out_path,
    ]
    _run_ffmpeg(cmd, f"clip video trim failed ({os.path.basename(src)})")


def _trim_clip_audio(src: str, start_ms: float, duration_ms: float, out_path: str) -> None:
    """單一 clip（或獨立音訊檔）依 [start_ms, start_ms+duration_ms) 剪出音軌；無音軌來源補等長靜音，
    確保所有片段統一編碼參數（aac/44100/stereo）以便後續 concat -c copy。"""
    start_s, dur_s = start_ms / 1000.0, duration_ms / 1000.0
    if _probe_has_audio(src):
        cmd = [
            "ffmpeg", "-y", "-ss", f"{start_s:.3f}", "-i", src, "-t", f"{dur_s:.3f}", "-map_metadata", "-1",
            "-vn", "-c:a", "aac", "-b:a", "128k", "-ar", "44100", "-ac", "2",
            out_path,
        ]
    else:
        cmd = [
            "ffmpeg", "-y", "-f", "lavfi", "-i", "anullsrc=channel_layout=stereo:sample_rate=44100",
            "-t", f"{dur_s:.3f}", "-c:a", "aac", "-b:a", "128k", "-ar", "44100", "-ac", "2",
            out_path,
        ]
    _run_ffmpeg(cmd, f"clip audio trim failed ({os.path.basename(src)})")


def _mux_audio_track(video_path: str, audio_path: str, out_path: str) -> None:
    """把（已剪好、時長對齊的）音軌接上無聲畫面。-shortest 吸收秒級剪輯誤差，避免尾端卡幀。"""
    cmd = [
        "ffmpeg", "-y", "-i", video_path, "-i", audio_path,
        "-map", "0:v:0", "-map", "1:a:0",
        "-c:v", "copy", "-c:a", "aac", "-b:a", "128k", "-ar", "44100", "-ac", "2",
        "-shortest",
        out_path,
    ]
    _run_ffmpeg(cmd, "audio mux failed")


def _burn_captions_ffmpeg(in_path: str, cues: list, out_path: str) -> None:
    """依絕對時間（start_ms/end_ms）燒入字幕 cue，非依旁白字數比例切分（與 _render_scene_ffmpeg
    的字幕邏輯不同源，因為 caption cue 時間已由呼叫端 Timeline v1 驗證過，不需重新切分）。
    音訊直接 copy passthrough。字幕依這支影片自己的寬高排版（不靠呼叫端傳尺寸）。"""
    v = next(s for s in _probe_streams(in_path) if s.get("codec_type") == "video")
    w, h = int(v["width"]), int(v["height"])
    dt_filters = [_drawtext("[0:v]" if i == 0 else f"[cap{i}]", f"[cap{i + 1}]" if i < len(cues) - 1 else "[capout]",
                            cue["text"], str(config.TEMP_DIR / f"fcaption_{i}.txt"), w, h, "caption",
                            f"between(t,{cue['start_ms'] / 1000.0:.3f},{cue['end_ms'] / 1000.0:.3f})")
                  for i, cue in enumerate(cues)]

    cmd = [
        "ffmpeg", "-y", "-i", in_path,
        "-filter_complex", ";".join(dt_filters),
        "-map", "[capout]", "-map", "0:a?",
        "-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "fast", "-crf", "21",
        "-c:a", "copy",
        out_path,
    ]
    _run_ffmpeg(cmd, "caption burn failed")


def burn_script_captions(clean_path: str, cues: list, out_path: str) -> None:
    """Burn script/voice-timed cues [{startMs,endMs,text}] onto a caption-less video. No cues = a plain copy."""
    burn = caption_utils.burn_cues(cues, _split_narration)
    if not burn:
        import shutil
        shutil.copyfile(clean_path, out_path)
        return
    _burn_captions_ffmpeg(clean_path, burn, out_path)


def render_footage_multiformat(clips: list, formats: list, out_name: str,
                               audio: "dict | None" = None, captions: "list | None" = None,
                               fps: "int | None" = None):
    """實拍素材剪輯合成：trim 各 clip 到 [source_start_ms, source_start_ms+duration_ms) → concat →
    可選音軌覆蓋／可選字幕燒錄。刻意「不」呼叫 TTS/Claude/生圖 —— 實拍素材本身已是最終畫面
    （可能自帶對白/環境音），本函式只做剪輯合成。

    clips: [{"source_url": <已 materialize 的本機路徑>, "source_start_ms": ms, "duration_ms": ms}, ...]
    audio: 選填 {"source_url","source_start_ms","duration_ms"} —— 提供時取代整段時間軸音軌
           （各 clip 自帶音軌一律捨棄）；省略時保留各 clip 音軌剪接串接（無音軌處補靜音）。
    captions: 選填 [{"start_ms","end_ms","text"}, ...] —— 絕對時間燒字幕，與比例無關但各格式
              需各自重燒（字級/邊距依 h 換算）。
    回傳 (outputs: {fmt: path}, out_dir)。呼叫端負責 cleanup()。
    """
    import shutil
    if not clips:
        raise ValueError("clips 不可為空")
    if not formats:
        raise ValueError("formats 不可為空")
    fps = config.FPS if fps is None else fps
    print(f"\n[實拍剪輯] {len(clips)} 個片段 × {len(formats)} 格式...")
    safe_name = re.sub(r"[^\w一-鿿]", "_", out_name)[:40] or "footage"
    out_dir = config.OUTPUT_DIR / safe_name
    out_dir.mkdir(parents=True, exist_ok=True)

    # 音軌與畫面比例無關（trim 對象是聲音檔，不受 w/h 影響）→ 只需算一次，跨格式共用。
    if audio:
        audio_path = str(config.TEMP_DIR / "fclip_audio_ext.m4a")
        _trim_clip_audio(audio["source_url"], audio["source_start_ms"], audio["duration_ms"], audio_path)
    else:
        audio_segs = []
        for i, clip in enumerate(clips):
            apath = str(config.TEMP_DIR / f"fclip_a_{i:03d}.m4a")
            _trim_clip_audio(clip["source_url"], clip["source_start_ms"], clip["duration_ms"], apath)
            audio_segs.append(apath)
        audio_path = _concat_uniform(audio_segs, "fconcat_audio.txt", str(config.TEMP_DIR / "fclip_audio_native.m4a"))

    outputs = {}
    for fmt in formats:
        w, h = config.FORMATS[fmt]
        video_segs = []
        for i, clip in enumerate(clips):
            vpath = str(config.TEMP_DIR / f"fclip_v_{fmt}_{i:03d}.mp4")
            _trim_clip_video(clip["source_url"], clip["source_start_ms"], clip["duration_ms"], vpath, w, h, fps)
            video_segs.append(vpath)
        base_video = _concat_uniform(video_segs, f"fconcat_video_{fmt}.txt", str(config.TEMP_DIR / f"{fmt}_base.mp4"))
        muxed_path = str(config.TEMP_DIR / f"{fmt}_muxed.mp4")
        _mux_audio_track(base_video, audio_path, muxed_path)
        final_path = str(out_dir / f"{fmt}.mp4")
        if captions:
            _burn_captions_ffmpeg(muxed_path, captions, final_path)
        else:
            shutil.move(muxed_path, final_path)
        outputs[fmt] = final_path
        print(f"   {fmt} ({w}x{h}) 實拍剪輯輸出 ✓")
    return outputs, out_dir


# ═══════════════════════════════════════════
# 可程式化進入點（給 controller 呼叫）
# ═══════════════════════════════════════════
def run(mode: str, topic: str = "", article_title: str = "", article_content: str = "") -> dict:
    mode = mode.upper()
    safe_name = re.sub(r"[^\w一-鿿]", "_", (topic or article_title))[:40]
    # out_dir 由 render_video 統一建立並回傳（single source of truth；避免空名 fallback 分歧）

    try:
        if mode == "A":
            data = generate_from_topic(topic)
        else:
            data = generate_from_existing(article_title, article_content)

        article = data["article"]
        video_meta = data["video"]

        image_files = generate_all_images(video_meta["scenes"])
        # 合成走共用的 render-only 入口（零重複；run 額外負責生腳本/生圖/發佈）
        output_files, base_video, out_dir = render_video(video_meta["scenes"], image_files, safe_name)

        youtube_url = embed_code = ""
        if config.YOUTUBE_ENABLE:
            youtube_url, embed_code = upload_youtube(
                output_files.get("16x9", base_video), video_meta
            )

        wp_url = ""
        if config.WP_ENABLE:
            wp_url = publish_wordpress(article, embed_code, youtube_url)

        n = len(video_meta["scenes"])
        result = {
            "mode": mode,
            "article_title": article["title"],
            "youtube_url": youtube_url,
            "wp_url": wp_url,
            "outputs": {k: str(v) for k, v in output_files.items()},
            "cost_estimate": {
                "scene_images": f"${n * 0.02:.2f}",  # gpt-image-2 low ≈ $0.02 (IMAGE_RATES openai-low)
                "claude_api": "$0.05" if mode == "A" else "$0.02",
                "total": f"${n * 0.02 + (0.05 if mode == 'A' else 0.02):.2f}",
            },
        }
        with open(out_dir / "result.json", "w", encoding="utf-8") as f:
            json.dump(result, f, ensure_ascii=False, indent=2)

        print("\n" + "=" * 60)
        print("完成！")
        print(f"   YouTube  : {youtube_url or '(已停用)'}")
        print(f"   WordPress: {wp_url or '(已停用)'}")
        print(f"   輸出資料夾: {out_dir}")
        print("=" * 60)
        return result
    finally:
        cleanup()


# ═══════════════════════════════════════════
# 互動式主程式（手動執行）
# ═══════════════════════════════════════════
def main():
    print("=" * 60)
    print("  全自動卡通影片 + 多平台發佈系統")
    print("=" * 60)
    print("  [A] 輸入主題 -> 全新生成文章 + 影片")
    print("  [B] 貼入已有文章 -> 只生成影片腳本")
    mode = input("\n選擇 A 或 B：").strip().upper()

    if mode == "A":
        topic = input("\n請輸入主題或關鍵字：\n> ").strip()
        if not topic:
            print("[err] 主題不能為空")
            return
        run("A", topic=topic)

    elif mode == "B":
        article_title = input("\n請輸入文章標題：\n> ").strip()
        print("\n請貼入文章內容（連按兩次 Enter 結束）：")
        lines = []
        while True:
            line = input()
            if line == "" and lines and lines[-1] == "":
                break
            lines.append(line)
        article_content = "\n".join(lines).strip()
        if not article_title or not article_content:
            print("[err] 標題和內容不能為空")
            return
        run("B", article_title=article_title, article_content=article_content)

    else:
        print("[err] 請輸入 A 或 B")


if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        import traceback
        print(f"\n[err] {e}")
        traceback.print_exc()

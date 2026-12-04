# Source of the 使用教學 videos (assets/guides/workflow-*.mp4 = `python make.py`, features-*.mp4 = `python make.py slides_full`; DISPATCH 批 9 G1／G3).
# Screenshots: taken by the supervisor session on the live video.aware-wave.com, project 「實測｜深夜的塔羅牌」,
#   2026-12-03/04; kept outside the repo (shots/NN.png and shots/PNN.png next to this file to rebuild). Writes
#   chapters.json / guide-full-chapters.json here (not committed); compress to guide-small.mp4 / guide-full-small.mp4
#   (ffmpeg -crf 28 -movflags +faststart), then `python make-page.py <this folder>` copies both into assets/guides/ and
#   rewrites pages/guide.html (tests/g1-guide.cjs checks each tab == its chapter list). Prices spoken/shown in the
#   videos are that day's; the page captions point at the buttons.
# TODO: once 筆電本機生圖 (L9) is live, re-shoot sections 06 and 07 (生成畫面／讓這鏡動起來) -- their screenshots and
#   prices show the cloud route only.
# 影片工作台教學片：截圖 + 字幕條 + Edge 旁白 → guide.mp4（1920x1080）。python make.py
import asyncio, json, re, subprocess, sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
import edge_tts, imageio_ffmpeg

D = Path(__file__).parent
FF = imageio_ffmpeg.get_ffmpeg_exe()
W, H, BAR = 1920, 1080, 211
FONT = "C:/Windows/Fonts/msjh.ttc"; BOLD = "C:/Windows/Fonts/msjhbd.ttc"
VOICE = "zh-TW-HsiaoChenNeural"
BG, ACC, FG, SUB = (31, 36, 51), (244, 162, 134), (245, 243, 238), (190, 196, 210)

# (截圖, 裁切高度或 None, 步驟標籤, 字幕, 旁白)
SLIDES = [
    (None, None, "影片工作台", "從角色到成片：完整製片流程",
     "這支影片示範在影片工作台，從建立角色，到輸出整支影片的完整步驟。範例是專案「深夜的塔羅牌」。"),
    ("01", None, "開始前・角色", "左邊「角色」→「我的角色」→「建立角色」，上傳主圖",
     "先到左邊的「角色」，在「我的角色」按「建立角色」，上傳一張主圖，例如這位剪紙風的小夜。"),
    ("02", None, "開始前・角色參考圖", "主圖、表情表、三視圖放在一起；外觀以圖為準",
     "按「編輯角色」。主圖、表情表和三視圖都放在這裡，生成時會一起送出，每個鏡頭的人物就會長得一樣。外觀以圖為準。"),
    ("02b", None, "開始前・三視圖＋表情", "不是自動的：「編輯角色」→「延伸生成」→「三視圖＋表情」",
     "三視圖和表情表不是自動產生的。在編輯角色裡切到「延伸生成」，按「三視圖加表情」。"),
    ("02c", None, "開始前・三視圖＋表情", "以主圖為基準生 2 張白底圖，約 NT$0.64／張；按「設為三視圖／設為表情表」加入參考圖",
     "它會以主圖為基準，生成兩張白底圖：正面、側面、背面的三視圖，和平靜、開心、驚訝、難過、生氣、害怕六種表情的表情表，每張約新台幣零點六四元。按「設為三視圖」和「設為表情表」加進參考圖，之後近景會帶表情表，遠景會帶三視圖。"),
    ("03", None, "步驟 1・專案", "左邊帶入角色、場景、畫風；右邊是一集的 12 步，必做 1、2、3、9",
     "到「專案」開一個專案。左邊是製作聖經，帶入角色、場景和畫風。右邊是一集的十二個步驟，必做的是一、二、三、九。"),
    ("04", None, "步驟 2・腳本與分鏡", "寫好本集大綱，按「AI 分鏡」拆成鏡頭",
     "第二步，寫下這一集的大綱，按「AI 分鏡」，就會拆成一個一個鏡頭。"),
    ("05", None, "步驟 2・每個鏡頭", "畫面描述、旁白、角色、景別、運鏡（推、拉、搖…）",
     "每個鏡頭有畫面描述和旁白，可以選角色、景別和運鏡，例如推、拉、搖。"),
    ("06", None, "步驟 3・鏡頭畫面", "「生成畫面」約 NT$0.64／張；「接上一鏡的最後一格」讓兩鏡接得上",
     "第三步，按「生成畫面」，每張約新台幣零點六四元。下一鏡可以按「接上一鏡的最後一格」，兩鏡就接得上。"),
    ("07", 540, "步驟 3・讓這鏡動起來", "插畫風建議 Seedance（4 秒 NT$11.5）；筆電（免費）NT$0，筆電要開著",
     "要讓畫面動起來，選一個影片模型。剪紙這類插畫風建議 Seedance，四秒約十一塊半。也可以選筆電免費，不花錢，筆電要開著，一段約三分鐘。"),
    ("08", None, "步驟 3・批次生成", "一次生全部鏡頭；花錢前先顯示張數和總價",
     "也可以按「批次生成」，一次生全部鏡頭。花錢前會先跳出確認框，寫張數和總價，按「確定生成」才會開始。"),
    ("09", None, "步驟 5・片頭與片尾", "設定片頭、片尾，和鏡頭之間的轉場",
     "第五步可以設定片頭、片尾，和鏡頭之間的轉場，例如溶解一秒。"),
    ("10", None, "步驟 9・快速輸出", "用鏡頭畫面和旁白直接出片：選比例、聲線、配樂",
     "第九步輸出。快速輸出會用每個鏡頭的畫面和旁白直接出片，選比例、聲線和配樂。"),
    ("11", None, "步驟 9・快速輸出", "成本明細：免費；鏡頭長度取影片和旁白較長者，最多 15 秒",
     "成本明細寫得很清楚，快速輸出是免費的。每個鏡頭的長度，取影片和旁白較長的那個。按「送出」後在主機上跑，幾分鐘就好。"),
    ("12", None, "步驟 9・一鍵成片", "自動補齊缺的畫面 → 可選讓鏡頭動起來 → 自動出片",
     "最省事的是「一鍵成片」。它會先補齊缺的畫面，可以選讓鏡頭動起來，再自動出片。關掉頁面也會跑完。"),
    ("13", None, "步驟 9・花費上限", "一鍵成片要設上限，花到上限就停，不會自動加碼",
     "一鍵成片要設花費上限，花到上限就停，不會自動加碼。"),
    ("14", None, "成片", "每輸出一次多一版、舊版保留；之後可以審片、發布",
     "做好的影片會出現在「成片」，每輸出一次多一版，舊的會保留，之後可以審片和發布。下面就是這次的成片。"),
]

OUT, FILM, FILM_LABEL = "guide", True, ("成片範例", "深夜的塔羅牌（快速輸出，免費）")
if len(sys.argv) > 1:   # python make.py slides_full → 用該檔的 SLIDES／OUT
    import importlib; m = importlib.import_module(sys.argv[1])
    SLIDES, OUT, FILM, FILM_LABEL = m.SLIDES, m.OUT, m.FILM, m.FILM_LABEL

def wrap(draw, text, font, width):
    lines, cur = [], ""
    for ch in text:
        if draw.textlength(cur + ch, font=font) > width:
            lines.append(cur); cur = ch
        else:
            cur += ch
    return lines + [cur] if cur else lines

def frame(shot, crop, label, cap, out):
    im = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(im)
    if shot:
        s = Image.open(D / "shots" / f"{shot}.jpg")
        if crop: s = s.crop((0, 0, s.width, crop))
        k = min(W / s.width, (H - BAR) / s.height)
        s = s.resize((round(s.width * k), round(s.height * k)), Image.LANCZOS)
        im.paste(s, ((W - s.width) // 2, (H - BAR - s.height) // 2))
        d.rectangle((0, H - BAR, W, H), fill=BG)
        d.rectangle((0, H - BAR, W, H - BAR + 6), fill=ACC)
        d.text((80, H - BAR + 34), label, font=ImageFont.truetype(BOLD, 40), fill=ACC)
        f = ImageFont.truetype(FONT, 46)
        for i, ln in enumerate(wrap(d, cap, f, W - 160)[:2]):
            d.text((80, H - BAR + 92 + i * 56), ln, font=f, fill=FG)
    else:
        d.text((W // 2, H // 2 - 70), label, font=ImageFont.truetype(BOLD, 96), fill=FG, anchor="mm")
        d.text((W // 2, H // 2 + 60), cap, font=ImageFont.truetype(FONT, 52), fill=ACC, anchor="mm")
        d.text((W // 2, H // 2 + 150), "video.aware-wave.com", font=ImageFont.truetype(FONT, 36), fill=SUB, anchor="mm")
    im.save(out)

def dur(p):
    e = subprocess.run([FF, "-i", str(p)], capture_output=True, text=True).stderr
    h, m, s = re.search(r"Duration: (\d+):(\d+):([\d.]+)", e).groups()
    return int(h) * 3600 + int(m) * 60 + float(s)

def run(args):
    r = subprocess.run([FF, "-y", "-hide_banner", "-loglevel", "error", *args], capture_output=True, text=True)
    if r.returncode: sys.exit(r.stderr)

async def main():
    b = D / ("build-" + OUT); b.mkdir(exist_ok=True)
    segs, timeline, t = [], [], 0.0
    for i, (shot, crop, label, cap, nar) in enumerate(SLIDES):
        png, mp3, mp4 = b / f"{i:02d}.png", b / f"{i:02d}.mp3", b / f"{i:02d}.mp4"
        frame(shot, crop, label, cap, png)
        await edge_tts.Communicate(nar, VOICE, rate="-5%").save(str(mp3))
        L = round(dur(mp3) + 0.9, 2)
        run(["-loop", "1", "-framerate", "30", "-i", str(png), "-i", str(mp3), "-t", str(L),
             "-af", "adelay=300|300,apad", "-c:v", "libx264", "-preset", "medium", "-tune", "stillimage", "-crf", "20",
             "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "128k", "-ar", "48000", "-ac", "2", str(mp4)])
        segs.append(mp4); timeline.append({"t": round(t, 1), "label": label, "caption": cap}); t += L
    film = b / "film.mp4"
    if FILM: run(["-i", str(D / "film.mp4"), "-vf", "scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2,fps=30",
         "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "128k", "-ar", "48000", "-ac", "2", str(film)])
    if FILM: segs.append(film); timeline.append({"t": round(t, 1), "label": FILM_LABEL[0], "caption": FILM_LABEL[1]})
    (b / "list.txt").write_text("".join(f"file '{p.as_posix()}'\n" for p in segs), encoding="utf-8")
    run(["-f", "concat", "-safe", "0", "-i", str(b / "list.txt"), "-c", "copy", "-movflags", "+faststart", str(D / (OUT + ".mp4"))])
    (D / (OUT + "-chapters.json" if OUT != "guide" else "chapters.json")).write_text(json.dumps(timeline, ensure_ascii=False, indent=1), encoding="utf-8")
    print(OUT + ".mp4", round(dur(D / (OUT + ".mp4")), 1), "s,", (D / (OUT + ".mp4")).stat().st_size // 1024, "KB")

asyncio.run(main())

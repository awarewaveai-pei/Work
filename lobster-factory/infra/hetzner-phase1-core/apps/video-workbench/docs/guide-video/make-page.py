"""Writes pages/guide.html (使用教學): one tab per guide video, each with its own chapter list.
Usage: python make-page.py [SRC]   SRC = make.py's folder holding the rebuilt (compressed) videos and their chapter
lists under the SRC names in GUIDES; given, they are copied into assets/guides/ first. Without SRC the page is written
from what assets/guides/ already holds.
Chapters are written into the HTML so the page lists them with no request; tests/g1-guide.cjs checks each tab ==
its chapter list in assets/guides/ (assets/, not docs/: the deploy gate image has no docs/). The videos may show their
recording day's prices; page captions may not (tests/paid-price.cjs), so captions that quote a price are reworded
through assets/guides/page-captions.json (keyed by the caption text, so re-timed narration still matches)."""
import html, json, shutil, struct, sys
from pathlib import Path
D = Path(__file__).parent
vw = D.parent.parent
G = vw / "assets" / "guides"
# key, tab label, served video, served chapter list, SRC video, SRC chapter list (make.py writes guide.mp4 /
# chapters.json and, with `slides_full`, guide-full.mp4 / guide-full-chapters.json; *-small.mp4 = the compressed copy)
GUIDES = [
    ("flow", "完整流程", "workflow-2026-12-04.mp4", "chapters.json", "guide-small.mp4", "chapters.json"),
    ("full", "開專案後所有功能", "features-2026-12-04.mp4", "full-chapters.json", "guide-full-small.mp4", "guide-full-chapters.json"),
]
if len(sys.argv) > 1:
    src = Path(sys.argv[1])
    for _, _, video, chapters, src_video, src_chapters in GUIDES:
        shutil.copyfile(src / src_video, G / video)
        shutil.copyfile(src / src_chapters, G / chapters)
PAGE = json.load(open(G / "page-captions.json", encoding="utf8"))


def seconds(mp4):
    """The video's length from its mvhd box (faststart: in the first MB)."""
    head = mp4.read_bytes()[: 1 << 20]
    i = head.find(b"mvhd")
    assert i > 0, f"{mp4.name}: moov not at the front (encode with -movflags +faststart)"
    if head[i + 4] == 1:
        scale, dur = struct.unpack(">IQ", head[i + 24 : i + 36])
    else:
        scale, dur = struct.unpack(">II", head[i + 16 : i + 24])
    return dur / scale


fmt = lambda t: f"{int(t) // 60}:{int(t) % 60:02d}"
tabs, panels = [], []
for n, (key, label, video, chapters_file, _, _) in enumerate(GUIDES):
    chapters = json.load(open(G / chapters_file, encoding="utf8"))
    for c in chapters:
        c["caption"] = PAGE.get(c["caption"], c["caption"])
        assert "NT$" not in c["caption"] + c["label"], f"add this caption to page-captions.json: {c}"
    minutes = round(seconds(G / video) / 60)
    first = n == 0
    tabs.append(
        f'<button type="button" role="tab" class="guide-tab" id="guideTab-{key}" aria-controls="guidePanel-{key}" '
        f'aria-selected="{str(first).lower()}" data-guide-tab="{key}">{label}（{minutes} 分鐘）</button>'
    )
    items = "\n".join(
        f'          <li><button type="button" class="guide-chapter" data-t="{c["t"]}"><span class="guide-time">{fmt(c["t"])}</span>{html.escape(c["label"])}</button>'
        f'<span class="guide-caption">{html.escape(c["caption"])}</span></li>'
        for c in chapters
    )
    panels.append(
        f"""      <section class="guide-panel" id="guidePanel-{key}" role="tabpanel" aria-labelledby="guideTab-{key}" data-guide="{key}" data-chapters="../assets/guides/{chapters_file}"{"" if first else " hidden"}>
        <video class="guide-video" controls preload="metadata" playsinline src="../assets/guides/{video}"></video>
        <p class="guide-now" aria-live="polite"></p>
        <ol class="guide-chapters" aria-label="章節">
{items}
        </ol>
      </section>"""
    )
tab_html = "\n        ".join(tabs)
panel_html = "\n".join(panels)
page = f"""<!doctype html>
<html lang="zh-Hant">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>使用教學</title>
    <link rel="stylesheet" href="../styles/theme.css" />
    <link rel="stylesheet" href="../styles/guide.css" />
  </head>
  <body>
    <main class="guide">
      <h1>製片流程教學</h1>
      <p class="guide-lead">照著操作畫面一步一步做。上面選一支影片，按下面的章節可以直接跳到那一段。影片裡的金額是錄製當天的價格，實際以按鈕上標的為準。</p>
      <div class="guide-tabs" role="tablist" aria-label="教學影片">
        {tab_html}
      </div>
{panel_html}
    </main>
    <script src="../shared/theme.js"></script>
    <script src="../scripts/guide.js"></script>
  </body>
</html>
"""
open(vw / "pages" / "guide.html", "w", encoding="utf8", newline="\n").write(page)
print("written", ", ".join(g[0] for g in GUIDES))

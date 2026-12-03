"""Copies the rebuilt video and make.py's chapters.json (next to this file) into assets/guides/, then writes
pages/guide.html from them. Chapters are written into the HTML so the page lists them with no request;
tests/g1-guide.cjs checks page == assets/guides/chapters.json (assets/, not docs/: the deploy gate image has no docs/).
The video itself may show its recording day's prices; page captions may not (tests/paid-price.cjs), so captions that
quote a price are reworded through page-captions.json. Usage: python make-page.py <path to the rebuilt guide mp4>"""
import html, json, shutil, sys
from pathlib import Path
D = Path(__file__).parent
vw = D.parent.parent
G = vw / "assets" / "guides"
shutil.copyfile(D / "chapters.json", G / "chapters.json")
chapters = json.load(open(G / "chapters.json", encoding="utf8"))
# Page captions may not quote prices (tests/paid-price.cjs). page-captions.json maps a chapters.json caption (by its
# text, so re-timed narration still matches) to the page's wording; tests/g1-guide.cjs applies the same map.
PAGE = json.load(open(G / "page-captions.json", encoding="utf8"))
for c in chapters:
    c["caption"] = PAGE.get(c["caption"], c["caption"])
    assert "NT$" not in c["caption"] + c["label"], f"add this caption to page-captions.json: {c}"
video = "workflow-2026-12-03"
shutil.copyfile(sys.argv[1], G / f"{video}.mp4")
fmt = lambda t: f"{int(t) // 60}:{int(t) % 60:02d}"
items = "\n".join(
    f'        <li><button type="button" class="guide-chapter" data-t="{c["t"]}"><span class="guide-time">{fmt(c["t"])}</span>{html.escape(c["label"])}</button>'
    f'<span class="guide-caption">{html.escape(c["caption"])}</span></li>' for c in chapters)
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
      <p class="guide-lead">從建立角色到輸出成片的完整步驟，照著操作畫面一步一步做。按下面的章節可以直接跳到那一段。影片裡的金額是 2026-12-03 錄製時的價格，實際以按鈕上標的為準。</p>
      <video id="guideVideo" controls preload="metadata" playsinline src="../assets/guides/{video}.mp4"></video>
      <p class="guide-now" id="guideNow" aria-live="polite"></p>
      <ol class="guide-chapters" aria-label="章節">
{items}
      </ol>
    </main>
    <script src="../shared/theme.js"></script>
    <script src="../scripts/guide.js"></script>
  </body>
</html>
"""
open(vw / "pages" / "guide.html", "w", encoding="utf8", newline="\n").write(page)

// 使用教學 (pages/guide.html, written by docs/guide-video/make-page.py): one tab per guide video. A chapter button jumps
// its own panel's video to its second and plays; the chapter being played is marked and its caption shown under that
// video. Switching tabs pauses the video left behind. Chapters are written in the page itself (data-t = second).
(function () {
  const tabs = [...document.querySelectorAll("[data-guide-tab]")],
    panels = [...document.querySelectorAll("[data-guide]")];
  for (const panel of panels) {
    const video = panel.querySelector("video"), now = panel.querySelector(".guide-now");
    const buttons = [...panel.querySelectorAll(".guide-chapter")], at = buttons.map((b) => Number(b.dataset.t));
    for (const b of buttons)
      b.addEventListener("click", () => {
        video.currentTime = Number(b.dataset.t);
        video.play().catch(() => {}); // a browser that refuses autoplay still lands on the chapter
      });
    let shown = -1;
    const mark = () => {
      let i = -1;
      for (let k = 0; k < at.length; k++) if (video.currentTime + 0.05 >= at[k]) i = k;
      if (i === shown) return;
      shown = i;
      buttons.forEach((b, k) => b.setAttribute("aria-current", k === i ? "true" : "false"));
      now.textContent = i < 0 ? "" : buttons[i].parentElement.querySelector(".guide-caption").textContent;
    };
    video.addEventListener("play", () => panel.hidden && video.pause()); // a play started just before a tab switch
    video.addEventListener("timeupdate", mark);
    video.addEventListener("seeked", mark);
    mark();
  }
  const select = (key) => {
    for (const t of tabs) t.setAttribute("aria-selected", String(t.dataset.guideTab === key));
    for (const p of panels) {
      const open = p.dataset.guide === key;
      if (!open) p.querySelector("video").pause();
      p.hidden = !open;
    }
  };
  for (const t of tabs) t.addEventListener("click", () => select(t.dataset.guideTab));
})();

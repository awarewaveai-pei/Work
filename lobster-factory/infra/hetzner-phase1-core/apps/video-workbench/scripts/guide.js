// 使用教學 (pages/guide.html): a chapter button jumps the guide video to its second and plays; the chapter being played
// is marked and its caption shown under the video. Chapters are written in the page itself (data-t = second).
(function () {
  const video = document.getElementById("guideVideo"), now = document.getElementById("guideNow");
  const buttons = [...document.querySelectorAll(".guide-chapter")];
  const at = buttons.map((b) => Number(b.dataset.t));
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
  video.addEventListener("timeupdate", mark);
  video.addEventListener("seeked", mark);
  mark();
})();

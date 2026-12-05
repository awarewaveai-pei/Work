/**
 * Report slots (Report\SlotBlock): each [data-aw-report-slot] holds its text as JSON; draw it with the
 * saved-reading renderer (reading-text.js: text nodes only, never HTML). No styling here — the page decides.
 */
(function () {
  'use strict';

  function run() {
    if (typeof window.awOracleReadingText !== 'function') return;
    var boxes = document.querySelectorAll('[data-aw-report-slot]');
    Array.prototype.forEach.call(boxes, function (box) {
      var src = box.querySelector('script[type="application/json"]');
      if (!src) return;
      var text;
      try {
        text = JSON.parse(src.textContent);
      } catch (e) {
        return;
      }
      if (typeof text !== 'string') return;
      var node = window.awOracleReadingText(text);
      box.textContent = '';
      box.appendChild(node);
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run);
  else run();
})();

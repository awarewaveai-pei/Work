# oracle fallback: written adversarial self-review -- 2026-11-30 (card W14)

- target: W14 working tree (破框 lock: register + band tone + body-run opening; breakout models by declaration; prices; measured runs)
- oracle: codex BLOCKED (`scripts/oracle-quota.ps1 -Action check -Tool codex`: until 2026-12-01 05:51); not run.
- ORACLE_WAIVED: codex quota circuit breaker open; replaced by the self-review below. No mutation: the change touches no
  privacy / visibility / erase / consent / ownership guard (AGENTS.md §1).

## Claims checked (re-derived from the code)
1. Registration cannot hide a wrong first frame: `register` only moves mask and post; `firstFrameError` still compares
   the model's frame 0 with the moved post on held pixels and refuses over 60 (fade test in tests/breakout.cjs green).
   Outside-the-source pixels warp to 0 = black mask = not held, so no pixel is held where the post is not.
2. Cost bounded: coarse 26 x 9 x 9 fits on a 4-px grid + fine 9 x 7 x 7 on a 2-px grid, once per job; measured finish of
   the 121-frame 720x1280 live clip 3.3-3.8 s (worker thread, 5-min timeout).
3. Band tone is a median of still-held pixels only; open cells leave the count, so a subject already in is never the
   tone. A band with nothing held gets tone 0 and has nothing to put back.
4. Opening: entry pixels = border pixels facing not-held / frame edge / open cell (unchanged rule) that are changed after
   the tone; a cell opens on one 8-connected run >= tile/2. Live clip: 0 cells open before frame 38 (legs reach the
   action row), against 368/368 by frame 2 before.
5. Held cells are now written whole (ref + tone), not only changed pixels: compression flicker in held rows is gone and
   the "restored" count still counts only pixels off by more than LOCK.changed (shifted test < W x FPS green).
6. Seedance 2.0 Fast is in no list but 破框: `videoModels` filters onlyFor, `videoModelOf` uses the tool list only for
   operation breakout, `providers.choose` ignores onlyFor rows, next-admin `isVideoMotionModel` false (tests both sides).
7. Kling breakout draft / retry: server `replaceRetired` (leftBreakout) and page `leftTool` / `rerunModel` use the same
   rule (eligible on the breakout list); retry price = replacement (test).

## Residual (reported, not fixed)
- A subject that covers more than half of a band's held pixels in the single frame it arrives would become that band's
  tone (rows put back in its colour) -- not seen in the live clip; a real arrival crosses a border first.
- A subject entering with a tip narrower than 16 px opens its cell a few frames late (the tip is hidden behind the row).
- A model change of interface inside an open cell (e.g. the nav heart where the legs pass) shows as made; only held
  cells are guaranteed to be the tool's version.
- Gemini Omni breakout: not run through the tool yet; if its first frame is not the post, finishing delivers the model
  video unlocked with the note (by design, firstFrameError).

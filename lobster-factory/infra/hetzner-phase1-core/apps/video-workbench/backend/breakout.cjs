// 破框貼文動畫 (tool "breakout") on the server: the page renders the post to a PNG (scripts/tools-breakout.js) and sends
// it as the first frame of a normal video job; this checks that job, builds its prompt from shared/breakout-rules.js and
// finishes the downloaded video (finish): the post's text rows are held to the first frame, then the output ratio is cut.
// First-frame models make only 9:16 / 16:9 (shared/breakout-rules.js modelRatio): a 4:5 or 1:1 post is drawn centred in a
// 9:16 frame and the finished video is cropped to that centred box; 16:9 runs as is.
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { Worker, isMainThread, parentPort, workerData } = require("node:worker_threads");
const rules = require("../shared/breakout-rules.js");
const generationPolicy = require("./generation-policy.cjs");

/** Throws a user-facing error unless input is a valid breakout job; returns the prompt the model is sent. */
function prepare(input, env) {
  const s = input.settings || {};
  if (!Object.hasOwn(rules.LAYOUTS, s.layout)) throw Error("請選擇貼文版面");
  if (!rules.OUTPUT_RATIOS.includes(s.outputRatio)) throw Error("輸出比例只支援 " + rules.OUTPUT_RATIOS.join("、"));
  if (s.ratio !== rules.modelRatio(s.outputRatio)) throw Error("破框貼文動畫的 " + s.outputRatio + " 以 " + rules.modelRatio(s.outputRatio) + " 生成");
  const vm = generationPolicy.toolVideoModels(env, "breakout").find((m) => m.id === s.model);
  if (!vm || !rules.eligible([vm]).length) throw Error("這個影片模型不能用在破框貼文動畫，請換一個模型");
  // The length the job runs and is charged for is read like api.cjs does (top-level duration first), not settings alone.
  if (Number(input.duration || s.duration || 8) !== rules.seconds(vm)) throw Error(vm.label + " 的破框影片長度是 " + rules.seconds(vm) + " 秒");
  // Nothing may be appended after the stay-still instruction (api.cjs adds cartoonStyle after the prompt).
  if (input.cartoonStyle !== undefined) throw Error("破框貼文動畫不接受風格附加文字");
  const frames = input.references?.firstFrame;
  if (!Array.isArray(frames) || frames.length !== 1 || !frames[0]?.url) throw Error("缺少貼文第一格畫面");
  readMask(s); // the cheap checks; the full one (lockMaskPixels) runs in api.cjs start, also before any paid call
  return rules.prompt(input.prompt, s);
}

// settings.lock = { mask }: a PNG the page draws with the same calls as the post (scripts/tools-breakout.js
// toolBreakoutDraw): black, the post's text rows white, clipped like the card, the first frame's size. It is the one
// source of what is held: the server knows no layout. A per-job input: api.cjs start takes it out of the job record into
// job-inputs/<job>/ (maskPath) after the same reader finishing uses has accepted it (lockMaskPixels), a retry copies it,
// and it is removed when the job's record is (api.cjs persist). None = nothing to hold (a job sent before the lock, an
// older page's boxes).
const MASK_MAX_BYTES = 1 << 20, MASK_MAX_SIDE = 4096;
/** The mask's PNG bytes from settings (null = none), after the checks that cost nothing: data URL, size cap, header. */
function readMask(settings) {
  const mask = settings?.lock?.mask;
  if (mask === undefined || mask === null) return null;
  const m = typeof mask === "string" && /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(mask);
  if (!m || m[1].length > Math.ceil(MASK_MAX_BYTES / 3) * 4) throw Error("鎖定遮罩無效");
  const png = Buffer.from(m[1], "base64");
  try {
    pngSize(png);
  } catch (e) {
    throw Error("鎖定遮罩無效：" + e.message);
  }
  return png;
}
const maskPath = (dir, jobId) => path.join(dir, String(jobId), "lock-mask.png");
/**
 * { width, height } from a PNG's header (signature + IHDR), at most MASK_MAX_SIDE a side, so no decode is ever asked to
 * make a huge frame from a small file. Whether the file decodes is for the decoder to say (lockMaskPixels).
 */
function pngSize(png) {
  if (!Buffer.isBuffer(png) || png.length < 24 || png.readUInt32BE(0) !== 0x89504e47 || png.readUInt32BE(4) !== 0x0d0a1a0a || png.toString("latin1", 12, 16) !== "IHDR")
    throw Error("不是 PNG 圖檔");
  const width = png.readUInt32BE(16), height = png.readUInt32BE(20);
  if (!width || !height || width > MASK_MAX_SIDE || height > MASK_MAX_SIDE) throw Error("PNG 尺寸無效");
  return { width, height };
}
/**
 * The one reader of a lock mask, at submit (api.cjs start, before any paid call) and in finishing: the file must be
 * width x height (the first frame at submit, the video in finishing), decoded by this server's ffmpeg as is (never
 * scaled), and hold at most LOCK_MAX_AREA (lockPixels). Returns the held pixels; anything it refuses, it refuses at submit.
 */
async function lockMaskPixels({ maskFile, width, height, ffmpeg, signal }) {
  const m = await decodePng({ file: maskFile, what: "鎖定遮罩", ffmpeg, signal });
  if (m.width !== width || m.height !== height) throw Error(`鎖定遮罩 ${m.width}×${m.height} 和畫面 ${width}×${height} 不一樣大`);
  return lockPixels(m.gray, width, height);
}
/**
 * The one reader of a breakout PNG (the first frame at submit, the lock mask at submit and in finishing): header first
 * (pngSize: at most MASK_MAX_SIDE a side), then decoded by this server's ffmpeg as is. Returns { width, height, gray };
 * throws `<what>無效` / `<what>無法解碼`, so whatever cannot be read is refused before any paid call.
 */
async function decodePng({ file, what, ffmpeg, signal }) {
  let size;
  try {
    size = pngSize(fs.readFileSync(file));
  } catch {
    throw Error(what + "無效");
  }
  let gray;
  try {
    gray = await run(ffmpeg, ["-v", "error", "-i", file, "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "gray", "-"], signal).done;
  } catch {
    throw Error(what + "無法解碼");
  }
  if (gray.length !== size.width * size.height) throw Error(what + "無法解碼");
  return { ...size, gray };
}

// Held pixels = mask pixels that are fully white with everything within LOCK.margin of them fully white too. That drops
// every pixel the page drew as a mix (anti-aliased row edges at fractional coordinates, a rounded card corner) and keeps a
// margin from the photo, so a model redrawing the photo a pixel or two off never reaches a held pixel. The rows of a post
// cover well under half the frame; a mask asking for more is refused, so the per-frame work stays bounded (LOCK_MAX_AREA).
const LOCK_MAX_AREA = 0.6;
const LOCK = Object.freeze({ changed: 60, margin: 2, tile: 32, body: 3, redraw: 10, sameFirstFrame: 60 });
function lockPixels(gray, w, h) {
  const r = LOCK.margin, row = new Uint8Array(w * h), held = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) // horizontal pass: white across [x - r, x + r]
    for (let x = 0; x < w; x++) {
      let ok = x >= r && x < w - r;
      for (let d = -r; ok && d <= r; d++) ok = gray[y * w + x + d] === 255;
      row[y * w + x] = ok ? 1 : 0;
    }
  let count = 0;
  for (let y = r; y < h - r; y++) // vertical pass over the horizontal one: the whole square is white
    for (let x = 0; x < w; x++) {
      let ok = true;
      for (let d = -r; ok && d <= r; d++) ok = row[(y + d) * w + x] === 1;
      if (ok) (held[y * w + x] = 1), count++;
    }
  if (count > LOCK_MAX_AREA * w * h) throw Error(`鎖定遮罩範圍過大（超過畫面的 ${LOCK_MAX_AREA * 100}%）`);
  return held;
}

// Held pixels are grouped into cells by LOCK.tile squares (a few characters). Everything is measured against the MODEL'S
// OWN first frame as decoded, never the page's PNG (a model re-renders the post: other sharpness, a few pixels off). Two
// things a model does to the whole interface are not a subject, and are taken out before anything is judged:
// - it re-frames the post (Seedance zooms 2%: 13 px at the top and bottom rows): mask and post are moved onto the video
//   first (register), or the header and the app bar would be the photo's edge;
// - it relights the flat layer (Seedance: white to grey, darker near the photo): each band of cells (one tile row) has a
//   tone = the median change of its still-held pixels, per channel; "changed" = off by more than LOCK.changed after it.
//   A median: it holds while the subject covers less than half of a band's held pixels in the frame it arrives (a cell
//   once open leaves the count); what stays held is put back with the tone of the cells still held after opening.
// A cell opens when the subject comes in across a border it can come from (not held: the photo, the outside of the post,
// the frame edge; or a cell already open): the changed pixels on that border form one connected run of at least half a
// tile. The interface is drawn in strokes far thinner (icons 3 px, text, a progress bar a model adds), so an icon or a
// bar the model redraws does not open a cell; a body does. Opening repeats within the frame (a fast subject crosses rows).
// An open cell shows the video as made from then on (the subject may cover it in colours close to the interface's: a light
// sweater over a light row), except what the model redrew there that is not the subject (lockRedraws, card R30); every
// held cell is the first frame in its band's tone, whole.
/**
 * cells: held pixel indices per cell; borders: per cell, flat [pixel, k, label1..labelk] for its border pixels, label =
 * the neighbouring cell or -1 (not held, or the frame edge); band: per cell, its tile row.
 */
function lockGrid(held, w, h, tile = LOCK.tile) {
  const label = new Int32Array(w * h).fill(-1), ids = new Map(), lists = [], band = [], tilesX = Math.ceil(w / tile);
  for (let p = 0; p < w * h; p++) {
    if (!held[p]) continue;
    const row = Math.floor(p / w / tile), t = row * tilesX + Math.floor((p % w) / tile);
    let c = ids.get(t);
    if (c === undefined) ids.set(t, (c = lists.push([]) - 1)), band.push(row);
    label[p] = c;
    lists[c].push(p);
  }
  const borders = lists.map((pixels, c) => {
    const b = [];
    for (const p of pixels) {
      const x = p % w, y = (p - x) / w, out = [];
      for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
        const n = nx < 0 || ny < 0 || nx >= w || ny >= h ? -1 : label[ny * w + nx];
        if (n !== c) out.push(n);
      }
      if (out.length) b.push(p, out.length, ...out);
    }
    return Int32Array.from(b);
  });
  return { cells: lists.map((l) => Int32Array.from(l)), borders, band: Int32Array.from(band), bands: Math.ceil(h / tile), tile, w, h, held };
}
/** Square max filter of radius r, separable, O(w*h) whatever r; a pixel beyond the frame counts as `edge`. */
function dilate(m, w, h, r, edge = 0) {
  const line = (src, horiz) => {
    const out = new Uint8Array(w * h), len = horiz ? w : h, lines = horiz ? h : w, step = horiz ? 1 : w;
    for (let l = 0; l < lines; l++) {
      const base = horiz ? l * w : l, get = (j) => (j < 0 || j >= len ? edge : src[base + j * step]);
      let ones = 0; // ones in the window [i - r, i + r]
      for (let j = -r; j < r; j++) ones += get(j);
      for (let i = 0; i < len; i++) {
        ones += get(i + r);
        out[base + i * step] = ones > 0 ? 1 : 0;
        ones -= get(i - r);
      }
    }
    return out;
  };
  return line(line(m, true), false);
}
/** Square min filter of radius r; a pixel beyond the frame counts as `edge`. */
function erode(m, w, h, r, edge = 0) {
  const inv = new Uint8Array(w * h);
  for (let p = 0; p < w * h; p++) inv[p] = m[p] ? 0 : 1;
  const d = dilate(inv, w, h, r, 1 - edge);
  for (let p = 0; p < w * h; p++) d[p] = d[p] ? 0 : 1;
  return d;
}
// The video's first frame is held only when it IS the post the page sent: compared on the held pixels (the mask's text
// rows), mean RGB difference per channel. Measured on real vendor clips: Grok 1.1, Luma 1.8, Seedance 16.0 unregistered
// (2026-11-15; registered 3.6, 2026-11-30), Gemini Omni given the post as a reference picture 2.1 (2026-11-30); a frame
// of another picture over white text rows is far off (black: 247). The bound, 60, is almost 4x the worst real case and a
// quarter of a black frame: a fail-safe against a fade-in, a title card or a model that did not start on the post, not a
// knob. Over it, nothing is locked (finishing keeps the model's video and says why).
function firstFrameError(first, post, held) {
  let sum = 0, n = 0;
  for (let p = 0; p < held.length; p++) {
    if (!held[p]) continue;
    const i = p * 3;
    sum += Math.abs(first[i] - post[i]) + Math.abs(first[i + 1] - post[i + 1]) + Math.abs(first[i + 2] - post[i + 2]);
    n++;
  }
  return n ? sum / n / 3 : 0;
}
// Where the post sits in the model's first frame: a scale about the centre and an offset, the least mean grey difference
// (coarse, then fine). The range covers a model re-framing the post a little (Seedance 1.021); a first frame that is not
// the post fits nowhere well and firstFrameError refuses it. { s, dx, dy }: video (x, y) shows the post at
// ((x - w/2 - dx) / s + w/2, (y - h/2 - dy) / s + h/2).
const REGISTER = Object.freeze({ scale: 0.05, shift: 16 });
const luma = (rgb, w, h) => {
  const g = new Uint8Array(w * h);
  for (let p = 0, i = 0; p < w * h; p++, i += 3) g[p] = (rgb[i] * 77 + rgb[i + 1] * 150 + rgb[i + 2] * 29) >> 8;
  return g;
};
function register(first, post, w, h) {
  const a = luma(first, w, h), b = luma(post, w, h);
  const err = (s, dx, dy, step) => {
    let e = 0, n = 0;
    for (let y = 0; y < h; y += step)
      for (let x = 0; x < w; x += step) {
        const u = Math.round((x - w / 2 - dx) / s + w / 2), v = Math.round((y - h / 2 - dy) / s + h / 2);
        if (u < 0 || v < 0 || u >= w || v >= h) continue;
        e += Math.abs(a[y * w + x] - b[v * w + u]);
        n++;
      }
    return n ? e / n : Infinity;
  };
  let best = { e: err(1, 0, 0, 4), s: 1, dx: 0, dy: 0 };
  const fit = (s, dx, dy, step) => {
    const e = err(s, dx, dy, step);
    if (e < best.e) best = { e, s, dx, dy };
  };
  const steps = Math.round(REGISTER.scale / 0.004);
  for (let i = -steps; i <= steps; i++)
    for (let dx = -REGISTER.shift; dx <= REGISTER.shift; dx += 4) for (let dy = -REGISTER.shift; dy <= REGISTER.shift; dy += 4) fit(1 + i * 0.004, dx, dy, 4);
  const c = best;
  best = { ...c, e: err(c.s, c.dx, c.dy, 2) };
  for (let i = -4; i <= 4; i++) for (let dx = -3; dx <= 3; dx++) for (let dy = -3; dy <= 3; dy++) fit(c.s + i * 0.001, c.dx + dx, c.dy + dy, 2);
  return { s: best.s, dx: best.dx, dy: best.dy };
}
/** A w x h image of `channels` bytes a pixel moved by register's { s, dx, dy }, nearest pixel; outside the source = 0. */
function warp(src, w, h, { s, dx, dy }, channels) {
  if (s === 1 && !dx && !dy) return src;
  const out = Buffer.alloc(w * h * channels);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const u = Math.round((x - w / 2 - dx) / s + w / 2), v = Math.round((y - h / 2 - dy) / s + h / 2);
      if (u < 0 || v < 0 || u >= w || v >= h) continue;
      out.set(src.subarray((v * w + u) * channels, (v * w + u + 1) * channels), (y * w + x) * channels);
    }
  return out;
}
/** Each band's tone: the median (frame - ref) per channel over its held cells, from a histogram of -255..255. */
function lockTone(frame, ref, grid, open) {
  const hist = new Uint32Array(grid.bands * 3 * 511), count = new Uint32Array(grid.bands), tone = new Int16Array(grid.bands * 3);
  grid.cells.forEach((pixels, c) => {
    if (open[c]) return;
    const o = grid.band[c] * 3 * 511;
    for (const p of pixels) {
      const i = p * 3;
      hist[o + frame[i] - ref[i] + 255]++;
      hist[o + 511 + frame[i + 1] - ref[i + 1] + 255]++;
      hist[o + 1022 + frame[i + 2] - ref[i + 2] + 255]++;
    }
    count[grid.band[c]] += pixels.length;
  });
  for (let band = 0; band < grid.bands; band++)
    for (let ch = 0; ch < 3 && count[band]; ch++) {
      const o = (band * 3 + ch) * 511;
      for (let v = 0, seen = 0; v < 511; v++)
        if ((seen += hist[o + v]) * 2 >= count[band]) {
          tone[band * 3 + ch] = v - 255;
          break;
        }
    }
  return tone;
}
/**
 * Holds one decoded frame's text cells to the video's first frame, in place. frame/ref: rgb24 buffers of the same size,
 * ref = the model's own first frame as decoded (before any lock); grid: lockGrid; open: one flag per cell, kept across
 * frames.
 * Returns the pixels put back that were off by more than LOCK.changed.
 */
function lockFrame(frame, ref, grid, open) {
  const w = grid.w;
  let tone = lockTone(frame, ref, grid, open);
  const target = (p, ch) => Math.min(255, Math.max(0, ref[p * 3 + ch] + tone[Math.floor(p / w / grid.tile) * 3 + ch])),
    changed = (p) => {
      const i = p * 3;
      return Math.abs(frame[i] - target(p, 0)) + Math.abs(frame[i + 1] - target(p, 1)) + Math.abs(frame[i + 2] - target(p, 2)) > LOCK.changed;
    };
  const body = grid.tile / 2, around = [-w - 1, -w, -w + 1, -1, 1, w - 1, w, w + 1];
  for (let again = true; again; ) {
    again = false;
    grid.borders.forEach((b, c) => {
      if (open[c]) return;
      const hit = new Set();
      for (let k = 0; k < b.length; k += 2 + b[k + 1]) {
        let entry = false;
        for (let j = 0; j < b[k + 1] && !entry; j++) entry = b[k + 2 + j] === -1 || open[b[k + 2 + j]] === 1;
        if (entry && changed(b[k])) hit.add(b[k]);
      }
      if (hit.size < body) return;
      const seen = new Set(); // the largest 8-connected run of those pixels
      for (const start of hit) {
        if (seen.has(start)) continue;
        let n = 0;
        const stack = [start];
        seen.add(start);
        while (stack.length) {
          const p = stack.pop();
          n++;
          for (const d of around) if (hit.has(p + d) && !seen.has(p + d)) seen.add(p + d), stack.push(p + d);
        }
        if (n >= body) return void (open[c] = again = 1);
      }
    });
  }
  tone = lockTone(frame, ref, grid, open);
  let restored = lockRedraws(frame, ref, grid, open, changed, target);
  grid.cells.forEach((pixels, c) => {
    if (open[c]) return;
    for (const p of pixels) {
      if (changed(p)) restored++;
      const i = p * 3;
      frame[i] = target(p, 0);
      frame[i + 1] = target(p, 1);
      frame[i + 2] = target(p, 2);
    }
  });
  return restored;
}

// Card R30: in an open cell the video shows, but a model also redraws the interface there (Seedance, job 159f9465: the bag
// icon turned into a heart, a progress bar drawn along the nav, where the legs had passed). Invariant: inside an open cell
// only the subject shows. The subject starts where changed pixels survive a (2*LOCK.body+1)-square erosion (a body is
// thick; redrawn icons, text and a progress bar are strokes thinner than that) where a subject comes from (not held: the
// photo, outside the post; or the frame edge), and is every changed pixel joined (8-way) to that, so a thin finger on the
// body stays (Codex R30 r1), grown by LOCK.body. A stroke apart from it is not the subject. A redraw = a changed pixel that is not
// the subject where the first frame is plain background (the band's own colour: something drawn on it); it and
// LOCK.redraw around it (the icon it replaced) are put back. Only a stroke counts (darker than the background, or coloured
// on it): a light sweater over a light row differs from it only where its text was and is never put back. The changed
// pixels are closed by LOCK.body before the erosion: dark legs over text are unchanged on the strokes, which would cut them up.
const plainOf = new WeakMap(); // grid -> 1 per pixel where the first frame is its band's background colour
function plainPixels(ref, grid) {
  let plain = plainOf.get(grid);
  if (plain) return plain;
  plain = new Uint8Array(grid.w * grid.h);
  const byBand = Array.from({ length: grid.bands }, () => [[], [], []]);
  grid.cells.forEach((pixels, c) => { for (const p of pixels) for (let ch = 0; ch < 3; ch++) byBand[grid.band[c]][ch].push(ref[p * 3 + ch]); });
  const bg = byBand.map((chs) => chs.map((v) => (v.length ? v.sort((a, b) => a - b)[v.length >> 1] : 0)));
  grid.cells.forEach((pixels, c) => {
    const [r, g, b] = bg[grid.band[c]];
    for (const p of pixels) plain[p] = Math.abs(ref[p * 3] - r) + Math.abs(ref[p * 3 + 1] - g) + Math.abs(ref[p * 3 + 2] - b) <= LOCK.changed ? 1 : 0;
  });
  plainOf.set(grid, plain);
  return plain;
}
function lockRedraws(frame, ref, grid, open, changed, target) {
  if (!open.some((v) => v)) return 0;
  const { w, h, held } = grid, plain = plainPixels(ref, grid), moved = new Uint8Array(w * h), body = new Uint8Array(w * h);
  grid.cells.forEach((pixels) => { for (const p of pixels) moved[p] = changed(p) ? 1 : 0; });
  // the subject goes on where nothing is held (the photo, outside the post) and beyond the frame edge: counted as set there,
  // so a subject just coming in is as thick as it is. Closed first: dark legs over text are unchanged on the strokes
  // (dark on dark), which would cut them in pieces.
  for (let p = 0; p < w * h; p++) body[p] = held[p] ? moved[p] : 1;
  const close = dilate(body, w, h, LOCK.body, 1);
  for (let p = 0; p < w * h; p++) if (!held[p]) close[p] = 1;
  const core = erode(erode(close, w, h, LOCK.body, 1), w, h, LOCK.body, 1), keep = new Uint8Array(w * h), stack = [];
  const edge = (p) => p < w || p >= w * (h - 1) || p % w === 0 || p % w === w - 1;
  for (let p = 0; p < w * h; p++) if (core[p] && (!held[p] || edge(p))) (keep[p] = 1), stack.push(p);
  while (stack.length) {
    const p = stack.pop(), x = p % w;
    for (let dy = -w; dy <= w; dy += w)
      for (let dx = -1; dx <= 1; dx++) {
        const q = p + dy + dx;
        if ((dx === -1 && x === 0) || (dx === 1 && x === w - 1) || q < 0 || q >= w * h || keep[q] || !close[q]) continue;
        keep[q] = 1;
        stack.push(q);
      }
  }
  const subject = dilate(keep, w, h, LOCK.body), drawn = new Uint8Array(w * h);
  // a stroke: darker than the background there, or coloured on it (a light surface over the row is not one)
  const ink = (p) => {
    const i = p * 3, r = frame[i], g = frame[i + 1], b = frame[i + 2], tr = target(p, 0), tg = target(p, 1), tb = target(p, 2);
    return (tr * 77 + tg * 150 + tb * 29 - (r * 77 + g * 150 + b * 29)) >> 8 > LOCK.changed / 2 || Math.max(r, g, b) - Math.min(r, g, b) > LOCK.changed + Math.max(tr, tg, tb) - Math.min(tr, tg, tb);
  };
  // drawn on an interface still there: at least half the pixels around it unchanged (a redrawn icon, a bar on the row). A
  // speck in a region the breakout tore or darkened has changed pixels all around it and stays as made.
  const R = LOCK.redraw, sum = new Uint32Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++)
    for (let x = 0, row = 0; x < w; x++) (row += moved[y * w + x]), (sum[(y + 1) * (w + 1) + x + 1] = sum[y * (w + 1) + x + 1] + row);
  const movedAround = (p) => {
    const x = p % w, y = (p - x) / w, x0 = Math.max(0, x - R), y0 = Math.max(0, y - R), x1 = Math.min(w, x + R + 1), y1 = Math.min(h, y + R + 1);
    return (sum[y1 * (w + 1) + x1] - sum[y0 * (w + 1) + x1] - sum[y1 * (w + 1) + x0] + sum[y0 * (w + 1) + x0]) / ((x1 - x0) * (y1 - y0));
  };
  let any = false;
  grid.cells.forEach((pixels, c) => {
    if (open[c]) for (const p of pixels) if (moved[p] && plain[p] && !subject[p] && ink(p) && movedAround(p) <= 0.5) (drawn[p] = 1), (any = true);
  });
  if (!any) return 0;
  const back = dilate(drawn, w, h, LOCK.redraw);
  let restored = 0;
  grid.cells.forEach((pixels, c) => {
    if (!open[c]) return;
    for (const p of pixels) {
      if (!back[p] || subject[p]) continue;
      if (moved[p]) restored++;
      const i = p * 3;
      frame[i] = target(p, 0);
      frame[i + 1] = target(p, 1);
      frame[i + 2] = target(p, 2);
    }
  });
  return restored;
}

// One ffmpeg child: resolves its stdout, rejects with its stderr tail; killed when signal aborts.
function run(ffmpeg, args, signal, { stdout = true } = {}) {
  const child = spawn(ffmpeg, args, { windowsHide: true, stdio: ["pipe", stdout ? "pipe" : "ignore", "pipe"] });
  const kill = () => child.kill();
  signal?.addEventListener("abort", kill, { once: true });
  const done = new Promise((resolve, reject) => {
    const parts = [];
    let log = "";
    child.stdout?.on("data", (c) => parts.push(c));
    child.stderr.on("data", (c) => (log = (log + c).slice(-4000)));
    child.on("error", reject);
    child.on("close", (code) => {
      signal?.removeEventListener("abort", kill);
      code === 0 ? resolve(Buffer.concat(parts)) : reject(Error(signal?.aborted ? "已停止" : "媒體處理失敗：" + log.slice(-400)));
    });
  });
  return { child, done };
}

// Model output is HD video (BT.709). Converting through rgb24 must name that matrix both ways and tag the file, or every
// finished video shifts colour (sws defaults to BT.601 and writes no tags).
const TO_RGB = "scale=in_color_matrix=bt709:in_range=tv:out_range=pc";
const TO_YUV = "scale=out_color_matrix=bt709:in_range=pc:out_range=tv,format=yuv420p";
const TAGS = ["-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv"];

async function finishHere({ src, frameFile, maskFile, dst, settings, ffmpeg, signal }) {
  const mask = !!maskFile && fs.existsSync(maskFile),
    ratio = rules.OUTPUT_RATIOS.includes(settings?.outputRatio) ? settings.outputRatio : "9:16",
    [ma, mb] = rules.modelRatio(ratio).split(":").map(Number);
  const info = await require("./media-inspect.cjs").inspectMedia(src, signal);
  const W = info.width, H = info.height;
  if (!(W > 0 && H > 0)) throw Error("讀不到影片尺寸");
  // The frame the page drew has the model's shape and the crop is cut from it: another shape or a rotated file would put
  // the rows and the crop in the wrong place (and result.ratio would not be the file's), so it is refused and kept as made.
  if (info.probe?.rotation) throw Error("影片帶旋轉標記，無法鎖定與裁切");
  if (Math.abs(H / W - mb / ma) > 0.02) throw Error(`影片不是 ${ma}:${mb}（${W}×${H}）`);
  const outH = rules.outputHeight(ratio, W);
  if (outH > H) throw Error("輸出比例超出影片範圍");
  if (!mask && outH === H) return { ratio, restored: 0, opened: 0, untouched: true }; // nothing to hold, nothing to cut
  const rate = info.probe?.avgFrameRate || info.probe?.frameRate, // media-inspect rational { num, den }
    fps = rate?.num > 0 && rate?.den > 0 ? `${rate.num}/${rate.den}` : "24",
    crop = outH < H ? `crop=${W}:${outH}:0:${Math.floor((H - outH) / 4) * 2},` : "",
    video = ["-c:v", "libx264", "-crf", "18", ...TAGS],
    out = ["-map", "0:v", ...video, "-c:a", "copy", "-movflags", "+faststart", dst];
  if (!mask) {
    // nothing to hold: one ffmpeg crop straight from the file (no rgb round trip)
    await run(ffmpeg, ["-y", "-v", "error", "-i", src, "-map", "0:a?", "-vf", crop + "format=yuv420p", ...out], signal, { stdout: false }).done;
    return { ratio, restored: 0, opened: 0 };
  }
  // the reader submit used, now at the video's size: a video of another size than the first frame is not held
  const drawn = await decodePng({ file: maskFile, what: "鎖定遮罩", ffmpeg, signal }),
    size = W * H * 3;
  if (drawn.width !== W || drawn.height !== H) throw Error(`鎖定遮罩 ${drawn.width}×${drawn.height} 和畫面 ${W}×${H} 不一樣大`);
  // the model's first frame (the reference every frame is held to) and the post the page sent, both at the video's size
  const ref = await run(ffmpeg, ["-v", "error", "-noautorotate", "-i", src, "-vf", TO_RGB, "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], signal).done,
    sent = await run(ffmpeg, ["-v", "error", "-i", frameFile, "-vf", `scale=${W}:${H}:flags=area`, "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], signal).done;
  if (ref.length !== size || sent.length !== size) throw Error("讀不到第一格畫面");
  // mask and post moved to where the model put the post (register), the mask then held as at submit (lockPixels)
  const at = register(ref, sent, W, H),
    held = lockPixels(warp(Buffer.from(drawn.gray), W, H, at, 1), W, H),
    post = warp(sent, W, H, at, 3);
  const off = firstFrameError(ref, post, held);
  if (off > LOCK.sameFirstFrame) throw Error(`模型影片的第一格不是送出的貼文（差異 ${Math.round(off)}），未鎖定文字`);
  const grid = lockGrid(held, W, H),
    open = new Uint8Array(grid.cells.length);
  const decoder = run(ffmpeg, ["-v", "error", "-noautorotate", "-i", src, "-vf", TO_RGB, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], signal);
  // Picture first, then the sound copied on and cut at the picture's length: -shortest with the frame pipe cut the last 2 of
  // 121 frames, and with neither a longer sound track would run on past the last frame (Codex R30 r1).
  const pictures = dst + ".picture.mp4";
  const encoder = run(ffmpeg, ["-y", "-v", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", `${W}x${H}`, "-r", fps, "-i", "-",
    "-vf", crop + TO_YUV, ...video, pictures], signal, { stdout: false });
  encoder.child.stdin.on("error", () => {}); // a dead encoder is reported by its own close
  // Frames are assembled in one reused buffer (no growing concat per chunk); a frame is written as a copy so the
  // encoder pipe never sees a buffer that is being refilled.
  const frame = Buffer.alloc(size);
  let filled = 0, restored = 0, frames = 0;
  decoder.child.stdout.removeAllListeners("data"); // run() collected stdout; here it streams instead
  decoder.child.stdout.on("data", (chunk) => {
    for (let at = 0; at < chunk.length; ) {
      const n = Math.min(size - filled, chunk.length - at);
      chunk.copy(frame, filled, at, at + n);
      filled += n;
      at += n;
      if (filled === size) {
        restored += lockFrame(frame, ref, grid, open);
        filled = 0;
        frames++;
        if (!encoder.child.stdin.write(Buffer.from(frame))) {
          decoder.child.stdout.pause();
          encoder.child.stdin.once("drain", () => decoder.child.stdout.resume());
        }
      }
    }
  });
  decoder.child.stdout.on("end", () => encoder.child.stdin.end());
  try {
    await Promise.all([decoder.done, encoder.done]);
    if (filled) throw Error("影片解碼後剩下不完整的畫格");
    const [num, den] = rate?.num > 0 && rate?.den > 0 ? [rate.num, rate.den] : [24, 1];
    await run(ffmpeg, ["-y", "-v", "error", "-i", pictures, "-i", src, "-map", "0:v", "-map", "1:a?", "-c", "copy",
      "-t", ((frames * den) / num).toFixed(6), "-movflags", "+faststart", dst], signal, { stdout: false }).done;
  } catch (e) {
    decoder.child.kill();
    encoder.child.kill();
    throw e;
  } finally {
    fs.rmSync(pictures, { force: true });
  }
  return { ratio, restored, opened: open.reduce((n, v) => n + v, 0) };
}

const FINISH_TIMEOUT_MS = 5 * 60 * 1000;
// A file's own ratio when finishing could not set it: the listed ratio it matches, else its "w:h" (never assumed).
async function fileRatio(file) {
  try {
    const { width: w, height: h } = await require("./media-inspect.cjs").inspectMedia(file);
    const match = ["9:16", "16:9", ...rules.OUTPUT_RATIOS].find((r) => {
      const [a, b] = r.split(":").map(Number);
      return Math.abs(h / w - b / a) < 0.02;
    });
    return match || `${w}:${h}`;
  } catch {
    return undefined; // unreadable: readers fall back to the job's settings
  }
}
/**
 * The finished breakout video: text rows held to the first frame (settings.lock), then cut to settings.outputRatio's
 * centred box, in one encode. src: the model's mp4 (9:16 or 16:9); frameFile: the post PNG the job sent (checked against the
 * video's first frame); maskFile: the job's lock mask (none = no hold); dst: output mp4.
 * Runs in a worker thread (the per-frame pixel work must not hold the API's event loop), at most FINISH_TIMEOUT_MS.
 * Returns { ratio, restored, untouched? }: ratio = the written file's own ratio; untouched = nothing written, keep src.
 * A failure removes dst.
 */
function finish({ src, frameFile, maskFile, dst, settings, ffmpeg, signal, timeoutMs = FINISH_TIMEOUT_MS }) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(__filename, { workerData: { breakoutFinish: { src, frameFile, maskFile, dst, settings, ffmpeg } } });
    let settled = false;
    const end = (fn, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", stop);
      if (fn === reject) fs.rmSync(dst, { force: true });
      fn(value);
    };
    const stop = () => worker.postMessage("abort");
    const timer = setTimeout(() => {
      stop();
      end(reject, Error("貼文鎖定／裁切逾時"));
    }, timeoutMs);
    signal?.addEventListener("abort", stop, { once: true });
    worker.on("message", (m) => (m.ok ? end(resolve, m.result) : end(reject, Error(m.error))));
    worker.on("error", (e) => end(reject, e));
    worker.on("exit", (code) => end(reject, Error("貼文鎖定程序結束（" + code + "）")));
  });
}

if (!isMainThread && workerData?.breakoutFinish) {
  const controller = new AbortController();
  parentPort.on("message", (m) => m === "abort" && controller.abort());
  finishHere({ ...workerData.breakoutFinish, signal: controller.signal })
    .then((result) => parentPort.postMessage({ ok: true, result }), (e) => parentPort.postMessage({ ok: false, error: e.message }))
    .finally(() => parentPort.close());
}

module.exports = { prepare, finish, finishHere, fileRatio, firstFrameError, register, warp, lockFrame, lockGrid, dilate, erode, lockPixels, lockMaskPixels, decodePng, readMask, pngSize, maskPath, LOCK, LOCK_MAX_AREA, MASK_MAX_BYTES, FINISH_TIMEOUT_MS };

"use strict";
// R42-B 後製運鏡: a flat camera move made on a finished clip with ffmpeg (free, always works) -- 推／拉／緩慢推近 = a
// centred zoom, 左右搖／上下搖 = a pan across a 1.15x frame. Eased in and out ((1 - cos(pi * t / d)) / 2), the output is
// the clip's own width x height (never smaller), so at most MAX_ZOOM of upscaling: the picture is a little softer.
// The prompt of such a clip asks the model for a locked-off shot (story-cast.js motionJob), so the moves never add up.
// shared/story-cast.js POST_CAMERA lists the same names (tests/r42-camera.cjs).
const MAX_ZOOM = 1.15;
const MOVES = Object.freeze({
  推: { zoom: [1, MAX_ZOOM] },
  拉: { zoom: [MAX_ZOOM, 1] },
  緩慢推近: { zoom: [1, 1.08] },
  左右搖: { pan: "x" },
  上下搖: { pan: "y" },
});

const even = (n) => Math.max(2, Math.round(n / 2) * 2);
// The -vf chain for `move` on a w x h clip of `seconds`. Throws on an unknown move.
function filter(move, w, h, seconds, fps = 24) {
  const m = MOVES[move];
  if (!m) throw Object.assign(Error("不認得的後製運鏡：" + move), { status: 400 });
  const W = even(w), H = even(h), d = Math.max(0.1, Number(seconds) || 0).toFixed(3),
    rate = Number(fps) > 0 ? Number(fps) : 24,
    ease = (v) => `((1-cos(PI*min(${v}/${d},1)))/2)`;
  if (m.zoom) {
    // zoompan per input frame (d=1) on a 2x copy: its window position is whole pixels of the copy = half pixels of the
    // output, so the move does not step. (crop cannot follow a per-frame size: its x/y stay clamped to the first frame.)
    const [a, b] = m.zoom;
    return `scale=${W * 2}:${H * 2}:flags=lanczos,zoompan=z='${a}+(${b - a})*${ease("it")}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=${W}x${H}:fps=${rate},setsar=1`;
  }
  const SW = even(W * MAX_ZOOM), SH = even(H * MAX_ZOOM);
  const x = m.pan === "x" ? `'(iw-${W})*${ease("t")}'` : `'(iw-${W})/2'`, y = m.pan === "y" ? `'(ih-${H})*${ease("t")}'` : `'(ih-${H})/2'`;
  return `scale=${SW}:${SH}:flags=lanczos,crop=${W}:${H}:${x}:${y},setsar=1`;
}

// src -> dst with the move; sound copied as is. run = media.cjs ffmpeg runner (args, signal); probe = media-inspect.cjs
// inspectMedia: { width, height, duration, probe.frameRate {num, den} }. zoompan writes one frame per input frame at the
// rate it is given, so a wrong rate changes the clip's length against its copied sound (Codex 2026-12-03).
const rateOf = (r) => (Number(r?.num) > 0 && Number(r?.den) > 0 ? Number(r.num) / Number(r.den) : Number(r) > 0 ? Number(r) : 0);
async function apply({ src, dst, move, run, probe, signal }) {
  const info = await probe(src, signal), fps = rateOf(info?.probe?.frameRate) || rateOf(info?.probe?.avgFrameRate);
  if (!(info?.width > 0 && info?.height > 0 && info?.duration > 0 && fps > 0)) throw Error("讀不到影片尺寸、長度或影格率，無法做後製運鏡");
  await run(["-y", "-hide_banner", "-i", src, "-map", "0:v:0", "-map", "0:a?", "-vf", filter(move, info.width, info.height, info.duration, fps),
    "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", "-c:a", "copy", "-movflags", "+faststart", dst], signal);
  return { move, width: even(info.width), height: even(info.height), zoom: MAX_ZOOM };
}

module.exports = { MOVES, MAX_ZOOM, filter, apply };

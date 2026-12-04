"use strict";
// R42-A 人物檢查: after a shot's picture-to-video job, does the person in the clip still look like the pictures it was
// given? Gemini Flash-Lite (video-describe.cjs MODEL, the cheapest row) watches the clip small and silent with those
// pictures and answers { same, changes }. A free pixel measure was tried first on the six 2026-12-03 paid clips
// (DISPATCH R42): colour histograms of the whole frame and of its centre scored the two clips whose girl turned into
// black hair + a cream sweater HIGHER (0.29-0.42) than a consistent pan (0.20-0.34), and SSIM drops on every camera
// move, so no threshold separates them. Cost about US$0.001 for 5 s (estimateUsd), added to the clip's own charge.
const fs = require("node:fs"), path = require("node:path");
const costs = require("./provider-cost.cjs");
const { MODEL, key } = require("./video-describe.cjs");

const API = "https://generativelanguage.googleapis.com/v1beta/interactions";
const MAX_OUTPUT_TOKENS = 300, TOKENS_PER_SECOND = 300, TOKENS_PER_IMAGE = 1100, MAX_REFS = 4;
const MIME = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp" };

const estimateUsd = (seconds, refs = MAX_REFS) =>
  costs.textUsd(MODEL, { input_tokens: Math.ceil(Math.max(0, Number(seconds) || 0) * TOKENS_PER_SECOND + refs * TOKENS_PER_IMAGE + 400), output_tokens: MAX_OUTPUT_TOKENS });

const INSTRUCTIONS = [
  "The first pictures are the reference design of the character(s) (or the video's first frame). Then comes the video.",
  "Question: does every person in the video keep the reference look for the WHOLE video -- hairstyle and hair colour, outfit and its colours, face, and the art style of the person?",
  "Camera moves, poses, lighting and the background changing are fine. A person who changes hair colour, clothes, face or art style partway is NOT fine.",
  // Card B3 (H1 ruling C): picture-in-picture asked in this same call, no second one.
  "Second question: is there a picture inside the picture at any moment -- a smaller framed image, an inset, a screen or the reference design itself shown inside the video frame, that is not part of the scene?",
  'Answer only JSON, no code fence: {"same": true|false, "pip": true|false, "changes": "<what changed or what the inset shows, Traditional Chinese, under 40 characters; empty when same and no pip>"}',
].join("\n");

function parse(text) {
  const raw = String(text || "").trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  let v;
  try { v = JSON.parse(raw); } catch { throw Object.assign(Error("人物檢查回覆不是 JSON"), { status: 502 }); }
  if (typeof v?.same !== "boolean") throw Object.assign(Error("人物檢查回覆缺少 same"), { status: 502 });
  if (typeof v?.pip !== "boolean") throw Object.assign(Error("人物檢查回覆缺少 pip"), { status: 502 });
  return { same: v.same, pip: v.pip, changes: v.same && !v.pip ? "" : String(v.changes ?? "").trim().slice(0, 60) };
}

// file = the clip; references = local picture files (first MAX_REFS used); run = media.cjs ffmpeg runner; tmp(ext) = a
// temp path the caller removes. Answers { same, pip, changes, usd }.
async function check({ file, seconds, references, env, fetchImpl = fetch, signal, run, tmp }) {
  const apiKey = key(env), refs = references.filter((f) => MIME[path.extname(f).toLowerCase()]).slice(0, MAX_REFS);
  if (!refs.length) throw Error("沒有可比對的參考圖");
  const small = tmp("mp4");
  await run(["-y", "-hide_banner", "-i", file, "-an", "-vf", "fps=2,scale=-2:360", "-c:v", "libx264", "-preset", "veryfast", "-crf", "32", "-pix_fmt", "yuv420p", small], signal);
  const body = JSON.stringify({
    model: MODEL,
    input: [
      { type: "text", text: INSTRUCTIONS },
      ...refs.map((f) => ({ type: "image", data: fs.readFileSync(f).toString("base64"), mime_type: MIME[path.extname(f).toLowerCase()] })),
      { type: "video", data: fs.readFileSync(small).toString("base64"), mime_type: "video/mp4" },
    ],
    generation_config: { temperature: 0, max_output_tokens: MAX_OUTPUT_TOKENS },
    store: false,
  });
  const r = await fetchImpl(API, { method: "POST", headers: { "x-goog-api-key": apiKey, "Content-Type": "application/json" }, body,
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(120000)]) : AbortSignal.timeout(120000) });
  const value = await r.json().catch(() => null);
  if (!r.ok) throw Object.assign(Error("人物檢查失敗：Google " + r.status + " " + String(value?.error?.message || "").slice(0, 200)), { status: r.status });
  const text = (value?.steps || []).flatMap((s) => s?.content || []).filter((c) => c?.type === "text").map((c) => c.text).join("");
  const usd = costs.interactionsTextUsd(MODEL, value?.usage || null, { inputChars: (Math.ceil(seconds * TOKENS_PER_SECOND) + refs.length * TOKENS_PER_IMAGE) * 2, maxOutputTokens: MAX_OUTPUT_TOKENS });
  return { ...parse(text), usd };
}

module.exports = { check, parse, estimateUsd, INSTRUCTIONS, MAX_REFS };

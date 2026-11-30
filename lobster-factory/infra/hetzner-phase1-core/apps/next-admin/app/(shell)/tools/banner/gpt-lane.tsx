"use client";
// Banner 「GPT 訂閱」 on the page (staff page only: BannerStudioStaff wires it; the design door never reaches it). A step
// goes to /api/tools/banner/gpt-job; the page waits while the owner says the code in ChatGPT, whose MCP hands the answer
// back (lib/banner/gpt-jobs.ts). One click reuses one code, so ChatGPT does the text and then the pictures in one chat.
import { useEffect, useState } from "react";
import { roleHeader } from "@/lib/ops-role";
import type { ModelAspectRatio } from "@/lib/studio/model-options";

const URL_ = "/api/tools/banner/gpt-job";
const POLL_MS = 3000;
const WAIT_MAX_MS = 30 * 60_000;
const REUSE_MS = 20 * 60_000;

type Waiting = { code: string; what: string; since: number };
let waiting: Waiting | null = null;
let last: { code: string; at: number } | null = null;
let stopped = 0;
const listeners = new Set<() => void>();
const emit = () => { for (const l of listeners) l(); };
const setWaiting = (w: Waiting | null) => { waiting = w; emit(); };

async function openStep(body: Record<string, unknown>): Promise<{ code: string; step: string }> {
  const code = last && Date.now() - last.at < REUSE_MS ? last.code : null;
  const res = await fetch(URL_, { method: "POST", headers: { "Content-Type": "application/json", ...roleHeader("operator") }, body: JSON.stringify({ ...body, code }) });
  const j = await res.json().catch(() => null) as { ok?: boolean; code?: string; step?: string; error?: string } | null;
  if (!j?.ok || !j.code || !j.step) throw new Error(j?.error ?? `GPT 工作開不起來（${res.status}）`);
  last = { code: j.code, at: Date.now() };
  return { code: j.code, step: j.step };
}

async function waitStep(code: string, step: string, what: string): Promise<{ text?: string; images?: string[] }> {
  const run = stopped;
  setWaiting({ code, what, since: Date.now() });
  try {
    for (const end = Date.now() + WAIT_MAX_MS; Date.now() < end;) {
      if (run !== stopped) throw new Error("已停止 GPT 工作");
      const res = await fetch(`${URL_}?code=${encodeURIComponent(code)}&step=${encodeURIComponent(step)}`, { cache: "no-store" });
      const j = await res.json().catch(() => null) as { ok?: boolean; state?: string; text?: string; images?: string[]; error?: string } | null;
      if (j?.state === "done") { last = { code, at: Date.now() }; return { text: j.text, images: j.images }; }
      if (!j?.ok || j.state === "failed" || j.state === "gone") throw new Error(j?.error === "stopped" ? "已停止 GPT 工作" : j?.error ?? "GPT 工作失敗");
      await new Promise((r) => setTimeout(r, POLL_MS));
    }
    throw new Error("等 ChatGPT 超過 30 分鐘，已停下");
  } finally { if (waiting?.code === code) setWaiting(null); }
}

/** Copy / design written by the owner's ChatGPT: the same banner task and fields as the API call. */
export async function askGptText(task: string, fields: Record<string, unknown>): Promise<string> {
  const { code, step } = await openStep({ kind: "text", task, fields });
  return (await waitStep(code, step, task === "copy" ? "寫文案" : "做設計")).text ?? "";
}

/** A designs-bucket picture as a data URL through the same-origin download route (keeps the canvas exportable). */
async function asDataUrl(url: string): Promise<string> {
  const res = await fetch(`/api/tools/designs/download?url=${encodeURIComponent(url)}`);
  if (!res.ok) throw new Error(`GPT 的圖讀不回來（${res.status}）`);
  const blob = await res.blob();
  return await new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => no(r.error); r.readAsDataURL(blob); });
}

// Pictures asked in the same tick (the candidates, the other sizes) go to ChatGPT as ONE step.
type Ask = { prompt: string; aspect: ModelAspectRatio; refs?: string[]; ok: (v: string) => void; no: (e: Error) => void };
let batch: Ask[] = [];
function flush() {
  const asks = batch; batch = [];
  void (async () => {
    try {
      const { code, step } = await openStep({ kind: "images", prompts: asks.map((a) => ({ prompt: a.prompt, aspect: a.aspect })), refs: asks[0]?.refs ?? [] });
      const images = (await waitStep(code, step, `畫 ${asks.length} 張圖`)).images ?? [];
      if (images.length !== asks.length) throw new Error("GPT 交回的圖數量不對");
      await Promise.all(asks.map(async (a, i) => a.ok(await asDataUrl(images[i]))));
    } catch (e) { for (const a of asks) a.no(e instanceof Error ? e : new Error(String(e))); }
  })();
}
export function gptPicture(o: { prompt: string; aspect: ModelAspectRatio; refs?: string[] }): Promise<string> {
  return new Promise<string>((ok, no) => {
    if (!batch.length) setTimeout(flush, 0);
    batch.push({ ...o, ok, no });
  });
}

async function stop() {
  const w = waiting;
  stopped++;
  setWaiting(null);
  last = null;
  if (w) await fetch(`${URL_}?code=${encodeURIComponent(w.code)}`, { method: "DELETE" }).catch(() => undefined);
}

/** Floating box while a GPT step waits: the sentence to say in ChatGPT, a copy button, the time, 停止. */
export function GptPanel() {
  const [, tick] = useState(0);
  useEffect(() => {
    const l = () => tick((n) => n + 1);
    listeners.add(l);
    const t = setInterval(l, 1000);
    return () => { listeners.delete(l); clearInterval(t); };
  }, []);
  if (!waiting) return null;
  const say = "做 banner";
  const secs = Math.round((Date.now() - waiting.since) / 1000);
  return (
    <div className="card" data-testid="banner-gpt-panel" style={{ position: "fixed", right: 16, bottom: 16, zIndex: 50, maxWidth: 340, padding: 12, display: "flex", flexDirection: "column", gap: 6 }}>
      <strong style={{ fontSize: 13 }}>等 ChatGPT {waiting.what}（{secs} 秒）</strong>
      <span className="form-hint" style={{ margin: 0 }}>到 ChatGPT（已接 Aware Wave 連線）說：</span>
      <code style={{ fontSize: 14 }} data-testid="banner-gpt-code">{say}</code>
      <span className="form-hint" style={{ margin: 0, fontSize: 11 }}>工作代碼 {waiting.code}（ChatGPT 會自動抓最新一筆，不用說代碼）</span>
      <div style={{ display: "flex", gap: 6 }}>
        <button type="button" className="btn btn-primary" style={{ fontSize: 12 }} onClick={() => void navigator.clipboard?.writeText(say)}>複製這句</button>
        <button type="button" className="btn btn-ghost" style={{ fontSize: 12 }} onClick={() => void stop()} data-testid="banner-gpt-stop">停止</button>
      </div>
    </div>
  );
}

/** Test hook. */
export const _gptLane = { reset() { waiting = null; last = null; batch = []; stopped = 0; } };

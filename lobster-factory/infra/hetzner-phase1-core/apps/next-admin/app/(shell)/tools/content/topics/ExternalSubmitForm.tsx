"use client";
// W2 「交付外部稿件」: an article written elsewhere (GPT subscription) handed in for the rail's current site, on the staff
// topics page and the product door's (both render TopicsBoard). Sends POST /api/content/topics/submit (W1) as multipart.
// The request id is made once per article and kept on a resend (the route answers the same topic), renewed only after a
// topic was made. Body picture N goes with IMAGE_PLACEHOLDER_N: the list shows the order and moves pictures with
// buttons (no dropdowns). One text box per connected channel (GET /api/content/topics ?channels=1).
import { useEffect, useMemo, useRef, useState } from "react";
import { taipeiParts, type TopicStatus } from "@/lib/content/topics/store";

export const SUBMIT_T = {
  open: "交付外部稿件",
  close: "收起",
  intro: "把在別處（例如 ChatGPT）寫好的文章和圖片交進來：系統會套封面、跑 SEO 和檢查、建 WordPress 草稿和社群草稿，不呼叫付費 AI，做好後停在「已審核」等你按「發布」。",
  markdown: "文章（Markdown）",
  markdownHint: "要有 meta 區塊（SEO_TITLE、META_DESC、FOCUS_KEYWORD），加上 COVER_TITLE、COVER_SUBTITLE；每張內文圖寫成 ![說明](IMAGE_PLACEHOLDER_N \"英文畫面描述\")，N 從 1 開始。",
  example: "範例（可複製）",
  copy: "複製範例",
  copied: "已複製",
  body: "內文圖（3 或 4 張，依序對應 1..N；比例不對會自動置中裁成 3:2）",
  cover: "封面底圖（1 張，16:9，圖上不要有字）",
  square: "1:1 社群底圖（選填；沒交就從封面底圖裁）",
  placeholders: (n: number, files: number) => `正文有 ${n} 個圖片佔位符，已選 ${files} 張內文圖${n === files ? "" : "，數量要一樣"}`,
  slot: (n: number) => `第 ${n} 張 → IMAGE_PLACEHOLDER_${n}`,
  up: "上移",
  down: "下移",
  remove: "移除",
  social: "社群文字（每個已連的頻道一格；沒填的頻道會在檢查標出來）",
  noChannels: "這個網站還沒有連社群頻道，只會建 WordPress 草稿。",
  loadingChannels: "讀取頻道…",
  submit: "交稿",
  sending: "交稿中…",
  made: "已建立題目",
  same: "這份稿子之前交過，沒有重建",
  status: "狀態",
  openTopic: "打開題目",
  missing: (keys: string[]) => `這些頻道沒有文字：${keys.join("、")}`,
  needCover: "請選封面底圖",
  needBody: "內文圖要 3 或 4 張",
};

/** writer key -> the channel's name on the form. */
export const CHANNEL_LABEL: Record<string, string> = {
  facebook: "Facebook", instagram: "Instagram", threads: "Threads", linkedin: "LinkedIn", twitter_single: "X／Bluesky",
  pinterest: "Pinterest", tiktok: "TikTok", reddit: "Reddit", youtube: "YouTube",
};

export const EXAMPLE_MARKDOWN = [
  "<!-- CONTENT_META_START -->", "SEO_TITLE: 正念呼吸 7 個方法，五分鐘找回平靜", "META_DESC: 忙碌時也做得到的正念呼吸練習，一步一步帶你放鬆。",
  "FOCUS_KEYWORD: 正念呼吸", "COVER_TITLE: 正念呼吸入門", "COVER_SUBTITLE: 五分鐘找回平靜", "<!-- CONTENT_META_END -->", "",
  "# 正念呼吸 7 個方法", "", "第一段文字……", "", "![坐在窗邊深呼吸的人](IMAGE_PLACEHOLDER_1 \"A woman sitting by a sunny window, eyes closed, breathing slowly\")",
  "", "## 方法一：數息", "", "……", "", "![攤開的筆記本](IMAGE_PLACEHOLDER_2 \"An open notebook with a pen on a wooden desk\")",
  "", "……", "", "![公園散步](IMAGE_PLACEHOLDER_3 \"People walking slowly in a green park in the morning\")",
].join("\n");

/** 8-100 characters of letters, digits, _ and - (what the route accepts). */
export const newRequestId = () => `web-${(globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`).replace(/[^A-Za-z0-9_-]/g, "")}`;

export const placeholderCount = (md: string) => (md.match(/!\[[^\]]*\]\(IMAGE_PLACEHOLDER_\d+/g) ?? []).length;

/** The route's answer as one Chinese sentence for the person. */
export function submitErrorText(status: number, body: unknown): string {
  const b = (body ?? {}) as { error?: unknown; code?: unknown };
  if (typeof b.error === "string" && /[一-鿿]/.test(b.error)) return b.error;
  if (status === 403) return b.code ? "這個帳號沒有「文章生成」權限，不能交稿" : "沒有交稿的權限";
  if (status === 404) return "網站不存在，或你沒有這個網站的權限";
  if (status === 413) return "檔案太大";
  return `交稿失敗（${status}）`;
}

type Result = { topicId: string; status: TopicStatus; created: boolean; missingSocial: string[]; note?: string };

/** Moves item i by `by` (-1 up, +1 down); out of range = unchanged. */
export const moved = <X,>(list: readonly X[], i: number, by: number): X[] => {
  const j = i + by;
  if (j < 0 || j >= list.length) return [...list];
  const out = [...list];
  [out[i], out[j]] = [out[j], out[i]];
  return out;
};

const box: React.CSSProperties = { background: "var(--card-bg)", border: "1px solid var(--border)", borderRadius: 10, padding: 12 };
const small: React.CSSProperties = { margin: 0, fontSize: "var(--font-size-xs)", color: "var(--text-muted)" };

export function ExternalSubmitForm({ siteId, month, statusText, onDone }: {
  siteId: string; month: string; statusText: (s: TopicStatus) => string; onDone: (topicId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [markdown, setMarkdown] = useState("");
  const [body, setBody] = useState<File[]>([]);
  const [cover, setCover] = useState<File | null>(null);
  const [square, setSquare] = useState<File | null>(null);
  const [social, setSocial] = useState<Record<string, string>>({});
  const [channels, setChannels] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [copied, setCopied] = useState(false);
  const requestId = useRef(newRequestId());

  useEffect(() => {
    if (!open || !siteId) return;
    let live = true;
    setChannels(null);
    void fetch(`/api/content/topics?siteId=${encodeURIComponent(siteId)}&month=${month}&channels=1`)
      .then((r) => r.json() as Promise<{ ok: boolean; channels?: string[] }>)
      .then((j) => { if (live) setChannels(j.ok ? j.channels ?? [] : []); }, () => { if (live) setChannels([]); });
    return () => { live = false; };
  }, [open, siteId, month]);

  const thumbs = useMemo(() => (typeof URL.createObjectURL === "function" ? body.map((f) => URL.createObjectURL(f)) : body.map(() => "")), [body]);
  useEffect(() => () => { for (const u of thumbs) if (u) URL.revokeObjectURL(u); }, [thumbs]);

  const n = placeholderCount(markdown);
  const ready = !!markdown.trim() && !!cover && body.length >= 3 && body.length <= 4 && n === body.length && !busy;

  async function send() {
    if (!cover) { setError(SUBMIT_T.needCover); return; }
    if (body.length < 3 || body.length > 4) { setError(SUBMIT_T.needBody); return; }
    setBusy(true); setError(""); setResult(null);
    try {
      const f = new FormData();
      f.set("siteId", siteId);
      f.set("requestId", requestId.current);
      f.set("markdown", markdown);
      f.set("social", JSON.stringify(Object.fromEntries(Object.entries(social).filter(([k, v]) => v.trim() && channels?.includes(k)))));
      for (const file of body) f.append("body_images", file);   // in the list's order: picture N = placeholder N
      f.set("cover_image", cover);
      if (square) f.set("square_image", square);
      const r = await fetch("/api/content/topics/submit", { method: "POST", body: f });
      const j = await r.json().catch(() => null) as (Result & { ok?: boolean }) | null;
      if (r.status !== 202 || !j?.ok) { setError(submitErrorText(r.status, j)); return; }
      setResult(j);
      if (j.created) requestId.current = newRequestId();   // the next article is a new request; a resend of this one is not
      onDone(j.topicId);
    } catch (e) {
      setError(submitErrorText(0, { error: `連不上伺服器：${e instanceof Error ? e.message : String(e)}` }));
    } finally { setBusy(false); }
  }

  if (!open) {
    return <div style={{ ...box }}><button type="button" className="btn btn-secondary" onClick={() => setOpen(true)}>{SUBMIT_T.open}</button></div>;
  }
  return (
    <section aria-label={SUBMIT_T.open} style={{ ...box, display: "grid", gap: 10, minWidth: 0 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <div className="section-title" style={{ margin: 0 }}>{SUBMIT_T.open}</div>
        <button type="button" className="btn btn-ghost" onClick={() => setOpen(false)}>{SUBMIT_T.close}</button>
      </div>
      <p style={{ ...small, fontSize: "var(--font-size-sm)" }}>{SUBMIT_T.intro}</p>

      <label htmlFor="ext-markdown" style={{ fontSize: "var(--font-size-sm)" }}>{SUBMIT_T.markdown}</label>
      <p style={small}>{SUBMIT_T.markdownHint}</p>
      <textarea id="ext-markdown" rows={10} value={markdown} onChange={(e) => setMarkdown(e.target.value)} style={{ width: "100%", minWidth: 0, fontFamily: "var(--font-mono, monospace)" }} />
      <details>
        <summary style={{ cursor: "pointer", fontSize: "var(--font-size-sm)" }}>{SUBMIT_T.example}</summary>
        <pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", fontSize: "var(--font-size-xs)", margin: "6px 0" }}>{EXAMPLE_MARKDOWN}</pre>
        <button type="button" className="btn btn-ghost" onClick={() => { void navigator.clipboard?.writeText(EXAMPLE_MARKDOWN).then(() => setCopied(true)); }}>{copied ? SUBMIT_T.copied : SUBMIT_T.copy}</button>
      </details>

      <label htmlFor="ext-body" style={{ fontSize: "var(--font-size-sm)" }}>{SUBMIT_T.body}</label>
      <input id="ext-body" type="file" accept="image/png,image/jpeg,image/webp" multiple
        onChange={(e) => { const add = [...(e.target.files ?? [])]; setBody((b) => [...b, ...add].slice(0, 4)); e.target.value = ""; }} />
      {body.length > 0 && (
        <ol aria-label="內文圖順序" style={{ margin: 0, padding: 0, listStyle: "none", display: "grid", gap: 6 }}>
          {body.map((f, i) => (
            <li key={`${f.name}-${i}`} style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              {thumbs[i] && <img src={thumbs[i]} alt={f.name} style={{ width: 72, height: 48, objectFit: "cover", borderRadius: 4, border: "1px solid var(--border)" }} />}
              <span style={{ fontSize: "var(--font-size-sm)", minWidth: 0, overflowWrap: "anywhere" }}><strong>{SUBMIT_T.slot(i + 1)}</strong>　{f.name}</span>
              <span style={{ display: "flex", gap: 4 }}>
                <button type="button" className="btn btn-ghost" aria-label={`${SUBMIT_T.up} ${f.name}`} disabled={i === 0} onClick={() => setBody((b) => moved(b, i, -1))}>↑</button>
                <button type="button" className="btn btn-ghost" aria-label={`${SUBMIT_T.down} ${f.name}`} disabled={i === body.length - 1} onClick={() => setBody((b) => moved(b, i, 1))}>↓</button>
                <button type="button" className="btn btn-ghost" aria-label={`${SUBMIT_T.remove} ${f.name}`} onClick={() => setBody((b) => b.filter((_, k) => k !== i))}>✕</button>
              </span>
            </li>
          ))}
        </ol>
      )}
      {markdown.trim() && <p style={{ ...small, color: n === body.length ? "var(--text-muted)" : "var(--badge-yellow-text)" }}>{SUBMIT_T.placeholders(n, body.length)}</p>}

      <label htmlFor="ext-cover" style={{ fontSize: "var(--font-size-sm)" }}>{SUBMIT_T.cover}</label>
      <input id="ext-cover" type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => setCover(e.target.files?.[0] ?? null)} />
      <label htmlFor="ext-square" style={{ fontSize: "var(--font-size-sm)" }}>{SUBMIT_T.square}</label>
      <input id="ext-square" type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => setSquare(e.target.files?.[0] ?? null)} />

      <div style={{ fontSize: "var(--font-size-sm)" }}>{SUBMIT_T.social}</div>
      {channels === null && <p style={small}>{SUBMIT_T.loadingChannels}</p>}
      {channels?.length === 0 && <p style={small}>{SUBMIT_T.noChannels}</p>}
      {channels?.map((k) => (
        <div key={k} style={{ display: "grid", gap: 4 }}>
          <label htmlFor={`ext-social-${k}`} style={{ fontSize: "var(--font-size-xs)", color: "var(--text-muted)" }}>{CHANNEL_LABEL[k] ?? k}</label>
          <textarea id={`ext-social-${k}`} rows={3} value={social[k] ?? ""} onChange={(e) => setSocial((s) => ({ ...s, [k]: e.target.value }))} style={{ width: "100%", minWidth: 0 }} />
        </div>
      ))}

      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <button type="button" className="btn btn-primary" disabled={!ready} onClick={() => void send()}>{busy ? SUBMIT_T.sending : SUBMIT_T.submit}</button>
      </div>
      {error && <p role="alert" style={{ margin: 0, color: "var(--badge-red-text)", fontSize: "var(--font-size-sm)" }}>{error}</p>}
      {result && (
        <div role="status" style={{ display: "grid", gap: 4, fontSize: "var(--font-size-sm)" }}>
          <span>{result.created ? SUBMIT_T.made : SUBMIT_T.same}・{SUBMIT_T.status}：{statusText(result.status)}{" "}
            <a href={`?month=${taipeiParts(new Date().toISOString()).month}&topic=${encodeURIComponent(result.topicId)}`}>{SUBMIT_T.openTopic}</a></span>
          {result.note && <span style={{ color: "var(--badge-yellow-text)" }}>{result.note}</span>}
          {result.missingSocial.length > 0 && <span style={{ color: "var(--badge-yellow-text)" }}>{SUBMIT_T.missing(result.missingSocial.map((k) => CHANNEL_LABEL[k] ?? k))}</span>}
        </div>
      )}
    </section>
  );
}

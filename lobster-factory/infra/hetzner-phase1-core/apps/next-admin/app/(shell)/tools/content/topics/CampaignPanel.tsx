"use client";
// 「內容活動」 (soulful-content-program C1): set a site's month / quarter / year of content once -- period, start month, theme,
// topics per month -- and see each month's progress. The schedule still proposes one month at a time from that month's
// trends (lib/content/topics/plan-due.ts B9). Shared by the staff topics page and the content door (both render TopicsBoard).
// Buttons and text boxes only, no dropdowns; colors are theme tokens.
import { useCallback, useEffect, useRef, useState } from "react";
import { CAMPAIGN_PERIODS, MAX_THEME_LENGTH, MAX_TOPICS_PER_MONTH, MIN_TOPICS_PER_MONTH, PLAN_TOPICS, type Campaign, type CampaignPeriod, type MonthProgress } from "@/lib/content/topics/campaigns";
import { planCostTwd } from "@/lib/content/topics/cost";
import { useViewerMoney } from "@/lib/pricing/use-viewer-money";

type Listed = Campaign & { progress: Array<{ month: string; state: MonthProgress }> };

const PERIOD: Record<CampaignPeriod, string> = { month: "一個月", quarter: "一季（3 個月）", year: "一年（12 個月）" };
const STATE: Record<MonthProgress, [string, string]> = {
  proposed: ["已提案", "var(--badge-green-text)"], pending: ["本月待提案", "var(--badge-yellow-text)"], upcoming: ["未到", "var(--text-muted)"], missed: ["沒有提案", "var(--badge-red-text)"],
};
const STATUS: Record<Campaign["status"], string> = { active: "進行中", paused: "已暫停", done: "已結束" };
const card: React.CSSProperties = { background: "var(--card-bg)", border: "1px solid var(--border)", borderRadius: 10, padding: 12, display: "grid", gap: 10 };
const muted: React.CSSProperties = { color: "var(--text-muted)", fontSize: "var(--font-size-xs)" };
const chip = (on: boolean): React.CSSProperties => ({
  padding: "4px 10px", borderRadius: 999, border: `1px solid ${on ? "var(--accent)" : "var(--border)"}`, cursor: "pointer",
  background: on ? "var(--accent)" : "transparent", color: on ? "var(--btn-primary-text)" : "var(--text-primary)", fontSize: "var(--font-size-sm)", fontWeight: on ? 600 : 400,
});
const shift = (m: string, by: number) => { const d = new Date(`${m}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + by); return d.toISOString().slice(0, 7); };

export function CampaignPanel({ siteId, onPlanned }: { siteId: string; onPlanned: () => void }) {
  const money = useViewerMoney();
  const [list, setList] = useState<Listed[]>([]);
  const [now, setNow] = useState("");             // the Taipei month (YYYY-MM-01) the server sees
  const [period, setPeriod] = useState<CampaignPeriod>("quarter");
  const [start, setStart] = useState("");          // YYYY-MM; "" until the server's month is known
  const [theme, setTheme] = useState("");
  const [perMonth, setPerMonth] = useState(String(PLAN_TOPICS));
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");

  // One read in flight per site: switching sites aborts the old read (effect cleanup), so a late answer of the previous
  // site never reaches this site's list; a reload after a button aborts the read it replaces.
  const reading = useRef<AbortController | null>(null);
  const load = useCallback(async () => {
    reading.current?.abort();
    const ac = new AbortController();
    reading.current = ac;
    try {
      const r = await fetch(`/api/content/topics/campaigns?siteId=${encodeURIComponent(siteId)}`, { signal: ac.signal });
      const j = await r.json().catch(() => null) as { ok?: boolean; month?: string; campaigns?: Listed[]; error?: string } | null;
      if (ac.signal.aborted) return;
      if (!j?.ok) { setNote(j?.error ?? `讀取失敗（${r.status}）`); return; }
      setList(j.campaigns ?? []);
      if (j.month) { setNow(j.month); setStart((s) => s || j.month!.slice(0, 7)); }
    } catch (e) {
      if (!ac.signal.aborted) setNote("連線失敗");
      else if (!(e instanceof DOMException && e.name === "AbortError")) throw e;
    }
  }, [siteId]);
  useEffect(() => {
    setList([]); setNote(""); setStart("");
    void load();
    return () => { reading.current?.abort(); };
  }, [load]);

  const current = now.slice(0, 7);
  const n = Number(perMonth);
  const nOk = Number.isInteger(n) && n >= MIN_TOPICS_PER_MONTH && n <= MAX_TOPICS_PER_MONTH;

  async function create() {
    if (!nOk || !start) return;
    setBusy(true); setNote("");
    try {
      const r = await fetch("/api/content/topics/campaigns", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ siteId, period, startMonth: start, theme, topicsPerMonth: n }) });
      const j = await r.json().catch(() => null) as { ok?: boolean; added?: number; planError?: string; error?: string } | null;
      if (!j?.ok) { setNote(j?.error ?? `失敗（${r.status}）`); return; }
      setTheme("");
      setNote(j.planError ?? (start === current ? `活動已建立，本月提案了 ${j.added ?? 0} 題。` : `活動已建立，${start} 起每月由排程提案。`));
      if (start === current) onPlanned();
    } finally { await load(); setBusy(false); }
  }

  async function move(c: Listed, action: "pause" | "resume" | "end") {
    setBusy(true); setNote("");
    try {
      const r = await fetch(`/api/content/topics/campaigns/${c.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }) });
      const j = await r.json().catch(() => null) as { ok?: boolean; error?: string } | null;
      if (!j?.ok) setNote(j?.error ?? `失敗（${r.status}）`);
    } finally { await load(); setBusy(false); }
  }

  return (
    <section aria-label="內容活動" style={card}>
      <div style={{ fontWeight: 700, color: "var(--text-primary)" }}>內容活動</div>
      <span style={muted}>一次設定一段期間；每個月仍用當月熱搜提案，題目數和主題照活動。</span>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
        <span style={{ fontSize: "var(--font-size-sm)" }}>期間</span>
        {CAMPAIGN_PERIODS.map((p) => <button key={p} type="button" aria-pressed={period === p} style={chip(period === p)} onClick={() => setPeriod(p)}>{period === p ? "✓ " : ""}{PERIOD[p]}</button>)}
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
        <span style={{ fontSize: "var(--font-size-sm)" }}>從</span>
        <button type="button" className="btn btn-secondary" disabled={!start || start <= current} onClick={() => setStart(shift(start, -1))}>‹</button>
        <strong style={{ fontVariantNumeric: "tabular-nums" }}>{start || "…"}</strong>
        <button type="button" className="btn btn-secondary" disabled={!start} onClick={() => setStart(shift(start, 1))}>›</button>
        <span style={{ fontSize: "var(--font-size-sm)" }}>開始</span>
      </div>
      <label style={{ display: "grid", gap: 4, fontSize: "var(--font-size-sm)" }}>
        主題（選填）
        <input type="text" value={theme} maxLength={MAX_THEME_LENGTH} onChange={(e) => setTheme(e.target.value)} placeholder="例：年底身心照顧、親子溝通" />
      </label>
      <label style={{ display: "grid", gap: 4, fontSize: "var(--font-size-sm)", maxWidth: 220 }}>
        每月篇數（{MIN_TOPICS_PER_MONTH}–{MAX_TOPICS_PER_MONTH}）
        <input type="number" min={MIN_TOPICS_PER_MONTH} max={MAX_TOPICS_PER_MONTH} value={perMonth} onChange={(e) => setPerMonth(e.target.value)} />
      </label>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
        <button type="button" className="btn btn-primary" disabled={busy || !nOk || !start} onClick={() => void create()}>{busy ? "處理中…" : "開始"}</button>
        <span style={muted}>{start && start === current ? `本月開始會立刻提案一次（約 ${money.twd(planCostTwd())}）；之後每月排程提案一次。` : `每月排程提案一次，每次約 ${money.twd(planCostTwd())}。`}</span>
      </div>
      {note && <p style={{ margin: 0, color: "var(--badge-yellow-text)", fontSize: "var(--font-size-sm)" }}>{note}</p>}

      {list.length > 0 && (
        <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 8 }}>
          {list.map((c) => (
            <li key={c.id} style={{ borderTop: "1px solid var(--border)", paddingTop: 8, display: "grid", gap: 6 }}>
              <div style={{ fontSize: "var(--font-size-sm)" }}>
                <strong>{c.start_month.slice(0, 7)} 起・{PERIOD[c.period]}・每月 {c.topics_per_month} 題</strong>（{STATUS[c.status]}）
                {c.theme && <div style={muted}>主題：{c.theme}</div>}
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {c.progress.map((p) => (
                  <span key={p.month} style={{ fontSize: "var(--font-size-xs)", border: "1px solid var(--border)", borderRadius: 999, padding: "2px 8px" }}>
                    {p.month.slice(0, 7)} <span style={{ color: STATE[p.state][1] }}>{STATE[p.state][0]}</span>
                  </span>
                ))}
              </div>
              {c.status !== "done" && (
                <div style={{ display: "flex", gap: 6 }}>
                  {c.status === "active" && <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void move(c, "pause")}>暫停</button>}
                  {c.status === "paused" && <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void move(c, "resume")}>繼續</button>}
                  <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void move(c, "end")}>結束</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

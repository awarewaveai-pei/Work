"use client";

// A site's GPT subscription intake (card S3, PLAN-GPT-INTAKE): the switch that lets the MCP door (ChatGPT's submit_article)
// hand articles into this site, and how many a day. Each saved on its own (PATCH { externalIntake } / { externalDailyCount }),
// never as part of the defaults form, staff only (the route refuses others). The web form's door ignores both. Same look as
// DailyTrendButtons beside it.
import { useState } from "react";
import type { ManagedSite } from "@/app/api/content/sites/route";
import { EXTERNAL_DAILY_COUNTS, externalDailyCount, externalIntakeOn } from "@/lib/content/brand-voice";

const DETAIL = "開了之後，ChatGPT 可以用 MCP 交稿到這個網站；交進來的稿停在已審核，要你按發布。";

export default function ExternalIntakeButtons({ site, onSaved, readOnly = false }: { site: ManagedSite; onSaved: (updated: ManagedSite) => void; readOnly?: boolean }) {
  const on = externalIntakeOn(site.contentDefaults);
  const count = externalDailyCount(site.contentDefaults);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(field: { externalIntake: boolean } | { externalDailyCount: number }) {
    setSaving(true); setError(null);
    try {
      const res = await fetch(`/api/content/sites/${site.id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(field),
      });
      const json = await res.json().catch(() => null) as { ok?: boolean; site?: ManagedSite; error?: string } | null;
      if (json?.ok && json.site) onSaved(json.site);
      else setError(json?.error ?? `儲存失敗（${res.status}）`);
    } catch {
      setError("網路錯誤，請重試");
    } finally { setSaving(false); }
  }

  const btn = (active: boolean): React.CSSProperties => ({
    padding: "4px 12px", borderRadius: 6, fontSize: 12, cursor: "pointer",
    border: `1px solid ${active ? "var(--accent)" : "var(--card-border)"}`,
    background: active ? "var(--accent)" : "var(--bg-card)", color: active ? "var(--bg-card)" : "var(--text-primary)",
  });

  if (readOnly) {
    return (
      <div style={{ marginTop: 10, color: "var(--text-muted)", fontSize: 12 }}>
        GPT 訂閱交稿：{on ? `開，每天 ${count} 篇` : "關"}。要更改請聯絡我們。
      </div>
    );
  }

  return (
    <div style={{ marginTop: 10, display: "flex", flexDirection: "column", gap: 4 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
        <span style={{ color: "var(--text-muted)", fontSize: 12 }}>GPT 訂閱交稿・接受外部交稿</span>
        <button type="button" style={btn(!on)} disabled={saving} onClick={() => on && void save({ externalIntake: false })} aria-pressed={!on}>關</button>
        <button type="button" style={btn(on)} disabled={saving} onClick={() => !on && void save({ externalIntake: true })} aria-pressed={on}>開</button>
      </div>
      <div role="group" aria-label="每天幾篇" style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
        <span style={{ color: "var(--text-muted)", fontSize: 12 }}>每天幾篇</span>
        {EXTERNAL_DAILY_COUNTS.map((n) => (
          <button key={n} type="button" style={btn(n === count)} disabled={saving} aria-pressed={n === count}
            onClick={() => n !== count && void save({ externalDailyCount: n })}>{n}</button>
        ))}
      </div>
      <div style={{ color: "var(--text-muted)", fontSize: 12 }}>{DETAIL}</div>
      {error && <div style={{ color: "var(--badge-red-text)", fontSize: 12 }}>{error}</div>}
    </div>
  );
}

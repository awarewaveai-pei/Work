"use client";

// Which road a text AI job takes (plan K6): four visible buttons, each a chain that always ends on the API. A subscription
// segment that is offline or out of allowance is only reported, never greyed out: the chain skips it by itself.
// The subscriptions are the owner's alone (I1): `owner` comes from the server page (lib/tarot/subscription-owner.ts); anyone
// else sees one fixed "API only" button and the state route is never asked (it would answer 403 anyway).
import { useEffect, useState } from "react";
import { CodexLaptopButton } from "@/app/CodexLaptopButton";
import { SUB_CLAUDE_MODEL_IDS, SUB_CODEX_MODEL_IDS, SUB_TEXT_COST_LABEL, SUB_TEXT_MODELS, isSubTextModel, type ChainChoice, type TextChain } from "@/lib/ai/text-model-options";
import { useViewerMoney } from "@/lib/pricing/use-viewer-money";

type Tool = "claude" | "codex";
type WorkerState = { tools: Tool[]; online: boolean; quotaBlockedUntil: Partial<Record<Tool, number>> };

/** The four roads as the buttons name them (also read by pages that show a stored road as text). */
export const TEXT_CHAIN_LABELS: Array<{ value: TextChain; label: string }> = [
  { value: "claude+codex+api", label: "Claude 訂閱 → Codex 訂閱 → API" },
  { value: "claude+api", label: "Claude 訂閱 → API" },
  { value: "codex+api", label: "Codex 訂閱 → API" },
  { value: "api", label: "只用 API" },
];

const POLL_MS = 15_000;

const COPY = {
  label: "文字 AI 走法",
  levelLabel: "Claude 等級",
  codexLabel: "Codex 模型",
  chains: TEXT_CHAIN_LABELS,
  levels: SUB_CLAUDE_MODEL_IDS.map((value) => ({ value, label: SUB_TEXT_MODELS[value].label.replace("Claude 訂閱 ", "") })),
  codexModels: SUB_CODEX_MODEL_IDS.map((value) => ({ value, label: SUB_TEXT_MODELS[value].label.replace("Codex 訂閱 ", "") })),
  codex: "Codex 訂閱",
  claude: "Claude 訂閱",
  ok: `可用 · ${SUB_TEXT_COST_LABEL}`, // shown via money.text where it is rendered
  offline: { owner: "筆電離線，這一段會跳過", schedule: "主機沒有登入這一家，這一段會跳過" },
  quota: (when: string) => `額度用完，${when} 恢復，這一段會跳過`,
  unreadable: "讀不到訂閱狀態",
};

/** Epoch ms -> "M/D HH:mm" in Taipei time. */
function taipei(ms: number): string {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Taipei", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return `${p.month}/${p.day} ${p.hour}:${p.minute}`;
}

const btn = (on: boolean): React.CSSProperties => ({
  padding: "4px 12px", borderRadius: 6, fontSize: 12, cursor: on ? "default" : "pointer",
  border: `1px solid ${on ? "var(--accent)" : "var(--card-border)"}`,
  background: on ? "var(--accent)" : "var(--bg-card)", color: on ? "var(--bg-card)" : "var(--text-primary)",
});
const row: React.CSSProperties = { display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" };
const note: React.CSSProperties = { color: "var(--text-muted)", fontSize: 12 };

export default function TextChainButtons({ chain, claudeModel, codexModel, onChange, lane, owner, disabled = false }: ChainChoice & {
  onChange: (next: ChainChoice) => void;
  lane: "owner" | "schedule";
  owner: boolean;
  disabled?: boolean;
}) {
  const money = useViewerMoney();
  // Safe default = the fixed 只用 API screen. Only a 200 with ok swaps in the full buttons; 403 = the session is no longer
  // the owner's (no subscription wording at all, no more polling). Any other failure (401, 5xx, network) keeps the last good state and
  // says it is unreadable; with no good state yet that is the API-only screen.
  const [state, setState] = useState<WorkerState | "denied" | null>(null);
  const [unreadable, setUnreadable] = useState(false);

  // The laptop worker can start after the page opened: re-read every POLL_MS while visible, at once when it turns visible.
  useEffect(() => {
    if (!owner) return;
    let live = true;
    let denied = false;
    let ctl: AbortController | null = null;
    async function load() {
      if (!live || denied || ctl) return;
      const mine = (ctl = new AbortController());
      try {
        const r = await fetch(`/api/tools/sub-worker?lane=${lane}`, { cache: "no-store", signal: mine.signal });
        const j = (await r.json().catch(() => null)) as ({ ok?: boolean } & Partial<WorkerState>) | null;
        if (!live) return;
        if (r.status === 403) { denied = true; setState("denied"); setUnreadable(false); }
        else if (r.ok && j?.ok) { setState({ tools: j.tools ?? [], online: !!j.online, quotaBlockedUntil: j.quotaBlockedUntil ?? {} }); setUnreadable(false); }
        else setUnreadable(true);
      } catch { if (live) setUnreadable(true); }
      finally { if (ctl === mine) ctl = null; }
    }
    const visible = () => document.visibilityState === "visible";
    const tick = () => { if (visible()) void load(); };
    const onVisible = () => { if (visible()) void load(); };
    void load();
    const timer = setInterval(tick, POLL_MS);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      live = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      ctl?.abort();
    };
  }, [lane, owner]);

  if (!owner || state === null || state === "denied") {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <div style={row}>
          <span style={note}>{COPY.label}</span>
          <button type="button" style={btn(true)} aria-pressed disabled>{COPY.chains[3].label}</button>
        </div>
        {unreadable && <div style={note}>{COPY.unreadable}</div>}
      </div>
    );
  }

  const segments = chain.split("+").filter((s): s is Tool => s === "claude" || s === "codex");

  const worker = state;
  function status(tool: Tool): string {
    const until = worker.quotaBlockedUntil[tool];
    if (until !== undefined && until > Date.now()) return COPY.quota(taipei(until));
    if (!worker.online || !worker.tools.includes(tool)) return COPY.offline[lane];
    return money.text(COPY.ok);
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <div style={row}>
        <span style={note}>{COPY.label}</span>
        {COPY.chains.map((c) => (
          <button key={c.value} type="button" style={btn(chain === c.value)} disabled={disabled}
            aria-pressed={chain === c.value} onClick={() => { if (c.value !== chain) onChange({ chain: c.value, claudeModel, codexModel }); }}>
            {c.label}
          </button>
        ))}
      </div>
      {segments.includes("claude") && (
        <div style={row}>
          <span style={note}>{COPY.levelLabel}</span>
          {COPY.levels.map((l) => (
            <button key={l.value} type="button" style={btn(claudeModel === l.value)} disabled={disabled}
              aria-pressed={claudeModel === l.value} onClick={() => onChange({ chain, claudeModel: l.value, codexModel })}>
              {l.label}
            </button>
          ))}
        </div>
      )}
      {segments.includes("codex") && (
        <div style={row}>
          <span style={note}>{COPY.codexLabel}</span>
          {COPY.codexModels.map((m) => (
            <button key={m.value} type="button" style={btn(codexModel === m.value)} disabled={disabled}
              aria-pressed={codexModel === m.value} onClick={() => onChange({ chain, claudeModel, codexModel: m.value })}>
              {m.label}
            </button>
          ))}
        </div>
      )}
      {unreadable && <div style={note}>{COPY.unreadable}</div>}
      {segments.map((tool) => {
        const text = status(tool);
        const picked = tool === "claude" ? claudeModel : codexModel;
        const name = isSubTextModel(picked) && SUB_TEXT_MODELS[picked].tool === tool ? SUB_TEXT_MODELS[picked].label : tool === "claude" ? COPY.claude : COPY.codex;
        return (
          <div key={tool} style={note}>
            {name}：{text}
            {text === COPY.offline.owner && <CodexLaptopButton owner variant="page" />}
          </div>
        );
      })}
    </div>
  );
}

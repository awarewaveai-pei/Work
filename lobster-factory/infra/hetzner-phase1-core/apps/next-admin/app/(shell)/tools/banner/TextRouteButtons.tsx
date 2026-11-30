"use client";
// 文字 AI 走法 for the banner (operator 2026-11-30: 【API】【Claude 訂閱】【Codex 訂閱】【GPT 訂閱】). Staff page only.
// Every subscription runs on the laptop worker at a press (and the route falls to the API when it cannot).
import type { BannerTextRoute } from "./banner-state";

const ROUTES: Array<{ value: BannerTextRoute; label: string; note: string }> = [
  { value: "api", label: "API", note: "付費 API，按下面兩列的模型計價" },
  { value: "claude", label: "Claude 訂閱", note: "你的 Claude 方案（筆電）；不行才走 API" },
  { value: "codex", label: "Codex 訂閱", note: "你的 ChatGPT 方案，Codex 模型 GPT-6.2 sol；不行才走 API" },
  { value: "gpt", label: "GPT 訂閱", note: "按下就寫：你的 ChatGPT 方案（GPT-6.2 astra），0 元；筆電沒開時由主機代做" },
];

export function TextRouteButtons({ route, onChange, disabled }: { route: BannerTextRoute; onChange: (r: BannerTextRoute) => void; disabled: boolean }) {
  const now = ROUTES.find((r) => r.value === route)!;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4 }} data-testid="banner-text-route">
      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
        <span className="form-hint" style={{ margin: 0 }}>文字 AI 走法</span>
        {ROUTES.map((r) => (
          <button key={r.value} type="button" className={route === r.value ? "btn btn-primary" : "btn btn-ghost"} style={{ fontSize: 12, padding: "3px 10px" }}
            aria-pressed={route === r.value} disabled={disabled} onClick={() => onChange(r.value)} data-testid={`banner-text-route-${r.value}`}>{r.label}</button>
        ))}
      </div>
      <span className="form-hint" style={{ margin: 0, fontSize: 11 }}>{now.note}</span>
    </div>
  );
}

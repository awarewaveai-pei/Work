"use client";
// 文字 AI 走法 for the banner (operator 2026-11-30: 【API】【Claude 訂閱】【Codex 訂閱】【GPT 訂閱】). Staff page only.
// Every subscription runs on the laptop worker at a press. SUB_ROUTES is the one place that says which model a
// subscription writes on and whether it falls to the API: BannerStudioStaff sends it, the note under the buttons shows it.
import type { BannerTextRoute } from "./banner-state";
import { DEFAULT_SUB_CLAUDE_MODEL, DEFAULT_SUB_CODEX_MODEL, SUB_TEXT_MODELS, type SubTextModel } from "@/lib/ai/text-model-options";

type SubRoute = Exclude<BannerTextRoute, "api">;
/** chain = the script-forge text chain; model = the subscription model that writes (fixed, not pickable). GPT 訂閱 and
 *  Codex 訂閱 both run the laptop's Codex (her ChatGPT plan); GPT 訂閱 never hands over to the paid API. */
export const SUB_ROUTES: Record<SubRoute, { chain: "claude+api" | "codex+api" | "codex"; model: SubTextModel; plan: string }> = {
  claude: { chain: "claude+api", model: DEFAULT_SUB_CLAUDE_MODEL, plan: "Claude" },
  codex: { chain: "codex+api", model: DEFAULT_SUB_CODEX_MODEL, plan: "ChatGPT" },
  gpt: { chain: "codex", model: DEFAULT_SUB_CODEX_MODEL, plan: "ChatGPT" }, // operator 2026-11-30: GPT 訂閱 writes on sol
};

/** The catalogue label without 「訂閱」 (「Claude 訂閱 Opus」 → 「Claude Opus」, 「Codex 訂閱 GPT-6.1 sol」 → 「GPT-6.1 sol」). */
const modelName = (m: SubTextModel) => SUB_TEXT_MODELS[m].label.replace(/^Codex 訂閱 /, "").replace(" 訂閱 ", " ");

const LABEL: Record<BannerTextRoute, string> = { api: "API", claude: "Claude 訂閱", codex: "Codex 訂閱", gpt: "GPT 訂閱" };
const ROUTES = Object.keys(LABEL) as BannerTextRoute[];

function note(route: BannerTextRoute): string {
  if (route === "api") return "付費 API，按下面兩列的模型計價";
  const r = SUB_ROUTES[route];
  const who = `寫字模型固定：${modelName(r.model)}（你的 ${r.plan} 方案，筆電，0 元）`;
  return r.chain.endsWith("+api") ? `${who}；不行才改走 API` : `${who}；不會改走 API`;
}

export function TextRouteButtons({ route, onChange, disabled }: { route: BannerTextRoute; onChange: (r: BannerTextRoute) => void; disabled: boolean }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4 }} data-testid="banner-text-route">
      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
        <span className="form-hint" style={{ margin: 0 }}>文字 AI 走法</span>
        {ROUTES.map((r) => (
          <button key={r} type="button" className={route === r ? "btn btn-primary" : "btn btn-ghost"} style={{ fontSize: 12, padding: "3px 10px" }}
            aria-pressed={route === r} disabled={disabled} onClick={() => onChange(r)} data-testid={`banner-text-route-${r}`}>{LABEL[r]}</button>
        ))}
      </div>
      <span className="form-hint" style={{ margin: 0, fontSize: 11 }} data-testid="banner-text-route-note">{note(route)}</span>
    </div>
  );
}

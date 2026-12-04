// The laptop free image test (2026-12-03: 3 scenes x 3 modes x 4 models) drawn on the 實測紀錄 tab: one collapsible section
// per mode; each scene shows the prompt it was sent right above its pictures. Data = runs.json and pictures = img/*.webp
// of agency-os/reports/model-bakeoff/2026-12-local-image/, copied in by scripts/sync-model-bakeoff-pages.mjs. Styles: .li-*.
import data from "@/content/model-bakeoff/local-image/runs.json";

type Mark = "good" | "warn" | "bad";
type Mode = { label: string; add: string; given: string | null; models: string[]; about: string; pick: string; verdict: Record<string, string> };
type Model = { label: string; where: string; size: string; license: string; note: string; skip?: string };
type Run = { tag: string; mode: string; model: string; scene: string; seconds: number; first: boolean; mark: string; note: string };

const MODES = data.modes as Record<string, Mode>;
const MODELS = data.models as Record<string, Model>;
const RUNS = data.runs as Run[];
const GIVEN = data.given as Record<string, { label: string; prompt?: string }>;
const S = data.sent;
const MARK: Record<Mark, { label: string; badge: string }> = {
  good: { label: "通過", badge: "badge-green" }, warn: { label: "有缺點", badge: "badge-yellow" }, bad: { label: "出錯", badge: "badge-red" },
};
const pic = (tag: string) => `/guides/local-image/${tag}.webp`;
const secs = (s: number) => `${Math.round(s)} 秒`;
/** The exact text Codex received (ask() in the laptop's D:\AI\bench\U1\codex.mjs; same lines and order). */
const codexAsk = (text: string, ref: boolean) =>
  [...S.codexHead, (ref ? S.codexRefLine + "\n" : "") + S.codexTail[0], ...S.codexTail.slice(1), text].join("\n");
/** Mean seconds of one mode and model, without the model-loading first picture when there are others. */
const avg = (mode: string, model: string) => {
  const all = RUNS.filter((r) => r.mode === mode && r.model === model);
  const use = all.some((r) => !r.first) ? all.filter((r) => !r.first) : all;
  return use.length ? secs(use.reduce((a, r) => a + r.seconds, 0) / use.length) : "—";
};

function ModeSection({ k, m, open }: { k: string; m: Mode; open: boolean }) {
  const given = m.given ? GIVEN[m.given] : null;
  return (
    <details className="mr-sec" open={open}>
      <summary>
        <span className="mr-sec-title">{m.label}</span>
        <span className="mr-sec-sub">{data.pickLabel}：{m.pick}</span>
      </summary>
      <div className="mr-sec-body">
        <div className="li-setup">
          {given ? (
            <figure className="li-given">
              <img src={pic(m.given!)} alt={given.label} loading="lazy" />
              <figcaption>
                <b>每個模型拿到的同一張圖</b>{given.label}
                {given.prompt ? <details className="mr-prompt"><summary>畫這張圖的 prompt</summary><pre>{given.prompt}</pre></details> : null}
              </figcaption>
            </figure>
          ) : <div className="li-given li-given--none"><b>不給圖</b>只有文字提示。</div>}
          <div className="li-about">
            <p>{m.about}</p>
            <p><b>這個模式多加的一句</b>{m.add ? <code>{m.add.trim()}</code> : "（不加，只用場景句）"}</p>
          </div>
        </div>

        <div className="li-grid" style={{ ["--cols" as string]: m.models.length }}>
          <div className="li-row li-row--head">
            {m.models.map((mo) => (
              <div key={mo} className="li-model">
                <b>{MODELS[mo].label}</b><span>{MODELS[mo].where}</span>
                {m.verdict[mo] ? <p>{m.verdict[mo]}</p> : null}
              </div>
            ))}
          </div>
          {data.scenes.map((sc) => {
            const text = sc.text + m.add;
            return (
              <div key={sc.key} className="li-scene">
                <div className="li-scene-head">
                  <span className="li-scene-name">{sc.label}</span>
                  <p className="li-prompt">{sc.text}{m.add ? <mark>{m.add}</mark> : null}</p>
                  {m.models.includes("codex") ? (
                    <details className="mr-prompt"><summary>Codex 收到的全文</summary><pre>{codexAsk(text, !!m.given)}</pre></details>
                  ) : null}
                </div>
                <div className="li-row">
                  {m.models.map((mo) => {
                    const r = RUNS.find((x) => x.mode === k && x.model === mo && x.scene === sc.key);
                    if (!r) return <div key={mo} className="li-cell li-cell--miss">沒有跑</div>;
                    const mk = MARK[(r.mark as Mark) in MARK ? (r.mark as Mark) : "good"];
                    return (
                      <figure key={mo} className={`li-cell li-cell--${r.mark}`}>
                        <img src={pic(r.tag)} alt={`${MODELS[mo].label}：${m.label}，${sc.label}`} loading="lazy" />
                        <figcaption>
                          <span className="li-cell-model">{MODELS[mo].label}</span>
                          <span className="li-cell-meta">
                            <span className={`card-badge ${mk.badge}`}>{mk.label}</span>
                            {secs(r.seconds)}{r.first ? "（含載入模型）" : ""}
                          </span>
                          {r.note ? <span className="li-cell-note">{r.note}</span> : null}
                        </figcaption>
                      </figure>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </details>
  );
}

export default function LocalImageModes() {
  const modeKeys = Object.keys(MODES);
  return (
    <div className="li">
      <p className="mr-sec-hint">{S.local} {S.codex}</p>
      {modeKeys.map((k, i) => <ModeSection key={k} k={k} m={MODES[k]} open={i === 0} />)}

      <details className="mr-sec">
        <summary><span className="mr-sec-title">四個模型總表</span><span className="mr-sec-sub">{data.coverageAbout}</span></summary>
        <div className="mr-sec-body li-table-wrap">
          <table className="li-table">
            <thead><tr><th>模型</th><th>在哪裡跑</th>{modeKeys.map((k) => <th key={k}>{MODES[k].label}</th>)}<th>檔案大小</th><th>授權</th><th>備註</th></tr></thead>
            <tbody>
              {Object.entries(MODELS).map(([mo, md]) => (
                <tr key={mo}>
                  <td><b>{md.label}</b></td><td>{md.where}</td>
                  {modeKeys.map((k) => <td key={k}>{MODES[k].models.includes(mo) ? avg(k, mo) : "不做"}</td>)}
                  <td>{md.size}</td><td>{md.license}</td><td>{md.note}{md.skip ? `（${md.skip}）` : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mr-sec-hint">秒數＝每張平均，不含換模型後第一張的載入時間。</p>
        </div>
      </details>

      <details className="mr-sec">
        <summary><span className="mr-sec-title">稍早的錯誤</span><span className="mr-sec-sub">Qwen-Image-Edit 偶爾把主角畫兩次</span></summary>
        <div className="mr-sec-body">
          <p className="mr-sec-hint">{data.earlierAbout}</p>
          <div className="li-row" style={{ ["--cols" as string]: data.earlier.length }}>
            {data.earlier.map((e) => (
              <figure key={e.key} className="li-cell li-cell--bad">
                <img src={pic(e.key)} alt={e.caption} loading="lazy" />
                <figcaption><span className="li-cell-meta"><span className="card-badge badge-red">出錯</span></span><span className="li-cell-note">{e.caption}</span></figcaption>
              </figure>
            ))}
          </div>
        </div>
      </details>
    </div>
  );
}

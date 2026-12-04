// 從 data.mjs 產生 supervisor.html（claude.ai artifact 頁）。頁面不手改；文字全在 data.mjs，數字全算出來。版面在 scripts/supervisor-kit。
//   node build.mjs      寫 supervisor.html
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { esc, t, page, section, yesNo, stepList, openList, ruleList, pathRows, OPEN_CSS } from '../../../scripts/supervisor-kit/build.mjs';
import { META, COPY, NOW, DESIGN, STEPS, OPEN, SAFE, RULES } from './data.mjs';

const RULE_CSS = `ol.rl{list-style:none;margin:0;padding:0;display:grid;gap:6px}
ol.rl li{background:var(--paper);border:1px solid var(--line);border-radius:10px;padding:10px 14px;min-width:0;display:grid;grid-template-columns:1fr auto;gap:2px 14px;align-items:baseline}
ol.rl .p{margin:0;min-width:0} ol.rl code{font-family:var(--mono);font-size:12px;color:var(--muted);display:block;overflow-wrap:anywhere}
ol.rl .k{font-size:13px;color:var(--muted);white-space:nowrap} ol.rl .k.b{color:var(--ink)}
ol.rl .m{grid-column:1/-1;margin:0;font-size:13px;color:var(--muted)} ol.rl li.zero .m{color:var(--todo)}`;

// 沒觸發的排最上面：沒紀錄（null）→ 0 次 → 次數少到多
const order = (r) => (r.hits === null ? -1 : r.hits);
const rules = () => {
  const C = COPY.rules;
  const val = (v) => (v === null ? esc(C.none) : `<span data-computed>${esc(v)}</span>`);
  return `<ol class="rl">${[...RULES].sort((a, b) => order(a) - order(b)).map((r) => `<li class="${r.hits ? '' : 'zero'}">
    <p class="p">${esc(r.plain)}<code>${esc(r.name)}</code></p><span class="k${r.block ? ' b' : ''}">${esc(r.block ? C.block : C.soft)}</span>
    <p class="m">${esc(C.hits)}：${val(r.hits)}　${esc(C.last)}：${val(r.last)}</p></li>`).join('')}</ol>`;
};

export function render() {
  const code = (s) => `<code>${esc(s)}</code>`;
  const P = COPY.paths;
  const body = [
    section('now', COPY.now, yesNo(NOW, COPY.label)),
    section('design', COPY.design, ruleList(DESIGN.map((r) => ({ h: r.h, t: r.t, small: esc(r.small) })))),
    section('steps', COPY.steps, stepList(STEPS, COPY.label, () => `${META.self}data.mjs`)),
    section('rules', COPY.rules, rules()),
    section('open', COPY.open, openList(OPEN, STEPS, COPY.open)),
    section('safe', COPY.safe, ruleList(SAFE)),
    section('paths', { h: P.h }, pathRows([
      [P.manifest, code(META.manifest)],
      [P.runner, code(META.runner)],
      [P.smoke, code(META.smoke)],
      [P.backup, code(META.backup)],
      [P.ci, code(META.ci)],
      [P.failLog, code(META.failLog)],
      [P.self, `<span>${code(META.self)}<br>${esc(P.howto)}</span>`],
    ])),
  ].join('\n\n');
  return page({ META, COPY, STEPS, OPEN, counts: { design: t(COPY.design.count, { n: DESIGN.length }), rules: t(COPY.rules.count, { n: RULES.length }) }, body, css: `${OPEN_CSS}\n${RULE_CSS}` });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const here = path.dirname(fileURLToPath(import.meta.url));
  writeFileSync(path.join(here, 'supervisor.html'), render(), 'utf8');
  console.log('wrote supervisor.html');
}

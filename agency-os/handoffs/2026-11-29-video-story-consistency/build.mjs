// data.mjs → supervisor.html（樣式取自本機免費 AI 監工台，同一套側欄＋單欄）。`node build.mjs`
import { readFileSync, writeFileSync } from 'node:fs';
import { META, GOAL, NOW, BATCHES, OPEN, RISKS, SPEND, PATHS } from './data.mjs';

const dir = new URL('.', import.meta.url);
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const style = readFileSync(new URL('style.css.part', dir), 'utf8');
const ST = { done: ['st-done', '完成'], doing: ['st-doing', '進行中'], todo: ['st-todo', '還沒做'] };
const YN = { yes: ['yes', '是'], no: ['no', '否'], doing: ['doing', '進行中'] };
const LV = { high: ['risk-high', '高'], med: ['risk-med', '中'], low: ['risk-low', '低'] };

const done = BATCHES.filter((b) => b.s === 'done').length, doing = BATCHES.filter((b) => b.s === 'doing').length;
const total = SPEND.reduce((a, r) => a + (r.ntd || 0), 0);
const pct = (n) => (100 * n) / BATCHES.length;
const ntd = (n) => (n == null ? '未記' : 'NT$' + (Math.round(n * 10) / 10).toLocaleString('zh-TW'));

const nav = [
  ['now', '現況', `${NOW.length} 條`], ['batches', '批次', `${done}／${BATCHES.length} 完成`],
  ['open', '要你做的事', `${OPEN.length} 件`], ['risks', '還開著的風險', `${RISKS.length} 條`],
  ['spend', '花費', ntd(total)], ['paths', '檔案', ''],
].map(([id, t, c]) => `<a href="#${id}"><span>${t}</span><small>${esc(c)}</small></a>`).join('');

const now = NOW.map((r) => { const [c, w] = YN[r.s];
  return `<li class="${c}"><b>${w}</b><span>${esc(r.t)}${r.n ? `<small>${esc(r.n)}</small>` : ''}</span></li>`; }).join('');

const batches = BATCHES.map((b, i) => { const [c, w] = ST[b.s];
  return `<li class="step ${b.s === 'done' ? 'done' : b.s === 'doing' ? 'doing' : ''}"><span class="n">${i}</span><div class="b">`
    + `<p class="plain">${esc(b.plain)}</p><p class="meta"><span class="pill ${c}">${w}</span><span class="who">${esc(b.id)}</span></p>`
    + `<p class="donewhen">${esc(b.proof)}</p></div></li>`; }).join('');

const open = OPEN.length ? OPEN.map((o, i) => `<li><span class="n">${i + 1}</span><div class="b"><p class="plain">${esc(o.t)}</p>`
  + `<p class="donewhen">${esc(o.why)}</p><p class="meta"><span class="who">${esc(o.cost)}</span></p></div></li>`).join('')
  : '<li><span class="n">✓</span><div class="b"><p class="plain">沒有要你做的事。</p></div></li>';

const risks = RISKS.map((r) => { const [c, w] = LV[r.lv];
  return `<li class="step"><span class="n" style="background:var(--${r.lv === 'low' ? 'low' : r.lv === 'med' ? 'med' : 'high'})">${w}</span><div class="b">`
    + `<p class="plain">${esc(r.t)}</p><p class="meta"><span class="pill ${c}">${esc(r.id)}</span></p><p class="donewhen">處置：${esc(r.act)}</p></div></li>`; }).join('');

const spend = SPEND.map((r) => `<div><span>${esc(r.when)}</span><span>${esc(r.what)}　<b>${ntd(r.ntd)}</b></span></div>`).join('')
  + `<div><span><b>合計</b></span><span><b>${ntd(total)}</b><small>只加有記金額的列；匯率 32。</small></span></div>`;

const paths = PATHS.map(([k, v]) => `<div><span>${esc(k)}</span><code>${esc(v)}</code></div>`).join('');

const html = `<!DOCTYPE html>
<html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(META.title)}</title>
<meta name="claude:viewport-fit-sides" content="cover">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans+TC:wght@400;500;700&family=Noto+Serif+TC:wght@700&family=IBM+Plex+Mono:wght@400&display=swap">
${style}
<style>ul.yn li.doing b{color:var(--doing)}</style>
</head><body>
<div class="shell">
<aside><div class="in">
  <h1>${esc(META.title)}</h1>
  <p class="upd">更新於 ${esc(META.updated)}</p>
  <div class="bar"><i class="d" style="width:${pct(done)}%"></i><i class="g" style="width:${pct(doing)}%"></i></div>
  <nav>${nav}</nav>
</div></aside>
<main>
<p class="sub">目標：${esc(GOAL)} 網站：<a href="${esc(META.site)}">${esc(META.site.replace('https://', '')) }</a>；路線圖：<a href="${esc(META.roadmap)}">國際對標路線圖</a>。</p>
<section id="now"><h2>現況</h2><p class="lead">現在線上真的是什麼樣子。</p><ul class="yn">${now}</ul></section>
<section id="batches"><h2>批次</h2><p class="lead">每一批做了什麼、怎麼知道做好了。細節在派工表。</p><ol class="steps">${batches}</ol></section>
<section id="open"><h2>要你做的事</h2><p class="lead">只有你能做的事。</p><ol class="open">${open}</ol></section>
<section id="risks"><h2>還開著的風險</h2><p class="lead">每條都有處置。已關閉的只留在派工表。</p><ol class="steps">${risks}</ol></section>
<section id="spend"><h2>花費</h2><p class="lead">付費實測實際扣的錢。</p><div class="paths">${spend}</div></section>
<section id="paths"><h2>檔案</h2><div class="paths">${paths}</div></section>
</main></div>
</body></html>
`;
writeFileSync(new URL('supervisor.html', dir), html);
console.log('supervisor.html', html.length, 'bytes; batches', done + '/' + BATCHES.length, 'spend', ntd(total));

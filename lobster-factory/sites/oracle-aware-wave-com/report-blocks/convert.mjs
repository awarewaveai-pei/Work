// Paid report page (oracle.aware-wave.com page 110) → the same Kadence page, every report text replaced by a
// shortcode that shows the reader's own report (oracle plugin Report\SlotBlock), plus the demo report built from the
// page's own text (so a visitor sees exactly what the page showed before).
//
//   node convert.mjs <page-content.html> <chart-a.json> <out-dir>
//   → <out-dir>/content.html  (new post_content)   <out-dir>/demo.json  (option aworacle_report_demo)
//
// Every block, its Kadence attributes and every static text stay; only the text inside report blocks changes.
// Rules per section are below (one place); roundtrip.php checks that the new page with demo.json renders the old text.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const [, , pageFile, chartFile, outDir] = process.argv;
if (!pageFile || !chartFile || !outDir) throw new Error('usage: node convert.mjs <page.html> <chart.json> <out-dir>');
const src = readFileSync(pageFile, 'utf8');
const chart = JSON.parse(readFileSync(chartFile, 'utf8'));

// ---------- block tree ----------
const re = /<!--\s+(\/)?wp:([a-z0-9/-]+)(\s+(\{.*?\}))?\s*(\/)?-->/gs;
const root = { name: 'root', children: [], innerStart: 0, innerEnd: src.length };
{
  const stack = [root];
  let m;
  while ((m = re.exec(src))) {
    const [, close, name, , json, self] = m;
    if (close) {
      const b = stack.pop();
      if (b.name !== name) throw new Error(`unbalanced ${b.name} / ${name} @${m.index}`);
      b.innerEnd = m.index;
      b.end = re.lastIndex;
      continue;
    }
    const b = { name, attrs: json ? JSON.parse(json) : {}, start: m.index, headEnd: re.lastIndex, innerStart: re.lastIndex, children: [], parent: stack[stack.length - 1] };
    stack[stack.length - 1].children.push(b);
    if (self) { b.innerEnd = b.end = re.lastIndex; } else stack.push(b);
  }
  if (stack.length !== 1) throw new Error('unclosed blocks');
}
const all = [];
(function walk(b) { for (const c of b.children) { all.push(c); walk(c); } })(root);
const cls = (b) => String(b.attrs.className ?? '').split(/\s+/);
const has = (b, c) => cls(b).includes(c);
const within = (b, pred) => { const out = []; (function w(x) { for (const c of x.children) { if (pred(c)) out.push(c); w(c); } })(b); return out; };
const heads = (b) => within(b, (x) => x.name === 'kadence/advancedheading');
const one = (list, what) => { if (list.length !== 1) throw new Error(`${what}: expected 1, got ${list.length}`); return list[0]; };

// ---------- edits (applied at the end, back to front) ----------
const edits = [];
const edit = (from, to, text) => edits.push({ from, to, text });
const innerRe = /^(\s*<(\w+)\b[^>]*>)([\s\S]*)(<\/\2>\s*)$/;
function innerOf(b) {
  const raw = src.slice(b.innerStart, b.innerEnd);
  const m = raw.match(innerRe);
  if (!m) throw new Error(`no element in ${b.name} @${b.start}`);
  return { html: m[3], from: b.innerStart + m[1].length, to: b.innerStart + m[1].length + m[3].length };
}
const setText = (b, text) => { const i = innerOf(b); edit(i.from, i.to, text); };
const decode = (s) => s.replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&amp;/g, '&');
/** a block's text as the engine's light markdown (bold, line breaks) */
const md = (b) => decode(innerOf(b).html.replace(/<strong>([\s\S]*?)<\/strong>/g, '**$1**').replace(/<br\s*\/?>/g, '\n').replace(/<[^>]+>/g, '')).trim();
/**
 * A block's class list: its attrs JSON, and the saved element's class attribute when the block saves its own
 * element (a Kadence row layout does not: it renders its wrapper from the attributes).
 */
function setClasses(b, list) {
  edit(b.start, b.headEnd, `<!-- wp:${b.name} ${JSON.stringify({ ...b.attrs, className: list.join(' ') })} -->`);
  const m = src.slice(b.headEnd, b.headEnd + 400).match(/^\s*<\w+[^>]*?\sclass="([^"]*)"/);
  if (!m) return;
  const from = b.headEnd + m[0].length - 1 - m[1].length;
  const old = cls(b).filter(Boolean);
  edit(from, from + m[1].length, m[1].split(' ').filter((x) => !old.includes(x)).concat(list).join(' '));
}
const addClass = (b, c) => setClasses(b, [...cls(b).filter(Boolean), c]);
const removeClass = (b, c) => setClasses(b, cls(b).filter((x) => x && x !== c));

// ---------- shortcodes ----------
const S = (slot, sel = {}) => `[aw_oracle_report_slot slot=${slot}${Object.entries(sel).map(([k, v]) => ` ${k}=${v}`).join('')}]`;
// in=1: a piece sharing its element with fixed text — empty gives '' (the hide marker would hide the fixed text too)
const F = (field, inl = false) => `[aw_oracle_report_field field=${field}${inl ? ' in=1' : ''}]`;
const SAMPLE = (text, inl = false) => `[aw_oracle_report_own part=sample${inl ? ' in=1' : ''}]${text}[/aw_oracle_report_own]`;
const OWN = (part, html) => `[aw_oracle_report_own part=${part}]${html}[/aw_oracle_report_own]`;

// ---------- demo report ----------
const slots = {};
const put = (key, text) => { if (key in slots) throw new Error(`slot twice: ${key}`); slots[key] = text; };

/** blocks that are paragraphs of one slot: p=1, p=2 … the last takes the rest (p=N+), so a longer report is never cut */
function paragraphs(blocks, slot, extra = {}) {
  if (!blocks.length) throw new Error(`no paragraphs for ${slot}`);
  blocks.forEach((b, i) => setText(b, S(slot, { ...extra, p: i === blocks.length - 1 ? `${i + 1}+` : `${i + 1}` })));
  return blocks.map(md).join('\n\n');
}
const indent = (t) => t.split('\n').map((l) => (l ? '   ' + l : l)).join('\n');

/** cards (strengths / struggles / grab / watch): column per card; num static, awk-tag, h4 title, body paragraphs */
function cards(row, slot) {
  const cols = within(row, (x) => x.name === 'kadence/column' && has(x, 'awk-card'));
  const out = cols.map((col, i) => {
    const hs = heads(col);
    const tag = hs.find((h) => has(h, 'awk-tag'));
    const title = one(hs.filter((h) => has(h, 'awk-card-h')), `${slot} card title`);
    const body = hs.filter((h) => !cls(h).some((c) => ['awk-num', 'awk-tag', 'awk-card-h'].includes(c)));
    const tagText = tag ? md(tag) : '';
    const head = `${i + 1}. **${tagText ? tagText + '｜' : ''}${md(title)}**`;
    if (tag) setText(tag, S(slot, { item: i + 1, part: 'tag' }));
    setText(title, S(slot, { item: i + 1, part: 'title' }));
    const text = paragraphs(body, slot, { item: i + 1, part: 'body' });
    addClass(col, 'aw-report-item');
    return head + '\n' + indent(text);
  });
  put(slot, out.join('\n\n'));
}

const PALACES = Object.fromEntries(JSON.parse(readFileSync(new URL('../../../packages/oracle-wp-plugin/data/ziwei-report-slots.json', import.meta.url), 'utf8')).palaces.map((p) => [p.name.endsWith('宮') ? p.name : p.name + '宮', p.key]));

// ===== hero =====
const hero = one(all.filter((b) => has(b, 'awk-hero')), 'hero');
setText(one(heads(hero).filter((h) => has(h, 'awk-hero-title')), 'hero title'), F('hero.title'));
{ const line = one(heads(hero).filter((h) => has(h, 'awk-hero-line')), 'hero line'); put('overview.one_line', md(line)); setText(line, S('overview.one_line', { p: '1+' })); }
{
  const vs = heads(hero).filter((h) => has(h, 'awk-stat-v'));
  if (vs.length !== 3) throw new Error('hero stats');
  ['ming.stars', 'body.palace', 'now.label'].forEach((f, i) => setText(vs[i], F(f)));
}

// ===== drawings =====
for (const h of all.filter((b) => b.name === 'html')) {
  const raw = src.slice(h.innerStart, h.innerEnd);
  // by the drawing's own markup (the page's style block mentions every class name too)
  const part = raw.includes('<div class="awr-chart-tools"') ? 'chart' : raw.includes('<svg viewBox="0 0 400 400"') ? 'radar' : raw.includes('<div class="awr-dbar"') ? 'dbar' : null;
  if (!part) continue;
  const body = raw.replace(/^\n/, '').replace(/\n$/, '');
  const from = h.innerStart + raw.indexOf(body);
  edit(from, from + body.length, OWN(part, body));
}

// ===== patterns =====
// The page's pattern texts were rewritten for the page; the demo chart carries them (a member gets the engine's own).
const demoChart = structuredClone(chart);
{
  const cols = all.filter((b) => b.name === 'kadence/column' && has(b, 'awk-pat'));
  if (cols.length !== chart.patterns.length) throw new Error(`patterns: page ${cols.length}, chart ${chart.patterns.length}`);
  cols.forEach((col, i) => {
    const hs = heads(col);
    const nameH = one(hs.filter((h) => has(h, 'awk-pat-h')), 'pattern name'), textH = one(hs.filter((h) => !has(h, 'awk-pat-h')), 'pattern text');
    if (md(nameH) !== chart.patterns[i].name) throw new Error(`pattern ${i + 1}: page ${md(nameH)}, chart ${chart.patterns[i].name}`);
    demoChart.patterns[i].text = md(textH);
    setText(nameH, F(`pattern.${i + 1}.name`));
    setText(textH, F(`pattern.${i + 1}.text`));
    addClass(col, 'aw-report-item');
  });
}

// ===== slots found by their (static) h3 title =====
const slotByTitle = (title) => {
  const h = one(heads(root).filter((x) => x.attrs.level === 3 && md(x) === title), `h3 ${title}`);
  let b = h.parent;
  while (b && !(b.name === 'kadence/rowlayout' && has(b, 'awk-slot'))) b = b.parent;
  if (!b) throw new Error(`no awk-slot around ${title}`);
  return b;
};
const bodyHeads = (b) => heads(b).filter((h) => h.attrs.level !== 3 && h.attrs.level !== 4 && !h.attrs.className);

put('overview.why', paragraphs(bodyHeads(slotByTitle('這張盤，為什麼這樣讀')), 'overview.why'));
cards(slotByTitle('這三個優勢，可以多用一點'), 'overview.strengths');
cards(slotByTitle('這三處吃力，各有能借的力'), 'overview.struggles');

// sha / ji groups: Kadence tabs; tab title = 宮｜stars (the stars part is the sample's only), tab = h4 title + paragraphs
{
  const tabs = one(all.filter((b) => b.name === 'kadence/tabs' && has(b, 'awk-sha-tabs')), 'sha tabs');
  const titles = tabs.attrs.titles;
  const panes = tabs.children.filter((c) => c.name === 'kadence/tab');
  if (panes.length !== titles.length) throw new Error('sha tabs count');
  const cardsOut = [];
  const newTitles = titles.map((t, i) => {
    const [tag, rest] = t.text.split('｜');
    const title = one(heads(panes[i]).filter((h) => has(h, 'awk-card-h')), 'sha title');
    const body = heads(panes[i]).filter((h) => !has(h, 'awk-card-h'));
    cardsOut.push(`${i + 1}. **${tag}｜${md(title)}**\n` + indent(paragraphs(body, 'overview.sha_ji', { item: i + 1, part: 'body' })));
    setText(title, S('overview.sha_ji', { item: i + 1, part: 'title' }));
    return { ...t, text: S('overview.sha_ji', { item: i + 1, part: 'tag' }) + (rest ? SAMPLE('｜' + rest, true) : '') };
  });
  put('overview.sha_ji', cardsOut.join('\n\n'));
  edit(tabs.start, tabs.headEnd, `<!-- wp:kadence/tabs ${JSON.stringify({ ...tabs.attrs, titles: newTitles })} -->`);
  // the saved tab title list
  let at = tabs.headEnd;
  titles.forEach((t, i) => {
    const open = '<span class="kt-title-text">';
    const a = src.indexOf(open, at) + open.length, b = src.indexOf('</span>', a);
    if (src.slice(a, b) !== t.text) throw new Error(`sha tab title html ${i}`);
    edit(a, b, newTitles[i].text);
    at = b;
  });
}

// ===== twelve palaces =====
{
  const pals = all.filter((b) => b.name === 'kadence/rowlayout' && has(b, 'awk-palace'));
  if (pals.length !== 12) throw new Error('palaces');
  const tagTpl = one(all.filter((b) => has(b, 'awk-tag') && md(b) === '這十年走到這裡'), 'now tag');
  for (const pal of pals) {
    const nameH = one(heads(pal).filter((h) => has(h, 'awk-ph-name')), 'palace name');
    const [name] = md(nameH).split('　');
    const key = PALACES[name];
    if (!key) throw new Error(`palace ${name}`);
    setText(nameH, `${name}　${F(`palace.${key}.ganzhi`, true)}`);
    // the "you are here" tag: every palace has one; it shows only where the member's decade / year is
    const tag = heads(nameH.parent).find((h) => has(h, 'awk-tag'));
    if (tag) setText(tag, F(`palace.${key}.now_tag`));
    else {
      const tpl = src.slice(tagTpl.start, tagTpl.end).replaceAll(tagTpl.attrs.uniqueID, `${tagTpl.attrs.uniqueID}${key}`);
      const filled = tpl.replace('這十年走到這裡', F(`palace.${key}.now_tag`));
      edit(nameH.end, nameH.end, '\n\n' + filled);
    }
    setText(one(heads(pal).filter((h) => has(h, 'awk-chips')), 'chips'), F(`palace.${key}.chips`));
    const lead = one(within(pal, (x) => x.name === 'kadence/rowlayout' && has(x, 'awk-lead')), 'palace lead');
    put(`palace.${key}.conclusion`, paragraphs(bodyHeads(lead), `palace.${key}.conclusion`));
    const ptabs = one(within(pal, (x) => x.name === 'kadence/tabs'), 'palace tabs').children.filter((c) => c.name === 'kadence/tab');
    put(`palace.${key}.why`, paragraphs(bodyHeads(ptabs[0]), `palace.${key}.why`));
    put(`palace.${key}.struggle`, paragraphs(bodyHeads(ptabs[1]), `palace.${key}.struggle`));
  }
}

// ===== four lists + letter =====
{
  const boxes = all.filter((b) => b.name === 'kadence/column' && has(b, 'awk-box'));
  const keys = ['lists.must', 'lists.adjust', 'lists.not_worth', 'lists.leverage'];
  if (boxes.length !== 4) throw new Error('list boxes');
  boxes.forEach((box, i) => {
    const list = one(within(box, (x) => x.name === 'list'), 'list');
    const items = list.children.filter((c) => c.name === 'list-item');
    put(keys[i], items.map((li) => '- ' + md(li)).join('\n'));
    items.forEach((li, n) => setText(li, S(keys[i], { li: n + 1 })));
    // the engine writes 1–3 items: room for a third
    for (let n = items.length + 1; n <= 3; n++) edit(items[items.length - 1].end, items[items.length - 1].end, `\n\n<!-- wp:list-item -->\n<li>${S(keys[i], { li: n })}</li>\n<!-- /wp:list-item -->`);
  });
  const letter = one(all.filter((b) => has(b, 'awk-letter')), 'letter');
  put('letter', paragraphs(bodyHeads(letter), 'letter'));
}

// ===== this year =====
{
  const banner = one(all.filter((b) => has(b, 'awk-banner') && heads(b).some((h) => /農曆年$/.test(md(h)))), 'year banner');
  const siblings = banner.parent.children;
  const lead = siblings[siblings.indexOf(banner) + 1];
  if (!has(lead, 'awk-lead')) throw new Error('year lead');
  put('year.theme', paragraphs(bodyHeads(lead), 'year.theme'));
  cards(slotByTitle('今年，這三件事值得動手'), 'year.grab');
  cards(slotByTitle('今年，這三件事多留一步'), 'year.watch');
  const months = all.filter((b) => b.name === 'kadence/rowlayout' && has(b, 'awk-month'));
  if (months.length !== 12) throw new Error('months');
  months.forEach((m, i) => put(`month.${i + 1}`, paragraphs(bodyHeads(one(within(m, (x) => has(x, 'awk-lead')), 'month lead')), `month.${i + 1}`)));
}

// ===== decade =====
{
  const banner = one(all.filter((b) => has(b, 'awk-banner') && heads(b).some((h) => md(h).startsWith('你正在走的這十年'))), 'decade banner');
  const [eyebrow, title, what] = heads(banner);
  const age = md(eyebrow).replace(/^你正在走的這十年\s*/, '').replace(/歲$/, '');
  if (age !== chart.now.age) throw new Error(`decade eyebrow ${md(eyebrow)}`);
  setText(eyebrow, md(eyebrow).replace(age + '歲', F('now.age', true) + '歲'));
  put('decade.now.title', md(title));
  setText(title, S('decade.now.title', { p: '1+' }));
  setText(what, F('now.what'));

  const rows = all.filter((b) => b.name === 'kadence/rowlayout' && has(b, 'awk-time-row'));
  if (rows.length !== chart.decades.length) throw new Error('time rows');
  const tl = rows.map((row, i) => {
    const hs = heads(row);
    const ageH = one(hs.filter((h) => has(h, 'awk-time-age')), 'age'), nameH = one(hs.filter((h) => has(h, 'awk-time-h')), 'name');
    const tag = one(hs.filter((h) => has(h, 'awk-tag')), 'tag'), body = one(hs.filter((h) => !h.attrs.className), 'body');
    const [a, years] = md(ageH).split('\n');
    const name = md(nameH).replace(/\s*（現在）$/, '');
    const line = `- ${a.replace(/歲$/, '')}｜${years}｜${md(tag).replace(/^走到/, '')}｜${name}：${md(body)}`;
    const it = { item: i + 1 };
    setText(ageH, `${S('decade.timeline', { ...it, part: 'age', in: 1 })}歲<br>${S('decade.timeline', { ...it, part: 'years', in: 1 })}`);
    setText(nameH, S('decade.timeline', { ...it, part: 'title' }) + F(`decade.${i + 1}.now`, true));
    setText(tag, `走到${S('decade.timeline', { ...it, part: 'palace', in: 1 })}`);
    // the current decade's look comes from the report now (field decade.N.now → is-now), not from the sample
    setClasses(row, [...cls(row).filter((x) => x && x !== 'is-now'), 'aw-report-item']);
    setText(body, S('decade.timeline', { ...it, part: 'body' }));
    if (has(nameH, 'is-now-h')) removeClass(nameH, 'is-now-h');
    return line;
  });
  put('decade.timeline', tl.join('\n'));

  // the lead after the decade line has no slot of its own: sample only
  let b = rows[0].parent;
  while (b && !(b.name === 'kadence/rowlayout' && has(b, 'awk-slot'))) b = b.parent;
  const sib = b.parent.children, lead = sib[sib.indexOf(b) + 1];
  if (!has(lead, 'awk-lead')) throw new Error('decade lead');
  for (const h of bodyHeads(lead)) setText(h, SAMPLE(innerOf(h).html));

  const now = { '這十年，工作往哪裡使力': 'career', '這十年，錢怎麼賺、怎麼留': 'wealth', '這十年，感情怎麼靠近、怎麼相處': 'love', '這十年，跟誰借力、在哪裡留界線': 'people', '這十年，哪些變化值得跟上': 'timing' };
  for (const [t, k] of Object.entries(now)) put(`decade.now.${k}`, paragraphs(bodyHeads(slotByTitle(t)), `decade.now.${k}`));
  put('decade.next', paragraphs(bodyHeads(slotByTitle('下個十年的準備，現在能做哪些')), 'decade.next'));
}

// ---------- the palace read slots live in the chart drawing (Report\Own) ----------
{
  const h = one(all.filter((b) => b.name === 'html' && src.slice(b.innerStart, b.innerEnd).includes('<div class="awr-chart-tools"')), 'chart drawing');
  const html = src.slice(h.innerStart, h.innerEnd);
  for (const m of html.matchAll(/<div class="awr-info" data-info="([^"]+)".*?<\/details><\/div>/gs)) {
    for (const r of m[0].matchAll(/awr-read-(\w+)" data-read="\w+">.*?<p>(.*?)<\/p>/gs)) {
      put(`palace.${PALACES[m[1]]}.read.${r[1]}`, decode(r[2].replace(/<strong>(.*?)<\/strong>/g, '**$1**').replace(/<br><br>/g, '\n\n').replace(/<br>/g, '\n')));
    }
  }
}

// ---------- required slots the page never shows ----------
put('appendix.minor', '（本頁不顯示）');
put('glossary', '（本頁不顯示）');

// ---------- write ----------
edits.sort((a, b) => b.from - a.from || b.to - a.to);
let out = src;
let last = Infinity;
for (const e of edits) {
  if (e.to > last) throw new Error(`overlapping edits @${e.from}`);
  out = out.slice(0, e.from) + e.text + out.slice(e.to);
  last = e.from;
}
const demo = { schema: 'ziwei-deep/1', engine: 'sample-page-110', model: 'none', generated_at: '2026-12-05T00:00:00Z', lunar_year: 2026, slots, checks: { passed: true, failed: [] }, chart: demoChart };
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'content.html'), out);
writeFileSync(join(outDir, 'demo.json'), JSON.stringify(demo));
console.log(`edits=${edits.length} slots=${Object.keys(slots).length}`);

// Builds pages.json: every public page of aware-wave.com as BlockLibrary brick specs.
//   - which tools exist, their names and categories: next-admin lib/portal/catalog.json (isPublicProduct is the filter)
//   - every sentence a visitor reads: copy.json (written by the copy model; not edited here)
//   - layout and colours: this file. Colours are Kadence palette tokens only; pictures are named ({media:'hero'})
//     and resolved to media-library items by write-pages.php.
// Every link a visitor can click opens in a new tab (operator rule 2026-12-04), through Kadence's own switches.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const catalogFile = resolve(here, '../../../infra/hetzner-phase1-core/apps/next-admin/lib/portal/catalog.json');
const copyFile = resolve(here, 'copy.json');
const outputFile = resolve(here, 'pages.json');

// Point packs = the published WooCommerce products with these SKUs (category "credits"). The price and the buy
// button are WooCommerce's own [add_to_cart] shortcode, so a price changed in the shop shows here by itself.
export const PACKS = ['300', '500', '1000', '2000', '3000'];
const TOOL_ORDER = ['content', 'design', 'studio', 'video', 'social', 'outreach', 'tarot', 'cognitive'];
const TOOL_ICON = { meeting: 'fe_mic', content: 'fe_edit3', design: 'fe_layout', studio: 'fe_image', video: 'fe_film', social: 'fe_share2', outreach: 'fe_mail', tarot: 'fe_moon', cognitive: 'fe_compass' };
const ACCOUNT = '/my-account/';
const TRIAL = '/trial/'; // the trial application form; the account page is where the applicant registers afterwards

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const PAD = [140, 24, 140, 24];
const MPAD = [72, 20, 72, 20];
const BOX = { background: 'palette8', border: 'palette7', radius: 16, padding: [32, 28, 32, 28], mobile_padding: [24, 20, 24, 20] };

// ---- text
const eyebrow = (text, align, color = 'palette1') => ({ type: 'paragraph', text: esc(text), style: { color, size: [14, 13], letter_spacing: 3, weight: '600', transform: 'uppercase', margin: [0, 0, 16, 0], ...(align ? { align } : {}) } });
const h = (text, level, size, extra = {}) => ({ type: 'heading', text: esc(text), level, style: { color: 'palette3', size, weight: '600', line_height: 1.25, margin: [0, 0, 16, 0], ...extra } });
const h1 = (text, extra = {}) => h(text, 1, [64, 36], { line_height: 1.2, margin: [0, 0, 24, 0], gradient: { from: 'palette3', to: 'palette2', angle: 100 }, ...extra });
const h2 = (text, extra = {}) => h(text, 2, [48, 30], extra);
const h3 = (text, extra = {}) => h(text, 3, [22, 20], { line_height: 1.4, margin: [0, 0, 10, 0], ...extra });
const lead = (text, extra = {}) => ({ type: 'paragraph', text: esc(text), style: { color: 'palette4', size: [20, 17], line_height: 1.75, margin: [0, 0, 0, 0], ...extra } });
const body = (text, extra = {}) => ({ type: 'paragraph', text: esc(text), style: { color: 'palette4', size: [16, 15], line_height: 1.75, margin: [0, 0, 0, 0], ...extra } });
const num = (n, color = 'palette1') => ({ type: 'paragraph', text: String(n).padStart(2, '0'), style: { color, size: [15, 14], weight: '700', letter_spacing: 2, margin: [0, 0, 14, 0] } });
// The lifted band (warm charcoal) between the black ones, one per page: the section a visitor should not miss.
const LIFT = { bg: 'palette7', head: 'palette3', text: 'palette4', kick: 'palette1' };
const tag = (n, label) => `${String(n).padStart(2, '0')} ／ ${label}`;
const gap = height => ({ type: 'spacer', height });
const btn = (text, link, style = 'fill') => ({ text, link, style, size: 'large', radius: 999, new_tab: true, ...(style === 'fill' ? { icon: 'fe_arrowRight' } : {}) });
const buttons = (list, align = 'left') => ({ type: 'buttons', buttons: list, options: { align, mobile_align: align, gap: ['sm', 'sm'] } });
const textLink = (text, link) => ({ type: 'paragraph', text: esc(text) + ' →', style: { color: 'palette1', size: [16, 15], weight: '600', margin: [18, 0, 0, 0], link, new_tab: true, link_color: 'palette1', link_hover_color: 'palette2' } });
const picture = (media, alt) => ({ type: 'image', media, alt, options: { radius: 20, border: 'palette7' } });
const faq = items => ({ type: 'accordion', panes: items.map(i => ({ title: esc(i.q), content: esc(i.a) })), options: { styled: true, faq_schema: true } });
const points = (items, columns = 1) => ({ type: 'icon_list', items: items.map(esc), options: { icon: 'fe_check', columns, tablet_columns: 1, mobile_columns: 1 } });

// ---- layout
const band = (blocks, options = {}, style = {}) => ({ type: 'section', options: { background: 'palette9', padding: PAD, mobile_padding: MPAD, ...options }, columns: [{ blocks, style }] });
const centered = (blocks, options = {}) => band(blocks, { max_width: 820, ...options });
const head = (c, align = 'center', n = 0) => [eyebrow(n ? tag(n, c.eyebrow ?? '') : (c.eyebrow ?? ''), align), h2(c.title, { align }), ...(c.sub ? [lead(c.sub, { align })] : []), gap(64)].filter(b => b.text !== '');
/** A row of `perRow` equal boxes inside a band; short last rows are padded so boxes keep their width. */
const rows = (cells, perRow, options = {}) => {
  const out = [];
  for (let i = 0; i < cells.length; i += perRow) {
    const cols = cells.slice(i, i + perRow);
    while (cols.length < perRow) cols.push({ blocks: [] });
    if (i > 0) out.push(gap(24));
    out.push({ type: 'section', options: { padding: [0, 0, 0, 0], mobile_padding: [0, 0, 0, 0], gap: [24, 16], equal_height: true, ...(perRow === 4 ? { tablet_layout: 'two-grid' } : {}), ...options }, columns: cols });
  }
  return out;
};
const box = (...blocks) => ({ blocks, style: BOX });
const cardCell = (title, text, link, icon) => ({ blocks: [{ type: 'card', title: esc(title), text: esc(text), link, icon, new_tab: true }] });
/** A wide cell with a picture on top: the large piece of a mixed-size grid. */
const showCell = (media, kicker, title, text, link, linkLabel) => ({ blocks: [{ type: 'section', options: { padding: [0, 0, 0, 0], mobile_padding: [0, 0, 0, 0], gap: [32, 20], valign: 'middle' }, columns: [{ blocks: [picture(media, title)], style: { valign: 'middle' } }, { blocks: [eyebrow(kicker), h3(title, { size: [30, 24] }), body(text, { size: [17, 16] }), textLink(linkLabel, link)], style: { valign: 'middle' } }] }], style: BOX });
/** Cells one above the other, each in its own row (a card fills the height of its row). */
const stack = cells => ({ blocks: cells.flatMap((c, i) => [...(i ? [gap(24)] : []), { type: 'section', options: { padding: [0, 0, 0, 0], mobile_padding: [0, 0, 0, 0] }, columns: [c] }]) });
/** One line of a list: number and title on the left, text and link on the right, on a raised strip. */
const stripRow = (n, title, text, linkLabel, link) => ({ type: 'section', options: { background: 'palette9', radius: 20, padding: [36, 40, 36, 40], mobile_padding: [24, 20, 24, 20], gap: [48, 12], layout: 'right-golden', valign: 'middle' }, columns: [{ blocks: [num(n), h3(title, { size: [26, 21], margin: [0, 0, 0, 0] })], style: { valign: 'middle' } }, { blocks: [body(text, { size: [17, 16] }), textLink(linkLabel, link)], style: { valign: 'middle' } }] });
const stat = (figure, label) => ({ blocks: [h(figure, 3, [64, 40], { align: 'center', margin: [0, 0, 6, 0], line_height: 1.1, gradient: { from: 'palette2', to: 'palette1', angle: 100 } }), body(label, { align: 'center', color: 'palette5', size: [15, 14] })] });
const split = (left, right, options = {}) => ({ type: 'section', options: { background: 'palette9', padding: PAD, mobile_padding: MPAD, gap: [64, 32], valign: 'middle', ...options }, columns: [{ blocks: left, style: { valign: 'middle' } }, { blocks: right, style: { valign: 'middle' } }] });
const finalCta = (title, sub, list) => ({
  type: 'section',
  options: { background: 'palette9', bg_image: { media: 'cta', position: 'center bottom' }, overlay: { color: 'palette9', opacity: 35 }, padding: [128, 24, 128, 24], mobile_padding: [80, 20, 80, 20], max_width: 760 },
  columns: [{ blocks: [h2(title, { align: 'center', size: [44, 30] }), lead(sub, { align: 'center' }), gap(32), buttons(list, 'center')] }],
});
const pageHero = (c, extra = [], options = {}) => ({
  type: 'section',
  options: { gradient: { from: 'palette7', to: 'palette9', shape: 'radial' }, padding: [128, 24, 96, 24], mobile_padding: [72, 20, 56, 20], max_width: 860, ...options },
  columns: [{ blocks: [eyebrow(c.eyebrow, 'center'), h1(c.title, { align: 'center', size: [52, 32] }), lead(c.sub, { align: 'center' }), ...extra] }],
});

function products(catalog) {
  if (catalog.schemaVersion !== 1 || !Array.isArray(catalog.products)) throw new Error('Unsupported catalog export');
  const keys = new Set();
  const categories = new Map();
  for (const p of catalog.products) {
    if (!/^[a-z0-9-]+$/.test(p.key) || keys.has(p.key)) throw new Error(`Invalid product key: ${p.key}`);
    keys.add(p.key);
    if (!/^[a-z0-9-]+$/.test(p.category) || !p.categoryName) throw new Error(`Invalid category: ${p.key}`);
    if (categories.has(p.category) && categories.get(p.category) !== p.categoryName) throw new Error(`Conflicting category name: ${p.category}`);
    categories.set(p.category, p.categoryName);
  }
  const rank = k => (TOOL_ORDER.indexOf(k) + 1) || 99;
  const list = [...catalog.products].sort((a, b) => rank(a.key) - rank(b.key) || a.key.localeCompare(b.key, 'en'));
  const cats = [];
  for (const p of list) if (!cats.some(([k]) => k === p.category)) cats.push([p.category, p.categoryName]);
  return { list, cats };
}

function home(c, list) {
  const t = c.home;
  const toolText = Object.fromEntries(t.tools.items.map(i => [i.key, i.text]));
  const by = Object.fromEntries(list.map(p => [p.key, p]));
  const pillarLinks = ['/tools/', '/services/', '/services/'];
  const small = k => by[k] ? [cardCell(by[k].name, toolText[k] ?? by[k].blurb, `/tools/${k}/`, TOOL_ICON[k] ?? 'fe_star')] : [];
  const large = k => by[k] ? [showCell(`tool-${k}`, by[k].categoryName, by[k].name, toolText[k] ?? by[k].blurb, `/tools/${k}/`, t.pillars.items[0].link_label)] : [];
  const mixed = { padding: [0, 0, 0, 0], mobile_padding: [0, 0, 0, 0], gap: [24, 16] };
  const shown = new Set(['content', 'design', 'studio', 'video', 'social', 'outreach']);
  const rest = list.filter(p => !shown.has(p.key));
  return [
    {
      type: 'section',
      options: { background: 'palette9', bg_image: { media: 'hero', position: 'right bottom' }, bg_video: { media: 'hero-loop' }, mobile_bg_image: { media: 'hero', position: 'center bottom', size: 'contain', color: 'palette9' }, overlay: { color: 'palette9', opacity: 25 }, min_height: [820, 620], valign: 'middle', padding: [96, 24, 96, 24], mobile_padding: [72, 20, 220, 20], layout: 'left-golden' },
      columns: [
        { blocks: [eyebrow(t.hero.eyebrow), h1(t.hero.title, { size: [76, 40] }), lead(t.hero.sub, { size: [21, 17], max_width: 540 }), gap(40), buttons([btn(t.final.cta_primary, TRIAL), btn(t.hero.cta_primary, '/tools/', 'outline')])], style: { valign: 'middle' } },
        { blocks: [] },
      ],
    },
    band(rows(t.stats.map(x => stat(x.figure, x.label)), 4, { mobile_layout: 'two-grid' }), { background: 'palette8', padding: [72, 24, 72, 24], mobile_padding: [48, 20, 48, 20] }),
    band([...head(t.tools, 'center', 1),
      { type: 'section', options: { ...mixed, layout: 'left-golden' }, columns: [...large('content'), stack([...small('design'), ...small('studio')])] }, gap(24),
      { type: 'section', options: { ...mixed, layout: 'right-golden' }, columns: [stack([...small('social'), ...small('outreach')]), ...large('video')] },
      ...(rest.length ? [gap(24), ...rows(rest.map(p => cardCell(p.status ? `${p.name}（${p.status}）` : p.name, toolText[p.key] ?? p.blurb, `/tools/${p.key}/`, TOOL_ICON[p.key] ?? 'fe_star')), 3)] : []),
    ]),
    split([eyebrow(tag(2, t.modes.eyebrow), undefined, LIFT.kick), h2(t.pillars.title, { color: LIFT.head }), lead(t.pillars.sub, { color: LIFT.text })], [...t.pillars.items.flatMap((p, i) => [...(i ? [gap(16)] : []), stripRow(i + 1, p.title, p.text, p.link_label, pillarLinks[i])])], { layout: 'right-golden', valign: 'middle', background: LIFT.bg }),
    band([...head(t.flow, 'center', 3), picture('flow', t.flow.title), gap(48), ...rows(t.flow.steps.map((s, i) => ({ blocks: [num(i + 1), h3(s.title), body(s.text)] })), 4)]),
    split([picture('bridge', t.bridge.title)], [eyebrow(tag(4, t.bridge.eyebrow)), h2(t.bridge.title), lead(t.bridge.sub), gap(24), points(t.bridge.points), gap(32), buttons([btn(t.bridge.cta, '/services/')])], { background: 'palette8' }),
    band([...head(t.pricing, 'center', 5), packSizes(), gap(48), buttons([btn(t.pricing.cta, '/pricing/')], 'center')], { gradient: { from: 'palette7', to: 'palette9', shape: 'radial' } }),
    centered([h2(t.faq.title, { align: 'center' }), gap(40), faq(t.faq.items)], { background: 'palette8' }),
    finalCta(t.final.title, t.final.sub, [btn(t.final.cta_primary, TRIAL), btn(t.final.cta_secondary, '/contact/', 'outline')]),
  ];
}

/** The point packs as a price list: the name here; the price, a sale price and the buy button are WooCommerce's. */
function packs() {
  const line = n => ({ type: 'section', options: { background: 'palette8', radius: 20, padding: [28, 40, 28, 40], mobile_padding: [22, 20, 22, 20], gap: [32, 10], valign: 'middle' }, columns: [
    { blocks: [h(`${Number(n).toLocaleString('en-US')} 點`, 3, [32, 26], { margin: [0, 0, 0, 0], gradient: { from: 'palette2', to: 'palette1', angle: 100 } })], style: { valign: 'middle' } },
    { blocks: [{ type: 'shortcode', text: `[add_to_cart sku="aw-credits-${n}" style="" show_price="true"]` }], style: { valign: 'middle', align: 'right', mobile_align: 'left' } },
  ] });
  return PACKS.flatMap((n, i) => [...(i ? [gap(12)] : []), line(n)]);
}
/** The pack sizes only (home page): prices live on the pricing page. */
const packSizes = () => ({ type: 'section', options: { padding: [0, 0, 0, 0], mobile_padding: [0, 0, 0, 0], gap: [16, 12], tablet_layout: 'two-grid', mobile_layout: 'two-grid' }, columns: PACKS.map(n => stat(Number(n).toLocaleString('en-US'), '點')) });

function toolsIndex(c, list, cats) {
  const t = c.tools_index;
  const toolText = Object.fromEntries(c.home.tools.items.map(i => [i.key, i.text]));
  const out = [split([eyebrow(t.eyebrow), h1(t.title, { size: [52, 32] }), lead(t.sub), gap(32), buttons([btn(c.home.final.cta_primary, TRIAL), btn(c.home.pricing.cta, '/pricing/', 'outline')])], [picture('content', t.title)], { padding: [112, 24, 80, 24] })];
  const seen = new Set();
  list.forEach((p, i) => {
    const text = [eyebrow(p.status ? `${p.categoryName} · ${p.status}` : p.categoryName), h2(p.name, { size: [40, 28] }), lead(toolText[p.key] ?? p.blurb), gap(28), buttons([btn(c.home.pillars.items[0].link_label, `/tools/${p.key}/`, 'outline')])];
    const pic = [picture(`tool-${p.key}`, p.name)];
    out.push(split(i % 2 ? text : pic, i % 2 ? pic : text, { background: i % 2 ? 'palette8' : 'palette9', padding: [96, 24, 96, 24], mobile_padding: [56, 20, 56, 20], ...(seen.has(p.category) ? {} : { anchor: p.category }) }));
    seen.add(p.category);
  });
  out.push(finalCta(c.home.final.title, c.home.final.sub, [btn(c.home.final.cta_primary, TRIAL), btn(c.home.final.cta_secondary, '/contact/', 'outline')]));
  return out;
}

function toolPage(c, p) {
  const t = c.tool_pages[p.key];
  const start = p.status ? btn(p.cta ?? c.home.final.cta_secondary, '/contact/') : btn(c.home.final.cta_primary, TRIAL);
  const label = p.status ? `${p.categoryName} · ${p.name} · ${p.status}` : `${p.categoryName} · ${p.name}`;
  if (!t) return [pageHero({ eyebrow: p.categoryName, title: p.name, sub: p.blurb }, [gap(32), buttons([start], 'center')])];
  return [
    split([eyebrow(label), h1(t.title, { size: [52, 32] }), lead(t.sub), gap(32), buttons([start, btn(c.home.pricing.cta, '/pricing/', 'outline')])], [picture(`tool-${p.key}`, `${p.name}：${t.title}`)], { gradient: { from: 'palette7', to: 'palette9', shape: 'radial' }, padding: [112, 24, 96, 24] }),
    band(rows(t.tasks.map((k, i) => box(num(i + 1), h3(k.title), body(k.text))), 3), { padding: [0, 24, 112, 24], mobile_padding: [0, 20, 64, 20] }),
    band([eyebrow(p.name, 'center'), h2(t.features_title, { align: 'center' }), gap(48), ...rows(t.features.map(f => ({ blocks: [h3(f.name, { size: [19, 17], color: 'palette2' }), body(f.text)], style: { border: 'palette6', radius: 16, padding: [24, 24, 24, 24] } })), 3), gap(40), buttons([start], 'center')], { background: 'palette8' }),
    band([h2(t.steps_title, { align: 'center', color: LIFT.head }), gap(40), ...rows(t.steps.map((s, i) => ({ blocks: [num(i + 1, LIFT.kick), h3(s.title, { color: LIFT.head }), body(s.text, { color: LIFT.text })] })), 3)], { background: LIFT.bg }),
    centered([h2(c.home.faq.title, { align: 'center' }), gap(32), faq(t.faq)], { background: 'palette8' }),
    finalCta(t.cta_title, t.cta_sub, [start, btn(c.tools_index.eyebrow, '/tools/', 'outline')]),
  ];
}

function services(c) {
  const s = c.services;
  const pointBoxes = list => rows(list.map(p => box(h3(p.title), body(p.text))), 2);
  return [
    split([eyebrow(s.hero.eyebrow), h1(s.hero.title, { size: [52, 32] }), lead(s.hero.sub), gap(32), buttons([btn(s.hero.cta, '/contact/')])], [picture('website', s.hero.title)], { padding: [112, 24, 96, 24] }),
    band([...head(s.website, 'left'), ...pointBoxes(s.website.points), gap(48), points(s.website.deliverables, 2)], { background: 'palette8', anchor: 'website' }),
    split([picture('commerce', s.commerce.title)], [eyebrow(s.commerce.eyebrow), h2(s.commerce.title), lead(s.commerce.sub), gap(24), points(s.commerce.points.map(p => `${p.title}：${p.text}`))], { anchor: 'commerce' }),
    band([...head(s.managed), ...rows(s.managed.points.map((p, i) => box(num(i + 1), h3(p.title), body(p.text))), 4)], { background: 'palette8', anchor: 'managed' }),
    split([eyebrow(s.bridge.eyebrow), h2(s.bridge.title), lead(s.bridge.sub), gap(24), points(s.bridge.can_do), gap(24), points(s.bridge.safeguards)], [picture('bridge', s.bridge.title)], { anchor: 'bridge' }),
    band([h2(s.process.title, { align: 'center' }), gap(40), ...rows(s.process.steps.map((p, i) => ({ blocks: [num(i + 1), h3(p.title), body(p.text)] })), 4)], { background: 'palette8' }),
    centered([h2(c.home.faq.title, { align: 'center' }), gap(32), faq(s.faq)]),
    finalCta(s.final.title, s.final.sub, [btn(s.final.cta, '/contact/')]),
  ];
}

function pricing(c) {
  const p = c.pricing;
  return [
    pageHero(p.hero),
    band(packs(), { padding: [0, 24, 140, 24], mobile_padding: [0, 20, 72, 20], max_width: 860 }),
    band([h2(p.how.title, { align: 'center', color: LIFT.head }), gap(40), ...rows(p.how.items.map((i, n) => ({ blocks: [num(n + 1, LIFT.kick), h3(i.title, { color: LIFT.head }), body(i.text, { color: LIFT.text })] })), 3)], { background: LIFT.bg }),
    band([h2(p.other.title, { align: 'center' }), gap(40), ...rows(p.other.items.map(i => box(h3(i.title), body(i.text), gap(24), buttons([btn(i.cta, '/contact/', 'outline')]))), 2)]),
    centered([h2(c.home.faq.title, { align: 'center' }), gap(32), faq(p.faq)], { background: 'palette8' }),
    finalCta(c.home.final.title, c.home.final.sub, [btn(c.home.final.cta_primary, TRIAL), btn(c.home.final.cta_secondary, '/contact/', 'outline')]),
  ];
}

function about(c) {
  const a = c.about;
  return [
    { type: 'section', options: { background: 'palette9', bg_image: { media: 'about', position: 'center bottom' }, overlay: { color: 'palette9', opacity: 45 }, min_height: [560, 440], valign: 'middle', padding: [112, 24, 112, 24], mobile_padding: [72, 20, 72, 20], max_width: 860 }, columns: [{ blocks: [eyebrow(a.hero.eyebrow, 'center'), h1(a.hero.title, { align: 'center', size: [56, 34] }), lead(a.hero.sub, { align: 'center' })], style: { valign: 'middle' } }] },
    band([h2(a.story.title), gap(8), ...a.story.paragraphs.flatMap(t => [lead(t), gap(20)])], { max_width: 780 }),
    band([h2(a.principles.title, { align: 'center' }), gap(40), ...rows(a.principles.items.map((i, n) => box(num(n + 1), h3(i.title), body(i.text))), 2)], { background: 'palette8' }),
    finalCta(a.final.title, a.final.sub, [btn(a.final.cta, '/contact/'), btn(c.home.hero.cta_primary, '/tools/', 'outline')]),
  ];
}

function contact(c) {
  const k = c.contact;
  return [
    pageHero(k.hero),
    band([lead(k.form_intro), gap(24), { type: 'contact_form' }, gap(16), body(k.after, { color: 'palette5' })], { padding: [0, 24, 112, 24], mobile_padding: [0, 20, 64, 20], max_width: 760 }, BOX),
  ];
}

// Emails after a trial application. `{tool_starters}` becomes one line per open tool in the catalog (real name and
// link), so a tool that leaves the catalog leaves the emails too. `day` is days after the application.
function trialEmails(c, list) {
  const site = 'https://aware-wave.com';
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const starters = c.trial_tool_starters || {};
  const ul = '<ul>' + list.filter(p => !p.status && starters[p.key]).map(p => `<li><a href="${site}/tools/${p.key}/">${esc(p.name)}</a>：${esc(starters[p.key])}</li>`).join('') + '</ul>';
  return (c.trial_emails || []).map((e, i, a) => ({ subject: e.subject, preheader: e.preheader, body_html: e.body_html.replace('{tool_starters}', ul), wait_days: e.day - (i ? a[i - 1].day : 0) }));
}

function trial(c) {
  const k = c.trial;
  return [
    pageHero(k.hero),
    band(rows(k.steps.map((x, i) => box(num(i + 1), h3(x.title), body(x.text))), 3), { padding: [0, 24, 64, 24], mobile_padding: [0, 20, 40, 20] }),
    band([lead(k.form_intro), gap(24), { type: 'trial_form' }], { padding: [0, 24, 112, 24], mobile_padding: [0, 20, 64, 20], max_width: 760 }, BOX),
  ];
}

// /get-started/ (新手開始; /start/ is an older page that is not ours): where the trial form sends the applicant. Account steps, then one first step per open tool.
function start(c, list) {
  const k = c.start;
  const first = list.filter(p => !p.status && k.tool_first_steps[p.key]);
  return [
    pageHero(k.hero),
    band([h2(k.account_title, { align: 'center' }), gap(40), ...rows(k.account_steps.map((x, i) => box(num(i + 1), h3(x.title), body(x.text))), k.account_steps.length > 3 ? 4 : 3), gap(40), buttons([btn(k.account_cta.label, k.account_cta.href)], 'center')], { padding: [0, 24, 112, 24], mobile_padding: [0, 20, 64, 20] }),
    band([h2(k.tools_title, { align: 'center' }), lead(k.tools_sub, { align: 'center' }), gap(48), ...rows(first.map(p => cardCell(p.name, k.tool_first_steps[p.key], `/tools/${p.key}/`, TOOL_ICON[p.key] ?? 'fe_star')), 4)], { background: 'palette8' }),
    centered([h2(k.help_title, { align: 'center' }), gap(32), faq(k.help)]),
  ];
}

function english(c, list) {
  const e = c.en;
  const tool = Object.fromEntries(e.tools.items.map(i => [i.key, i]));
  return [
    {
      type: 'section',
      options: { background: 'palette9', bg_image: { media: 'hero', position: 'right bottom' }, mobile_bg_image: { media: 'hero', position: 'center bottom', size: 'contain', color: 'palette9' }, overlay: { color: 'palette9', opacity: 25 }, min_height: [720, 580], valign: 'middle', padding: [96, 24, 96, 24], mobile_padding: [72, 20, 220, 20], layout: 'left-golden' },
      columns: [{ blocks: [eyebrow(e.hero.eyebrow), h1(e.hero.title, { size: [56, 36], max_width: 560 }), lead(e.hero.sub, { size: [19, 17], max_width: 440 }), gap(36), buttons([btn(e.hero.cta_primary, '/tools/'), btn(e.hero.cta_secondary, '/services/', 'outline')])], style: { valign: 'middle' } }, { blocks: [] }],
    },
    band(rows(e.pillars.map((p, i) => box(num(i + 1), h3(p.title), body(p.text))), 3)),
    band([h2(e.tools.title, { align: 'center' }), lead(e.tools.sub, { align: 'center' }), gap(48), ...rows(list.filter(p => tool[p.key]).map(p => cardCell(tool[p.key].name, tool[p.key].text, `/tools/${p.key}/`, TOOL_ICON[p.key] ?? 'fe_star')), 4)], { background: 'palette8' }),
    split([picture('bridge', e.bridge.title)], [h2(e.bridge.title), lead(e.bridge.sub), gap(24), points(e.bridge.points)]),
    band([h2(e.modes.title, { align: 'center' }), gap(40), ...rows(e.modes.items.map(m => box(h3(m.title), body(m.text))), 3)], { background: 'palette8' }),
    finalCta(e.final.title, e.final.sub, [btn(e.final.cta, TRIAL), btn('Contact', '/contact/', 'outline')]),
  ];
}

export function buildSpecs(catalog, copy) {
  const c = copy;
  // extra_tools (copy.json): a tool shown on the site before it is a product in the app catalog. It carries
  // `status` (e.g. 即將推出) and its buttons go to the contact page instead of the account.
  const extra = (c.extra_tools ?? []).filter(x => !catalog.products.some(p => p.key === x.key));
  const { list, cats } = products({ ...catalog, products: [...catalog.products, ...extra] });
  const k_trial = c.trial;
  const pages = [
    { path: '/', slug: 'home', title: `Aware Wave｜${c.site.tagline}`, description: c.site.meta_description, blocks: home(c, list) },
    { path: '/tools/', title: 'AI 工具', description: c.tools_index.sub, blocks: toolsIndex(c, list, cats) },
    { path: '/tools/category/', title: '工具分類', description: c.tools_index.sub, blocks: [pageHero(c.tools_index), band(rows(cats.map(([key, name]) => cardCell(name, c.tools_index.category_intro[key] ?? name, `/tools/category/${key}/`, 'fe_grid')), 3), { padding: [0, 24, 112, 24] })] },
    ...cats.map(([key, name]) => ({ path: `/tools/category/${key}/`, title: name, description: c.tools_index.category_intro[key] ?? name, blocks: [pageHero({ eyebrow: c.tools_index.eyebrow, title: name, sub: c.tools_index.category_intro[key] ?? '' }), band(rows(list.filter(p => p.category === key).map(p => cardCell(p.name, p.blurb, `/tools/${p.key}/`, TOOL_ICON[p.key] ?? 'fe_star')), 3), { padding: [0, 24, 112, 24] })] })),
    ...list.map(p => ({ path: `/tools/${p.key}/`, title: p.name, description: c.tool_pages[p.key]?.sub ?? p.blurb, blocks: toolPage(c, p) })),
    { path: '/services/', title: '網站架設與代操服務', description: c.services.hero.sub, blocks: services(c) },
    { path: '/pricing/', title: '點數方案', description: c.pricing.hero.sub, blocks: pricing(c) },
    { path: '/about/', title: '關於 Aware Wave', description: c.about.hero.sub, blocks: about(c) },
    { path: '/contact/', title: '聯絡我們', description: c.contact.hero.sub, blocks: contact(c) },
    { path: '/trial/', title: k_trial.hero.title, description: k_trial.hero.sub, blocks: trial(c) },
    { path: '/get-started/', title: c.start.hero.title, description: c.start.hero.sub, blocks: start(c, list) },
    { path: '/en/', title: 'Aware Wave — AI tools, websites and managed content', description: c.en.hero.sub, blocks: english(c, list) },
  ];
  const trial_form = { options: list.map(p => (p.status ? `${p.name}（${p.status}）` : p.name)), fields: k_trial.fields, consent_option: k_trial.consent_option, submit: k_trial.submit, after: k_trial.after, after_cta: k_trial.after_cta, after_link: ACCOUNT, redirect: '/get-started/', emails: trialEmails(c, list), low_points_email: c.low_points_email };
  return { contact_form: { options: c.contact.options, after: c.contact.after }, trial_form, pages };
}

/** Every link in the specs (a visitor can click it) must ask for a new tab. Returns the offenders. */
export function linksWithoutNewTab(node, out = []) {
  if (Array.isArray(node)) node.forEach(n => linksWithoutNewTab(n, out));
  else if (node && typeof node === 'object') {
    if (typeof node.link === 'string' && node.link !== '' && !node.static && node.new_tab !== true) out.push(node.link);
    Object.values(node).forEach(v => linksWithoutNewTab(v, out));
  }
  return out;
}

export function generate(catalogPath = catalogFile, targetPath = outputFile, copyPath = copyFile) {
  const specs = buildSpecs(JSON.parse(readFileSync(catalogPath, 'utf8')), JSON.parse(readFileSync(copyPath, 'utf8')));
  const missing = linksWithoutNewTab(specs.pages);
  if (missing.length) throw new Error(`Links without new_tab: ${missing.join(', ')}`);
  const result = JSON.stringify(specs, null, 1) + '\n';
  writeFileSync(targetPath, result, 'utf8');
  return result;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) generate();

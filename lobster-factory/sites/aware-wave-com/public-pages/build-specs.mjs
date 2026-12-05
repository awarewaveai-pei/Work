// Builds pages.json: every public page of aware-wave.com as BlockLibrary brick specs.
//   - which tools exist, their names and categories: next-admin lib/portal/catalog.json (isPublicProduct is the filter)
//   - every sentence a visitor reads: copy.json (written by the copy model; not edited here)
//   - layout and colours: this file. Colours are Kadence palette tokens only; pictures are named ({media:'hero'})
//     and resolved to media-library items by write-pages.php.
// Every link a visitor can click opens in a new tab (operator rule 2026-12-04), through Kadence's own switches.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const appDir = resolve(here, '../../../infra/hetzner-phase1-core/apps/next-admin');
const catalogFile = resolve(appDir, 'lib/portal/catalog.json');
// The app's own price list (what a customer is charged per picture): the pricing page's examples are computed from it.
const imageModelsFile = resolve(appDir, 'public/editor-shared/image-models.js');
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

/** One tool per band, picture and text alternating sides (the tools index and every category page). */
function toolRows(c, tools, anchors = false) {
  const toolText = Object.fromEntries(c.home.tools.items.map(i => [i.key, i.text]));
  const seen = new Set();
  return tools.map((p, i) => {
    const text = [eyebrow(p.status ? `${p.categoryName} · ${p.status}` : p.categoryName), h2(p.name, { size: [40, 28] }), lead(toolText[p.key] ?? p.blurb), gap(28), buttons([btn(c.home.pillars.items[0].link_label, `/tools/${p.key}/`, 'outline')])];
    const pic = [picture(`tool-${p.key}`, p.name)];
    const anchor = anchors && !seen.has(p.category) ? { anchor: p.category } : {};
    seen.add(p.category);
    return split(i % 2 ? text : pic, i % 2 ? pic : text, { background: i % 2 ? 'palette8' : 'palette9', padding: [96, 24, 96, 24], mobile_padding: [56, 20, 56, 20], ...anchor });
  });
}
const toolsFinal = c => finalCta(c.home.final.title, c.home.final.sub, [btn(c.home.final.cta_primary, TRIAL), btn(c.home.final.cta_secondary, '/contact/', 'outline')]);

function toolsIndex(c, list) {
  const t = c.tools_index;
  return [
    split([eyebrow(t.eyebrow), h1(t.title, { size: [52, 32] }), lead(t.sub), gap(32), buttons([btn(c.home.final.cta_primary, TRIAL), btn(c.home.pricing.cta, '/pricing/', 'outline')])], [picture('content', t.title)], { padding: [112, 24, 80, 24] }),
    ...toolRows(c, list, true),
    toolsFinal(c),
  ];
}

/** A category page: its intro, then its tools laid out like the tools index. */
function categoryPage(c, key, name, tools) {
  const intro = c.tools_index.category_intro[key] ?? '';
  // A category whose every tool is not open yet (e.g. 即將推出) offers its tool's reservation, as the tool page does.
  const soon = tools.length > 0 && tools.every(p => p.status);
  const start = soon ? btn(tools[0].cta ?? c.home.final.cta_secondary, '/contact/') : btn(c.home.final.cta_primary, TRIAL);
  return [
    pageHero({ eyebrow: c.tools_index.eyebrow, title: name, sub: intro }, [gap(32), buttons([start, btn(c.tools_index.all_tools, '/tools/', 'outline')], 'center')]),
    ...toolRows(c, tools),
    soon ? finalCta(c.home.final.title, c.home.final.sub, [start, btn(c.tools_index.all_tools, '/tools/', 'outline')]) : toolsFinal(c),
  ];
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

/** A step of a process: one raised strip, number and title left, text right. */
const timelineRow = (n, title, text, colors = {}) => ({ type: 'section', options: { background: 'palette9', radius: 20, padding: [32, 40, 32, 40], mobile_padding: [22, 20, 22, 20], gap: [48, 8], layout: 'right-golden', valign: 'middle' }, columns: [{ blocks: [num(n, colors.kick), h3(title, { size: [24, 20], margin: [0, 0, 0, 0], ...(colors.head ? { color: colors.head } : {}) })] }, { blocks: [body(text, { size: [17, 16], ...(colors.text ? { color: colors.text } : {}) })] }] });

function services(c) {
  const s = c.services;
  const pointBoxes = list => rows(list.map(p => box(h3(p.title), body(p.text))), 2);
  const icons = ['fe_monitor', 'fe_shoppingBag', 'fe_users'];
  return [
    split([eyebrow(s.hero.eyebrow), h1(s.hero.title, { size: [52, 32] }), lead(s.hero.sub), gap(32), buttons([btn(s.hero.cta, '/contact/')])], [picture('website', s.hero.title)], { padding: [112, 24, 96, 24] }),
    band([...head(s.overview), ...rows(s.overview.items.map((x, i) => ({ blocks: [{ type: 'card', title: esc(x.title), text: esc(x.text), link: '', icon: icons[i] ?? 'fe_star', static: true }] })), 3)], { padding: [0, 24, 112, 24], mobile_padding: [0, 20, 64, 20] }),
    band([...head(s.website, 'left'), ...pointBoxes(s.website.points), gap(48), h3(s.website.deliverables_title), gap(8), points(s.website.deliverables, 2)], { background: 'palette8', anchor: 'website' }),
    split([picture('commerce', s.commerce.title)], [eyebrow(s.commerce.eyebrow), h2(s.commerce.title), lead(s.commerce.sub), gap(24), points(s.commerce.points.map(p => `${p.title}：${p.text}`))], { anchor: 'commerce' }),
    band([...head(s.managed), ...rows(s.managed.points.map((p, i) => box(num(i + 1), h3(p.title), body(p.text))), 4)], { background: 'palette8', anchor: 'managed' }),
    split([eyebrow(s.bridge.eyebrow), h2(s.bridge.title), lead(s.bridge.sub), gap(24), points(s.bridge.can_do), gap(24), points(s.bridge.safeguards)], [picture('bridge', s.bridge.title)], { anchor: 'bridge' }),
    band([h2(s.process.title, { color: LIFT.head }), ...(s.process.sub ? [lead(s.process.sub, { color: LIFT.text })] : []), gap(24), ...s.process.steps.flatMap((p, i) => [...(i ? [gap(16)] : []), timelineRow(i + 1, p.title, p.text, { kick: LIFT.kick })])], { background: LIFT.bg, max_width: 960 }),
    centered([h2(c.home.faq.title, { align: 'center' }), gap(32), faq(s.faq)]),
    finalCta(s.final.title, s.final.sub, [btn(s.final.cta, '/contact/')]),
  ];
}

/** 「300 點可以做什麼」: points per picture for a few image models, from the app's own price list (creditsForUsd is what
 *  the wallet is charged), so a price change in the app shows here on the next build. Text and video are charged by
 *  their real length, so they are a note, not a row. */
export function imageExamples(models, creditsForUsd, wanted, budget = 300) {
  return Object.entries(wanted).map(([value, label]) => {
    const m = models.find(x => x.value === value);
    if (!m || !(m.usd > 0) || !(m.uses ?? []).includes('generate') || m.operatorOnly) throw new Error(`Pricing example: no billable generate model ${value}`);
    // Only a fixed price per picture may be printed as one: OpenAI/Google rows are token-billed (usd is an estimate,
    // image-models.js header) and per-megapixel rows depend on size. A Replicate per-picture row is the fixed kind.
    if (!/\/Replicate$/.test(m.vendor ?? '') || m.usdPerRun != null || m.usdPerInputMp != null || m.usdPerOutputMp != null) throw new Error(`Pricing example: ${value} has no fixed price per picture`);
    const each = creditsForUsd(m.usd);
    return { label, model: m.label, each, count: Math.floor(budget / each) };
  });
}
function examples(e, prices) {
  const cell = (text, extra = {}) => ({ blocks: [body(text, { size: [17, 16], ...extra })], style: { valign: 'middle' } });
  const figure = (n, unit) => ({ blocks: [{ type: 'paragraph', text: `<strong>${n.toLocaleString('en-US')}</strong> ${esc(unit)}`, style: { color: 'palette3', size: [22, 18], margin: [0, 0, 0, 0] } }], style: { valign: 'middle' } });
  const line = (cols, header) => ({ type: 'section', options: { padding: [20, 28, 20, 28], mobile_padding: [16, 16, 16, 16], gap: [24, 6], valign: 'middle', mobile_layout: 'equal', ...(header ? {} : { background: 'palette8', radius: 14 }) }, columns: cols });
  const headRow = line(e.columns.map(t => cell(t, { color: 'palette5', size: [14, 13], weight: '600', letter_spacing: 1 })), true);
  const body_ = prices.map(r => line([{ blocks: [h3(r.label, { size: [19, 17], margin: [0, 0, 4, 0] }), body(r.model, { color: 'palette5', size: [14, 13] })], style: { valign: 'middle' } }, figure(r.each, e.unit_each), figure(r.count, e.unit_count)]));
  return band([...head(e, 'center'), headRow, ...body_.flatMap((r, i) => [...(i ? [gap(10)] : []), r]), gap(24), body(e.note, { color: 'palette5', align: 'center', size: [15, 14] })], { max_width: 960 });
}

function pricing(c, prices) {
  const p = c.pricing;
  return [
    pageHero(p.hero),
    band(packs(), { padding: [0, 24, 140, 24], mobile_padding: [0, 20, 72, 20], max_width: 860 }),
    band([h2(p.how.title, { align: 'center', color: LIFT.head }), gap(40), ...rows(p.how.items.map((i, n) => ({ blocks: [num(n + 1, LIFT.kick), h3(i.title, { color: LIFT.head }), body(i.text, { color: LIFT.text })] })), 3)], { background: LIFT.bg }),
    examples(p.examples, prices),
    band([h2(p.other.title, { align: 'center' }), gap(40), ...rows(p.other.items.map(i => box(h3(i.title), body(i.text), gap(24), buttons([btn(i.cta, '/contact/', 'outline')]))), 2)]),
    centered([h2(c.home.faq.title, { align: 'center' }), gap(32), faq(p.faq)], { background: 'palette8' }),
    finalCta(c.home.final.title, c.home.final.sub, [btn(c.home.final.cta_primary, TRIAL), btn(c.home.final.cta_secondary, '/contact/', 'outline')]),
  ];
}

function about(c) {
  const a = c.about;
  return [
    { type: 'section', options: { background: 'palette9', bg_image: { media: 'about', position: 'center bottom' }, overlay: { color: 'palette9', opacity: 45 }, min_height: [560, 440], valign: 'middle', padding: [112, 24, 112, 24], mobile_padding: [72, 20, 72, 20], max_width: 860 }, columns: [{ blocks: [eyebrow(a.hero.eyebrow, 'center'), h1(a.hero.title, { align: 'center', size: [56, 34] }), lead(a.hero.sub, { align: 'center' })], style: { valign: 'middle' } }] },
    band(rows(c.home.stats.map(x => stat(x.figure, x.label)), 4, { mobile_layout: 'two-grid' }), { background: 'palette8', padding: [72, 24, 72, 24], mobile_padding: [48, 20, 48, 20] }),
    band([eyebrow(a.story.eyebrow ?? ''), h2(a.story.title, { size: [44, 30] }), gap(16), ...a.story.paragraphs.flatMap((t, i) => [lead(t, i === 0 ? { size: [23, 19], color: 'palette3' } : {}), gap(24)])], { max_width: 760 }),
    split([eyebrow(a.ways.eyebrow, undefined, LIFT.kick), h2(a.ways.title, { color: LIFT.head }), lead(a.ways.sub, { color: LIFT.text })], [...c.home.pillars.items.flatMap((p, i) => [...(i ? [gap(16)] : []), stripRow(i + 1, p.title, p.text, p.link_label, ['/tools/', '/services/', '/services/'][i])])], { layout: 'right-golden', background: LIFT.bg }),
    band([h2(a.principles.title, { align: 'center' }), gap(40), ...rows(a.principles.items.map((i, n) => box(num(n + 1), h3(i.title), body(i.text))), 2)], { background: 'palette8' }),
    finalCta(a.final.title, a.final.sub, [btn(a.final.cta, '/contact/'), btn(c.home.hero.cta_primary, '/tools/', 'outline')]),
  ];
}

function contact(c) {
  const k = c.contact;
  const form = { blocks: [lead(k.form_intro), gap(24), { type: 'contact_form' }], style: BOX }; // k.after is the form's own message once sent
  const side = { blocks: [
    h3(k.receive.title, { size: [26, 22] }), gap(16),
    ...k.receive.items.flatMap((x, i) => [...(i ? [gap(20)] : []), num(i + 1), h3(x.title, { size: [19, 17] }), body(x.text)]),
    gap(40),
    { type: 'section', options: { background: LIFT.bg, radius: 16, padding: [28, 28, 28, 28], mobile_padding: [24, 20, 24, 20] }, columns: [{ blocks: [h3(k.alt.title, { color: LIFT.head }), body(k.alt.text, { color: LIFT.text }), gap(20), buttons([btn(k.alt.cta, TRIAL)])] }] },
  ] };
  return [
    pageHero(k.hero),
    { type: 'section', options: { background: 'palette9', padding: [0, 24, 112, 24], mobile_padding: [0, 20, 64, 20], gap: [48, 40], layout: 'left-golden' }, columns: [form, side] },
  ];
}

// 我的帳號 = WooCommerce's account page (write-pages.php writes it by the WooCommerce page setting, not by path):
// an intro only logged-out visitors see (Kadence's own visibility setting), a quiet title for members, then
// WooCommerce's own [woocommerce_my_account] (login / register boxes, or the dashboard the store plugin draws).
export const ACCOUNT_SHORTCODE = '[woocommerce_my_account]';
function account(c) {
  const a = c.account;
  return [
    { type: 'section', options: { gradient: { from: 'palette7', to: 'palette9', shape: 'radial' }, padding: [112, 24, 40, 24], mobile_padding: [64, 20, 24, 20], max_width: 1000, show_to: 'guests' }, columns: [{ blocks: [
      eyebrow(a.guest.eyebrow, 'center'), h1(a.guest.title, { align: 'center', size: [48, 30] }), lead(a.guest.sub, { align: 'center' }), gap(40),
      ...rows(a.guest.points.map((x, i) => box(num(i + 1), h3(x.title, { size: [19, 17] }), body(x.text))), 3), gap(28),
      body(a.guest.first_time, { align: 'center', color: 'palette5' }),
    ] }] },
    { type: 'section', options: { padding: [80, 24, 0, 24], mobile_padding: [48, 20, 0, 20], show_to: 'members' }, columns: [{ blocks: [eyebrow(a.member.eyebrow), h1(a.member.title, { size: [44, 30], margin: [0, 0, 0, 0] })] }] },
    { type: 'section', options: { background: 'palette9', padding: [40, 24, 112, 24], mobile_padding: [24, 20, 64, 20] }, columns: [{ blocks: [{ type: 'shortcode', text: ACCOUNT_SHORTCODE }] }] },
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

export function buildSpecs(catalog, copy, prices = []) {
  const c = copy;
  // extra_tools (copy.json): a tool shown on the site before it is a product in the app catalog. It carries
  // `status` (e.g. 即將推出) and its buttons go to the contact page instead of the account.
  const extra = (c.extra_tools ?? []).filter(x => !catalog.products.some(p => p.key === x.key));
  const { list, cats } = products({ ...catalog, products: [...catalog.products, ...extra] });
  const k_trial = c.trial;
  const pages = [
    { path: '/', slug: 'home', title: `Aware Wave｜${c.site.tagline}`, description: c.site.meta_description, blocks: home(c, list) },
    { path: '/tools/', title: 'AI 工具', description: c.tools_index.sub, blocks: toolsIndex(c, list) },
    { path: '/tools/category/', title: '工具分類', description: c.tools_index.sub, blocks: [pageHero(c.tools_index), band(rows(cats.map(([key, name]) => cardCell(name, c.tools_index.category_intro[key] ?? name, `/tools/category/${key}/`, 'fe_grid')), 3), { padding: [0, 24, 112, 24] })] },
    ...cats.map(([key, name]) => ({ path: `/tools/category/${key}/`, title: name, description: c.tools_index.category_intro[key] ?? name, blocks: categoryPage(c, key, name, list.filter(p => p.category === key)) })),
    ...list.map(p => ({ path: `/tools/${p.key}/`, title: p.name, description: c.tool_pages[p.key]?.sub ?? p.blurb, blocks: toolPage(c, p) })),
    { path: '/services/', title: '網站架設與代操服務', description: c.services.hero.sub, blocks: services(c) },
    { path: '/pricing/', title: '點數方案', description: c.pricing.hero.sub, blocks: pricing(c, prices) },
    { path: '/about/', title: '關於 Aware Wave', description: c.about.hero.sub, blocks: about(c) },
    { path: '/contact/', title: '聯絡我們', description: c.contact.hero.sub, blocks: contact(c) },
    { path: '/trial/', title: k_trial.hero.title, description: k_trial.hero.sub, blocks: trial(c) },
    { path: '/get-started/', title: c.start.hero.title, description: c.start.hero.sub, blocks: start(c, list) },
  ];
  const trial_form = { options: list.map(p => (p.status ? `${p.name}（${p.status}）` : p.name)), fields: k_trial.fields, consent_option: k_trial.consent_option, submit: k_trial.submit, after: k_trial.after, after_cta: k_trial.after_cta, after_link: ACCOUNT, redirect: '/get-started/', emails: trialEmails(c, list), low_points_email: c.low_points_email };
  return { contact_form: { options: c.contact.options, after: c.contact.after, fields: c.contact.fields, submit: c.contact.submit }, trial_form, pack_product: c.pricing.pack_product, pages, account: { blocks: account(c) } };
}

// ---- other languages (FALANG-PLAN.md F1). Chinese is the only source; a language is a dictionary file whose keys are
// the exact Chinese text a visitor reads (a text node: entity-decoded, trimmed -- what TranslatePress stored, so the
// en.json written for it keeps working). Every text leaf of the built pages is split at HTML tags and each Chinese
// piece is looked up whole; a piece with no translation stops the build, so no page goes out half Chinese.
export const LANGUAGES = [{ locale: 'en_US', dictionary: 'en.json' }];
const HAN = /[一-鿿]/;
const unesc = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
/** A copy of `node` in the dictionary's language; `missing` collects Chinese pieces the dictionary lacks. */
export function translateSpecs(node, dict, missing = new Set()) {
  const piece = s => {
    const [, lead, text, tail] = s.match(/^(\s*)([\s\S]*?)(\s*)$/);
    const key = unesc(text);
    if (!HAN.test(key)) return s;
    const t = Object.hasOwn(dict, key) ? dict[key] : undefined;
    if (typeof t !== 'string' || t.trim() === '') { missing.add(key); return s; }
    // Leaves are escaped by some bricks and not by others; a translation needing & < > would be escaped wrongly in one of them.
    if (/[&<>]/.test(t)) throw new Error(`Translation of "${key}" contains & < or >: write it without them.`);
    return lead + t + tail;
  };
  const walk = n => Array.isArray(n) ? n.map(walk)
    : n && typeof n === 'object' ? Object.fromEntries(Object.entries(n).map(([k, v]) => [k, walk(v)]))
      : typeof n === 'string' && HAN.test(n) ? n.split(/(<[^>]*>)/).map(p => (p.startsWith('<') ? p : piece(p))).join('')
        : n;
  return walk(node);
}

/** A translated credit-pack template must use the Chinese one's price placeholders and no others ({zhe} and {off}
 * are the same discount, Chinese and percent-off; write-pages.php fills them from WooCommerce). Returns the problems. */
export function packPlaceholderErrors(zh, tr) {
  const KNOWN = ['units', 'price', 'regular', 'sale', 'zhe', 'off'];
  const marks = s => new Set([...String(s ?? '').matchAll(/\{([a-z_]+)\}/g)].map(m => m[1]).map(m => (m === 'zhe' || m === 'off' ? 'discount' : m)));
  const out = [];
  for (const field of ['title', 'excerpt', 'excerpt_sale']) {
    const unknown = [...String(tr?.[field] ?? '').matchAll(/\{([a-z_]+)\}/g)].map(m => m[1]).filter(m => !KNOWN.includes(m));
    const a = [...marks(zh?.[field])].sort().join(','), b = [...marks(tr?.[field])].sort().join(',');
    if (unknown.length || a !== b) out.push(`pack_product.${field} placeholders {${b}} should be {${a}}${unknown.length ? `, unknown ${unknown.join(',')}` : ''}`);
  }
  return out;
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

export async function generate(catalogPath = catalogFile, targetPath = outputFile, copyPath = copyFile) {
  const copy = JSON.parse(readFileSync(copyPath, 'utf8'));
  const { IMAGE_MODELS, creditsForUsd } = await import(pathToFileURL(imageModelsFile).href);
  const prices = imageExamples(IMAGE_MODELS, creditsForUsd, copy.pricing.examples.rows);
  const specs = buildSpecs(JSON.parse(readFileSync(catalogPath, 'utf8')), copy, prices);
  const missing = linksWithoutNewTab([specs.pages, specs.account]);
  if (missing.length) throw new Error(`Links without new_tab: ${missing.join(', ')}`);
  // `frame` = what apply-theme.php writes around the pages (menus, header button, footer line, tagline, WooCommerce
  // page titles, the forms' "please fill in" line). The forms and the trial emails get one copy per language
  // (FALANG-PLAN.md F4); the low-points email is not translated (its trigger is a tag, not a form: §3).
  const frame = { ...copy.frame, footer_blurb: copy.site.footer_blurb, tagline: copy.site.tagline };
  const { low_points_email, ...trial_form } = specs.trial_form;
  specs.translations = {};
  for (const { locale, dictionary } of LANGUAGES) {
    const lacking = new Set();
    specs.translations[locale] = translateSpecs({ pages: specs.pages, account: specs.account, frame, contact_form: specs.contact_form, trial_form, pack_product: specs.pack_product }, JSON.parse(readFileSync(resolve(here, dictionary), 'utf8')), lacking);
    if (lacking.size) throw new Error(`${dictionary} lacks ${lacking.size} text(s): ${[...lacking].map(s => JSON.stringify(s)).join(', ')}`);
    const bad = packPlaceholderErrors(specs.pack_product, specs.translations[locale].pack_product);
    if (bad.length) throw new Error(`${dictionary}: ${bad.join('; ')}`);
  }
  const result = JSON.stringify(specs, null, 1) + '\n';
  writeFileSync(targetPath, result, 'utf8');
  return result;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await generate();

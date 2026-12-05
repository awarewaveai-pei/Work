import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ACCOUNT_SHORTCODE, buildSpecs, generate, imageExamples, linksWithoutNewTab } from './build-specs.mjs';

const here = fileURLToPath(new URL('.', import.meta.url));
const catalog = JSON.parse(readFileSync(resolve(here, '../../../infra/hetzner-phase1-core/apps/next-admin/lib/portal/catalog.json'), 'utf8'));
const copy = JSON.parse(readFileSync(resolve(here, 'copy.json'), 'utf8'));

test('two runs produce identical bytes and match the committed pages.json', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'aw-pages-'));
  try {
    const out = join(dir, 'pages.json');
    const first = await generate(undefined, out);
    const second = await generate(undefined, out);
    assert.equal(second, first);
    assert.equal(readFileSync(out, 'utf8'), readFileSync(join(here, 'pages.json'), 'utf8'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('only exported public products are rendered', () => {
  const fixture = { ...catalog, products: catalog.products.filter(p => p.key !== 'content') };
  fixture.features = [...catalog.features, { key: 'private-only', product: 'private-only' }];
  const text = JSON.stringify(buildSpecs(fixture, copy));
  assert.doesNotMatch(text, /\/tools\/content\//);
  assert.doesNotMatch(text, /private-only/);
});

test('all brick types exist in BlockLibrary manifest', () => {
  const source = readFileSync(resolve(here, '../../../packages/wp-bridge-plugin/includes/Content/BlockLibrary.php'), 'utf8');
  const manifest = source.slice(source.indexOf('public function manifest(): array'), source.indexOf('private function', source.indexOf('public function manifest(): array')));
  const names = new Set([...manifest.matchAll(/array\( 'type' => '([^']+)'/g)].map(m => m[1]));
  assert.ok(names.size > 5);
  names.add('contact_form'); // placeholder: write-pages.php turns it into the form brick
  names.add('trial_form'); // same, for the trial application form
  const walk = node => {
    if (Array.isArray(node)) return node.forEach(walk);
    if (node && typeof node === 'object') {
      if (node.type) assert.ok(names.has(node.type), `unknown brick ${node.type}`);
      Object.values(node).forEach(walk);
    }
  };
  walk(buildSpecs(catalog, copy).pages);
});

test('every link opens in a new tab; the checker catches one that does not', () => {
  const specs = buildSpecs(catalog, copy);
  assert.deepEqual(linksWithoutNewTab(specs.pages), []);
  assert.deepEqual(linksWithoutNewTab([{ type: 'buttons', buttons: [{ text: 'x', link: '/a/' }] }]), ['/a/']);
  assert.deepEqual(linksWithoutNewTab([{ type: 'card', link: '', static: true }]), []);
});

test('colours are palette tokens and every tool has its page', () => {
  const specs = buildSpecs(catalog, copy);
  assert.doesNotMatch(JSON.stringify(specs.pages), /#[0-9A-Fa-f]{6}\b/);
  for (const p of catalog.products) assert.ok(specs.pages.some(x => x.path === `/tools/${p.key}/`), p.key);
  for (const path of ['/', '/tools/', '/services/', '/pricing/', '/about/', '/contact/']) assert.ok(specs.pages.some(x => x.path === path), path);
});

test('pricing examples come from the app price list; a missing or unbillable model stops the build', () => {
  const r = 'X/Replicate';
  const models = [{ value: 'a', label: 'A', vendor: r, usd: 0.003, uses: ['generate'] }, { value: 'b', label: 'B', vendor: r, usd: 0.19, uses: ['generate'] }, { value: 'free', label: 'F', vendor: r, usd: 0, uses: ['generate'] }, { value: 'own', label: 'O', vendor: r, usd: 0.05, uses: ['generate'], operatorOnly: true },
    { value: 'tokens', label: 'T', vendor: 'OpenAI', usd: 0.19, uses: ['generate'] }, { value: 'mp', label: 'M', vendor: r, usd: 0.07, usdPerOutputMp: 0.03, uses: ['generate'] }];
  const credits = usd => Math.max(1, Math.ceil(Number((usd * 32 * 3).toFixed(6))));
  assert.deepEqual(imageExamples(models, credits, { a: '草稿', b: '精修' }), [{ label: '草稿', model: 'A', each: 1, count: 300 }, { label: '精修', model: 'B', each: 19, count: 15 }]);
  for (const bad of ['missing', 'free', 'own', 'tokens', 'mp']) assert.throws(() => imageExamples(models, credits, { [bad]: 'x' }), /Pricing example/);
});

test('a category with only not-yet-open tools offers no trial', () => {
  const specs = buildSpecs(catalog, copy);
  const extra = (copy.extra_tools ?? []).filter(x => x.status);
  assert.ok(extra.length > 0, 'fixture needs a coming-soon tool');
  for (const x of extra) {
    const page = specs.pages.find(p => p.path === `/tools/category/${x.category}/`);
    if (!page) continue;
    assert.doesNotMatch(JSON.stringify(page.blocks), /"link":"\/trial\/"/, x.category);
  }
  const open = specs.pages.find(p => p.path === '/tools/category/design/');
  assert.match(JSON.stringify(open.blocks), /"link":"\/trial\/"/);
});

test('the account page keeps the WooCommerce login and dashboard; the intro is for logged-out visitors only', () => {
  const { account } = buildSpecs(catalog, copy);
  const text = JSON.stringify(account.blocks);
  assert.equal(text.split(ACCOUNT_SHORTCODE).length - 1, 1);
  const shown = account.blocks.map(b => b.options?.show_to ?? 'all');
  assert.deepEqual(shown, ['guests', 'members', 'all']);
  assert.ok(JSON.stringify(account.blocks[0]).includes(copy.account.guest.first_time));
});

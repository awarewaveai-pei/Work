import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSpecs, generate } from './build-specs.mjs';

const here = fileURLToPath(new URL('.', import.meta.url));
const catalog = JSON.parse(readFileSync(resolve(here, '../../../infra/hetzner-phase1-core/apps/next-admin/lib/portal/catalog.json'), 'utf8'));

test('two runs produce identical bytes', () => {
  const dir = mkdtempSync(join(tmpdir(), 'aw-pages-'));
  try {
    const out = join(dir, 'pages.json');
    const first = generate(undefined, out);
    const second = generate(undefined, out);
    assert.equal(second, first);
    assert.equal(readFileSync(out, 'utf8'), readFileSync(join(here, 'pages.json'), 'utf8'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('only exported public products are rendered', () => {
  const fixture = { ...catalog, products: catalog.products.filter(p => p.key !== 'content') };
  fixture.features = [...catalog.features, { key: 'private-only', product: 'private-only' }];
  const text = JSON.stringify(buildSpecs(fixture));
  assert.doesNotMatch(text, /\/tools\/content\//);
  assert.doesNotMatch(text, /private-only/);
});

test('all brick types exist in BlockLibrary manifest', () => {
  const source = readFileSync(resolve(here, '../../../packages/wp-bridge-plugin/includes/Content/BlockLibrary.php'), 'utf8');
  const manifest = source.slice(source.indexOf('public function manifest(): array'), source.indexOf('private function', source.indexOf('public function manifest(): array')));
  const names = new Set([...manifest.matchAll(/array\( 'type' => '([^']+)'/g)].map(m => m[1]));
  assert.ok(names.size > 5);
  const walk = node => {
    if (Array.isArray(node)) return node.forEach(walk);
    if (node && typeof node === 'object') {
      if (node.type) assert.ok(names.has(node.type), `unknown brick ${node.type}`);
      Object.values(node).forEach(walk);
    }
  };
  walk(buildSpecs(catalog));
});

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const catalogFile = resolve(here, '../../../infra/hetzner-phase1-core/apps/next-admin/lib/portal/catalog.json');
const outputFile = resolve(here, 'pages.json');
const sortKey = (a, b) => a.key.localeCompare(b.key, 'en');
const section = (...blocks) => ({ type: 'section', columns: [{ blocks }] });
const card = (title, text, link) => ({ type: 'card', title, text, link });

export function buildSpecs(catalog) {
  if (catalog.schemaVersion !== 1 || !Array.isArray(catalog.products)) throw new Error('Unsupported catalog export');
  // catalog.json is the output of buildCatalogIndex(), whose isPublicProduct filter is the source of truth.
  const products = [...catalog.products].sort(sortKey);
  const keys = new Set();
  const categories = new Map();
  for (const product of products) {
    if (!/^[a-z0-9-]+$/.test(product.key) || keys.has(product.key)) throw new Error(`Invalid product key: ${product.key}`);
    keys.add(product.key);
    if (!/^[a-z0-9-]+$/.test(product.category) || !product.categoryName) throw new Error(`Invalid category: ${product.key}`);
    if (categories.has(product.category) && categories.get(product.category) !== product.categoryName) throw new Error(`Conflicting category name: ${product.category}`);
    categories.set(product.category, product.categoryName);
  }
  const categoryEntries = [...categories].sort(([a], [b]) => a.localeCompare(b, 'en'));
  const pages = [
    { path: '/tools/', title: '工具', blocks: [section({ type: 'heading', text: '所有工具', level: 1 }, { type: 'paragraph', text: '選擇適合你的工具。' }, ...products.map(p => card(p.name, p.blurb, `/tools/${p.key}/`)))] },
    { path: '/tools/category/', title: '工具分類', blocks: [section({ type: 'heading', text: '工具分類', level: 1 }, ...categoryEntries.map(([key, name]) => card(name, `查看${name}工具`, `/tools/category/${key}/`)))] },
  ];
  for (const [key, name] of categoryEntries) {
    pages.push({ path: `/tools/category/${key}/`, title: name, blocks: [section({ type: 'heading', text: name, level: 1 }, ...products.filter(p => p.category === key).map(p => card(p.name, p.blurb, `/tools/${p.key}/`)))] });
  }
  for (const product of products) {
    pages.push({ path: `/tools/${product.key}/`, title: product.name, blocks: [section({ type: 'heading', text: product.name, level: 1 }, { type: 'paragraph', text: product.blurb }, { type: 'buttons', buttons: [{ text: '開始使用', link: '/my-account/' }] })] });
  }
  return { pages };
}

export function generate(catalogPath = catalogFile, targetPath = outputFile) {
  const result = JSON.stringify(buildSpecs(JSON.parse(readFileSync(catalogPath, 'utf8'))), null, 2) + '\n';
  writeFileSync(targetPath, result, 'utf8');
  return result;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) generate();

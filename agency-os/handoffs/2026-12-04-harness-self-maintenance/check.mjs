// 監工台的閘：共用規則在 scripts/supervisor-kit/check.mjs；這裡加：規則表等於 rules.manifest.json 的名單、資料與頁面不含色碼、不用下拉。任何一條破了 exit 1。
//   node check.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { checkCommon, report } from '../../../scripts/supervisor-kit/check.mjs';
import { META, NOW, STEPS, OPEN, COPY, SAFE, RULES } from './data.mjs';
import { render } from './build.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const errors = checkCommon({ here, STEPS, OPEN, NOW, COPY, render, fields: ['code'] });
const fail = (m) => errors.push(m);

// 規則表不能和真正的名單走散：多一條、少一條都擋
const manifest = JSON.parse(readFileSync(path.join(here, '../../..', META.manifest), 'utf8'));
const real = new Set(Object.values(manifest.events).flat().flatMap((g) => g.rules));
const listed = new Set(RULES.map((r) => r.name));
if (listed.size !== RULES.length) fail('規則表有重複');
for (const n of real) if (!listed.has(n)) fail(`規則表少了 ${n}`);
for (const n of listed) if (!real.has(n)) fail(`規則表多了 ${n}（名單裡沒有）`);
for (const r of RULES) if (!r.plain) fail(`規則 ${r.name}: 缺說明`);
if (!SAFE.length) fail('缺還原說明');

const HEX = /#[0-9a-fA-F]{3,8}\b/;
const strip = (s) => s.replace(/<style>[\s\S]*?<\/style>/g, '').replace(/href="#[\w-]+"/g, '').replace(/&#\d+;/g, '');
const src = readFileSync(path.join(here, 'data.mjs'), 'utf8');
if (HEX.test(src)) fail('data.mjs 含色碼');
for (const m of src.matchAll(/(?<!\\)\\(?![\\'n])/g)) fail(`data.mjs 第 ${src.slice(0, m.index).split('\n').length} 行有單一反斜線`);
if (HEX.test(strip(render()))) fail('頁面內容含色碼');
if (/<select|<option/i.test(render())) fail('頁面使用了下拉');

report(errors, `ok: ${STEPS.length} steps, ${RULES.length} rules, ${OPEN.length} open, page fresh`);

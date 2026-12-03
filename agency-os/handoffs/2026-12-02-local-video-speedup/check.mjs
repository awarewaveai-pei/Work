// 監工台的閘：共用規則在 scripts/supervisor-kit/check.mjs；這裡加：每列測試結果指向存在的步驟且欄位齊、資料與頁面不含色碼、不用下拉。任何一條破了 exit 1。
//   node check.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { checkCommon, report } from '../../../scripts/supervisor-kit/check.mjs';
import { NOW, STEPS, OPEN, COPY, RESULTS, SAFE, RISKS } from './data.mjs';
import { render } from './build.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const errors = checkCommon({ here, STEPS, OPEN, NOW, COPY, render, fields: ['code'] });
const fail = (m) => errors.push(m);

const codes = new Set(STEPS.map((s) => s.code));
RESULTS.forEach((r, i) => {
  if (!codes.has(r.code)) fail(`結果 ${i + 1}: 步驟 ${r.code} 不存在`);
  for (const k of ['what', 'before', 'after', 'quality', 'verdict']) if (!r[k]) fail(`結果 ${i + 1}: 缺 ${k}`);
});
// 完成的步驟必須至少有一列結果（結果只寫在這頁）
for (const s of STEPS) if (s.status === 'done' && !RESULTS.some((r) => r.code === s.code)) fail(`${s.code}: 完成了但測試結果沒有它`);
if (!SAFE.length) fail('缺還原說明');
for (const r of RISKS) {
  if (!codes.has(r.card)) fail(`風險 ${r.card}: 步驟不存在`);
  if (!r.risk || !(r.act || '').trim()) fail(`風險 ${r.card}: 缺描述或處置`);
}

const HEX = /#[0-9a-fA-F]{3,8}\b/;
const strip = (s) => s.replace(/<style>[\s\S]*?<\/style>/g, '').replace(/href="#[\w-]+"/g, '').replace(/&#\d+;/g, '');
const src = readFileSync(path.join(here, 'data.mjs'), 'utf8');
if (HEX.test(src)) fail('data.mjs 含色碼');
// Windows 路徑要寫 \\：單一反斜線在 JS 字串裡會被吃掉（D:\AI\bench 顯示成 D:AIench，2026-12-03 修過 22 處）
for (const m of src.matchAll(/(?<!\\)\\(?![\\'n])/g)) fail(`data.mjs 第 ${src.slice(0, m.index).split('\n').length} 行有單一反斜線`);
if (HEX.test(strip(render()))) fail('頁面內容含色碼');
if (/<select|<option/i.test(render())) fail('頁面使用了下拉');

report(errors, `ok: ${STEPS.length} steps, ${RESULTS.length} result rows, ${OPEN.length} open, page fresh`);

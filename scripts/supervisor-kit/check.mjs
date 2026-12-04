// 監工台共用的閘；各監工台的 check.mjs 加自己的跨檔綁定後呼叫 report()。
import { readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { key, MANUAL_LABEL } from './build.mjs';

// ── done 的驗證（唯一定義處）─────────────────────────────────────────────
// 「卡」＝沒有 items 的步驟，或步驟底下的每個 item。新標 done 的卡必須有其一：
//   data.mjs 寫  verify: { cmd: '<在 repo 根目錄跑、成功 exit 0 的指令>' }
//     然後跑     node scripts/supervisor-kit/check.mjs verify <監工台資料夾> [卡代號…]
//     結果 { cmd, ranAt, exit } 寫進該資料夾的 verify-results.json（只由這支寫，不手填；data.mjs 不寫 ranAt/exit）
//   data.mjs 寫  verify: { manual: '<為什麼只能人工驗：要主機、要付費…>' }  頁面標「人工驗證」
// 舊卡不回改：verify-baseline.json 是這條規則上線當天已 done 的卡（資料夾名 → 卡代號），只減不增。
const RESULTS = 'verify-results.json';
const BASELINE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'verify-baseline.json');
const readJson = (f) => (existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : {});
const cards = (STEPS) => STEPS.flatMap((s) => (s.items ? s.items.map((it) => ({ id: String(it.id), card: it })) : [{ id: String(key(s)), card: s }]));

function checkVerify(here, STEPS, page, fail) {
  const old = new Set(readJson(BASELINE)[path.basename(here)] || []);
  const results = readJson(path.join(here, RESULTS));
  for (const { id, card } of cards(STEPS)) {
    const v = card.verify;
    if (v && ('ranAt' in v || 'exit' in v)) fail(`${id}: ranAt/exit 不能寫在 data.mjs，由 kit 執行後寫進 ${RESULTS}`);
    if (card.status !== 'done') {
      // 重開的舊卡之後再標 done 就是「新標」的，豁免要拿掉
      if (old.has(id)) fail(`${id}: 舊卡重開了，把它從 scripts/supervisor-kit/verify-baseline.json 拿掉`);
      continue;
    }
    if (v?.manual?.trim()) {
      if (!page.includes(MANUAL_LABEL)) fail(`${id}: 人工驗證的卡，頁面上沒有標「${MANUAL_LABEL}」`);
      continue;
    }
    if (old.has(id)) continue;
    if (!v?.cmd?.trim()) { fail(`${id}: done 沒有 verify（{ cmd } 或 { manual }）`); continue; }
    const r = results[id];
    if (!r || r.cmd !== v.cmd || !r.ranAt) fail(`${id}: verify.cmd 還沒跑過：node scripts/supervisor-kit/check.mjs verify <監工台資料夾> ${id}`);
    else if (r.exit !== 0) fail(`${id}: verify.cmd 上次 exit ${r.exit}`);
  }
}

// 執行 verify.cmd 並記錄。沒給卡代號＝所有有 cmd 但還沒有通過紀錄的卡。回傳 process exit code。
async function runVerify(dir, ids) {
  const here = path.resolve(dir);
  const { STEPS } = await import(pathToFileURL(path.join(here, 'data.mjs')).href);
  const git = spawnSync('git', ['rev-parse', '--show-toplevel'], { cwd: here, encoding: 'utf8' });
  const cwd = git.status === 0 ? git.stdout.trim() : path.dirname(here);
  const file = path.join(here, RESULTS);
  const results = readJson(file);
  const all = cards(STEPS).filter((c) => c.card.verify?.cmd);
  const unknown = ids.filter((i) => !all.some((c) => c.id === i));
  if (unknown.length) { console.error(`沒有 verify.cmd 的卡代號：${unknown.join(', ')}`); return 1; }
  const todo = all.filter((c) => (ids.length ? ids.includes(c.id) : !(results[c.id]?.cmd === c.card.verify.cmd && results[c.id]?.exit === 0)));
  let bad = 0;
  for (const { id, card } of todo) {
    console.log(`== ${id}: ${card.verify.cmd}`);
    const r = spawnSync(card.verify.cmd, { cwd, shell: true, stdio: 'inherit', timeout: 600000 });
    const exit = r.status ?? 1; // 逾時或被中止＝失敗
    results[id] = { cmd: card.verify.cmd, ranAt: new Date().toISOString(), exit };
    writeFileSync(file, `${JSON.stringify(results, null, 2)}\n`, 'utf8');
    console.log(`== ${id}: exit ${exit}`);
    if (exit !== 0) bad += 1;
  }
  console.log(`跑了 ${todo.length} 張，失敗 ${bad} 張`);
  return bad ? 1 : 0;
}

// sha256 of data.mjs with CRLF folded to LF (a Windows checkout hashes the same); scripts/systems-migrate-supervisor.mjs prints it.
export const dataSha256 = (here) => createHash('sha256').update(readFileSync(path.join(here, 'data.mjs'), 'utf8').replace(/\r\n/g, '\n')).digest('hex');

// fields：該頁每步另外必填的欄位。回傳錯誤字串陣列。
export function checkCommon({ here, STEPS, OPEN, NOW = [], COPY, render, fields = [] }) {
  const errors = [];
  const fail = (m) => errors.push(m);
  // 0. 已切到 /ops/systems 的頁：FROZEN.json {sha256} 存在 → data.mjs 唯讀（比內容指紋，已 commit 的改動也擋）
  const frozen = path.join(here, 'FROZEN.json');
  if (existsSync(frozen) && JSON.parse(readFileSync(frozen, 'utf8')).sha256 !== dataSha256(here)) {
    fail('已移到 /ops/systems：data.mjs 不能再改，進度改由 commit 自動進總控頁');
  }
  const byKey = new Map(STEPS.map((s) => [key(s), s]));
  if (byKey.size !== STEPS.length) fail('步驟鍵重複');

  // 1. 編號 1..n 連續；欄位齊；done 必有 commit；depends 指向更前面的步驟；執行卡檔存在
  STEPS.forEach((s, i) => {
    const id = key(s);
    if (s.n !== i + 1) fail(`${id}: 編號不連續`);
    for (const k of ['plain', 'title', 'gate', 'risk', 'model', 'status', ...fields]) if (!s[k]) fail(`${id}: 缺 ${k}`);
    if (!['not_started', 'in_progress', 'done'].includes(s.status)) fail(`${id}: status ${s.status}`);
    if (s.status === 'done' && !/^[0-9a-f]{9,}$/.test(s.commit || '')) fail(`${id}: done 沒有 commit`);
    for (const d of s.depends || []) if (!byKey.has(d) || !(byKey.get(d).n < s.n)) fail(`${id}: depends ${d} 不在前面`);
    if (s.card && !existsSync(path.join(here, s.card))) fail(`${id}: 執行卡 ${s.card} 不存在`);
  });

  // 1b. 選用的 items：id 不重複；status 只有 done／todo；done 必有 commit；步驟狀態跟 items 一致
  const itemIds = new Set();
  for (const s of STEPS) {
    if (!s.items) continue;
    const id = key(s);
    for (const it of s.items) {
      if (itemIds.has(it.id)) fail(`${id}: 工作項 ${it.id} 重複`);
      itemIds.add(it.id);
      if (!it.plain) fail(`${it.id}: 缺 plain`);
      if (!['done', 'todo'].includes(it.status)) fail(`${it.id}: status ${it.status}`);
      if (it.status === 'done' && !/^[0-9a-f]{9,}$/.test(it.commit || '')) fail(`${it.id}: done 沒有 commit`);
    }
    const n = s.items.filter((it) => it.status === 'done').length;
    const want = n === 0 ? 'not_started' : n === s.items.length ? 'done' : 'in_progress';
    if (s.status !== want) fail(`${id}: 工作項 ${n}/${s.items.length} 完成，status 應為 ${want}，寫的是 ${s.status}`);
  }

  // 2. 待決每條指向存在的步驟，且那步的 before 寫了「待決 n」；before 不得寫不存在的待決
  for (const o of OPEN) {
    const s = byKey.get(o.before);
    if (!s) fail(`待決 ${o.n}: before=${o.before} 不存在`);
    else if (!(s.before || '').includes(`待決 ${o.n}`)) fail(`待決 ${o.n}: ${key(s)}.before 沒寫「待決 ${o.n}」`);
  }
  for (const s of STEPS) for (const m of (s.before || '').matchAll(/待決 (\d+)/g)) if (!OPEN.some((o) => o.n === +m[1])) fail(`${key(s)}: 寫了不存在的待決 ${m[1]}`);

  // 3. 現況只有 yes／no
  for (const r of NOW) if (!['yes', 'no'].includes(r.state)) fail(`NOW ${r.what}: state ${r.state}`);
  if (!COPY || !COPY.nav) fail('缺 COPY.nav');

  // 4. 頁面是最新產物（沒有手改 html）
  const file = path.join(here, 'supervisor.html');
  const page = existsSync(file) ? readFileSync(file, 'utf8') : '';
  if (page !== render()) fail('supervisor.html 不是 build.mjs 的最新產物：跑 node build.mjs');

  // 5. 數字只能來自資料：拿掉 <span data-computed>…</span> 後，「N 種／項／張／則／N／M」不得再出現
  const stripped = page.replace(/<style>[\s\S]*?<\/style>/, '').replace(/<span data-computed>[^<]*<\/span>/g, '');
  for (const m of stripped.matchAll(/\d+\s*(種|項|張|則|／\s*\d)/g)) fail(`手打數字：${m[0]}`);

  checkVerify(here, STEPS, page, fail);

  // 6. 頁面不用「我們」（操作者 2026-10-16）
  if (/我們/.test(page)) fail('頁面出現「我們」');
  return errors;
}

export function report(errors, ok) {
  if (errors.length) { console.error(errors.map((e) => 'FAIL ' + e).join('\n')); process.exit(1); }
  console.log(ok);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [mode, dir, ...ids] = process.argv.slice(2);
  if (mode !== 'verify' || !dir) { console.error('用法：node check.mjs verify <監工台資料夾> [卡代號…]'); process.exit(2); }
  runVerify(dir, ids).then((code) => process.exit(code));
}

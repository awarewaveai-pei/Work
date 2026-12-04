#!/usr/bin/env node
// Turns the hook runner's rule log (~/.claude/rule-log/<UTC date>.tsv, see runner.js writeRuleLog) into
// rule-hits.json for the harness self-maintenance supervisor page. Run by AO-CLOSE.
//
//   node scripts/gen-rule-hits.mjs [--log-dir DIR]
//
// rules: every rule in rules.manifest.json. hits = block + warn lines; last = UTC date of the latest one;
// firstLog = UTC date the rule first appears in the log (null = never ran).
// candidates: hits 0 and its own firstLog >= 180 days old. A never-run rule has no record yet (it may be new), so
// it is not a candidate; it shows as firstLog null.
// No log lines (another machine, a container) = leave the existing file alone rather than write all zeros.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const CANDIDATE_DAYS = 180;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const i = process.argv.indexOf('--log-dir');
const logDir = i > 0 ? process.argv[i + 1] : path.join(os.homedir(), '.claude', 'rule-log');
const out = path.join(root, 'agency-os', 'handoffs', '2026-12-04-harness-self-maintenance', 'rule-hits.json');

const manifest = JSON.parse(fs.readFileSync(path.join(root, 'mcp', 'claude-userlevel', 'hooks', 'rules.manifest.json'), 'utf8'));
const names = [...new Set(Object.values(manifest.events).flat().flatMap((g) => g.rules))];
const rules = Object.fromEntries(names.map((n) => [n, { hits: 0, last: null, firstLog: null }]));

let oldest = null;
const files = fs.existsSync(logDir) ? fs.readdirSync(logDir).filter((f) => f.endsWith('.tsv')).sort() : [];
for (const file of files) {
  for (const line of fs.readFileSync(path.join(logDir, file), 'utf8').split('\n')) {
    const [time, name, , result] = line.trimEnd().split('\t');
    if (!result) continue; // blank or torn line
    const day = time.slice(0, 10);
    if (!oldest || day < oldest) oldest = day;
    if (!Object.hasOwn(rules, name)) continue;
    const r = rules[name];
    if (!r.firstLog || day < r.firstLog) r.firstLog = day;
    if (result !== 'block' && result !== 'warn') continue;
    r.hits += 1;
    if (!r.last || day > r.last) r.last = day;
  }
}

if (!oldest) {
  console.log(`gen-rule-hits: no log lines in ${logDir}; ${path.relative(root, out)} left unchanged`);
  process.exit(0);
}

const cutoff = new Date(Date.now() - CANDIDATE_DAYS * 86400000).toISOString().slice(0, 10);
const candidates = names.filter((n) => rules[n].hits === 0 && rules[n].firstLog !== null && rules[n].firstLog <= cutoff);

fs.writeFileSync(out, `${JSON.stringify({ rules, candidates }, null, 2)}\n`, 'utf8');
console.log(`gen-rule-hits: ${names.length} rules, ${candidates.length} candidates -> ${path.relative(root, out)}`);

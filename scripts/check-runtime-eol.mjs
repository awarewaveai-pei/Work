#!/usr/bin/env node
// Runtime end-of-life list (card D2, agency-os/handoffs/2026-12-04-harness-self-maintenance).
// Reads the deployed Dockerfiles / compose files named in scripts/runtime-eol-sources.json, maps each image to an
// endoflife.date product + cycle, and marks a row red when its official end of life is within warnDays (or past).
// A row that cannot be dated is "nodata" and says why -- never green (it keeps the smoke check yellow). Dependabot (D1) owns version bumps; this owns dates.
//
//   node scripts/check-runtime-eol.mjs [--root DIR] [--today YYYY-MM-DD] [--write] [--json]
//     --write  agency-os/reports/status/runtime-eol-LATEST.{md,json}
//     --json   print the summary JSON (check-smoke-tests.ps1 reads it); otherwise the markdown table
// API answers are cached in agency-os/.agency-state/eol-cache/ (git-ignored); a failed fetch falls back to a cache at
// most CACHE_MAX_DAYS old, else the product's rows are "api_error" (the smoke check treats that as no measurement).
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const CACHE_MAX_DAYS = 14;
const DAY = 86400000;

/** Image references in a Dockerfile: FROM lines, ARG defaults resolved, earlier stage names skipped. */
export function dockerfileImages(text) {
  const args = {};
  const stages = new Set();
  const out = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    const arg = /^ARG\s+([A-Za-z_][A-Za-z0-9_]*)=(\S+)/i.exec(line);
    if (arg) { args[arg[1]] = arg[2].replace(/^["']|["']$/g, ""); continue; }
    const from = /^FROM\s+(?:--\S+\s+)*(\S+)(?:\s+AS\s+(\S+))?/i.exec(line);
    if (!from) continue;
    const ref = from[1].replace(/\$\{([A-Za-z_][A-Za-z0-9_]*)\}|\$([A-Za-z_][A-Za-z0-9_]*)/g, (m, a, b) => args[a || b] ?? m);
    if (!stages.has(ref.toLowerCase()) && ref.toLowerCase() !== "scratch") out.push(ref);
    if (from[2]) stages.add(from[2].toLowerCase());
  }
  return out;
}

/** image: values of a compose file (plain line scan: these files keep one image: per line). */
export function composeImages(text) {
  const out = [];
  for (const raw of text.split(/\r?\n/)) {
    const m = /^\s*image:\s*["']?([^"'\s#]+)/.exec(raw);
    if (m) out.push(m[1]);
  }
  return out;
}

/** "reg/name:tag@sha256:..." -> {image, tag}; ${VAR:-default} -> default; ${VAR} without default -> unresolved. */
export function splitRef(ref) {
  let r = ref.replace(/\$\{[A-Za-z_][A-Za-z0-9_]*:?-([^}]*)\}/g, "$1");
  const unresolved = /\$\{?[A-Za-z_]/.test(r);
  r = r.replace(/@sha256:[0-9a-f]+$/, "");
  const slash = r.lastIndexOf("/");
  const colon = r.lastIndexOf(":");
  const hasTag = colon > slash;
  return { image: hasTag ? r.slice(0, colon) : r, tag: hasTag ? r.slice(colon + 1) : "", unresolved };
}

/** -> {kind: runtime|self|vendor|unclassified, product?, version?, reason?} */
export function classify(ref, cfg) {
  const { image, tag, unresolved } = splitRef(ref);
  const bare = image.replace(/^docker\.io\/(library\/)?/, "");
  // own images first: lobster-phase1-wordpress must not read as the php rule's "*-wordpress"
  if (cfg.self && new RegExp(cfg.self.image).test(bare)) return { kind: "self", reason: cfg.self.reason };
  for (const rule of cfg.runtimes) {
    if (!new RegExp(rule.image).test(bare)) continue;
    if (unresolved) return { kind: "runtime", product: rule.product, version: null, reason: `版本是未展開的變數（${ref}）` };
    const m = new RegExp(rule.tag).exec(tag);
    if (!m) return { kind: "runtime", product: rule.product, version: null, reason: `浮動 tag「${tag || "(無)"}」看不出版本` };
    return { kind: "runtime", product: rule.product, version: m[1], codename: Boolean(rule.codename) };
  }
  for (const v of cfg.vendor || []) if (new RegExp(v.image).test(bare)) return { kind: "vendor", reason: v.reason };
  return { kind: "unclassified" };
}

/** The endoflife.date cycle a version means: exact, then shorter prefixes; a bare major ("7") on a product whose
 *  cycles are "7.4"/"7.2" is the newest of them (a floating major tag resolves to the newest release). */
export function findCycle(cycles, version, codename = false) {
  if (codename) {
    const v = version.toLowerCase();
    return cycles.find((c) => String(c.codename || "").toLowerCase().split(/\s+/)[0] === v) || null;
  }
  const parts = version.split(".");
  for (let n = parts.length; n >= 1; n--) {
    const want = parts.slice(0, n).join(".");
    const hit = cycles.find((c) => String(c.cycle) === want);
    if (hit) return hit;
  }
  const within = cycles.filter((c) => String(c.cycle).startsWith(parts[0] + "."));
  if (!within.length) return null;
  return within.sort((a, b) => String(b.releaseDate || "").localeCompare(String(a.releaseDate || "")))[0];
}

/** eol field -> {status, eol, days}: true = already ended; false = endoflife.date says the line is still supported
 *  with no end announced (a real answer, so ok); a date = compare with today; anything else (missing, unparseable)
 *  = nodata, never ok. */
export function judge(cycle, today, warnDays) {
  if (cycle.eol === true) return { status: "red", eol: "已結束", days: null };
  if (cycle.eol === false) return { status: "ok", eol: "仍支援，未公布到期日", days: null };
  const days = typeof cycle.eol === "string" && /^\d{4}-\d{2}-\d{2}$/.test(cycle.eol)
    ? Math.round((Date.parse(cycle.eol + "T00:00:00Z") - Date.parse(today + "T00:00:00Z")) / DAY) : NaN;
  if (!Number.isFinite(days)) return { status: "nodata", eol: String(cycle.eol ?? ""), days: null };
  return { status: days <= warnDays ? "red" : "ok", eol: cycle.eol, days };
}

/** Unique temp name: two sessions may run smoke at once (AGENTS.md section 5) and must not rename each other's file. */
const tmpName = (path) => `${path}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;

async function fetchCycles(product, cacheDir, now) {
  const cachePath = join(cacheDir, `${product}.json`);
  try {
    const res = await fetch(`https://endoflife.date/api/${product}.json`, { signal: AbortSignal.timeout(15000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = await res.json();
    if (!Array.isArray(body)) throw new Error("not a list");
    mkdirSync(cacheDir, { recursive: true });
    const tmp = tmpName(cachePath);
    writeFileSync(tmp, JSON.stringify(body));
    renameSync(tmp, cachePath);
    return { cycles: body };
  } catch (err) {
    if (existsSync(cachePath)) {
      const ageDays = Math.floor((now - statSync(cachePath).mtimeMs) / DAY);
      if (ageDays <= CACHE_MAX_DAYS) {
        try { return { cycles: JSON.parse(readFileSync(cachePath, "utf8")), note: `API 失敗，用 ${ageDays} 天前的快取` }; } catch { /* fall through */ }
      }
    }
    return { error: String(err.message || err) };
  }
}

// previous = the last runtime-eol-LATEST.json. When a product cannot be read now, its red rows from last time are kept
// (note says so): a red line must not lose its B1 age because the API was down -- no measurement is not a recovery.
export async function run({ root, today, fetcher = fetchCycles, now = Date.now(), previous = null }) {
  const cfg = JSON.parse(readFileSync(join(root, "scripts", "runtime-eol-sources.json"), "utf8"));
  const refs = [];   // {ref, source}
  const missing = [];
  for (const f of cfg.dockerfiles) {
    const p = join(root, f);
    if (!existsSync(p)) { missing.push(f); continue; }
    for (const ref of dockerfileImages(readFileSync(p, "utf8"))) refs.push({ ref, source: f });
  }
  for (const f of cfg.compose) {
    const p = join(root, f);
    if (!existsSync(p)) { missing.push(f); continue; }
    for (const ref of composeImages(readFileSync(p, "utf8"))) refs.push({ ref, source: f });
  }

  const rows = new Map();   // key -> row
  const other = { self: new Set(), vendor: new Map(), unclassified: new Map() };
  for (const { ref, source } of refs) {
    const c = classify(ref, cfg);
    if (c.kind === "self") { other.self.add(splitRef(ref).image); continue; }
    if (c.kind === "vendor") { other.vendor.set(splitRef(ref).image, c.reason); continue; }
    if (c.kind === "unclassified") { (other.unclassified.get(ref) || other.unclassified.set(ref, []).get(ref)).push(source); continue; }
    const key = c.version ? `${c.product}_${c.version}` : `${c.product}_${ref}`;
    const row = rows.get(key) || { key, product: c.product, version: c.version, codename: c.codename, images: new Set(), sources: new Set(), reason: c.reason };
    row.images.add(ref.replace(/@sha256:[0-9a-f]+$/, ""));
    row.sources.add(source);
    rows.set(key, row);
  }

  const cacheDir = join(root, "agency-os", ".agency-state", "eol-cache");
  const products = [...new Set([...rows.values()].filter((r) => r.version).map((r) => r.product))];
  const api = {};
  await Promise.all(products.map(async (p) => { api[p] = await fetcher(p, cacheDir, now); }));

  // One row per resolved release line: mariadb:11 and mariadb:11.8.8 are both 11.8. The key is what B1's red age
  // and red-acceptances.json name (smoke:eol_<product>_<cycle>), so it must not depend on how a tag was spelled.
  const byKey = new Map();
  const failed = new Set(products.filter((p) => api[p].error));
  for (const r of (previous && Array.isArray(previous.rows) ? previous.rows : [])) {
    if (r.status !== "red" || !failed.has(r.product)) continue;
    byKey.set(r.key, { ...r, carried: true, images: new Set(r.images || []), sources: new Set(r.sources || []), note: "沿用上次結果：endoflife.date 這次讀不到" });
  }
  const put = (key, fields, row) => {
    const prev = byKey.get(key);
    if (prev) { row.images.forEach((i) => prev.images.add(i)); row.sources.forEach((s) => prev.sources.add(s)); return; }
    byKey.set(key, { key, product: row.product, version: row.version, images: new Set(row.images), sources: new Set(row.sources), ...fields });
  };
  for (const row of rows.values()) {
    if (!row.version) { put(row.key, { status: "nodata", note: row.reason }, row); continue; }
    const a = api[row.product];
    if (a.error) { put(row.key, { status: "api_error", note: `endoflife.date 讀不到：${a.error}` }, row); continue; }
    const cycle = findCycle(a.cycles, row.version, row.codename);
    if (!cycle) { put(row.key, { status: "nodata", note: `endoflife.date 沒有 ${row.product} ${row.version} 這個版本線` }, row); continue; }
    const j = judge(cycle, today, cfg.warnDays);
    if (j.status === "nodata") { put(row.key, { status: "nodata", note: `endoflife.date 的到期欄位看不懂（${j.eol}）` }, row); continue; }
    put(`${row.product}_${cycle.cycle}`, { version: String(cycle.cycle), cycle: String(cycle.cycle), status: j.status, eol: j.eol, days: j.days, note: a.note || "" }, row);
  }
  const out = [...byKey.values()].map((r) => ({ ...r, images: [...r.images].sort(), sources: [...r.sources].sort() }));
  const order = { red: 0, api_error: 1, nodata: 2, ok: 3 };
  out.sort((x, y) => order[x.status] - order[y.status] || (x.days ?? 1e9) - (y.days ?? 1e9) || x.key.localeCompare(y.key));
  // Detector contract (scripts/lib/_detector-contract.ps1, audited by scripts/audit-detector-contract.ps1): overall,
  // measured = rows dated from this run's API answers (carried rows are not a measurement), generated_utc; a PASS that
  // measured nothing is stored as UNKNOWN, as Write-DetectorArtifact does.
  const measured = out.filter((r) => (r.status === "red" || r.status === "ok") && !r.carried).length;
  let overall = out.some((r) => r.status === "red") ? "FAIL"
    : failed.size || other.unclassified.size || missing.length || out.some((r) => r.status === "nodata") ? "WARN" : "PASS";
  const downgraded = measured <= 0 && overall === "PASS";
  if (downgraded) overall = "UNKNOWN";
  return {
    overall,
    measured,
    generated_utc: new Date(now).toISOString().replace(/\.\d{3}Z$/, "Z"),
    ...(downgraded ? { downgraded_from: "PASS" } : {}),
    today,
    warnDays: cfg.warnDays,
    rows: out,
    red: out.filter((r) => r.status === "red"),
    apiErrors: [...failed].sort(),
    nodata: out.filter((r) => r.status === "nodata").length,
    // runtime rows with no date (floating tag, unresolved variable, unknown line): named, so the smoke check is not green
    nodataKeys: out.filter((r) => r.status === "nodata").map((r) => r.key),
    ok: out.filter((r) => r.status === "ok").length,
    unclassified: [...other.unclassified].map(([ref, sources]) => ({ ref, sources })),
    missingSources: missing,
    self: [...other.self].sort(),
    vendor: [...other.vendor].map(([image, reason]) => ({ image, reason })).sort((a, b) => a.image.localeCompare(b.image)),
  };
}

const STATUS = { red: "🔴 紅", api_error: "⚠ 讀不到", nodata: "— 無到期資料", ok: "綠" };

export function markdown(r) {
  const L = [];
  L.push("# 執行環境到期清單（runtime EOL）", "");
  L.push(`- 產生：${r.generated_utc}（今天 ${r.today}）；判定 ${r.overall}，這次實際查到日期的 ${r.measured} 列；離官方到期 ≤ ${r.warnDays} 天亮紅`);
  L.push(`- 來源：scripts/runtime-eol-sources.json 列的 Dockerfile／compose；到期日 = endoflife.date API`);
  L.push(`- 紅 ${r.red.length}／讀不到 ${r.apiErrors.length}／無到期資料 ${r.nodata}／綠 ${r.ok}／未分類映像 ${r.unclassified.length}`, "");
  L.push("| 狀態 | 產品 | 版本線 | 官方到期 | 剩餘天數 | 映像 | 出現在 | 備註 |", "|---|---|---|---|---|---|---|---|");
  for (const x of r.rows) {
    L.push(`| ${STATUS[x.status]} | ${x.product} | ${x.cycle ?? x.version ?? "?"} | ${x.eol ?? ""} | ${x.days ?? ""} | ${x.images.map((i) => "`" + i + "`").join("<br>")} | ${x.sources.join("<br>")} | ${x.note || ""} |`);
  }
  if (r.unclassified.length) {
    L.push("", "## 未分類映像（請在 scripts/runtime-eol-sources.json 加規則）", "");
    for (const u of r.unclassified) L.push(`- \`${u.ref}\` — ${u.sources.join(", ")}`);
  }
  if (r.missingSources.length) {
    L.push("", "## 設定裡列了但檔案不存在", "");
    for (const m of r.missingSources) L.push(`- ${m}`);
  }
  L.push("", "## 無到期資料：應用程式映像（不是執行環境，版本交給 Dependabot／手動升級）", "");
  for (const v of r.vendor) L.push(`- \`${v.image}\` — ${v.reason}`);
  L.push("", `自建映像（執行環境看它的 Dockerfile 列）：${r.self.map((s) => "`" + s + "`").join("、")}`, "");
  return L.join("\n");
}

async function main(argv) {
  const opt = { root: resolve(dirname(fileURLToPath(import.meta.url)), ".."), today: null, write: false, json: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--root") opt.root = resolve(argv[++i]);
    else if (a === "--today") opt.today = argv[++i];
    else if (a === "--write") opt.write = true;
    else if (a === "--json") opt.json = true;
    else { process.stderr.write(`unknown argument: ${a}\n`); return 2; }
  }
  // Asia/Taipei calendar day, as B1's red age (red-age.ts) counts days.
  const today = opt.today || new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
  const latestJson = join(opt.root, "agency-os", "reports", "status", "runtime-eol-LATEST.json");
  let previous = null;
  try { previous = JSON.parse(readFileSync(latestJson, "utf8")); } catch { /* first run or unreadable: nothing to carry */ }
  const r = await run({ root: opt.root, today, previous });
  if (opt.write) {
    const dir = join(opt.root, "agency-os", "reports", "status");
    for (const [name, body] of [["runtime-eol-LATEST.md", markdown(r) + "\n"], ["runtime-eol-LATEST.json", JSON.stringify(r, null, 1) + "\n"]]) {
      const tmp = tmpName(join(dir, name));
      writeFileSync(tmp, body, "utf8");
      renameSync(tmp, join(dir, name));
    }
  }
  process.stdout.write(opt.json ? JSON.stringify(r) + "\n" : markdown(r) + "\n");
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then((c) => process.exit(c), (e) => { process.stderr.write(`${e.stack || e}\n`); process.exit(1); });
}

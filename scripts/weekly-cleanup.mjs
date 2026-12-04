#!/usr/bin/env node
// Weekly cleanup (.github/workflows/weekly-code-cleanup.yml): delete unused imports in ONE directory of next-admin.
// Detector and fix are both the TypeScript compiler's own ("unusedIdentifier_deleteImports") -- no AI, no judgment.
//   node scripts/weekly-cleanup.mjs [--apply] [--app <dir>] [--skip <dir>[,<dir>]]
// Dry run by default. Prints `dir=<d>` + the files, or `dir=` when there is nothing to clean. Needs the app's
// node_modules. A file is left alone when the fix would drop the last value import of a module: that removes the
// module's side effects, which the type checker cannot see.
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const MAX_FILES = 5;
const args = process.argv.slice(2);
const opt = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : "");
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const app = path.resolve(opt("--app") || path.join(root, "lobster-factory/infra/hetzner-phase1-core/apps/next-admin"));
const skip = new Set(opt("--skip").split(",").filter(Boolean));
const ts = createRequire(path.join(app, "package.json"))("typescript");

const config = ts.readConfigFile(path.join(app, "tsconfig.json"), ts.sys.readFile);
if (config.error) throw new Error(ts.flattenDiagnosticMessageText(config.error.messageText, "\n"));
const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, app, { noUnusedLocals: true });
const service = ts.createLanguageService({
  getCompilationSettings: () => parsed.options,
  getScriptFileNames: () => parsed.fileNames,
  getScriptVersion: () => "0",
  getScriptSnapshot: (f) => (fs.existsSync(f) ? ts.ScriptSnapshot.fromString(fs.readFileSync(f, "utf8")) : undefined),
  getCurrentDirectory: () => app,
  getDefaultLibFileName: (o) => ts.getDefaultLibFilePath(o),
  fileExists: ts.sys.fileExists,
  readFile: ts.sys.readFile,
  readDirectory: ts.sys.readDirectory,
  directoryExists: ts.sys.directoryExists,
  getDirectories: ts.sys.getDirectories,
});

const valueImports = (file, text) =>
  ts
    .createSourceFile(file, text, ts.ScriptTarget.Latest, true)
    .statements.filter((s) => ts.isImportDeclaration(s) && !s.importClause?.isTypeOnly)
    .map((s) => s.moduleSpecifier.text);

function cleaned(file) {
  const before = fs.readFileSync(file, "utf8");
  const fix = service.getCombinedCodeFix({ type: "file", fileName: file }, "unusedIdentifier_deleteImports", {}, {});
  const edits = fix.changes.filter((c) => path.resolve(c.fileName) === path.resolve(file)).flatMap((c) => c.textChanges);
  let after = before;
  for (const e of [...edits].sort((a, b) => b.span.start - a.span.start)) {
    after = after.slice(0, e.span.start) + e.newText + after.slice(e.span.start + e.span.length);
  }
  if (after === before) return null;
  const left = new Set(valueImports(file, after));
  return valueImports(file, before).every((m) => left.has(m)) ? after : null;
}

const rel = (f) => path.relative(root, f).split(path.sep).join("/");
const own = parsed.fileNames
  .filter((f) => !/node_modules|[\\/]\.next[\\/]|\.d\.ts$|\.generated\./.test(f) && /\.(ts|tsx)$/.test(f))
  .sort((a, b) => (rel(a) < rel(b) ? -1 : 1));

let dir = "";
const picked = [];
const dirs = [...new Set(own.map((f) => rel(path.dirname(f))))].sort();
for (const d of dirs) {
  if (skip.has(d)) continue;
  for (const f of own.filter((x) => rel(path.dirname(x)) === d)) {
    const text = cleaned(f);
    if (text !== null && picked.length < MAX_FILES) picked.push([f, text]);
  }
  if (picked.length) {
    dir = d;
    break;
  }
}

if (args.includes("--apply")) for (const [f, text] of picked) fs.writeFileSync(f, text);
console.log(`dir=${dir}`);
for (const [f] of picked) console.log(`file=${rel(f)}`);

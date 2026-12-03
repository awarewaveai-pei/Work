import { readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { FILES, ROOT, importClosure, resolve } from "./code-scan";

// A server file that imports a value from a "use client" module gets a client reference, not the value: a Set, a
// string or a helper turns into a proxy and fails only at render (2026-12-03: /portal/launcher 500, ToolCard used
// BLOCKED_CODES.has from BlockedShown.tsx). Only components may cross; constants and helpers live in plain modules.
const src = (f: string) => readFileSync(path.join(ROOT, f), "utf8");
const directive = (f: string, d: string) => new RegExp(`^\\s*["']use ${d}["']`).test(src(f));
const CLIENT = new Set([...FILES.keys()].filter((f) => directive(f, "client")));
const ENTRY = /^app\/.*\/(page|layout|template|route|default|not-found|error)\.[jt]sx?$|^app\/(page|layout)\.[jt]sx?$/;
const isTest = (f: string) => /__tests__|\.test\./.test(f);
const component = (name: string) => /^[A-Z][A-Za-z0-9]*[a-z][A-Za-z0-9]*$/.test(name) && !/^[A-Z0-9_]+$/.test(name);

function serverFiles(): string[] {
  const entries = [...FILES.keys()].filter((f) => ENTRY.test(f) && !CLIENT.has(f) && !isTest(f));
  return [...importClosure(entries, CLIENT)].filter((f) => !CLIENT.has(f) && !isTest(f));
}

function valueImportsFromClient(file: string): string[] {
  const sf = ts.createSourceFile(file, src(file), ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const out: string[] = [];
  for (const st of sf.statements) {
    if (!ts.isImportDeclaration(st) || st.importClause?.isTypeOnly) continue;
    const spec = (st.moduleSpecifier as ts.StringLiteral).text;
    const rel = spec.startsWith("@/") ? spec.slice(2) : spec.startsWith(".") ? path.posix.join(path.posix.dirname(file), spec) : null;
    const target = rel ? resolve(rel) : null;
    if (!target || !CLIENT.has(target)) continue;
    const named = st.importClause?.namedBindings;
    if (named && ts.isNamedImports(named))
      for (const el of named.elements) if (!el.isTypeOnly && !component((el.propertyName ?? el.name).text)) out.push(`${file} <- ${target}#${(el.propertyName ?? el.name).text}`);
    if (named && ts.isNamespaceImport(named)) out.push(`${file} <- ${target}#*`);
  }
  return out;
}

describe("server code imports only components from \"use client\" modules", () => {
  it("no constant, hook or helper crosses from a client module into server code", () => {
    expect(serverFiles().flatMap(valueImportsFromClient)).toEqual([]);
  });
});

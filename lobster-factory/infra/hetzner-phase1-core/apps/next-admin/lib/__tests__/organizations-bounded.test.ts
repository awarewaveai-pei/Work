// Every WordPress buyer is an organization (lib/entitlements/wp-customers.ts), so a read of `organizations` must be
// bounded: a key filter (eq / in / match), a limit or range, a single row, or a count only. Pickers use the first
// NAV_FIRST rows plus GET /api/ops/org-search (app/(shell)/ops/clients/OrgPicker.tsx). A chain built in steps
// (`let q = sb.from(...)`, then `q = q.limit(...)`) counts its later steps in the same function. An orgList(...) chain
// (lib/org-list.ts, the one client list) is checked the same way.
import { readFileSync } from "node:fs";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { ROOT, posix, sources } from "../portal/__tests__/code-scan";
import path from "node:path";

const BOUNDS = new Set(["eq", "in", "match", "limit", "range", "single", "maybeSingle", "insert", "update", "upsert", "delete"]);

// Known whole-table reads still to fix. Shrink this list; never grow it to quiet the test.
const KNOWN_UNBOUNDED: Readonly<Record<string, string>> = {
  // left to the schedules-off-Trigger work, which is changing this module (WORKLOG 2026-10-25, org reads entry)
  "lib/schedules/view.ts": "/ops/schedules without ?slug= lists every active org (orgList), then wp_sites .in(every id)",
};

function enclosingFunction(n: ts.Node): ts.Node {
  let p = n.parent;
  while (p && !ts.isFunctionLike(p) && !ts.isSourceFile(p)) p = p.parent;
  return p ?? n.getSourceFile();
}

/** The method names called along a chain rooted at `id` (`id.a().b()` -> a, b); null if `e` is not such a chain. */
function chainOn(e: ts.Expression, id: string): string[] | null {
  const names: string[] = [];
  while (ts.isCallExpression(e) && ts.isPropertyAccessExpression(e.expression)) {
    names.push(e.expression.name.text);
    e = e.expression.expression;
  }
  return ts.isIdentifier(e) && e.text === id && names.length > 0 ? names : null;
}

/** e always bounds `id`: a bounded chain on it, or a ?: whose both branches do. */
function bounds(e: ts.Expression, id: string): boolean {
  if (ts.isParenthesizedExpression(e) || ts.isAwaitExpression(e)) return bounds(e.expression, id);
  if (ts.isConditionalExpression(e)) return bounds(e.whenTrue, id) && bounds(e.whenFalse, id);
  return chainOn(e, id)?.some((m) => BOUNDS.has(m)) ?? false;
}

/** Some step of the function always bounds `id` (a step under an if / loop / ?: runs only sometimes). */
function laterStepBounds(fn: ts.Node, id: string): boolean {
  let found = false;
  const conditional = (n: ts.Node) => {
    for (let p = n.parent; p && p !== fn; p = p.parent) {
      if (ts.isIfStatement(p) || ts.isConditionalExpression(p) || ts.isIterationStatement(p, false) || ts.isSwitchStatement(p)
        || (ts.isBinaryExpression(p) && [ts.SyntaxKind.AmpersandAmpersandToken, ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken].includes(p.operatorToken.kind))) return true;
    }
    return false;
  };
  const visit = (n: ts.Node) => {
    if (found) return;
    const assigned = ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.EqualsToken && ts.isIdentifier(n.left) && n.left.text === id;
    if (assigned && bounds(n.right, id) && !conditional(n)) { found = true; return; }
    if (!assigned && ts.isExpression(n) && bounds(n, id) && !conditional(n)) { found = true; return; }
    ts.forEachChild(n, visit);
  };
  visit(fn);
  return found;
}

const isFromOrganizations = (n: ts.CallExpression) => ts.isPropertyAccessExpression(n.expression) && n.expression.name.text === "from"
  && n.arguments[0] !== undefined && ts.isStringLiteralLike(n.arguments[0]) && n.arguments[0].text === "organizations";
const isOrgList = (n: ts.CallExpression) => ts.isIdentifier(n.expression) && n.expression.text === "orgList";

/** One call along a chain: `.eq("id", x)` -> { name: "eq", key: "id", args: '"id", x' }. */
interface Step { name: string; key: string | null; args: string }
function stepsAfter(n: ts.CallExpression): { steps: Step[]; top: ts.Node } {
  const steps: Step[] = [];
  let top: ts.Node = n;
  while (ts.isPropertyAccessExpression(top.parent) && ts.isCallExpression(top.parent.parent) && top.parent.parent.expression === top.parent) {
    const call = top.parent.parent;
    const arg = call.arguments[0];
    steps.push({ name: top.parent.name.text, key: arg && ts.isStringLiteralLike(arg) ? arg.text : null, args: call.arguments.map((a) => a.getText()).join(",") });
    top = call;
  }
  return { steps, top };
}

function parse(file: string): ts.SourceFile | null {
  const text = readFileSync(file, "utf8");
  if (!text.includes('"organizations"') && !text.includes("orgList(")) return null;
  return ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, /\.tsx$/.test(file) ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
}

/** The unbounded organizations reads (`.from("organizations")` or orgList(...)) in one file, as line numbers. */
function unboundedReads(file: string): number[] {
  const sf = parse(file);
  if (!sf) return [];
  // the helper's own chain is unbounded by design; each orgList(...) call is checked where it is made
  const helper = posix(file) === "lib/org-list.ts";
  const out: number[] = [];
  const visit = (n: ts.Node) => {
    if (ts.isCallExpression(n) && ((isFromOrganizations(n) && !helper) || isOrgList(n))) {
      const { steps, top } = stepsAfter(n);
      const headOnly = steps.some((x) => x.name === "select" && /head:\s*true/.test(x.args));
      let bounded = headOnly || steps.some((x) => BOUNDS.has(x.name));
      // a chain kept in a variable: a later step that always runs (`x = x.limit(...)`, `await x.limit(...)`) counts
      if (!bounded && ts.isVariableDeclaration(top.parent) && ts.isIdentifier(top.parent.name)) {
        bounded = laterStepBounds(enclosingFunction(top), top.parent.name.text);
      }
      if (!bounded) out.push(sf.getLineAndCharacterOfPosition(n.getStart()).line + 1);
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return out;
}

// A read of one organization (or of the ones named by key) is not a list: a single row, a write, a key filter.
const ONE_ROW = new Set(["single", "maybeSingle", "insert", "update", "upsert", "delete", "in", "match"]);
const KEYS = new Set(["id", "slug"]);

// organizations reads that list rows but are no client list (nobody sees them as one). Never add a picker or page here.
const NOT_A_CLIENT_LIST: Readonly<Record<string, string>> = {
  "app/api/ops/org-search/route.ts": "testOrgIds: the TEST org ids its testScope filter excludes",
  "lib/reconcile/pointers.ts": "integrity scan of metadata.cognitive_os_import_project_id pointers",
  "lib/content/video/reconcile.ts": "resolves an 8-hex storage prefix to at most 2 organization ids",
};

/** `.from("organizations")` reads in one file that list rows rather than read one by key, as line numbers. */
function directLists(file: string): number[] {
  const sf = parse(file);
  if (!sf || posix(file) === "lib/org-list.ts") return [];
  const out: number[] = [];
  const visit = (n: ts.Node) => {
    if (ts.isCallExpression(n) && isFromOrganizations(n)) {
      const one = stepsAfter(n).steps.some((x) => ONE_ROW.has(x.name) || (x.name === "eq" && x.key !== null && KEYS.has(x.key)));
      if (!one) out.push(sf.getLineAndCharacterOfPosition(n.getStart()).line + 1);
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return out;
}

describe("organizations reads are bounded", () => {
  const files = ["app", "lib", "components"].flatMap((d) => sources(path.join(ROOT, d)));
  const found = Object.fromEntries(files.map((f) => [posix(f), unboundedReads(f)]).filter(([, lines]) => (lines as number[]).length > 0));

  it("no new whole-table read of organizations", () => {
    const fresh = Object.entries(found).filter(([f]) => !(f in KNOWN_UNBOUNDED)).map(([f, lines]) => `${f}:${(lines as number[]).join(",")}`);
    expect(fresh).toEqual([]);
  });

  it("the known list holds only files that still read the whole table", () => {
    expect(Object.keys(KNOWN_UNBOUNDED).filter((f) => !(f in found))).toEqual([]);
  });

  // the known list above proves the scanner sees whole-table reads; these are the pickers it guards
  it("the client pickers read a bounded page", () => {
    expect(found["app/(shell)/tools/outreach/layout.tsx"]).toBeUndefined();
    expect(found["app/(shell)/ops/collect/page.tsx"]).toBeUndefined();
    expect(found["app/api/ops/org-search/route.ts"]).toBeUndefined();
    expect(found["app/api/content/sites/route.ts"]).toBeUndefined();
  });
});

// C1 (operator 2026-11-30: /ops/schedules listed the inactive second Soulful): every client list starts at orgList
// (lib/org-list.ts), which lists status = active only (unless includeInactive) in one order. A page reading its own
// list would bring back its own filter and order.
describe("every client list goes through orgList", () => {
  const files = ["app", "lib", "components"].flatMap((d) => sources(path.join(ROOT, d)));
  const found = Object.fromEntries(files.map((f) => [posix(f), directLists(f)]).filter(([, lines]) => (lines as number[]).length > 0));

  it("no organizations list query outside lib/org-list.ts", () => {
    const fresh = Object.entries(found).filter(([f]) => !(f in NOT_A_CLIENT_LIST)).map(([f, lines]) => `${f}:${(lines as number[]).join(",")}`);
    expect(fresh).toEqual([]);
  });

  it("the exception list holds only files that still have such a read", () => {
    expect(Object.keys(NOT_A_CLIENT_LIST).filter((f) => !(f in found))).toEqual([]);
  });
});

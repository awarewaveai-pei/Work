import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { FILES, ROOT, importClosure } from "./code-scan";

// The product registry (products.ts) stays on the server: browser code gets only what the server hands it (search index,
// door nav). A "use client" file that imports it, directly or through any module, ships the whole registry to the browser.
const REGISTRY = "lib/portal/products.ts";
const directive = (f: string, d: string) => new RegExp(`^\\s*["']use ${d}["']`).test(readFileSync(path.join(ROOT, f), "utf8"));
// A "use server" module reaches the browser only as a call stub, so the walk stops there.
const SERVER_ACTIONS = new Set([...FILES.keys()].filter((f) => directive(f, "server")));

describe("browser code never imports the product registry", () => {
  it("no \"use client\" file reaches products.ts", () => {
    const bad = [...FILES.keys()].filter((f) => directive(f, "client")).filter((f) => importClosure([f], SERVER_ACTIONS).has(REGISTRY));
    expect(bad).toEqual([]);
  });
});

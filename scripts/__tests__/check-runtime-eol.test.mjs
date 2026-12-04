// node --test scripts/__tests__/check-runtime-eol.test.mjs  (card D2)
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { classify, dockerfileImages, findCycle, judge, run, splitRef } from "../check-runtime-eol.mjs";

const repo = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const cfg = { runtimes: [
  { image: "^node$", product: "nodejs", tag: "^v?(\\d+)" },
  { image: "^(wordpress|[a-z0-9-]+-wordpress)$", product: "php", tag: "php(\\d+\\.\\d+)" },
  { image: "^nginx$", product: "nginx", tag: "^(\\d+\\.\\d+)" },
], self: { image: "^lobster-[a-z0-9-]+$", reason: "self" }, vendor: [{ image: "^n8nio/n8n$", reason: "app" }] };

test("Dockerfile: ARG default resolved, earlier stages skipped", () => {
  const df = "ARG BASE=node:20-alpine\nFROM ${BASE} AS deps\nFROM deps AS build\nFROM --platform=linux/amd64 python:3.12-slim@sha256:ab12 AS run\n";
  assert.deepEqual(dockerfileImages(df), ["node:20-alpine", "python:3.12-slim@sha256:ab12"]);
});

test("image references: compose default, digest, self before the php rule, floating tag, unclassified", () => {
  assert.deepEqual(splitRef("redis:${T:-7-alpine}"), { image: "redis", tag: "7-alpine", unresolved: false });
  assert.equal(splitRef("wordpress:php8.2-apache@sha256:4c02").tag, "php8.2-apache");
  assert.equal(classify("lobster-phase1-wordpress:local", cfg).kind, "self");
  assert.deepEqual(classify("soulful-wordpress:php8.2.35-r1", cfg), { kind: "runtime", product: "php", version: "8.2", codename: false });
  const floating = classify("nginx:stable", cfg);
  assert.equal(floating.version, null);
  assert.match(floating.reason, /stable/);
  assert.equal(classify("node:${NODE_TAG}", cfg).version, null);
  assert.equal(classify("n8nio/n8n:2.18.5", cfg).kind, "vendor");
  assert.equal(classify("someone/new-thing:1", cfg).kind, "unclassified");
});

test("cycle: exact, prefix, bare major = newest line, codename", () => {
  const redis = [{ cycle: "7.4", releaseDate: "2024-07-29" }, { cycle: "7.2", releaseDate: "2023-08-15" }];
  assert.equal(findCycle(redis, "7.4.11").cycle, "7.4");
  assert.equal(findCycle(redis, "7").cycle, "7.4");
  assert.equal(findCycle([{ cycle: "20" }], "20").cycle, "20");
  assert.equal(findCycle([{ cycle: "24.04", codename: "Noble Numbat" }], "noble", true).cycle, "24.04");
  assert.equal(findCycle(redis, "9"), null);
});

test("red at 180 days or less, past, or eol=true; eol=false is not red", () => {
  assert.equal(judge({ eol: "2027-06-02" }, "2026-12-04", 180).status, "red");   // 180 days
  assert.equal(judge({ eol: "2027-06-03" }, "2026-12-04", 180).status, "ok");    // 181
  assert.deepEqual(judge({ eol: "2026-04-30" }, "2026-12-04", 180), { status: "red", eol: "2026-04-30", days: -218 });
  assert.equal(judge({ eol: true }, "2026-12-04", 180).status, "red");
  assert.equal(judge({ eol: false }, "2026-12-04", 180).status, "ok");
  assert.equal(judge({}, "2026-12-04", 180).status, "nodata");           // missing field: no date, not green
  assert.equal(judge({ eol: "soon" }, "2026-12-04", 180).status, "nodata");
});

function fixture() {
  const root = mkdtempSync(join(tmpdir(), "eol-"));
  mkdirSync(join(root, "scripts"));
  mkdirSync(join(root, "a"));
  writeFileSync(join(root, "a", "Dockerfile"), "FROM node:20-alpine AS deps\nFROM node:20-slim\n");
  writeFileSync(join(root, "a", "compose.yml"), "services:\n  w:\n    image: wordpress:php8.2-apache\n  x:\n    image: nginx:stable\n  y:\n    image: mystery/thing:3\n");
  writeFileSync(join(root, "scripts", "runtime-eol-sources.json"), JSON.stringify({ ...cfg, warnDays: 180, dockerfiles: ["a/Dockerfile", "gone/Dockerfile"], compose: ["a/compose.yml"] }));
  return root;
}

test("run: one row per line, a product the API cannot answer is api_error, undated rows are never ok", async () => {
  const fetcher = async (p) => (p === "nodejs" ? { cycles: [{ cycle: "20", eol: "2026-04-30" }] } : { error: "HTTP 503" });
  const r = await run({ root: fixture(), today: "2026-12-04", fetcher });
  const by = Object.fromEntries(r.rows.map((x) => [x.key, x]));
  assert.equal(by.nodejs_20.status, "red");
  assert.deepEqual(by.nodejs_20.images, ["node:20-alpine", "node:20-slim"]);
  assert.equal(by["php_8.2"].status, "api_error");
  assert.equal(r.rows.find((x) => x.product === "nginx").status, "nodata");
  assert.deepEqual(r.apiErrors, ["php"]);
  assert.deepEqual(r.unclassified.map((u) => u.ref), ["mystery/thing:3"]);
  assert.deepEqual(r.missingSources, ["gone/Dockerfile"]);
  assert.equal(r.ok, 0);
  assert.equal(r.nodataKeys.length, 1);
});

test("run: a product the API cannot answer keeps last time's red rows, so B1's age is not reset", async () => {
  const root = fixture();
  const ok = async (p) => (p === "nodejs" ? { cycles: [{ cycle: "20", eol: "2026-04-30" }] } : { cycles: [{ cycle: "8.2", eol: "2026-12-31" }] });
  const first = await run({ root, today: "2026-12-04", fetcher: ok });
  assert.deepEqual(first.red.map((x) => x.key).sort(), ["nodejs_20", "php_8.2"]);
  const down = async (p) => (p === "nodejs" ? { error: "HTTP 503" } : { cycles: [{ cycle: "8.2", eol: "2026-12-31" }] });
  const second = await run({ root, today: "2026-12-05", fetcher: down, previous: JSON.parse(JSON.stringify(first)) });
  assert.deepEqual(second.red.map((x) => x.key).sort(), ["nodejs_20", "php_8.2"]);
  assert.match(second.red.find((x) => x.key === "nodejs_20").note, /沿用上次/);
  assert.deepEqual(second.apiErrors, ["nodejs"]);
});

test("the shipped config classifies every deployed image (no unclassified, no missing file)", async () => {
  const root = mkdtempSync(join(tmpdir(), "eol-real-"));
  cpSync(join(repo, "scripts", "runtime-eol-sources.json"), join(root, "scripts", "runtime-eol-sources.json"), { recursive: true });
  const cfgReal = JSON.parse((await import("node:fs")).readFileSync(join(root, "scripts", "runtime-eol-sources.json"), "utf8"));
  for (const f of [...cfgReal.dockerfiles, ...cfgReal.compose]) { mkdirSync(dirname(join(root, f)), { recursive: true }); cpSync(join(repo, f), join(root, f)); }
  const r = await run({ root, today: "2026-12-04", fetcher: async () => ({ cycles: [] }) });
  assert.deepEqual(r.unclassified, []);
  assert.deepEqual(r.missingSources, []);
});

test("every tracked Dockerfile is in the config (an app missing here would vanish: its compose image reads as self)", () => {
  const cfgReal = JSON.parse(readFileSync(join(repo, "scripts", "runtime-eol-sources.json"), "utf8"));
  const tracked = execFileSync("git", ["ls-files", "*Dockerfile*"], { cwd: repo, encoding: "utf8" })
    .split(/\r?\n/).filter((f) => f && !f.endsWith(".dockerignore"));
  assert.deepEqual(tracked.filter((f) => !cfgReal.dockerfiles.includes(f)), []);
});

test("detector contract: overall + measured + generated_utc; measured counts this run's API answers; PASS with 0 measured is UNKNOWN", async () => {
  const root = fixture();
  const ok = async (p) => (p === "nodejs" ? { cycles: [{ cycle: "20", eol: "2026-04-30" }] } : { cycles: [{ cycle: "8.2", eol: "2026-12-31" }] });
  const first = await run({ root, today: "2026-12-04", fetcher: ok });
  assert.equal(first.overall, "FAIL");
  assert.equal(first.measured, 2);
  assert.match(first.generated_utc, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
  const down = async () => ({ error: "HTTP 503" });
  const second = await run({ root, today: "2026-12-05", fetcher: down, previous: JSON.parse(JSON.stringify(first)) });
  assert.equal(second.measured, 0);                     // carried red rows are not a measurement
  assert.equal(second.overall, "FAIL");                 // ...but they still say red
  const empty = mkdtempSync(join(tmpdir(), "eol-empty-"));
  mkdirSync(join(empty, "scripts"));
  writeFileSync(join(empty, "scripts", "runtime-eol-sources.json"), JSON.stringify({ ...cfg, warnDays: 180, dockerfiles: [], compose: [] }));
  const none = await run({ root: empty, today: "2026-12-04", fetcher: ok });
  assert.deepEqual([none.overall, none.measured, none.downgraded_from], ["UNKNOWN", 0, "PASS"]);
});

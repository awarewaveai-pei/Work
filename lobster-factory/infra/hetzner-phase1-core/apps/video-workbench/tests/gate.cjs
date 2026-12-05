// Deploy gate (P6 L6): the deployment-relevant pure-node tests, each in its own process, plus node --check over the
// server code. Run by sg-deploy.sh inside the built image (Dockerfile.gate) and by video-workbench-ci.yml.
// No network, no port 4178, no Blender: tests that need a browser or a host binary are not listed.
const fs = require("node:fs"), path = require("node:path"), { spawnSync } = require("node:child_process");
const root = path.join(__dirname, "..");
// One name per line: every card adds a test here, and a single line made each merge conflict.
const tests = [
  "awarewave-files",
  "tenancy",
  "organization-context",
  "p6-main-system",
  "replicate-video",
  "migrate-media",
  "package-sources",
  "backend",
  "blender-budget",
  "storyboards-baseline",
  "p6-chunked-upload",
  "paid-price",
  "boot-script-loading",
  "media-cache",
  "static-version",
  "capabilities-boot",
  "job-status-sync",
  "ed13-agent",
  "alpha-proxy-audio-backfill",
  "p616-theme-refresh",
  "breakout",
  "export-glyphs",
  "editor-fonts",
  "vendor-fonts-download",
  "cover",
  "cover-ai",
  "cover-ai-api",
  "r1-cover-template",
  "r2-intro-picker",
  "r3-design-picker",
  "r2-transitions-one-list",
  "r4-transitions-table",
  "auth-redirect",
  "r26-generated-thumb",
  "u4-url-import",
  "u7-audio-policy",
  "u10-usage-panel",
  "u5-quick-render",
  "b8-spend-confirm",
  "g1-guide",
  "g2-read-no-write",
  "g5-time-light",
  "u5-one-click",
  "u5-editor-bookends",
  "u5-bookend-card",
  "u6-review-state",
  "u6-next-action",
  "u8-title-form",
  "u8-bookends",
  "n13-quick-output-steps",
  "n14-output-card",
  "b26-resume-rerender",
  "b25-stock-freeze",
  "u4-scene-image",
  "style-literals",
  "w1-story-cast",
  "w2-motion",
  "w17-step-bookends",
  "w18-transition-seconds",
  "d2-cut-joins",
  "d3-beat-sync",
  "b4-color-match",
  "d4-speech-cuts",
  "w19-quick-render-sound",
  "w20-character-sheets",
  "w4-image-price",
  "w5-prev-frame",
  "u9-bible",
  "w7-video-frames",
  "l4-laptop-ui",
  "c2-last-frame",
  "c2b-two-tab-save",
  "i1-draft",
  "p0-auto-run",
  "g1b-history-keeps-run",
  "e3-character-voice",
  "r42-camera",
  "i3-cost-table",
];
const checks = [
  "server.cjs",
  ...fs.readdirSync(path.join(root, "backend")).filter((f) => f.endsWith(".cjs")).map((f) => "backend/" + f),
  ...fs.readdirSync(path.join(root, "scripts")).filter((f) => f.endsWith(".cjs")).map((f) => "scripts/" + f),
];

let failed = 0;
const run = (label, args) => {
  const t0 = Date.now(), r = spawnSync(process.execPath, args, { cwd: root, encoding: "utf8", timeout: 300000 });
  const ok = r.status === 0;
  console.log(`${ok ? "PASS" : "FAIL"} ${label} (${Date.now() - t0} ms)`);
  if (!ok) { failed++; console.log(String(r.stdout || "").slice(-1500) + String(r.stderr || "").slice(-1500) + (r.error ? String(r.error) : "")); }
};
{
  const t0 = Date.now(), bad = checks.filter((f) => spawnSync(process.execPath, ["--check", f], { cwd: root }).status !== 0);
  console.log(`${bad.length ? "FAIL" : "PASS"} node --check x${checks.length} (server.cjs, backend/*.cjs, scripts/*.cjs) (${Date.now() - t0} ms)`);
  if (bad.length) { failed++; console.log("syntax error in: " + bad.join(", ")); }
}
// The gate image has no browser: a listed test that loads playwright would only fail on the host at deploy time.
{
  const browser = tests.filter((n) => /["']playwright["']/.test(fs.readFileSync(path.join(__dirname, n + ".cjs"), "utf8")));
  console.log(`${browser.length ? "FAIL" : "PASS"} no browser test listed`);
  if (browser.length) { failed++; console.log("needs a browser, run it outside the gate: " + browser.join(", ")); }
}
for (const name of tests) run(`tests/${name}.cjs`, [`tests/${name}.cjs`]);
console.log(failed ? `gate FAILED: ${failed} step(s)` : "gate ok");
process.exit(failed ? 1 : 0);

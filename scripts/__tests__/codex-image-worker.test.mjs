// node --test scripts/__tests__/codex-image-worker.test.mjs -- K2 of the AI subscription channel
// (agency-os/handoffs/2026-11-22-subscription-ai-channel/briefs/K2-worker.md). Every secret here is made up.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { buildPrompt, claimBody, comfyError, detectComfy, drawComfy, dropTemp, generatedFile, imageRunner, leaks, parseArgs, textCommand, textError, write } from "../codex-image-worker.mjs";

const FAKE_TOKEN = "fake-oauth-token-0123456789abcdefXYZ";

/** A throwaway Codex home under the OS temp folder with a made-up auth.json (write() refuses a home without one). */
function fakeCodexHome() {
  const dir = mkdtempSync(path.join(tmpdir(), "k2-codex-home-"));
  writeFileSync(path.join(dir, "auth.json"), JSON.stringify({ tokens: { access_token: "made-up-access-token-not-real-000" } }));
  return dir;
}

test("leaks: text containing a secret as a substring is caught; clean text is not", () => {
  assert.equal(leaks(`here it is: ${FAKE_TOKEN}.`, ["short-ignored-but-present", FAKE_TOKEN]), true);
  assert.equal(leaks("An ordinary article about tea.", [FAKE_TOKEN, ""]), false);
});

test("write: an answer containing a machine credential is dropped as sub_output_blocked", async () => {
  const run = async () => ({
    code: 0, out: "",
    stdout: JSON.stringify({ type: "result", subtype: "success", is_error: false, result: `Sure. ${FAKE_TOKEN}`,
      usage: { input_tokens: 10, output_tokens: 5 }, modelUsage: { "claude-haiku-x": { outputTokens: 5 } } }),
  });
  const job = { id: "j1", kind: "text", tool: "claude", cliModel: "haiku", system: "s", prompt: "p", timeLeftMs: 60_000 };
  assert.deepEqual(await write(job, { run, secrets: async () => [FAKE_TOKEN] }), { error: "sub_output_blocked" });
});

test("quota message → sub_quota_exhausted with the reset time (local clock)", () => {
  const r = textError("ERROR: You’ve hit your usage limit. Upgrade to Pro (https://chatgpt.com/explore/pro), visit https://chatgpt.com/codex/settings/usage to purchase more credits or try again at Nov 24th, 2026 11:02 AM.");
  assert.equal(r.error, "sub_quota_exhausted");
  assert.equal(r.quotaResetsAt, new Date(2026, 10, 24, 11, 2).getTime());
});

test("model text about credits / rate limits in a run the worker killed → sub_worker_timeout, never a quota block", async () => {
  const run = async () => ({ code: null, timedOut: true, stderr: "",
    stdout: '{"type":"item.completed","item":{"type":"agent_message","text":"Credit card credits and the API rate limit"}}' });
  const job = { id: "j2", kind: "text", tool: "codex", cliModel: null, system: "s", prompt: "p", timeLeftMs: 60_000 };
  assert.deepEqual(await write(job, { run, secrets: async () => [], codexHome: fakeCodexHome() }), { error: "sub_worker_timeout" });
});

test("a real Codex usage-limit error event → sub_quota_exhausted with quotaResetsAt", async () => {
  const run = async () => ({ code: 1, timedOut: false, stderr: "",
    stdout: '{"type":"error","message":"You\'ve hit your usage limit. try again at Nov 24th, 2026 11:02 AM."}\n{"type":"turn.failed","error":{"message":"usage limit"}}' });
  const job = { id: "j3", kind: "text", tool: "codex", cliModel: null, system: "s", prompt: "p", timeLeftMs: 60_000 };
  assert.deepEqual(await write(job, { run, secrets: async () => [], codexHome: fakeCodexHome() }),
    { error: "sub_quota_exhausted", quotaResetsAt: new Date(2026, 10, 24, 11, 2).getTime() });
});

test("a CLI missing on the machine is not in the claim's tools; schedule lane defaults", () => {
  assert.deepEqual(claimBody({ codex: true, claude: false }).tools, ["codex"]);
  assert.deepEqual(claimBody({ codex: false, claude: true }).tools, ["claude"]);
  assert.deepEqual(claimBody({ codex: true, claude: true }).tools, ["codex", "claude"]);
  const a = parseArgs(["node", "w.mjs", "--lane", "schedule"]);
  assert.equal(a.idleMs, 0);
  assert.equal(a.useLock, false);
  assert.deepEqual(parseArgs(["node", "w.mjs"]), { lane: "owner", once: false, idleMs: 0, useLock: true });
  assert.equal(parseArgs(["node", "w.mjs", "--idle-min", "30"]).idleMs, 30 * 60_000);
});

test("claude text job: no ANTHROPIC_API_KEY in the child, tools off, nothing of the job on the command line", () => {
  const job = { tool: "claude", cliModel: "haiku", system: "SYSTEM-TEXT", prompt: "PROMPT-TEXT" };
  const c = textCommand(job, "/tmp/x.system.txt", { ANTHROPIC_API_KEY: "sk-fake-not-real-000000", PATH: "/bin" });
  assert.equal("ANTHROPIC_API_KEY" in c.env, false);
  assert.equal(c.env.PATH, "/bin");
  assert.equal(c.args[c.args.indexOf("--tools") + 1], "");
  assert.equal(c.args.some((a) => a.includes("SYSTEM-TEXT") || a.includes("PROMPT-TEXT")), false);
  assert.equal(c.input, "PROMPT-TEXT");
});

test("generatedFile: absolute and ~/.codex-relative replies both find the picture; anything outside generated_images is refused", () => {
  const gen = path.join(tmpdir(), "fake-home", ".codex", "generated_images");
  const pic = path.join(gen, "thread-1", "exec-a.png");
  assert.equal(generatedFile(`saved\n${pic}`, gen), pic);
  // seen live 2026-12-02: the picture was drawn, the reply named it relative to ~/.codex
  assert.equal(generatedFile(path.join("generated_images", "thread-1", "exec-a.png"), gen), pic);
  assert.equal(generatedFile(path.join("generated_images", "..", "auth.json"), gen), null);
  assert.equal(generatedFile(path.join("generated_images", "..", "evil.png"), gen), null);
  assert.equal(generatedFile(path.join(gen, "thread-1", "notes.txt"), gen), null);
  assert.equal(generatedFile("", gen), null);
});

// ---- L9a: local pictures (tool "comfy"), agency-os/handoffs/2026-12-02-local-video-workbench/PLAN.md §L9 ----

test("comfy is offered only on the owner's Windows laptop where WSL sees image.sh", () => {
  const sh = String.raw`C:\repo\scripts\local-image-engine\image.sh`;
  const calls = [];
  const run = (cmd, args) => { calls.push([cmd, ...args]); return true; };
  assert.equal(detectComfy({ lane: "owner", platform: "win32", sh, exists: () => true, run }), true);
  assert.deepEqual(calls[0], ["wsl", "-d", "Ubuntu", "-e", "test", "-f", "/mnt/c/repo/scripts/local-image-engine/image.sh"]);
  assert.equal(detectComfy({ lane: "owner", platform: "win32", sh, exists: () => false, run }), false);
  assert.equal(detectComfy({ lane: "owner", platform: "win32", sh, exists: () => true, run: () => false }), false);
  assert.equal(detectComfy({ lane: "owner", platform: "linux", sh, exists: () => true, run }), false);
  assert.equal(detectComfy({ lane: "schedule", platform: "win32", sh, exists: () => true, run }), false);
  assert.deepEqual(claimBody({ codex: true, claude: false, comfy: true }).tools, ["codex", "comfy"]);
  assert.deepEqual(claimBody({ codex: true, claude: true, comfy: false }).tools, ["codex", "claude"]);
});

const PNG_B64 = Buffer.from("fake-png-bytes").toString("base64");
const ENGINE = ["wsl", "-d", "Ubuntu", "-e", "bash", "/mnt/c/repo/scripts/local-image-engine/image.sh"];

/** A fake launcher: records the argv, writes the output picture like image.sh would, exits with `code`. */
function fakeEngine(code, calls) {
  return async ({ cmd, args }) => {
    calls.push([cmd, ...args]);
    const out = args[args.indexOf("--out") + 1];
    if (code === 0 && !args.includes("--cancel")) {
      const win = out.replace(/^\/mnt\/([a-z])\//, (_, d) => `${d.toUpperCase()}:/`);
      writeFileSync(win, Buffer.from("PNG"));
    }
    return { code, stdout: '{"seconds_total":40,"seconds_sampling":9,"seed":3}\n', stderr: "", out: "", timedOut: false };
  };
}

test("comfy job → image.sh with its engine, prompt file, refs and aspect; the PNG comes back", async () => {
  const calls = [];
  const job = { id: "c1", kind: "image", tool: "comfy", engine: "klein", prompt: "a cat", aspectRatio: "16:9",
    refRole: "subject", refs: [{ mime: "image/png", b64: PNG_B64 }, { mime: "image/jpeg", b64: PNG_B64 }], timeLeftMs: 60_000 };
  const r = await drawComfy(job, { run: fakeEngine(0, calls), engine: ENGINE });
  assert.equal(r.image, `data:image/png;base64,${Buffer.from("PNG").toString("base64")}`);
  assert.deepEqual(r.usage, { comfy_seconds_total: 40, comfy_seconds_sampling: 9 });
  const argv = calls[0];
  assert.deepEqual(argv.slice(0, ENGINE.length), ENGINE);
  assert.equal(argv[argv.indexOf("--engine") + 1], "klein");
  assert.equal(argv[argv.indexOf("--aspect") + 1], "16:9");
  const refs = argv.flatMap((a, i) => (a === "--ref" ? [argv[i + 1]] : []));
  assert.equal(refs.length, 2);
  assert.match(refs[0], /^\/mnt\/[a-z]\/.*reference-0\.png$/);
  assert.match(refs[1], /reference-1\.jpg$/);
  assert.match(argv[argv.indexOf("--prompt-file") + 1], /^\/mnt\/[a-z]\/.*prompt\.txt$/);
  assert.equal(argv.some((a) => a.includes("a cat")), false); // the prompt goes in a file, never on the command line
});

test("image.sh exit codes map to the laptop_* errors", async () => {
  assert.equal(comfyError(0), null);
  assert.equal(comfyError(4), "laptop_gpu_busy");
  assert.equal(comfyError(3), "laptop_oom");
  for (const c of [1, 2, 130, null]) assert.equal(comfyError(c), "laptop_engine_failed");
  const job = { id: "c2", kind: "image", tool: "comfy", engine: "zimage", prompt: "p", aspectRatio: "1:1", refs: [] };
  assert.deepEqual(await drawComfy(job, { run: fakeEngine(4, []), engine: ENGINE }), { error: "laptop_gpu_busy" });
  assert.deepEqual(await drawComfy(job, { run: fakeEngine(3, []), engine: ENGINE }), { error: "laptop_oom" });
  // exit 0 without a picture is a failure, not an empty success
  const noPic = async () => ({ code: 0, stdout: "", stderr: "", out: "", timedOut: false });
  assert.deepEqual(await drawComfy(job, { run: noPic, engine: ENGINE }), { error: "laptop_engine_failed" });
});

test("a failed comfy job keeps the engine's stderr tail as its detail: last 5 lines, paths cut to file names, credential lines dropped", async () => {
  const SECRET_X = "sk-test-0123456789abcdefghij";
  const stderr = ["old line 1", "old line 2",
    'File "/home/u/ComfyUI/execution.py", line 316, in execute',
    `token ${SECRET_X} refused`,
    "RuntimeError: mat1 and mat2 shapes cannot be multiplied",
    "  at C:\\Users\\someone\\AppData\\Local\\Temp\\comfy-img-x\\prompt.txt",
    "Prompt executed in 3.1 seconds", "!!! Exception during processing !!!", ""].join("\n");
  const failing = async () => ({ code: 1, stdout: "", stderr, out: stderr, timedOut: false });
  const job = { id: "c3", kind: "image", tool: "comfy", engine: "zimage", prompt: "p", aspectRatio: "16:9", refs: [] };
  const r = await drawComfy(job, { run: failing, engine: ENGINE, secrets: () => [SECRET_X] });
  assert.equal(r.error, "laptop_engine_failed");
  assert.equal(r.detail, ['File "execution.py", line 316, in execute', "RuntimeError: mat1 and mat2 shapes cannot be multiplied",
    "at prompt.txt", "Prompt executed in 3.1 seconds", "!!! Exception during processing !!!"].join(" | "));
  assert.equal(r.detail.includes(SECRET_X) || /Users|home\/u|\/mnt\//.test(r.detail), false);
});

test("wrong reference count → laptop_bad_refs before the engine starts", async () => {
  const calls = [];
  const ref = { mime: "image/png", b64: PNG_B64 };
  const base = { id: "c3", kind: "image", tool: "comfy", prompt: "p", aspectRatio: "16:9" };
  for (const [engine, n] of [["zimage", 1], ["klein", 3], ["qwen-edit", 0], ["qwen-edit", 3]]) {
    const r = await drawComfy({ ...base, engine, refs: Array(n).fill(ref) }, { run: fakeEngine(0, calls), engine: ENGINE });
    assert.deepEqual(r, { error: "laptop_bad_refs" }, `${engine} with ${n} refs`);
  }
  assert.equal(calls.length, 0);
});

test("Codex picture jobs are unchanged: no tool or tool codex → Codex, only tool comfy → local engine", () => {
  const runners = { codex: () => "codex", comfy: () => "comfy" };
  assert.equal(imageRunner({ kind: "image", refs: [] }, runners)(), "codex");
  assert.equal(imageRunner({ tool: "codex", refs: [] }, runners)(), "codex");
  assert.equal(imageRunner({ tool: "comfy", engine: "zimage", refs: [] }, runners)(), "comfy");
  assert.match(buildPrompt({ prompt: "p", aspectRatio: "16:9", refs: [] }), /image_gen tool/);
});

test("dropTemp: a locked temp folder (EBUSY) does not throw, so a finished picture is not turned into a failure", async () => {
  let asked;
  const busy = async (_t, opts) => { asked = opts; throw Object.assign(new Error("busy"), { code: "EBUSY" }); };
  await assert.doesNotReject(dropTemp("C:/tmp/comfy-img-x", busy));
  assert.equal(asked.maxRetries, 5);
});

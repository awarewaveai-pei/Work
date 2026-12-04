// Regression guard: the Workflow tool must be denied on BOTH settings sources.
//
// 2026-09-03 root cause: one Workflow call fanned out to 99 agents and burned
// the 5-hour quota in ~30 minutes. subagent-budget.js cannot stop that class:
// Workflow's agent() calls run in the background, invisible to PreToolUse, so
// the hook can only check a self-declared estimate. The only mechanical
// closure is a permissions.deny on the tool itself. Workstations get settings
// from mcp/claude-userlevel/settings.template.json; remote containers get
// them from the JSON that scripts/wire-remote-hooks.sh generates. If either
// drops the deny, the incident is possible again on that surface -- this
// test fails on whichever one drifted.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { REPO_ROOT } from './helpers.mjs';

const TEMPLATE = path.join(REPO_ROOT, 'mcp', 'claude-userlevel', 'settings.template.json');
const WIRE = path.join(REPO_ROOT, 'scripts', 'wire-remote-hooks.sh');

test('settings.template.json denies the Workflow tool', () => {
  const settings = JSON.parse(fs.readFileSync(TEMPLATE, 'utf8'));
  const deny = settings?.permissions?.deny;
  assert.ok(Array.isArray(deny), 'permissions.deny must be an array');
  assert.ok(deny.includes('Workflow'), 'permissions.deny must contain the bare tool name "Workflow"');
});

// Side effects must take a path the hooks see (progress-tools.md, card E1): an MCP tool that merges, writes files or
// runs processes outside Bash/Edit is denied; its read tools stay usable.
test('settings.template.json denies MCP side-effect tools that bypass the Bash/Edit gates, not their read tools', () => {
  const deny = JSON.parse(fs.readFileSync(TEMPLATE, 'utf8')).permissions.deny;
  for (const tool of ['mcp__github__merge_pull_request', 'mcp__work-global__write_file', 'mcp__work-global__edit_file',
    'mcp__work-global__move_file', 'mcp__Desktop_Commander__write_file', 'mcp__Desktop_Commander__edit_block',
    'mcp__Desktop_Commander__start_process', 'mcp__Desktop_Commander__interact_with_process',
    'mcp__server-ssh__sftp_write', 'mcp__server-ssh__sftp_rm', 'mcp__server-ssh__sftp_mv', 'mcp__server-ssh__sftp_mkdir']) {
    assert.ok(deny.includes(tool), `permissions.deny must contain ${tool}`);
  }
  for (const tool of ['mcp__work-global__read_text_file', 'mcp__Desktop_Commander__read_file', 'mcp__server-ssh__ssh_exec',
    'mcp__server-ssh__sftp_read', 'mcp__github__push_files']) {
    assert.ok(!deny.includes(tool), `${tool} must stay usable`);
  }
});

test('wire-remote-hooks.sh generates a settings.local.json that denies Workflow', (t) => {
  if (process.platform === 'win32' && !spawnSync('bash', ['--version']).stdout) {
    t.skip('bash not available');
    return;
  }
  // Run the generator against a throwaway repo root so the real
  // .claude/settings.local.json is never touched by the test.
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wire-remote-'));
  const scriptsDir = path.join(tmp, 'scripts');
  fs.mkdirSync(scriptsDir);
  fs.copyFileSync(WIRE, path.join(scriptsDir, 'wire-remote-hooks.sh'));
  const r = spawnSync('bash', [path.join(scriptsDir, 'wire-remote-hooks.sh')], { encoding: 'utf8' });
  assert.equal(r.status, 0, `generator failed: ${r.stderr}`);
  const out = JSON.parse(fs.readFileSync(path.join(tmp, '.claude', 'settings.local.json'), 'utf8'));
  assert.ok(Array.isArray(out?.permissions?.deny), 'generated permissions.deny must be an array');
  assert.ok(out.permissions.deny.includes('Workflow'), 'generated settings must deny "Workflow"');
  assert.ok(out.permissions.deny.includes('mcp__github__merge_pull_request'), 'generated settings must deny the github MCP merge');
  for (const t of ['sftp_write', 'sftp_rm', 'sftp_mv', 'sftp_mkdir']) {
    assert.ok(out.permissions.deny.includes(`mcp__server-ssh__${t}`), `generated settings must deny mcp__server-ssh__${t}`);
  }
  assert.ok(out.hooks?.PreToolUse, 'hook wiring must survive the permissions addition');
  assert.deepEqual(underscoreKeys(out), [], 'generated settings must carry no comment keys');
  fs.rmSync(tmp, { recursive: true, force: true });
});

// The CLI rejects an unknown nested key or a malformed rule and then skips the WHOLE settings file -- every hook and
// deny rule (2026-10-24: hooks._comment and "Bash(:(){ *)" made every CLI session run with no gates).
// sync-claude-userlevel.ps1 strips '_' keys at any depth; rules are copied verbatim, so they are checked here.
function underscoreKeys(obj, at = '') {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return [];
  return Object.entries(obj).flatMap(([k, v]) => (k.startsWith('_') ? [at + k] : []).concat(underscoreKeys(v, `${at}${k}.`)));
}

test('settings.template.json permission rules have no empty parentheses inside a Tool(...) pattern', () => {
  const perm = JSON.parse(fs.readFileSync(TEMPLATE, 'utf8')).permissions;
  for (const rule of [...(perm.deny ?? []), ...(perm.allow ?? [])]) {
    const inner = rule.match(/^[^(]+\((.*)\)$/)?.[1];
    assert.ok(inner === undefined || !inner.includes('()'), `rule the CLI refuses ("Empty parentheses"): ${rule}`);
  }
});

// verify-settings-governed-keys.mjs must drop '_' keys at the same depths the writer does, or a live file the writer
// produced reads as drifted forever (2026-10-24: hooks._comment kept verify at exit 1 after every merge).
test('verify-settings-governed-keys ignores nested comment keys the writer never copies', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'governed-keys-'));
  const tpl = { _comment: 'top', hooks: { _comment: 'nested', Stop: [{ matcher: '.*', hooks: [{ type: 'command', command: 'x' }] }] } };
  const live = { hooks: { Stop: [{ matcher: '.*', hooks: [{ type: 'command', command: 'x' }] }] } };
  fs.writeFileSync(path.join(tmp, 't.json'), JSON.stringify(tpl));
  fs.writeFileSync(path.join(tmp, 'l.json'), JSON.stringify(live));
  const run = () => spawnSync(process.execPath, [path.join(REPO_ROOT, 'scripts', 'verify-settings-governed-keys.mjs'),
    path.join(tmp, 't.json'), path.join(tmp, 'l.json'), 'overwriteKeys=hooks'], { encoding: 'utf8' });
  assert.equal(run().status, 0, 'nested _comment must not count as drift');
  live.hooks.Stop[0].hooks[0].command = 'y';
  fs.writeFileSync(path.join(tmp, 'l.json'), JSON.stringify(live));
  assert.equal(run().status, 1, 'a real hooks difference must still be drift');
  fs.rmSync(tmp, { recursive: true, force: true });
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

test('real HTTP MCP: secret gate, nine tools, fileParams contract, validation and old text tool', async t => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'aw-wp05-http-'));
  const secret = 'a'.repeat(48);
  const child = spawn(process.execPath, ['server.mjs'], {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    env: { ...process.env, PORT: '0', PROBE_SECRET: secret, PROBE_INBOX: dir, PROBE_SITES_JSON: '{}', CONTENT_INTAKE_SECRET: '' }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  t.after(() => child.kill());
  const port = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error('server_start_timeout')), 15_000);
    child.on('exit', code => { clearTimeout(timer); reject(Error('server_exit_' + code)); });
    child.stdout.on('data', b => { const m = /listening on :(\d+)/.exec(b.toString()); if (m) { clearTimeout(timer); resolve(m[1]); } });
  });
  const origin = 'http://127.0.0.1:' + port;
  const call = async (method, params = {}) => {
    const res = await fetch(origin + '/mcp/' + secret, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
    const text = await res.text();
    return JSON.parse(text.trimStart().startsWith('{') ? text : text.split('\n').filter(l => l.startsWith('data: ')).at(-1)?.slice(6));
  };
  assert.equal((await fetch(origin + '/mcp/wrong', { method: 'POST' })).status, 404);
  assert.equal((await fetch(origin + '/mcp/' + secret)).status, 405);
  assert.equal((await (await fetch(origin + '/health')).json()).version, '0.4.0');
  const tools = (await call('tools/list')).result.tools;
  assert.deepEqual(tools.map(x => x.name).sort(), ['create_test_post', 'get_article_history', 'get_banner_job', 'get_brief', 'get_daily_report', 'get_job_status', 'get_sites', 'log_note', 'receive_image', 'receive_images', 'submit_article', 'submit_banner_result']);
  assert.deepEqual(tools.find(x => x.name === 'submit_banner_result')._meta['openai/fileParams'], ['images']);
  // S1: the list is next-admin's; without CONTENT_INTAKE_SECRET the probe asks nobody
  assert.equal((await call('tools/call', { name: 'get_sites', arguments: {} })).result.structuredContent.error, 'intake_not_configured');
  const tool = tools.find(x => x.name === 'create_test_post');
  assert.deepEqual(tool._meta['openai/fileParams'], ['images']);
  assert.equal(tool.inputSchema.properties.images.minItems, 4); assert.equal(tool.inputSchema.properties.images.maxItems, 10);
  assert.deepEqual(tool.inputSchema.properties.images.items.required, ['download_url', 'file_id']);
  const note = await call('tools/call', { name: 'log_note', arguments: { note: 'AW-WP-05 HTTP test', context: 'other' } });
  assert.equal(note.result.structuredContent.ok, true);
  const args = { site_id: 'soulful', request_id: 'http-test-001', title: 'Draft', html: '<p>Test</p>', images: Array(4).fill({ download_url: 'https://files.oaiusercontent.com/test', file_id: 'file-1' }) };
  const refused = await call('tools/call', { name: 'create_test_post', arguments: args });
  assert.equal(refused.result.isError, true); assert.equal(refused.result.structuredContent.error, 'site_not_allowed');
  const invalid = await call('tools/call', { name: 'create_test_post', arguments: { ...args, images: args.images.slice(1) } });
  assert.ok(invalid.error || invalid.result?.isError);
});

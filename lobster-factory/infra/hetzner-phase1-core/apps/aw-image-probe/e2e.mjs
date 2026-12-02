// Run ONLY in an isolated candidate container. Existing native-image fixtures are mounted read-only.
// No generation API: exercises real MCP HTTP -> crop/WebP -> R2 -> signed WP Bridge -> draft/readback.
import { createServer } from 'node:http';
import { readFile, readdir, mkdtemp } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';

const dir = process.env.E2E_FIXTURES || '/fixtures';
const files = (await readdir(dir)).filter(n => /\.(png|webp|jpe?g)$/.test(n)).slice(0, 10);
assert.ok(files.length >= 4, 'need at least four already-received native images');
const count = Number(process.env.E2E_IMAGE_COUNT || 4);
assert.ok(count >= 4 && count <= 10);
const siteId = process.env.E2E_SITE_ID || 'aware-wave';
const runKey = process.env.E2E_RUN_KEY;
const offset = Number(process.env.E2E_FIXTURE_OFFSET || 0);
const selected = Array.from({ length: count }, (_, i) => files[(i + offset) % files.length]);
const fixture = createServer(async (req, res) => {
  const index = Number(req.url.slice(1));
  if (!Number.isInteger(index) || !selected[index]) { res.writeHead(404).end(); return; }
  try { const b = await readFile(path.join(dir, selected[index])); res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': b.length }).end(b); }
  catch { res.writeHead(500).end(); }
});
await new Promise(r => fixture.listen(0, '127.0.0.1', r));
const inbox = await mkdtemp(path.join(os.tmpdir(), 'aw-wp05-e2e-'));
const child = spawn(process.execPath, ['server.mjs'], { env: { ...process.env, PORT: '0', PROBE_INBOX: inbox, PROBE_STATE: process.env.E2E_STATE || inbox + '/state', PROBE_ALLOW_HTTP: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
try {
  const port = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error('start_timeout')), 15_000);
    child.on('exit', c => { clearTimeout(timer); reject(Error('server_exit_' + c)); });
    child.stdout.on('data', b => { const m = /listening on :(\d+)/.exec(b.toString()); if (m) { clearTimeout(timer); resolve(m[1]); } });
  });
  const args = {
    site_id: siteId, request_id: runKey || `aw-wp05-e2e-20261129-${count}-v1`,
    title: runKey ? `AW-WP-06 ${siteId} independent draft 2026-11-29` : `AW-WP-05 E2E ${count} images 2026-11-29`,
    html: runKey ? `<h2>AW-WP-06 ${siteId}</h2><p>This independent article belongs only to ${siteId}. Four native images; draft only.</p>` : `<h2>AW-WP-05 native image transfer test</h2><p>One 4:3 cover and ${count - 1} inline 3:2 images. Draft only.</p>`,
    images: selected.map((n, i) => ({ file_id: `native-fixture-${i}-${n}`, download_url: `http://127.0.0.1:${fixture.address().port}/${i}` })),
  };
  const invoke = async (name = 'create_test_post', argsForTool = args) => {
    const res = await fetch(`http://127.0.0.1:${port}/mcp/${process.env.PROBE_SECRET}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
      signal: AbortSignal.timeout(480_000), body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: argsForTool } }),
    });
    const text = await res.text();
    const data = text.trimStart().startsWith('{') ? text : text.split('\n').filter(l => l.startsWith('data: ')).at(-1)?.slice(6);
    const json = JSON.parse(data);
    return json.result?.structuredContent || json;
  };
  const first = await invoke(); console.log(JSON.stringify(first));
  assert.equal(first.ok, true); assert.equal(first.images.length, count); assert.equal(first.status, 'draft');
  assert.ok(first.images.every(i => i.wordpress_bytes < 200_000));
  const second = await invoke(); assert.equal(second.replayed, true); assert.equal(second.post_id, first.post_id);
  const status = await invoke('get_job_status', { site_id: siteId, request_id: args.request_id });
  assert.equal(status.stage, 'complete'); assert.equal(status.post_id, first.post_id);
  const history = await invoke('get_article_history', { site_id: siteId, limit: 20 });
  assert.equal(history.ok, true); assert.ok(history.posts.some(p => p.post_id === first.post_id));
  console.log(JSON.stringify({ e2e: 'PASS', site_id: siteId, count, replayed: true, status_query: true, history_query: true, post_id: first.post_id, media_ids: first.media_ids }));
} finally { child.kill(); fixture.close(); }

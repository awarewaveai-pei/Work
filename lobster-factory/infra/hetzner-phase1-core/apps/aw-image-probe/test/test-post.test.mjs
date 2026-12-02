import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, writeFile, unlink } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { createTestPost, TestPostInput } from '../test-post.mjs';
import { allowedDownload } from '../download.mjs';
import { toWebUnder150KB } from '../existing-runtime.mjs';

const fixture = async () => {
  const stateDir = await mkdtemp(path.join(os.tmpdir(), 'aw-wp05-'));
  const png = await sharp({ create: { width: 1600, height: 1000, channels: 3, background: '#458ac1' } }).png().toBuffer();
  const calls = [], media = [], created = [];
  const input = { site_id: 'aware-wave', request_id: 'wp05-test-001', title: 'Native images test', html: '<h2>HTML body</h2><p>Keep this text.</p>', images: Array.from({ length: 4 }, (_, i) => ({ file_id: `file-${i}`, download_url: `https://files.oaiusercontent.com/${i}` })) };
  const deps = {
    stateDir, sites: () => ({ 'aware-wave': { base_url: 'https://aware-wave.test' } }),
    download: async () => ({ bytes: png }),
    put: async (key, b) => { calls.push(['put', key, b.length]); return { ok: true, publicUrl: 'https://r2.test/' + key }; },
    media: async (_, name) => {
      const m = { id: 100 + media.length, source_url: 'https://aware-wave.test/uploads/' + name + '.webp', media_details: { filesize: 1024 } };
      media.push(m); return m;
    },
    bridge: async (_, route, body) => {
      calls.push([route, body]);
      if (route === '/post') { created.push(body); return { post_id: 99, featured_set: true }; }
      if (route === '/post/read') return { post_status: 'draft', content: media.slice(1).map(m => `<img class="wp-image-${m.id}"/>`).join(''), content_sha256: 'a'.repeat(64) };
      if (route === '/draft/update') return { post_status: 'draft', content: body.content };
      return { status: 'ok' };
    },
  };
  return { input, deps, calls, created, media, stateDir };
};
test('four images -> real WebP codec, featured + 3 blocks, exact HTML and draft readback', async () => {
  const f = await fixture(), r = await createTestPost(f.input, f.deps);
  assert.equal(r.ok, true); assert.equal(r.post_id, 99); assert.equal(r.status, 'draft');
  assert.equal(r.images.length, 4); assert.equal(new Set(r.media_ids).size, 4);
  assert.ok(r.images.every(i => i.bytes < 200_000 && i.mime_type === 'image/webp'));
  assert.equal(f.created[0].status, 'draft'); assert.equal(f.created[0].blocks.length, 3);
  assert.ok(f.calls.find(c => c[0] === '/draft/update')[1].content.startsWith(f.input.html + '\n\n'));
  assert.equal(r.featured_media_id, r.media_ids[0]);
  assert.equal(r.images[0].aspect_ratio, '4:3'); assert.equal(r.images[0].width / r.images[0].height, 4 / 3);
  assert.ok(r.images.slice(1).every(i => i.aspect_ratio === '3:2' && i.width / i.height === 3 / 2));
});
test('same request replays after URL expiration; changed content conflicts; same content/new ID dedupes', async () => {
  const f = await fixture(), first = await createTestPost(f.input, f.deps);
  f.deps.download = async () => { throw Error('expired'); };
  assert.equal((await createTestPost(f.input, f.deps)).post_id, first.post_id);
  assert.equal((await createTestPost({ ...f.input, html: '<p>changed</p>' }, f.deps)).error, 'request_id_conflict');
  f.deps.download = async () => ({ bytes: await sharp({ create: { width: 1600, height: 1000, channels: 3, background: '#458ac1' } }).png().toBuffer() });
  const again = await createTestPost({ ...f.input, request_id: 'wp05-other-id' }, f.deps);
  assert.equal(again.replayed, true); assert.equal(f.created.length, 1);
});
test('simultaneous identical requests create exactly one draft', async () => {
  const f = await fixture();
  const results = await Promise.all([createTestPost(f.input, f.deps), createTestPost(f.input, f.deps)]);
  assert.ok(results.every(r => r.ok)); assert.equal(f.created.length, 1);
});
test('unknown site refuses before download/storage/WordPress; 4-10 files required', async () => {
  const f = await fixture();
  for (const site_id of ['soulful', '__proto__', 'constructor', 'https://evil.test'])
    assert.equal((await createTestPost({ ...f.input, site_id }, f.deps)).error, 'site_not_allowed');
  assert.equal(f.calls.length, 0);
  for (const n of [0, 1, 3, 11]) assert.equal(TestPostInput.safeParse({ ...f.input, images: Array(n).fill(f.input.images[0]) }).success, false);
  for (const n of [4, 5, 8, 10]) assert.equal(TestPostInput.safeParse({ ...f.input, images: Array(n).fill(f.input.images[0]) }).success, true);
  assert.equal(TestPostInput.safeParse({ ...f.input, status: 'publish' }).success, false);
});
test('ten images -> one cover and nine inline images with correct ratios', async () => {
  const f = await fixture(); f.input.images = Array.from({ length: 10 }, (_, i) => ({ file_id: `file-${i}`, download_url: 'https://files.oaiusercontent.com/test' }));
  const r = await createTestPost(f.input, f.deps);
  assert.equal(r.ok, true); assert.equal(r.images.length, 10); assert.equal(f.created[0].blocks.length, 9);
  assert.equal(r.images[0].aspect_ratio, '4:3'); assert.ok(r.images.slice(1).every(i => i.width / i.height === 3 / 2));
});
test('authorization failure prevents R2 and post writes, bad image prevents all remote writes', async () => {
  const f = await fixture();
  f.deps.bridge = async () => { throw Error('bridge_403_insufficient_scope'); };
  assert.equal((await createTestPost(f.input, f.deps)).error, 'bridge_403_insufficient_scope');
  assert.equal(f.calls.length, 0);
  const g = await fixture(); g.deps.download = async () => ({ bytes: Buffer.from('not an image') });
  assert.equal((await createTestPost(g.input, g.deps)).ok, false); assert.equal(g.calls.length, 0);
});
test('ambiguous remote create never retries, survives process-state loss, secret errors are redacted', async () => {
  const f = await fixture();
  f.deps.bridge = async (_, route) => { if (route === '/post') { f.created.push(1); throw Error('https://secret.test/?token=DO_NOT_LEAK'); } return {}; };
  const first = await createTestPost(f.input, f.deps);
  assert.equal(first.error, 'operation_failed'); assert.equal(first.needs_reconciliation, true);
  assert.equal((await createTestPost(f.input, f.deps)).replayed, true); assert.equal(f.created.length, 1);
  const job = (await readdir(f.stateDir)).find(n => n.startsWith('job-'));
  await writeFile(path.join(f.stateDir, job), JSON.stringify({ site_id: 'aware-wave', stage: 'creating_post' }));
  assert.equal((await createTestPost(f.input, f.deps)).error, 'submission_in_progress_or_unknown');
  assert.equal(f.created.length, 1);
});
test('oversize output and missing featured/inline images fail visibly; known post ID retained', async () => {
  const f = await fixture(); f.deps.encode = async () => Buffer.alloc(200_000);
  assert.equal((await createTestPost(f.input, f.deps)).error, 'webp_size_or_format_failed'); assert.equal(f.calls.length, 0);
  const g = await fixture(); g.deps.bridge = async (_, route) => route === '/post' ? { post_id: 101, featured_set: false } : {};
  const bad = await createTestPost(g.input, g.deps); assert.equal(bad.post_id, 101); assert.equal(bad.error, 'featured_image_not_set');
  const h = await fixture(); const bridge = h.deps.bridge;
  h.deps.bridge = async (s, route, b) => route === '/post/read' ? { post_status: 'draft', content: '', content_sha256: 'a'.repeat(64) } : bridge(s, route, b);
  assert.equal((await createTestPost(h.input, h.deps)).error, 'inline_media_missing');
});
test('host gate allows observed OpenAI blob hosts, blocks internal URLs, credentials, suffix confusion', () => {
  for (const host of ['oaisdmntprkoreacentral.blob.core.windows.net', 'oaisdmntprcentralus.blob.core.windows.net', 'files.oaiusercontent.com']) assert.equal(allowedDownload('https://' + host + '/x', false).hostname, host);
  for (const u of ['http://127.0.0.1/a', 'https://127.0.0.1/a', 'https://169.254.169.254/', 'https://attacker.blob.core.windows.net/', 'https://files.oaiusercontent.com.evil.test/', 'https://u:p@files.oaiusercontent.com/a']) assert.throws(() => allowedDownload(u, false));
});
test('existing codec handles real high entropy pixels; generated bundle stays tied to source', async () => {
  const raw = Buffer.alloc(1800 * 1200 * 3); for (let i = 0; i < raw.length; i++) raw[i] = (i * 73 + (i >> 9) * 31) % 256;
  const png = await sharp(raw, { raw: { width: 1800, height: 1200, channels: 3 } }).png().toBuffer();
  const webp = await toWebUnder150KB(png); assert.ok(webp.length < 200_000); assert.equal((await sharp(webp).metadata()).format, 'webp');
  const generated = await readFile(new URL('../existing-runtime.mjs', import.meta.url), 'utf8');
  const hashes = JSON.parse(generated.split('\n')[1].replace('// SOURCE_SHA256 ', ''));
  for (const [source, expected] of Object.entries(hashes)) {
    let bytes; try { bytes = await readFile(new URL('../../next-admin/' + source, import.meta.url)); } catch (e) { if (e.code === 'ENOENT') continue; throw e; }
    assert.equal(createHash('sha256').update(bytes.toString('utf8').replace(/\r\n/g, '\n')).digest('hex'), expected, 'run npm run build:shared after changing existing WP logic');
  }
});
test('site_id + request_id isolate two sites even when the submission ID is identical', async () => {
  const f = await fixture(), seen = [], originalBridge = f.deps.bridge;
  f.deps.sites = () => ({ 'aware-wave': { base_url: 'https://aware-wave.test', image_blocks: 'core' }, soulful: { base_url: 'https://soulful.test', image_blocks: 'kadence' } });
  f.deps.bridge = async (site, route, body) => {
    seen.push([site.base_url, route]);
    const r = await originalBridge(site, route, body);
    return route === '/post' ? { ...r, post_id: site.base_url.includes('soulful') ? 199 : 99 } : r;
  };
  const aw = await createTestPost(f.input, f.deps);
  const soul = await createTestPost({ ...f.input, site_id: 'soulful', title: 'Soulful independent article' }, f.deps);
  assert.equal(aw.ok, true); assert.equal(soul.ok, true);
  assert.equal(aw.post_id, 99); assert.equal(soul.post_id, 199);
  assert.deepEqual(seen.filter(x => x[1] === '/post').map(x => x[0]), ['https://aware-wave.test', 'https://soulful.test']);
  assert.equal((await createTestPost({ ...f.input, site_id: 'soulful', title: 'Soulful independent article' }, f.deps)).replayed, true);
  assert.equal(f.created.length, 2);
});
test('core-only site saves editable core image blocks without Kadence dependency', async () => {
  const f = await fixture();
  f.deps.sites = () => ({ 'aware-wave': { base_url: 'https://aware-wave.test', image_blocks: 'core' } });
  const r = await createTestPost(f.input, f.deps); assert.equal(r.ok, true);
  const content = f.calls.find(c => c[0] === '/draft/update')[1].content;
  assert.equal((content.match(/<!-- wp:image /g) || []).length, 3);
  assert.equal(content.includes('kadence/'), false); assert.ok(content.startsWith(f.input.html));
});
test('0.2 legacy ledger still replays old drafts and never leaks into another site', async () => {
  const f = await fixture(); await createTestPost(f.input, f.deps);
  const name = (await readdir(f.stateDir)).find(n => n.startsWith('request-'));
  const bytes = await readFile(path.join(f.stateDir, name));
  const legacy = 'request-' + createHash('sha256').update(f.input.request_id).digest('hex') + '.json';
  assert.notEqual(name, legacy, 'new ledger must include site_id in its request path');
  await writeFile(path.join(f.stateDir, legacy), bytes); await unlink(path.join(f.stateDir, name));
  f.deps.download = async () => { throw Error('expired'); };
  const again = await createTestPost(f.input, f.deps);
  assert.equal(again.ok, true); assert.equal(again.replayed, true); assert.equal(f.created.length, 1);
});

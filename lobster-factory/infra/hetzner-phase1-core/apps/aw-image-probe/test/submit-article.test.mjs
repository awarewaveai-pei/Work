import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { submitArticle, SubmitArticleInput, MAX_MARKDOWN_CHARS, INTAKE_URL, INTAKE_BASE } from '../submit-article.mjs';
import { getJobStatus } from '../site-tools.mjs';
import { isMintedDesignUrl } from '../existing-runtime.mjs';

const BASE = 'https://pub-test.r2.dev';
process.env.R2_DESIGNS_PUBLIC_BASE = BASE;
/** next-admin's S1 site list as GET intake-sites answers it. */
const listed = (ids = ['aware-wave']) => ({ status: 200, ok: true, json: async () => ({ ok: true, sites: ids.map(site_id => ({ site_id, name: site_id, url: `https://${site_id}.test`, channels: [], daily_count: 1 })) }) });
const file = (i) => ({ file_id: `file-${i}`, download_url: `https://files.oaiusercontent.com/${i}` });
const fixture = async () => {
  const stateDir = await mkdtemp(path.join(os.tmpdir(), 'aw-g4-'));
  const png = await sharp({ create: { width: 1600, height: 900, channels: 3, background: '#458ac1' } }).png().toBuffer();
  const puts = [], posts = [], lists = [];
  const input = { site_id: 'aware-wave', request_id: 'g4-test-0001', markdown: '<!-- CONTENT_META_START -->\nSEO_TITLE: t\n<!-- CONTENT_META_END -->\n# body',
    body_images: [1, 2, 3, 4].map(file), cover_image: file(5), square_image: file(6), social: { facebook: '臉書文字' } };
  const deps = {
    stateDir, secret: 'intake-secret',
    download: async () => ({ bytes: png }),
    put: async (key, b) => { puts.push(key); return { ok: true, publicUrl: `${BASE}/${key}`, byteSize: b.length }; },
    fetch: async (url, init) => {
      if (String(url) === `${INTAKE_BASE}/intake-sites`) { lists.push(init); return listed(); }
      posts.push({ url: String(url), init });
      return { status: 202, ok: true, json: async () => ({ ok: true, topicId: 't1', status: 'generating', created: true, missingSocial: ['threads'] }) };
    },
  };
  return { input, deps, puts, posts, lists };
};

test('submit_article stores every image under a key next-admin DESIGN_KEY_RE accepts (web/YYYY-MM/<uuid>.webp)', async () => {
  const f = await fixture(), r = await submitArticle(f.input, f.deps);
  assert.equal(r.ok, true); assert.equal(f.puts.length, 6);
  for (const key of f.puts) { assert.match(key, /^web\/\d{4}-\d{2}\/[0-9a-f-]{36}\.webp$/); assert.equal(isMintedDesignUrl(`${BASE}/${key}`), true); }
  assert.ok(r.images.every(i => isMintedDesignUrl(i.url) && i.mime_type === 'image/webp' && i.bytes < 200_000));
  assert.equal(r.images.find(i => i.role === 'cover').width / r.images.find(i => i.role === 'cover').height, 16 / 9, 'ratio kept, not cut');
});

test('payload to the internal route: Bearer secret, URLs and fields in the route contract', async () => {
  const f = await fixture(), r = await submitArticle(f.input, f.deps);
  assert.equal(f.posts.length, 1);
  const { url, init } = f.posts[0];
  assert.equal(url, INTAKE_URL); assert.equal(init.method, 'POST'); assert.equal(init.headers.Authorization, 'Bearer intake-secret');
  const body = JSON.parse(init.body);
  assert.deepEqual(Object.keys(body).sort(), ['body_images', 'cover_image', 'markdown', 'request_id', 'site_id', 'social', 'square_image']);
  assert.equal(body.site_id, 'aware-wave'); assert.equal(body.request_id, 'g4-test-0001'); assert.equal(body.markdown, f.input.markdown);
  assert.deepEqual(body.social, f.input.social); assert.equal(body.body_images.length, 4);
  assert.ok([...body.body_images, body.cover_image, body.square_image].every(isMintedDesignUrl));
  assert.deepEqual(body.body_images, r.images.filter(i => i.role === 'body').map(i => i.url));
  assert.deepEqual({ topic_id: r.topic_id, topic_status: r.topic_status, missing_social: r.missing_social }, { topic_id: 't1', topic_status: 'generating', missing_social: ['threads'] });
});

test('the same request_id is never sent twice: replay after success, one hand-in for concurrent calls; status reads the topic', async () => {
  const f = await fixture();
  const [a, b] = await Promise.all([submitArticle(f.input, f.deps), submitArticle(f.input, f.deps)]);
  f.deps.download = async () => { throw Error('expired'); };
  const c = await submitArticle(f.input, f.deps);
  assert.ok([a, b, c].every(r => r.ok && r.topic_id === 't1')); assert.equal(c.replayed, true);
  assert.equal(f.posts.length, 1); assert.equal(f.puts.length, 6);
  assert.equal((await submitArticle({ ...f.input, markdown: f.input.markdown + ' changed' }, f.deps)).error, 'request_id_conflict');
  // an unknown answer keeps the uploaded URLs: the retry re-posts them, no second upload
  const g = await fixture(); const ok = g.deps.fetch;
  g.deps.fetch = async (url, init) => { if (init?.method === 'POST') throw Error('ECONNRESET'); return ok(url, init); };
  const lost = await submitArticle(g.input, g.deps);
  assert.equal(lost.error, 'intake_unreachable'); assert.equal(lost.retryable, true);
  g.deps.fetch = ok;
  assert.equal((await submitArticle(g.input, g.deps)).topic_id, 't1'); assert.equal(g.puts.length, 6); assert.equal(g.posts.length, 1);
  const s = await getJobStatus({ site_id: 'aware-wave', request_id: 'g4-test-0001' }, { sites: {}, stateDir: f.deps.stateDir,
    intake: { secret: 'intake-secret', fetch: async (url) => String(url).endsWith('/intake-sites') ? listed()
      : ({ status: 200, ok: true, json: async () => ({ ok: true, topicId: 't1', status: 'review', lastError: null, url: String(url) }) }) } });
  assert.deepEqual(s.topic, { topic_id: 't1', status: 'review', last_error: null }); assert.equal(s.result.topic_id, 't1'); assert.equal(f.posts.length, 1);
});

test('markdown over 400,000 characters is refused', () => {
  const f = { site_id: 'aware-wave', request_id: 'g4-test-0001', body_images: [1, 2, 3].map(file), cover_image: file(5), social: {} };
  assert.equal(SubmitArticleInput.safeParse({ ...f, markdown: 'a'.repeat(MAX_MARKDOWN_CHARS) }).success, true);
  assert.equal(SubmitArticleInput.safeParse({ ...f, markdown: 'a'.repeat(MAX_MARKDOWN_CHARS + 1) }).success, false);
});

test('S1: the site check asks next-admin (Bearer), not PROBE_SITES_JSON; an unlisted site or an unreachable list sends nothing', async () => {
  const f = await fixture();
  process.env.PROBE_SITES_JSON = JSON.stringify({ soulful: { base_url: 'https://soulful.test', key_id: 'k', private_key: 'x' } });
  try {
    const r = await submitArticle({ ...f.input, site_id: 'soulful' }, f.deps);
    assert.deepEqual(r, { ok: false, error: 'site_not_allowed', allowed_sites: ['aware-wave'] });
    assert.equal(f.lists[0].headers.Authorization, 'Bearer intake-secret');
    f.deps.fetch = async () => { throw Error('ECONNREFUSED'); };
    const down = await submitArticle(f.input, f.deps);
    assert.equal(down.error, 'intake_unreachable'); assert.equal(down.retryable, true);
    assert.equal(f.puts.length, 0); assert.equal(f.posts.length, 0);
  } finally { delete process.env.PROBE_SITES_JSON; }
});

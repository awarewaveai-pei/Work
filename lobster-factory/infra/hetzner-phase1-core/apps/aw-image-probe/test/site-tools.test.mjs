import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { getSites, getArticleHistory, getJobStatus } from '../site-tools.mjs';
import { requestFile } from '../test-post.mjs';
import { coreImageBlocks, replaceOwnedImageTail } from '../post-content.mjs';
import { createHash } from 'node:crypto';
const sites = { 'aware-wave': { base_url: 'https://aware-wave.test', name: 'Aware Wave', private_key: 'SECRET', key_id: 'KEY' }, soulful: { base_url: 'https://soulful.test', private_key: 'OTHER_SECRET' } };
test('site discovery never returns bridge credentials', () => {
  const result = getSites(sites); assert.equal(result.sites.length, 2);
  assert.equal(JSON.stringify(result).includes('SECRET'), false); assert.equal(JSON.stringify(result).includes('key_id'), false);
  assert.deepEqual(result.sites[0].publication_modes, ['draft']);
});
test('job lookup separates sites, rejects missing and mismatched ownership', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'aw-wp06-jobs-'));
  const jobName = 'job-' + 'a'.repeat(64), request_id = 'shared-id-001';
  await writeFile(requestFile(dir, 'aware-wave', request_id), JSON.stringify({ job: jobName }));
  await writeFile(path.join(dir, jobName + '.json'), JSON.stringify({ site_id: 'aware-wave', request_id, stage: 'complete', post_id: 77, result: { ok: true, post_id: 77 } }));
  const deps = { sites, stateDir: dir };
  assert.equal((await getJobStatus({ site_id: 'aware-wave', request_id }, deps)).post_id, 77);
  assert.equal((await getJobStatus({ site_id: 'soulful', request_id }, deps)).error, 'job_not_found');
  const legacyName = 'request-' + createHash('sha256').update(request_id).digest('hex') + '.json';
  await writeFile(path.join(dir, legacyName), JSON.stringify({ job: jobName }));
  assert.equal((await getJobStatus({ site_id: 'soulful', request_id }, deps)).error, 'job_not_found', 'legacy request owned by AW must not appear on Soulful');
  await writeFile(requestFile(dir, 'soulful', request_id), JSON.stringify({ job: jobName }));
  await assert.rejects(getJobStatus({ site_id: 'soulful', request_id }, deps), /job_site_mismatch/);
  await assert.rejects(getJobStatus({ site_id: 'constructor', request_id }, deps), /site_not_allowed/);
});
test('history calls only selected site; unknown site performs no network I/O', async () => {
  const seen = [];
  const deps = { sites,
    bridge: async (site, route) => { seen.push(site.base_url + route); return { posts: [{ id: 7, title: 'Draft', status: 'draft', modified: '2026-11-29T10:00:00' }] }; },
    fetch: async url => { seen.push(String(url)); return { ok: true, json: async () => [{ id: 5, title: { rendered: 'Published' }, status: 'publish', modified: '2026-11-28T10:00:00', link: 'https://soulful.test/?p=5' }] }; },
  };
  const r = await getArticleHistory({ site_id: 'soulful', limit: 10 }, deps);
  assert.equal(r.posts.length, 2); assert.ok(seen.every(u => u.startsWith('https://soulful.test/')));
  await assert.rejects(getArticleHistory({ site_id: '__proto__' }, deps), /site_not_allowed/); assert.equal(seen.length, 2);
});
test('repair preserves author HTML, rejects unrelated tails and safely escapes attributes', () => {
  const media = [{ media_id: 5, url: 'https://aware-wave.test/a.webp' }, { media_id: 6, url: 'https://aware-wave.test/b.webp' }];
  const prefix = '<h2>Author text</h2><p>Keep every byte.</p>\n\n';
  const old = prefix + '<!-- wp:kadence/rowlayout {"uniqueID":"a"} -->\n<img src="https://aware-wave.test/a.webp" alt="A &quot;quoted&quot; &lt;title&gt;" class="kb-img wp-image-5"/><img src="https://aware-wave.test/b.webp" alt="Original&nbsp;description" class="kb-img wp-image-6"/>\n<!-- /wp:kadence/rowlayout -->';
  const result = replaceOwnedImageTail(old, media, 'A "quoted" <title>');
  assert.equal(result.changed, true); assert.ok(result.content.startsWith(prefix));
  assert.equal(result.content.includes('kadence/'), false); assert.equal((result.content.match(/<!-- wp:image /g) || []).length, 2);
  assert.ok(result.content.includes('&quot;quoted&quot; &lt;title&gt;'));
  assert.ok(result.content.includes('Original&nbsp;description'));
  assert.throws(() => replaceOwnedImageTail(old.replace('wp-image-6', 'wp-image-99'), media), /mismatch/);
  assert.throws(() => replaceOwnedImageTail(old.replace('<!-- /wp:kadence/rowlayout -->', '<p>Author addition</p><!-- /wp:kadence/rowlayout -->'), media), /modified/);
  assert.throws(() => replaceOwnedImageTail(old.replace('<!-- /wp:kadence/rowlayout -->', '<!-- wp:paragraph --><!-- /wp:kadence/rowlayout -->'), media), /modified/);
  assert.equal(replaceOwnedImageTail(result.content, media).changed, false);
  assert.throws(() => coreImageBlocks([{ media_id: 1, url: 'javascript:alert(1)' }]), /invalid/);
});

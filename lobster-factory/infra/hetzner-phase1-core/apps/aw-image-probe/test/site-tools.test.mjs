import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { getSites, getBrief, getArticleHistory, getJobStatus, getDailyReport } from '../site-tools.mjs';
import { INTAKE_BASE } from '../submit-article.mjs';
import { requestFile } from '../test-post.mjs';
import { coreImageBlocks, replaceOwnedImageTail } from '../post-content.mjs';
import { createHash } from 'node:crypto';
const sites = { 'aware-wave': { base_url: 'https://aware-wave.test', name: 'Aware Wave', private_key: 'SECRET', key_id: 'KEY' }, soulful: { base_url: 'https://soulful.test', private_key: 'OTHER_SECRET' } };
/** next-admin's intake routes in memory: GET intake-sites lists aware-wave; GET intake-brief knows only aware-wave. */
const intake = (seen = []) => ({ secret: 'intake-secret', fetch: async (url, init) => {
  seen.push({ url: String(url), auth: init.headers.Authorization });
  const u = new URL(String(url));
  if (u.pathname.endsWith('/intake-sites')) return { status: 200, ok: true, json: async () => ({ ok: true, sites: [{ site_id: 'aware-wave', name: 'Aware Wave', url: 'https://aware-wave.test', channels: ['facebook'], daily_count: 2 }] }) };
  if (u.searchParams.get('site_id') === 'aware-wave') return { status: 200, ok: true, json: async () => ({ ok: true, brief: { site_id: 'aware-wave', daily: { allowed: 2, submitted_today: 1, remaining: 1 } } }) };
  return { status: 404, ok: false, json: async () => ({ ok: false, code: 'site_not_found' }) };
} });
test('S1: get_sites lists the intake sites from next-admin, not PROBE_SITES_JSON, and returns no credentials', async () => {
  process.env.PROBE_SITES_JSON = JSON.stringify(sites);
  try {
    const seen = [], result = await getSites({ intake: intake(seen) });
    assert.deepEqual(result.sites.map(s => [s.site_id, s.channels, s.daily_count]), [['aware-wave', ['facebook'], 2]]);
    assert.deepEqual(seen, [{ url: `${INTAKE_BASE}/intake-sites`, auth: 'Bearer intake-secret' }]);
    assert.equal(JSON.stringify(result).includes('SECRET'), false); assert.equal(JSON.stringify(result).includes('key_id'), false);
    await assert.rejects(getSites({ intake: { secret: '' } }), /intake_not_configured/);
  } finally { delete process.env.PROBE_SITES_JSON; }
});
test('S2: get_brief forwards to intake-brief; a site next-admin does not list is refused', async () => {
  const seen = [];
  const b = await getBrief({ site_id: 'aware-wave' }, { intake: intake(seen) });
  assert.equal(b.ok, true); assert.deepEqual(b.daily, { allowed: 2, submitted_today: 1, remaining: 1 });
  assert.equal(seen[0].url, `${INTAKE_BASE}/intake-brief?site_id=aware-wave`); assert.equal(seen[0].auth, 'Bearer intake-secret');
  assert.deepEqual(await getBrief({ site_id: 'soulful' }, { intake: intake() }), { ok: false, site_id: 'soulful', error: 'site_not_allowed' });
});
test('S7: get_daily_report forwards the date to intake-report with the secret and returns its sites; no date = no query', async () => {
  const seen = [], report = [{ site_id: 'aware-wave', date: '2026-11-30', daily: { allowed: 2, submitted_today: 1, remaining: 1 }, articles: [] }];
  const intake = { secret: 'intake-secret', fetch: async (url, init) => {
    seen.push({ url: String(url), auth: init.headers.Authorization });
    return new URL(String(url)).searchParams.get('date') === 'bad' ? { status: 400, ok: false, json: async () => ({ ok: false, code: 'bad_date' }) }
      : { status: 200, ok: true, json: async () => ({ ok: true, sites: report }) };
  } };
  assert.deepEqual(await getDailyReport({ date: '2026-11-30' }, { intake }), { ok: true, sites: report });
  assert.deepEqual(await getDailyReport({}, { intake }), { ok: true, sites: report });
  assert.deepEqual(seen, [{ url: `${INTAKE_BASE}/intake-report?date=2026-11-30`, auth: 'Bearer intake-secret' }, { url: `${INTAKE_BASE}/intake-report`, auth: 'Bearer intake-secret' }]);
  await assert.rejects(getDailyReport({ date: 'bad' }, { intake }), /bad_date/);
});
test('job lookup separates sites, rejects missing and mismatched ownership', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'aw-wp06-jobs-'));
  const jobName = 'job-' + 'a'.repeat(64), request_id = 'shared-id-001';
  await writeFile(requestFile(dir, 'aware-wave', request_id), JSON.stringify({ job: jobName }));
  await writeFile(path.join(dir, jobName + '.json'), JSON.stringify({ site_id: 'aware-wave', request_id, stage: 'complete', post_id: 77, result: { ok: true, post_id: 77 } }));
  const deps = { sites, stateDir: dir, intake: intake() };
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

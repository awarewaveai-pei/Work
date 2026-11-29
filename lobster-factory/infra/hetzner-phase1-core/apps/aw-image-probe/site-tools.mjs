import { configuredSites, bridgeCall, loadRequestJob, stateDir } from './test-post.mjs';
import { getIntakeTopic, listIntakeSites, getIntakeBrief, getIntakeReport } from './submit-article.mjs';

function siteOf(id, sites) {
  if (!Object.hasOwn(sites, id)) throw Error('site_not_allowed');
  return sites[id];
}
/** S1: next-admin's hand-in site list (wp_sites; no keys), with submit_article's picture rules. */
export async function getSites(deps = {}) {
  const sites = await listIntakeSites(deps.intake);
  return { ok: true, sites: sites.map(s => ({
    site_id: s.site_id, name: s.name, url: s.url, channels: s.channels, daily_count: s.daily_count,
    images: { body: { min: 3, max: 4, ratio: '3:2' }, cover: { ratio: '16:9', text: false }, square: { ratio: '1:1', optional: true }, max_bytes_exclusive: 200_000 },
  })) };
}
/** S2: what to write for one listed site; call before writing. */
export async function getBrief({ site_id }, deps = {}) {
  const brief = await getIntakeBrief(site_id, deps.intake);
  return brief ? { ok: true, ...brief } : { ok: false, site_id, error: 'site_not_allowed' };
}
/** S7: what each listed site got on one day; call after the day's hand-ins and report it to the operator. */
export async function getDailyReport({ date } = {}, deps = {}) {
  return { ok: true, sites: await getIntakeReport(date, deps.intake) };
}
export async function getJobStatus({ site_id, request_id }, deps = {}) {
  const sites = deps.sites || configuredSites();
  // a submit_article site may be only in next-admin's list (S1); a create_test_post site is in PROBE_SITES_JSON
  if (!Object.hasOwn(sites, site_id) && !(await listIntakeSites(deps.intake)).some(s => s.site_id === site_id)) throw Error('site_not_allowed');
  const stored = await loadRequestJob(deps.stateDir || stateDir(), site_id, request_id);
  if (!stored) return { ok: false, site_id, request_id, error: 'job_not_found' };
  if (!stored.job) return { ok: false, site_id, request_id, error: 'submission_in_progress_or_unknown', needs_reconciliation: true };
  const j = stored.job;
  if (j.tool === 'submit_article') {
    // the topic's own state, read from next-admin once the hand-in may have reached it
    let topic = null, topic_error;
    if (j.payload) try { topic = await getIntakeTopic(site_id, request_id, deps.intake); } catch (e) { topic_error = /^[a-z][a-z0-9_]{1,100}$/.test(e.message || '') ? e.message : 'intake_unavailable'; }
    return { ok: true, site_id, request_id, tool: j.tool, stage: j.stage, result: j.result || null, topic, ...(topic_error ? { topic_error } : {}),
      needs_reconciliation: !j.result && !j.payload };
  }
  return { ok: true, site_id, request_id, original_request_id: j.request_id, stage: j.stage,
    post_id: j.post_id, result: j.result || null, needs_reconciliation: !j.result || !!j.result.needs_reconciliation };
}
export async function getArticleHistory({ site_id, limit = 20 }, deps = {}) {
  const sites = deps.sites || configuredSites(), site = siteOf(site_id, sites);
  const call = deps.bridge || bridgeCall;
  const drafts = await call(site, '/drafts', {});
  const url = new URL(site.base_url + '/');
  url.searchParams.set('rest_route', '/wp/v2/posts'); url.searchParams.set('per_page', String(limit));
  url.searchParams.set('_fields', 'id,title,link,date,modified,status');
  const res = await (deps.fetch || fetch)(url, { redirect: 'error', signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw Error(`history_http_${res.status}`);
  const published = await res.json();
  if (!Array.isArray(published) || !Array.isArray(drafts.posts)) throw Error('history_response_invalid');
  const rows = [...drafts.posts.map(p => ({ post_id: p.id, title: p.title, status: p.status, modified: p.modified,
    url: `${site.base_url}/wp-admin/post.php?post=${p.id}&action=edit` })),
  ...published.map(p => ({ post_id: p.id, title: p.title?.rendered || '', status: p.status, modified: p.modified, url: p.link }))];
  const posts = [...new Map(rows.map(p => [p.post_id, p])).values()]
    .sort((a, b) => String(b.modified || '').localeCompare(String(a.modified || '')) || b.post_id - a.post_id).slice(0, limit);
  return { ok: true, site_id, posts, coverage: 'published_posts_and_latest_30_drafts', limit };
}

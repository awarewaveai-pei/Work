// One-time repair for this MCP's own successful drafts; never touches unrelated posts or publishes.
import { mkdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { configuredSites, loadRequestJob, stateDir, bridgeCall } from './test-post.mjs';
import { replaceOwnedImageTail } from './post-content.mjs';

const [siteId, requestId, mode] = process.argv.slice(2);
if (!siteId || !/^[A-Za-z0-9_-]{8,100}$/.test(requestId || '') || (mode && mode !== '--apply')) throw Error('usage_site_id_request_id_optional_apply');
const sites = configuredSites();
if (!Object.hasOwn(sites, siteId) || sites[siteId].image_blocks !== 'core') throw Error('repair_site_refused');
const site = sites[siteId], stored = await loadRequestJob(stateDir(), siteId, requestId), job = stored?.job;
if (!job?.result?.ok || job.site_id !== siteId || !Number.isInteger(job.post_id) || job.post_id !== job.result.post_id) throw Error('owned_successful_job_required');
const before = await bridgeCall(site, '/post/read', { post_id: job.post_id });
if (before.post_status !== 'draft') throw Error('draft_required');
const replacement = replaceOwnedImageTail(before.content, job.media.slice(1), before.title);
if (!replacement.changed || mode !== '--apply') {
  console.log(JSON.stringify({ site_id: siteId, post_id: job.post_id, changed: replacement.changed, dry_run: mode !== '--apply' }));
} else {
  const dir = path.join(stateDir(), 'repair-backups'); await mkdir(dir, { recursive: true, mode: 0o700 });
  const key = createHash('sha256').update(JSON.stringify([siteId, requestId])).digest('hex');
  const backup = path.join(dir, `${key}-${Date.now()}.json`);
  await writeFile(backup, JSON.stringify({ site_id: siteId, request_id: requestId, ...before }), { flag: 'wx', mode: 0o600 });
  const after = await bridgeCall(site, '/draft/update', { post_id: job.post_id, content: replacement.content, expect_sha256: before.content_sha256 });
  if (after.post_status !== 'draft' || after.content !== replacement.content) throw Error('repair_readback_failed');
  console.log(JSON.stringify({ ok: true, site_id: siteId, post_id: job.post_id, backup, repaired: true, status: 'draft' }));
}

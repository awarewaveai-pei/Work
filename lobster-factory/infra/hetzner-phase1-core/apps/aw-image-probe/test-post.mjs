import { createHash, createPrivateKey, randomUUID, sign } from 'node:crypto';
import { mkdir, open, readFile, rename } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { z } from 'zod';
import { fetchImage } from './download.mjs';
import { toWebUnder150KB, putDesignObject } from './existing-runtime.mjs';
import { coreImageBlocks } from './post-content.mjs';

export const TestPostInput = z.object({
  site_id: z.string().min(1).max(200).describe('Authorized test site ID from get_sites. Arbitrary URLs are refused.'),
  request_id: z.string().regex(/^[A-Za-z0-9_-]{8,100}$/).describe('Unique submission ID; reuse this exact ID when retrying. Never change it after an error.'),
  title: z.string().trim().min(1).max(300),
  html: z.string().min(1).max(400_000).describe('HTML article body. 3-9 image blocks are appended; image 1 is the featured image.'),
  images: z.array(z.object({ download_url: z.string(), file_id: z.string().min(1), mime_type: z.string().optional(), file_name: z.string().optional() })).min(4).max(10)
    .describe('4-10 actual image files from this ChatGPT conversation: first = 4:3 cover; remaining 3-9 = 3:2 inline. Other ratios are centre-cropped. Pass files, never paths or sandbox links.'),
}).strict();
const hash = (v) => createHash('sha256').update(v).digest('hex');
const MAX_WEB_BYTES = 200_000;
export const stateDir = () => process.env.PROBE_STATE || '/data/inbox/test-post-state';

export function configuredSites() {
  const raw = JSON.parse(process.env.PROBE_SITES_JSON || '{}');
  return Object.fromEntries(Object.entries(raw).map(([id, s]) => {
    const u = new URL(s.base_url);
    if (u.protocol !== 'https:' || u.username || u.password || u.search || u.hash || !s.key_id || !s.private_key || (s.image_blocks && !['core', 'kadence'].includes(s.image_blocks))) throw new Error('site_config_invalid');
    const key = Buffer.from(s.private_key, 'base64');
    if (![32, 64].includes(key.length)) throw new Error('site_key_invalid');
    return [id, { ...s, base_url: u.href.replace(/\/$/, '') }];
  }));
}
export async function bridgeCall(site, route, payload) {
  const fullPath = '/aware-wave-bridge/v1' + route;
  const body = JSON.stringify(payload), timestamp = String(Math.floor(Date.now() / 1000)), nonce = randomUUID();
  // Same wire contract as next-admin/lib/payments/woo.ts signedPost().
  const key = createPrivateKey({ key: Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), Buffer.from(site.private_key, 'base64').subarray(0, 32)]), format: 'der', type: 'pkcs8' });
  const signature = sign(null, Buffer.from(`POST\n${fullPath}\n${timestamp}\n${nonce}\n${hash(body)}`), key).toString('base64');
  const res = await fetch(`${site.base_url}/?rest_route=${fullPath}`, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(120_000), body,
    headers: { 'Content-Type': 'application/json', 'X-AWBridge-Key-Id': site.key_id, 'X-AWBridge-Timestamp': timestamp, 'X-AWBridge-Nonce': nonce, 'X-AWBridge-Signature': signature },
  });
  const value = await res.json().catch(() => null);
  if (!res.ok || !value || value.ok === false || ['refused', 'rolled_back'].includes(value.status)) throw new Error(`bridge_${res.status}_${value?.reason || value?.error || 'failed'}`);
  return value;
}
export async function atomicJson(file, data) {
  const temp = file + '.' + randomUUID() + '.tmp';
  const f = await open(temp, 'wx', 0o600);
  try { await f.writeFile(JSON.stringify(data)); await f.sync(); } finally { await f.close(); }
  await rename(temp, file);
}
async function readJson(file) {
  try { return JSON.parse(await readFile(file, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
}
export const requestFile = (dir, siteId, requestId) => path.join(dir, 'request-' + hash(JSON.stringify([siteId, requestId])) + '.json');
export async function loadRequestJob(dir, siteId, requestId) {
  const scoped = await readJson(requestFile(dir, siteId, requestId));
  const request = scoped || await readJson(path.join(dir, 'request-' + hash(requestId) + '.json'));
  if (!request) return null;
  if (!/^job-[a-f0-9]{64}$/.test(request.job || '')) throw Error('job_reference_invalid');
  const job = await readJson(path.join(dir, request.job + '.json'));
  if (job && job.site_id !== siteId) {
    if (scoped) throw Error('job_site_mismatch');
    return null; // a pre-0.3 request ID belonging to another site is not this site's submission
  }
  return { request, job };
}
export async function claim(file, value) {
  try {
    const f = await open(file, 'wx', 0o600);
    try { await f.writeFile(JSON.stringify(value)); await f.sync(); } finally { await f.close(); }
    return true;
  } catch (e) { if (e.code === 'EEXIST') return false; throw e; }
}

export async function resolveMedia(site, name) {
  const url = new URL(site.base_url + '/');
  url.searchParams.set('rest_route', '/wp/v2/media'); url.searchParams.set('search', name); url.searchParams.set('per_page', '20');
  const res = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`media_lookup_http_${res.status}`);
  const rows = await res.json();
  const found = Array.isArray(rows) && rows.filter((m) => {
    try { return new URL(m.source_url).pathname.split('/').pop() === name + '.webp'; } catch { return false; }
  });
  if (!found || found.length !== 1 || found[0].mime_type !== 'image/webp') throw new Error('media_lookup_not_unique');
  return found[0];
}

// One operation at a time (every image tool) bounds native decoder memory AND serialises claims in this process.
let queue = Promise.resolve();
export function serialized(task) {
  const run = queue.then(task);
  queue = run.catch(() => {});
  return run;
}
export function createTestPost(input, overrides = {}) {
  return serialized(() => execute(input, overrides));
}
async function execute(input, overrides) {
  const args = TestPostInput.parse(input);
  const deps = { sites: configuredSites, download: fetchImage, encode: toWebUnder150KB, put: putDesignObject, bridge: bridgeCall, media: resolveMedia, ...overrides };
  const sites = deps.sites();
  const site = Object.hasOwn(sites, args.site_id) ? sites[args.site_id] : null;
  if (!site) return { ok: false, error: 'site_not_allowed', allowed_sites: Object.keys(sites) };
  // Explicit ID pins retries even when OpenAI's signed download URLs expire or change.
  const intent = hash(JSON.stringify([args.site_id, args.title, args.html, args.images.map(i => i.file_id)]));
  const dir = overrides.stateDir || stateDir();
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const reqFile = requestFile(dir, args.site_id, args.request_id);
  const stored = await loadRequestJob(dir, args.site_id, args.request_id);
  const previous = stored?.request;
  if (previous) {
    if (previous.intent !== intent) return { ok: false, error: 'request_id_conflict' };
    if (previous.job) {
      const job = stored.job;
      return job?.result ? { ...job.result, replayed: true } : { ok: false, error: 'submission_in_progress_or_unknown', request_id: args.request_id, retryable: false };
    }
  }
  const images = [];
  let jobFile, job, ownsJob = false, stage = 'download';
  try {
    for (const [i, file] of args.images.entries()) {
      const { bytes } = await deps.download(file.download_url);
      const meta = await sharp(bytes, { limitInputPixels: 25_000_000 }).metadata();
      if (!['png', 'jpeg', 'webp', 'gif'].includes(meta.format) || (meta.pages || 1) !== 1) throw new Error('image_format_refused');
      const cropped = await sharp(bytes, { limitInputPixels: 25_000_000 }).rotate()
        .resize({ width: i ? 1200 : 1280, height: i ? 800 : 960, fit: 'cover', position: 'centre' }).png().toBuffer();
      const web = await deps.encode(cropped);
      if (!web.length || web.length >= MAX_WEB_BYTES || (await sharp(web).metadata()).format !== 'webp') throw new Error('webp_size_or_format_failed');
      const out = await sharp(web).metadata();
      const expected = i ? 3 / 2 : 4 / 3;
      if (Math.abs(out.width / out.height - expected) > 0.005) throw new Error('image_ratio_failed');
      images.push({ web, original_bytes: bytes.length, sha256: hash(bytes), bytes: web.length,
        width: out.width, height: out.height, aspect_ratio: i ? '3:2' : '4:3' });
    }
    const fingerprint = hash(JSON.stringify([args.site_id, args.title, args.html, images.map(i => i.sha256)]));
    const jobName = 'job-' + fingerprint;
    jobFile = path.join(dir, jobName + '.json');
    if (!previous && !await claim(reqFile, { intent, job: jobName })) return { ok: false, error: 'submission_in_progress_or_unknown', retryable: false };
    job = { request_id: args.request_id, site_id: args.site_id, stage: 'claimed', media: [], post_id: null };
    if (!await claim(jobFile, job)) {
      const old = await readJson(jobFile);
      return old?.result ? { ...old.result, replayed: true } : { ok: false, error: 'submission_in_progress_or_unknown', retryable: false };
    }
    ownsJob = true;
    stage = 'bridge_permission';
    await deps.bridge(site, '/drafts', {});
    stage = 'storage';
    const urls = [];
    for (const [i, image] of images.entries()) {
      const name = `aw-wp05-${fingerprint.slice(0, 24)}-${i + 1}`;
      const put = await deps.put(`web/aw-wp05/${name}.webp`, image.web, 'image/webp');
      if (!put.ok) throw new Error('r2_upload_failed');
      urls.push(put.publicUrl);
      job.media.push({ slot: i + 1, role: i ? 'inline' : 'featured', name, bytes: image.bytes, original_bytes: image.original_bytes,
        width: image.width, height: image.height, aspect_ratio: image.aspect_ratio, mime_type: 'image/webp' });
    }
    stage = 'creating_post';
    job.stage = stage; await atomicJson(jobFile, job); // durable BEFORE the non-idempotent remote call
    const created = await deps.bridge(site, '/post', {
      title: args.title, status: 'draft', featured_image_url: urls[0], featured_image_alt: `${args.title} ${job.media[0].name}`,
      blocks: urls.slice(1).map((url, i) => ({ type: 'image', url, alt: `${args.title} ${job.media[i + 1].name}` })),
    });
    if (!Number.isInteger(created.post_id) || created.post_id < 1) throw new Error('post_id_missing');
    job.post_id = created.post_id; job.stage = 'post_created'; await atomicJson(jobFile, job);
    if (!created.featured_set) throw new Error('featured_image_not_set');
    stage = 'verifying_media';
    for (const m of job.media) {
      const wp = await deps.media(site, m.name);
      m.media_id = wp.id; m.url = wp.source_url;
      const actualBytes = wp.media_details?.filesize;
      if (typeof actualBytes !== 'number' || actualBytes < 1 || actualBytes >= MAX_WEB_BYTES) throw new Error('wordpress_media_size_unverified');
      m.wordpress_bytes = actualBytes;
    }
    stage = 'updating_content';
    const read = await deps.bridge(site, '/post/read', { post_id: job.post_id });
    if (read.post_status !== 'draft') throw new Error('post_not_draft');
    for (const m of job.media.slice(1)) if (!read.content.includes(`wp-image-${m.media_id}`)) throw new Error('inline_media_missing');
    const imageContent = site.image_blocks === 'core' ? coreImageBlocks(job.media.slice(1), args.title) : read.content;
    const content = args.html + '\n\n' + imageContent;
    const updated = await deps.bridge(site, '/draft/update', { post_id: job.post_id, content, expect_sha256: read.content_sha256 });
    if (updated.post_status !== 'draft' || updated.content !== content) throw new Error('content_readback_mismatch');
    const result = { ok: true, request_id: args.request_id, site_id: args.site_id, post_id: job.post_id, status: 'draft',
      featured_media_id: job.media[0].media_id, media_ids: job.media.map(m => m.media_id), images: job.media,
      preview_url: `${site.base_url}/?p=${job.post_id}&preview=true`, edit_url: `${site.base_url}/wp-admin/post.php?post=${job.post_id}&action=edit`, errors: [] };
    job.stage = 'complete'; job.result = result; await atomicJson(jobFile, job);
    return result;
  } catch (e) {
    // Only known error codes escape: fetch errors may contain signed URLs or auth headers.
    const code = /^[a-z][a-z0-9_]{1,140}$/.test(e.message || '') ? e.message : 'operation_failed';
    const result = { ok: false, request_id: args.request_id, site_id: args.site_id, post_id: job?.post_id || null,
      media_ids: (job?.media || []).map(m => m.media_id).filter(Boolean), images: job?.media || [],
      error: code, errors: [{ stage, code }], retryable: !jobFile, needs_reconciliation: Boolean(jobFile),
      ...(job?.post_id ? { preview_url: `${site.base_url}/?p=${job.post_id}&preview=true` } : {}) };
    if (ownsJob && job) { job.stage = stage; job.result = result; await atomicJson(jobFile, job); }
    return result;
  }
}

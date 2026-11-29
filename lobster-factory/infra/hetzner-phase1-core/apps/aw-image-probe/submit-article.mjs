// G4 submit_article: native ChatGPT pictures -> WebP in R2 (no crop: next-admin cuts ratios, G2) -> the article and the
// picture URLs handed to next-admin's internal route, which makes the topic (acceptExternalSubmission).
// S1: which sites take hand-ins is next-admin's list (GET intake-sites), not PROBE_SITES_JSON: the probe holds no keys for them.
import { createHash } from 'node:crypto';
import { mkdir, unlink } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { z } from 'zod';
import { fetchImage } from './download.mjs';
import { toWebUnder150KB, putDesignObject, buildWebImageKey } from './existing-runtime.mjs';
import { TestPostInput, stateDir, requestFile, loadRequestJob, claim, atomicJson, serialized } from './test-post.mjs';

const hash = (v) => createHash('sha256').update(v).digest('hex');
const MAX_WEB_BYTES = 200_000;
/** Same limit as next-admin lib/content/topics/external-submission.ts MAX_MARKDOWN_CHARS. */
export const MAX_MARKDOWN_CHARS = 400_000;
export const INTAKE_BASE = 'http://next-admin:3000/api/internal/content';
export const INTAKE_URL = `${INTAKE_BASE}/external-submission`;

const NativeFile = z.object({ download_url: z.string(), file_id: z.string().min(1), mime_type: z.string().optional(), file_name: z.string().optional() });
export const SubmitArticleInput = z.object({
  site_id: TestPostInput.shape.site_id,
  request_id: TestPostInput.shape.request_id,
  markdown: z.string().min(1).max(MAX_MARKDOWN_CHARS)
    .describe('Whole article in Markdown: the CONTENT_META block (SEO_TITLE, META_DESC, FOCUS_KEYWORD, COVER_TITLE, COVER_SUBTITLE) then the body with one ![alt](IMAGE_PLACEHOLDER_N) per body image.'),
  body_images: z.array(NativeFile).min(3).max(4).describe('3-4 actual image files from this conversation, in IMAGE_PLACEHOLDER order. Pass files, never paths or sandbox links.'),
  cover_image: NativeFile.describe('One 16:9 cover background image file with NO text on it (the layout adds COVER_TITLE / COVER_SUBTITLE).'),
  square_image: NativeFile.optional().describe('Optional 1:1 image file for social covers; absent = cut from the cover.'),
  social: z.record(z.string(), z.string()).describe('Social post text per channel, e.g. {"facebook": "..."}.'),
}).strict();

function intakeDeps(overrides = {}) {
  return { fetch, secret: (process.env.CONTENT_INTAKE_SECRET || '').trim(), intakeUrl: INTAKE_URL, intakeBase: INTAKE_BASE, ...overrides };
}

/** GET one of next-admin's internal content routes with the Bearer secret: { status, ok, value } (value = parsed JSON or null). */
async function intakeGet(deps, url) {
  if (!deps.secret) throw Error('intake_not_configured');
  let res;
  try {
    res = await deps.fetch(url, { redirect: 'error', signal: AbortSignal.timeout(20_000), headers: { Authorization: `Bearer ${deps.secret}` } });
  } catch { throw Error('intake_unreachable'); }
  return { status: res.status, ok: res.ok, value: await res.json().catch(() => null) };
}

/** S1: the sites next-admin takes hand-ins for: [{ site_id, name, url, channels, daily_count }]. Throws when it cannot say. */
export async function listIntakeSites(overrides = {}) {
  const deps = intakeDeps(overrides);
  const r = await intakeGet(deps, `${deps.intakeBase}/intake-sites`);
  if (!r.ok || r.value?.ok !== true) throw Error(`intake_http_${r.status}`);
  if (!Array.isArray(r.value.sites)) throw Error('intake_response_invalid');
  return r.value.sites;
}

/** S2: one listed site's writing brief, or null when next-admin does not list the site. */
export async function getIntakeBrief(siteId, overrides = {}) {
  const deps = intakeDeps(overrides);
  const url = new URL(`${deps.intakeBase}/intake-brief`);
  url.searchParams.set('site_id', siteId);
  const r = await intakeGet(deps, url);
  if (r.status === 404 && r.value?.code === 'site_not_found') return null;
  if (!r.ok || r.value?.ok !== true || !r.value.brief || typeof r.value.brief !== 'object') throw Error(`intake_http_${r.status}`);
  return r.value.brief;
}
/** S7: next-admin's hand-in report for one day ("YYYY-MM-DD"; absent = each organization's today): [{ site_id, date, daily,
 *  counts, articles }]. Throws when it cannot say. */
export async function getIntakeReport(date, overrides = {}) {
  const deps = intakeDeps(overrides);
  const url = new URL(`${deps.intakeBase}/intake-report`);
  if (date) url.searchParams.set('date', date);
  const r = await intakeGet(deps, url);
  if (!r.ok || r.value?.ok !== true) throw Error(r.value?.code === 'bad_date' ? 'bad_date' : `intake_http_${r.status}`);
  if (!Array.isArray(r.value.sites)) throw Error('intake_response_invalid');
  return r.value.sites;
}
const known = (e, fallback) => /^[a-z][a-z0-9_]{1,140}$/.test(e?.message || '') ? e.message : fallback;

/** POST the hand-in. definitive = the route answered for this request (202 topic, or a refusal with its code);
 *  otherwise sending the same payload again is safe: the route returns the same topic for the same request_id. */
async function postIntake(deps, payload) {
  let res;
  try {
    res = await deps.fetch(deps.intakeUrl, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(60_000), body: JSON.stringify(payload),
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${deps.secret}` },
    });
  } catch { return { definitive: false, error: 'intake_unreachable' }; }
  const value = await res.json().catch(() => null);
  if (res.status === 202 && value?.ok === true && typeof value.topicId === 'string') return { definitive: true, value };
  // 401 = our secret is wrong or unset there: a configuration fault, retryable once fixed
  if ([400, 403, 404, 409].includes(res.status) && value?.ok === false && typeof value.code === 'string') return { definitive: true, value };
  return { definitive: false, error: `intake_http_${res.status}` };
}

/** The topic next-admin made for (site_id, request_id): { topic_id, status, last_error }, or null when there is none. */
export async function getIntakeTopic(siteId, requestId, overrides = {}) {
  const deps = intakeDeps(overrides);
  const url = new URL(deps.intakeUrl);
  url.searchParams.set('site_id', siteId); url.searchParams.set('request_id', requestId);
  const { status, ok, value: v } = await intakeGet(deps, url);
  if (status === 404 && v?.code === 'topic_not_found') return null;
  if (!ok || v?.ok !== true) throw Error(`intake_http_${status}`);
  return { topic_id: v.topicId, status: v.status, last_error: v.lastError ?? null };
}

export function submitArticle(input, overrides = {}) {
  return serialized(() => execute(input, overrides));
}

async function toWeb(deps, file) {
  const { bytes } = await deps.download(file.download_url);
  const meta = await sharp(bytes, { limitInputPixels: 25_000_000 }).metadata();
  if (!['png', 'jpeg', 'webp', 'gif'].includes(meta.format) || (meta.pages || 1) !== 1) throw new Error('image_format_refused');
  const web = await deps.encode(bytes); // existing ladder: fits inside 1280 px keeping the ratio
  const out = web.length ? await sharp(web).metadata() : null;
  if (!out || out.format !== 'webp' || web.length >= MAX_WEB_BYTES) throw new Error('webp_size_or_format_failed');
  return { web, original_bytes: bytes.length, bytes: web.length, width: out.width, height: out.height };
}

async function execute(input, overrides) {
  const args = SubmitArticleInput.parse(input);
  const deps = { download: fetchImage, encode: toWebUnder150KB, put: putDesignObject, key: buildWebImageKey, ...intakeDeps(overrides), ...overrides };
  const { site_id, request_id } = args;
  if (!deps.secret) return { ok: false, request_id, site_id, error: 'intake_not_configured', retryable: false };
  let listed;
  try { listed = (await listIntakeSites(deps)).map(s => s.site_id); } catch (e) {
    const code = known(e, 'intake_unavailable');
    return { ok: false, request_id, site_id, error: code, errors: [{ stage: 'sites', code }], retryable: true };
  }
  if (!listed.includes(site_id)) return { ok: false, error: 'site_not_allowed', allowed_sites: listed };
  const roles = [...args.body_images.map(() => 'body'), 'cover', ...(args.square_image ? ['square'] : [])];
  const files = [...args.body_images, args.cover_image, ...(args.square_image ? [args.square_image] : [])];
  // Explicit ID pins retries even when OpenAI's signed download URLs expire or change.
  const intent = hash(JSON.stringify(['submit_article', site_id, args.markdown, roles, files.map(f => f.file_id),
    Object.entries(args.social).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))]));
  const dir = overrides.stateDir || stateDir();
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const reqFile = requestFile(dir, site_id, request_id);
  const jobName = 'job-' + hash(JSON.stringify(['submit_article', site_id, request_id]));
  const jobFile = path.join(dir, jobName + '.json');
  const stored = await loadRequestJob(dir, site_id, request_id);
  let job, stage = 'download';
  if (stored) {
    if (stored.request.intent !== intent) return { ok: false, error: 'request_id_conflict' };
    job = stored.job;
    if (job?.result && (job.result.ok || job.result.retryable === false)) return { ...job.result, replayed: true };
    // uploaded but the route's answer is unknown: the same URLs again, no new download or upload
    if (!job?.payload) return { ok: false, error: 'submission_in_progress_or_unknown', request_id, retryable: false };
  } else {
    const images = [];
    try {
      for (const [i, file] of files.entries()) images.push({ role: roles[i], ...await toWeb(deps, file) });
    } catch (e) {
      const code = known(e, 'operation_failed');
      return { ok: false, request_id, site_id, error: code, errors: [{ stage, code }], retryable: true };
    }
    if (!await claim(reqFile, { intent, job: jobName, tool: 'submit_article' })) return { ok: false, error: 'submission_in_progress_or_unknown', request_id, retryable: false };
    job = { tool: 'submit_article', request_id, site_id, stage: 'claimed', images: [] };
    if (!await claim(jobFile, job)) return { ok: false, error: 'submission_in_progress_or_unknown', request_id, retryable: false };
    stage = 'storage';
    try {
      for (const image of images) {
        // web/YYYY-MM/<uuid>.webp: the only web/ shape next-admin's DESIGN_KEY_RE accepts
        const put = await deps.put(deps.key(), image.web, 'image/webp');
        if (!put.ok) throw new Error('r2_upload_failed');
        job.images.push({ role: image.role, url: put.publicUrl, bytes: image.bytes, original_bytes: image.original_bytes, width: image.width, height: image.height, mime_type: 'image/webp' });
      }
      const url = (role) => job.images.filter(m => m.role === role).map(m => m.url);
      job.payload = { site_id, request_id, markdown: args.markdown, body_images: url('body'), cover_image: url('cover')[0],
        ...(args.square_image ? { square_image: url('square')[0] } : {}), social: args.social };
      job.stage = 'posting'; await atomicJson(jobFile, job); // durable BEFORE the hand-in
    } catch (e) {
      // nothing reached next-admin: free the request so a retry starts over (the uploaded web copies are unreferenced)
      await unlink(jobFile).catch(() => {}); await unlink(reqFile).catch(() => {});
      const code = known(e, 'operation_failed');
      return { ok: false, request_id, site_id, error: code, errors: [{ stage, code }], retryable: true };
    }
  }
  stage = 'posting';
  const answer = await postIntake(deps, job.payload);
  const images = job.images;
  let result;
  if (answer.definitive && answer.value.ok) {
    const v = answer.value;
    result = { ok: true, request_id, site_id, topic_id: v.topicId, topic_status: v.status, created: v.created,
      missing_social: v.missingSocial ?? [], ...(v.note ? { note: v.note } : {}), images, errors: [] };
    job.stage = 'submitted';
  } else if (answer.definitive) {
    const v = answer.value;
    result = { ok: false, request_id, site_id, error: `intake_${v.code}`, message: String(v.error ?? '').slice(0, 500), images,
      errors: [{ stage, code: v.code }], retryable: false };
    job.stage = 'refused';
  } else {
    result = { ok: false, request_id, site_id, error: answer.error, images, errors: [{ stage, code: answer.error }], retryable: true };
  }
  job.result = result; await atomicJson(jobFile, job);
  return result;
}

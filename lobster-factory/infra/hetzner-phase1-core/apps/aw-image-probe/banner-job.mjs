// Banner 「GPT 訂閱」 (operator 2026-11-30): the owner says a code (BN-XXXXX) in ChatGPT; get_banner_job reads the step the
// banner page opened (next-admin lib/banner/gpt-jobs.ts via /api/internal/banner/gpt-job), ChatGPT writes / draws it,
// submit_banner_result hands it back. Pictures: native ChatGPT files -> WebP (no crop: the banner crops) -> R2 -> next-admin.
// Same Bearer secret as the content hand-ins (CONTENT_INTAKE_SECRET). No AI generation API is called here.
import sharp from 'sharp';
import { z } from 'zod';
import { fetchImage } from './download.mjs';
import { putDesignObject, buildWebImageKey } from './existing-runtime.mjs';

export const BANNER_JOB_URL = 'http://next-admin:3000/api/internal/banner/gpt-job';
const CODE = z.string().trim().regex(/^BN-[A-Za-z0-9]{5}$/).describe('The code the operator said, e.g. BN-7K3QD');
const NativeFile = z.object({ download_url: z.string(), file_id: z.string().min(1), mime_type: z.string().optional(), file_name: z.string().optional() });

export const GetBannerJobInput = { code: CODE.optional().describe('Leave out when the operator just said 「做 banner」: the newest banner job is taken. Pass the code get_banner_job returned for the next steps.') };
export const SubmitBannerResultInput = {
  code: CODE,
  step: z.string().min(8).max(64).describe('The step id get_banner_job returned'),
  text: z.string().min(1).max(60_000).optional().describe('For a text step: your whole JSON answer'),
  images: z.array(NativeFile).min(1).max(12).optional().describe('For a picture step: the image FILES from this conversation, in prompt order. Pass files, never paths or links.'),
};

function deps(overrides = {}) {
  return { fetch, secret: (process.env.CONTENT_INTAKE_SECRET || '').trim(), url: BANNER_JOB_URL, download: fetchImage, put: putDesignObject, key: buildWebImageKey,
    encode: (buf) => sharp(buf).rotate().resize({ width: 2752, height: 2752, fit: 'inside', withoutEnlargement: true }).webp({ quality: 88 }).toBuffer(), ...overrides };
}
async function call(d, init, query = '') {
  if (!d.secret) throw Error('intake_not_configured');
  let res;
  try {
    res = await d.fetch(`${d.url}${query}`, { redirect: 'error', signal: AbortSignal.timeout(60_000), ...init,
      headers: { Authorization: `Bearer ${d.secret}`, ...(init.body ? { 'Content-Type': 'application/json' } : {}) } });
  } catch { throw Error('banner_job_unreachable'); }
  return { status: res.status, value: await res.json().catch(() => null) };
}

/** The next step of job `code` (waits up to 50 s for the page to add one): instructions + reference pictures. */
export async function getBannerJob({ code }, overrides = {}) {
  const d = deps(overrides);
  const r = await call(d, { method: 'GET' }, `?${code ? `code=${encodeURIComponent(code.toUpperCase())}&` : ''}wait=50000`);
  if (r.status === 404) return { ok: false, error: 'job_not_found', hint: '現在沒有 banner 工作：請操作者先在 banner 頁按 GPT 訂閱的按鈕，再說「做 banner」。' };
  if (!r.value?.ok) return { ok: false, error: r.value?.error || `banner_job_http_${r.status}` };
  if (r.value.done) return { ok: true, code: r.value.code, done: true, message: '這個代碼目前沒有待做的步驟：已全部完成，告訴操作者回 banner 頁看結果。' };
  const { step, kind, instructions, refs = [], count = 0, aspects = [] } = r.value;
  return { ok: true, code: r.value.code, step, kind, count, aspects, refs, instructions };
}

/** One step's answer: text as is; pictures re-encoded to WebP in R2, their URLs handed to next-admin. */
export async function submitBannerResult(args, overrides = {}) {
  const d = deps(overrides);
  const body = { code: args.code.toUpperCase(), step: args.step };
  if (args.text) body.text = args.text;
  if (args.images?.length) {
    body.images = [];
    for (const f of args.images) {
      const buf = await d.download(f.download_url);
      const web = await d.encode(buf);
      const put = await d.put(d.key(), web, 'image/webp');
      if (!put?.ok) return { ok: false, error: put?.error || 'r2_put_failed' };
      body.images.push(put.publicUrl);
    }
  }
  if (!body.text && !body.images) return { ok: false, error: 'text_or_images_required' };
  const r = await call(d, { method: 'POST', body: JSON.stringify(body) });
  if (!r.value?.ok) return { ok: false, error: r.value?.error || `banner_job_http_${r.status}` };
  return { ok: true, code: body.code, step: body.step, next: '再呼叫 get_banner_job（同一個 code）拿下一步；回 done 才結束。' };
}

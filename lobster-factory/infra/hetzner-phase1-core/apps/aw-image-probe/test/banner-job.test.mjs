import test from 'node:test';
import assert from 'node:assert/strict';
import { getBannerJob, submitBannerResult } from '../banner-job.mjs';

const reply = (status, value) => async () => ({ status, json: async () => value });

test('get_banner_job: the step and its instructions; an unknown code says to press again', async () => {
  let asked = '';
  const fetch = async (url, init) => { asked = url; assert.equal(init.headers.Authorization, 'Bearer s'); return { status: 200, json: async () => ({ ok: true, code: 'BN-ABCDE', step: 'step-1234', kind: 'text', instructions: 'do it' }) }; };
  const r = await getBannerJob({ code: 'bn-abcde' }, { fetch, secret: 's' });
  assert.match(asked, /code=BN-ABCDE&wait=50000$/);
  assert.deepEqual([r.ok, r.step, r.kind, r.instructions], [true, 'step-1234', 'text', 'do it']);
  const gone = await getBannerJob({ code: 'BN-ZZZZZ' }, { fetch: reply(404, { ok: false, error: 'job_not_found' }), secret: 's' });
  assert.equal(gone.error, 'job_not_found');
});

test('submit_banner_result: pictures are re-encoded, put in R2 in order, and only their URLs go to next-admin', async () => {
  let sent;
  const fetch = async (_url, init) => { sent = JSON.parse(init.body); return { status: 200, json: async () => ({ ok: true }) }; };
  let n = 0;
  const r = await submitBannerResult({ code: 'BN-ABCDE', step: 'step-1234', images: [{ download_url: 'a', file_id: '1' }, { download_url: 'b', file_id: '2' }] }, {
    fetch, secret: 's', download: async (u) => Buffer.from(u), encode: async (b) => b, key: () => `web/k${++n}.webp`,
    put: async (key) => ({ ok: true, publicUrl: `https://pub/${key}` }),
  });
  assert.equal(r.ok, true);
  assert.deepEqual(sent, { code: 'BN-ABCDE', step: 'step-1234', images: ['https://pub/web/k1.webp', 'https://pub/web/k2.webp'] });
});

test('submit_banner_result: no secret = refused before anything is sent', async () => {
  await assert.rejects(submitBannerResult({ code: 'BN-ABCDE', step: 'step-1234', text: '{}' }, { secret: '' }), /intake_not_configured/);
});

// Card W20 browser check (not in the gate: needs Edge): the 三視圖＋表情 panel sends 2 sheet jobs (main picture only), shows
// both on their cards when done, deletes one, and the saved character keeps sheets ⊆ references. generations.create is stubbed: no paid call.
const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const { isolatedServer } = require('./isolated-server.cjs');
(async () => {
  const { base } = await isolatedServer('vw-w20-'), browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    const page = await browser.newPage();
    const errs = []; page.on('pageerror', (e) => errs.push(e.message));
    await page.goto(base); await page.waitForFunction(() => VideoWorkbench.router);
    const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    await page.evaluate(async (png) => { await VideoWorkbench.characters.save({ id: 'w20', name: '阿紙', description: '剪紙女孩', style: '預設（寫實）', references: [png], image: png }); await VideoWorkbench.flush(); }, png);
    await page.locator('#charactersNav').click();
    const frame = page.frameLocator('#charactersFrame');
    await frame.locator('[data-tab=mine]').click();
    await frame.locator('.character', { hasText: '阿紙' }).locator('[data-act=edit]').click();
    await frame.locator('[data-sub=extend]').dispatchEvent('click');
    await frame.locator('[data-extension=angles]').dispatchEvent('click');
    const btn = frame.locator('#generateSheets');
    await btn.waitFor();
    console.log('button:', await btn.textContent());
    const f = page.frames().find((x) => /characters/.test(x.url()));
    await f.evaluate(() => { window.__sent = []; VideoWorkbench.generations.create = async (i) => { window.__sent.push(i); return { id: 'j' + window.__sent.length, status: 'succeeded', type: 'image', input: i, result: { url: '/media/sheet' + window.__sent.length + '.png' } }; }; VideoWorkbench.showJob = (job, o) => { window.__apply = window.__apply || []; window.__apply.push([job, o]); }; });
    await btn.dispatchEvent('click');
    await f.waitForFunction(() => window.__sent.length === 2);
    const sent = await f.evaluate(() => window.__sent.map((i) => ({ op: i.operation, ratio: i.ratio, refs: i.character.references.length, p: i.prompt })));
    console.log(JSON.stringify(sent, null, 1));
    // Live fix 2026-12-03: both land on their cards when done -- no result window (the second one hid the first).
    await frame.locator('[data-sheet-regen]').nth(1).waitFor();
    assert.equal(await frame.locator('[data-sheet-regen]').count(), 2);
    assert.equal(await f.evaluate(() => (window.__apply || []).length), 0, 'no result window per sheet');
    await frame.locator('[data-sheet-delete=expressions]').dispatchEvent('click');
    assert.equal(await frame.locator('[data-sheet-regen]').count(), 1);
    await frame.locator('#backEdit').dispatchEvent('click');
    await frame.locator('#save').dispatchEvent('click');
    const saved = await page.evaluate(async () => (await VideoWorkbench.characters.list()).find((c) => c.id === 'w20'));
    console.log('saved sheets', JSON.stringify(saved.sheets), 'refs', saved.references.length);
    assert.deepEqual(Object.keys(saved.sheets), ['turnaround']);
    assert.deepEqual(errs, []);
    console.log('SCRATCH PASS');
  } finally { await browser.close(); }
})().catch((e) => { console.error(e); process.exitCode = 1; });

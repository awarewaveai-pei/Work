const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const { isolatedServer } = require('./isolated-server.cjs');
const { catalog } = require('../backend/visual-styles.cjs');
(async () => {
  // One list: the character page names no catalog style of its own.
  const source = fs.readFileSync(path.join(__dirname, '../scripts/characters-0.js'), 'utf8');
  assert.deepEqual(catalog.filter((s) => s.prompt && ['"', "'", '`'].some((q) => source.includes(q + s.zh + q))).map((s) => s.zh), []);
  const { base } = await isolatedServer('vw-w3-'), browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(base); await page.waitForFunction(() => VideoWorkbench.router);
    // A catalog name, the page's old default, and a name the list does not have.
    const old = ['清透紀實', '預設（寫實）', '已下架的舊風格'];
    await page.evaluate(async (old) => { for (const [i, style] of old.entries()) await VideoWorkbench.characters.save({ id: 'old-' + i, name: '舊角色' + i, style }); await VideoWorkbench.flush(); }, old);
    await page.locator('#charactersNav').click();
    const frame = page.frameLocator('#charactersFrame');
    await frame.locator('[data-tab=mine]').click();
    for (const [i, style] of old.entries()) {
      await frame.locator('.character', { hasText: '舊角色' + i }).locator('[data-act=edit]').click();
      await frame.locator('[data-style="清透紀實"]').waitFor();
      assert.equal(await frame.locator('[data-style][aria-pressed=true]').getAttribute('data-style'), style);
      const offList = style === '已下架的舊風格' ? 1 : 0;
      assert.equal(await frame.locator('[data-style]').count(), catalog.filter((s) => s.prompt).length + 1 + offList);
      await frame.locator('#save').click();
      await frame.locator('#modalInner').waitFor({ state: 'hidden' });
      const saved = await page.evaluate(async (id) => (await VideoWorkbench.characters.list()).find((c) => c.id === id), 'old-' + i);
      assert.equal(saved.style, style);
    }
    console.log('PASS W3: one style list; old style values load, show as selected and save unchanged');
  } finally { await browser.close(); }
})().catch((e) => { console.error(e); process.exitCode = 1; });

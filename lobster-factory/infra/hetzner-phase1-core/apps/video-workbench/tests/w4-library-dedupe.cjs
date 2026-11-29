// Card W4.3: 加入素材庫 on a character whose picture is already in the library (its generated job asset) adds no second
// entry: that entry gets the character's name. A picture not yet there joins once, however many clicks.
// Real browser, isolated data dir.
const assert = require("node:assert/strict"),
  { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const { isolatedServer } = require("./isolated-server.cjs");

(async () => {
  const { base } = await isolatedServer("vw-w4-library-");
  const browser = await chromium.launch({ channel: "msedge", headless: true });
  try {
    const page = await browser.newPage(),
      errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(base + "/pages/characters.html");
    await page.waitForFunction(() => window.VideoWorkbench?.assets);
    await page.evaluate(async () => {
      await VideoWorkbench.assets.save({ id: "job-abc12345", kind: "image", name: "character-image-abc12345", url: "/generated/a.png", type: "image/png", origin: { kind: "ai_generated" } });
      await VideoWorkbench.characters.save({ id: "c1", name: "小夜", image: "/generated/a.png" });
      await VideoWorkbench.characters.save({ id: "c2", name: "阿光", image: "/generated/b.png" });
    });
    await page.reload();
    await page.locator('#topTabs button[data-tab="mine"]').click();
    for (const name of ["小夜", "阿光"]) {
      const add = page.locator("article.character", { hasText: name }).getByRole("button", { name: "＋ 加入素材庫" });
      await add.click();
      await page.waitForTimeout(200);
      await add.click();
      await page.waitForTimeout(200);
    }
    const rows = await page.evaluate(async () => (await VideoWorkbench.assets.list()).map((a) => ({ id: a.id, name: a.name, url: a.url })));
    const a = rows.filter((r) => r.url === "/generated/a.png"), b = rows.filter((r) => r.url === "/generated/b.png");
    assert.deepEqual(a, [{ id: "job-abc12345", name: "小夜", url: "/generated/a.png" }], "同一張圖已在素材庫：不加第二筆，改標角色名");
    assert.equal(b.length, 1, "新圖按兩次只進一筆：" + JSON.stringify(b));
    // Two characters sharing one picture not in the assets: the second joins nothing (Codex W4 round 2).
    // Reopening the job's panel (jobs-view.js saveJob) keeps the character name given to its asset.
    const after = await page.evaluate(async () => {
      await VideoWorkbench.characters.save({ id: "c3", name: "阿光二號", image: "/generated/b.png" });
      await VideoWorkbench.assets.addCharacter((await VideoWorkbench.characters.list()).find((c) => c.id === "c3"));
      await VideoWorkbench.assets.saveJob({ id: "abc12345", type: "image", status: "succeeded", input: { operation: "character-image" }, result: { url: "/generated/a.png" } });
      const rows = await VideoWorkbench.assets.list();
      return { b: rows.filter((r) => r.url === "/generated/b.png").length, a: rows.filter((r) => r.url === "/generated/a.png").map((r) => r.name) };
    });
    assert.deepEqual(after, { b: 1, a: ["小夜"] });
    assert.deepEqual(errors, []);
    console.log("PASS 加入素材庫：同檔不增筆、改標角色名；新圖按兩次只一筆；兩角色同圖只一筆；重開任務面板不洗掉角色名");
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

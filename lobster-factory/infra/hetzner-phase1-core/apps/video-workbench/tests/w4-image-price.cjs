// Card W4.1: the image button's price is the price of the image the request sends. Every OpenAI image request names its
// quality (generation-policy.cjs IMAGE_QUALITY, never "auto") and /capabilities prices video.image from cost-model's
// openai-<that quality> row; with and without a reference picture. Fake fetchImpl only.
const assert = require("node:assert/strict"), path = require("node:path");
const { isolatedServer } = require("./isolated-server.cjs");
const { IMAGE_QUALITY } = require("../backend/generation-policy.cjs");
const appDir = require("../backend/appearance.cjs").resolveSource(path.join(__dirname, ".."), process.env);
const { IMAGE_RATES } = require(path.join(appDir, "lib/ai/cost-model.ts"));
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jTioAAAAASUVORK5CYII=", "base64");

(async () => {
  const sent = [];
  const fetchImpl = async (url, init = {}) => {
    if (url === "https://api.openai.com/v1/images/generations") sent.push({ url, fields: JSON.parse(init.body) });
    else if (url === "https://api.openai.com/v1/images/edits") sent.push({ url, fields: Object.fromEntries([...init.body.entries()].filter(([, v]) => typeof v === "string")) });
    else throw Error("unexpected provider url " + url);
    return Response.json({ data: [{ b64_json: png.toString("base64") }] }); // no usage: the charge falls back to the same row
  };
  const { base } = await isolatedServer("vw-w4-price-", { fetchImpl });
  const call = async (route, body) => (await fetch(base + "/api/vw" + route, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {})).json();
  const row = IMAGE_RATES["openai-" + IMAGE_QUALITY];
  assert.ok(row && row.usd > 0, "cost-model 沒有 openai-" + IMAGE_QUALITY + " 這一列");
  assert.notEqual(IMAGE_QUALITY, "auto");
  const caps = await call("/capabilities"), price = caps.prices["video.image"];
  // DISPATCH 批 8 F4: the button showed the catalog row (US$0.07 = NT$2.24) while a run was charged ~US$0.02. The shown
  // price is now the charge's own imageUsd on the measured usage (provider-cost.cjs IMAGE_RUN_ESTIMATE) for 0..4 refs.
  const cost = require("../backend/provider-cost.cjs"), est = cost.imageEstimate(caps.models.image, IMAGE_QUALITY);
  assert.ok(est, "送出的模型＋品質沒有實測估價：" + caps.models.image + " " + IMAGE_QUALITY);
  const window = {};
  require("node:vm").runInNewContext(["shared/models.js", "shared/paid-price.js"].map((f) => require("node:fs").readFileSync(path.join(__dirname, "..", f), "utf8")).join("\n"), { window, crypto: globalThis.crypto });
  for (let refs = 0; refs <= 4; refs++)
    assert.ok(Math.abs(window.VideoWorkbenchPrices.imageUsd(caps, refs) - cost.imageUsd(caps.models.image, cost.estimateUsage(est, refs), IMAGE_QUALITY)) < 1e-9, refs + " 張參考圖：按鈕價 ≠ 計費函式");
  // ledger anchors (live 2026-11-29..12-03): 1 ref US$0.0195-0.0225, 3 refs US$0.04465
  assert.ok(Math.abs(window.VideoWorkbenchPrices.imageUsd(caps, 1) - 0.0199) < 0.003, "1 張參考圖不是帳上的價");
  assert.ok(Math.abs(window.VideoWorkbenchPrices.imageUsd(caps, 3) - 0.04465) < 0.001, "3 張參考圖不是帳上的價");
  assert.match(window.VideoWorkbenchPrices.text("video.image", caps, undefined, undefined, 1), /^約 NT\$0\.6\d／張$/);
  assert.ok(price.usd < row.usd / 3, "又變回目錄價");

  const settle = async (id) => {
    for (let i = 0; i < 100; i++) {
      const j = await call("/generations/" + id);
      if (!["queued", "running"].includes(j.status)) return j;
      await new Promise((r) => setTimeout(r, 30));
    }
    throw Error("job did not finish");
  };
  const ref = { url: "data:image/png;base64," + png.toString("base64"), type: "image/png" };
  for (const [ratio, refs, size] of [["16:9", undefined, "1536x1024"], ["1:1", { images: [ref] }, "1024x1024"]]) {
    const job = await settle((await call("/generations", { type: "image", prompt: "海邊的女孩", settings: { ratio }, references: refs })).id);
    assert.equal(job.status, "succeeded", job.error);
    const req = sent.at(-1);
    assert.equal(req.url.endsWith(refs ? "/edits" : "/generations"), true);
    assert.equal(req.fields.quality, IMAGE_QUALITY, "送出的品質與按鈕價格不同");
    assert.equal(req.fields.size, size);
    assert.equal(job.costUsd, row.usd, "沒有 usage 時的扣款應與按鈕同一列");
  }
  console.log(`PASS 生圖按鈕價格＝計費函式算實測用量（0–4 張參考圖，對得上帳上 1 張與 3 張的價）；有無參考圖都送同一品質（${IMAGE_QUALITY}）`);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

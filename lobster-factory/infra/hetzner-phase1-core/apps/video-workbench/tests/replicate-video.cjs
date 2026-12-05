// Card RV (docs/replicate-video-models-plan-20261105.md): a video job runs the model it names. Replicate models come
// from next-admin lib/ai/video-motion-models.ts (fields compared with its buildInput, not a copy); sora-2 (shut down
// 2026-09-24) and unknown ids run the default model; Runway / Luma / Veo (removed 2026-11-30) run their replacement with a
// notice (section 9). Gemini Omni (backend/gemini-video.cjs) is the default when the Gemini key is set, Seedance 2.0 Mini
// otherwise (section 8). Fake fetchImpl only, no real provider call.
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path");
const { isolatedServer } = require("./isolated-server.cjs");
const { resolveSource } = require("../backend/appearance.cjs");

const appDir = resolveSource(path.join(__dirname, ".."), process.env);
const { MOTION_MODELS } = require(path.join(appDir, "lib/ai/video-motion-models.ts"));
const { VIDEO_MOTION_RATES, GEMINI_VIDEO_RATES } = require(path.join(appDir, "lib/ai/cost-model.ts"));
const OMNI = "gemini-omni-1.2-flash", SEED = "seedance-2-0-mini", KLING = "kling-v4-flash";
const REMOVED = { "runway-gen4-turbo": "Runway Gen-4 Turbo", "veo-3-1-fast": "Google Veo 3.1 Fast", "veo-3-1": "Google Veo 3.1", "luma-ray-3-2": "Luma Ray 3.2" };
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jTioAAAAASUVORK5CYII=", "base64");
const mp4 = Buffer.from("fake-mp4-bytes");

function fakeProviders({ replicateStatus = "succeeded", cancelOk = true, statusGate = null } = {}) {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    calls.push({ url, method: init.method || "GET", headers: init.headers, body: init.body });
    if (/^https:\/\/api\.replicate\.com\/v1\/models\/.+\/predictions$/.test(url)) return Response.json({ id: "pred-v1", status: "starting" });
    if (url.endsWith("/cancel")) return cancelOk ? Response.json({ id: "pred-v1", status: "canceled" }) : Response.json({ detail: "busy" }, { status: 429 });
    if (url === "https://api.replicate.com/v1/predictions/pred-v1") {
      if (statusGate) await statusGate;
      return Response.json(replicateStatus === "succeeded" ? { id: "pred-v1", status: "succeeded", output: "https://replicate.delivery/x/out.mp4" } : { id: "pred-v1", status: replicateStatus });
    }
    if (url === "https://replicate.delivery/x/out.mp4") return new Response(mp4);
    throw Error("unexpected provider url " + url);
  };
  return { calls, fetchImpl };
}
const api = (base) => async (route, body, method = body === undefined ? "GET" : "POST") => {
  const r = await fetch(base + "/api/vw" + route, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, body: await r.json() };
};
const settle = async (call, id) => {
  for (let i = 0; i < 100; i++) {
    const { body } = await call("/generations/" + id);
    if (!["queued", "running"].includes(body.status)) return body;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw Error("job did not finish");
};
const video = (model, extra = {}) => ({ type: "video", mode: "reference", prompt: "海邊日出，鏡頭慢慢推近", settings: { model, ratio: "16:9", quality: "720p", duration: extra.duration ?? 5 }, ...extra.input });

(async () => {
  const env = { REPLICATE_API_TOKEN: "test-only-replicate" };
  // 1. capabilities without a Gemini key: Seedance 2.0 Mini is the default and first; Omni listed, unavailable. Only the
  // three models (operator 2026-11-30); the removed four are listed as retired, never as a choice.
  {
    const { base } = await isolatedServer("vw-rv-caps-", { fetchImpl: fakeProviders().fetchImpl, env });
    const caps = (await api(base)("/capabilities")).body;
    assert.deepEqual(caps.videoModels.map((m) => m.id), [SEED, OMNI, KLING]);
    assert.equal(caps.models.video, SEED);
    assert.equal(caps.videoModels[0].requiresImage, false);
    assert.deepEqual(caps.retiredVideoModels, { "sora-2": "Sora 2", "sora-2-pro": "Sora 2 Pro", ...REMOVED });
    // 靜音: only Seedance can switch its sound off; all three make sound.
    assert.deepEqual(Object.fromEntries(caps.videoModels.map((m) => [m.id, [m.audio, m.canMute]])), { [SEED]: [true, true], [OMNI]: [true, false], [KLING]: [true, false] });
    for (const m of caps.videoModels.filter((m) => m.id !== OMNI)) {
      assert.equal(m.usdPerSec, VIDEO_MOTION_RATES[m.id].usdPerSec, m.id + " 價格與 cost-model.ts 不同");
      assert.equal(m.model, MOTION_MODELS[m.id].slug);
      assert.equal(m.available, true);
    }
    assert.equal(caps.videoModels.find((m) => m.id === OMNI).available, false);
    // Each model carries its vendor's own picture limit; the top-level number is the default model's.
    assert.deepEqual(Object.fromEntries(caps.videoModels.map((m) => [m.id, m.maxImages])), { [SEED]: 9, [OMNI]: 6, [KLING]: 10 });
    assert.deepEqual(caps.videoModels.map((m) => m.multiImageDurations), [null, null, null]);
    assert.equal(caps.maxVideoImages, 9);
    console.log("PASS capabilities（無 Gemini 金鑰）：只有三個模型、預設 Seedance 2.0 Mini，Omni 列出但不可用，價格出自 cost-model.ts；只有 Seedance 能靜音");
  }
  // 2. Each Replicate model: request body = next-admin buildInput; result saved; origin and cost = rate x seconds. A model
  // reserved for one tool (onlyFor: Seedance 2.0 Fast, 破框) runs only there (tests/breakout.cjs).
  for (const [id, m] of Object.entries(MOTION_MODELS).filter(([, m]) => !m.onlyFor)) {
    const fake = fakeProviders();
    const { base, dataDir } = await isolatedServer("vw-rv-" + id + "-", { fetchImpl: fake.fetchImpl, env });
    const call = api(base);
    const seconds = m.defaultDurationSec, ref = "data:image/png;base64," + png.toString("base64");
    const sent = await call("/generations", video(id, { duration: seconds, input: { references: { images: [{ url: ref, type: "image/png" }] } } }));
    assert.equal(sent.status, 202, JSON.stringify(sent.body));
    const job = await settle(call, sent.body.id);
    assert.equal(job.status, "succeeded", job.error);
    const create = fake.calls.find((c) => c.url.includes("/v1/models/"));
    assert.equal(create.url, "https://api.replicate.com/v1/models/" + m.slug + "/predictions");
    const body = JSON.parse(create.body).input;
    const expected = m.buildInput({ imageUrl: body.image || body.start_image, prompt: body.prompt, aspectRatio: "16:9", durationSec: seconds, resolution: "720p" });
    assert.deepEqual(body, expected, id + " 送出的欄位與 video-motion-models.ts buildInput 不同");
    assert.match(body.image || body.start_image, /^data:image\/png;base64,/);
    assert.equal(create.headers.Authorization, "Bearer test-only-replicate");
    assert.deepEqual(fs.readFileSync(path.join(dataDir, job.result.url.slice(1))), mp4);
    assert.deepEqual(job.result.origin, { kind: "ai_generated", model: m.slug, provider: "Replicate", costUsd: Math.round(VIDEO_MOTION_RATES[id].usdPerSec * seconds * 1e6) / 1e6 });
    assert.equal(fake.calls.some((c) => c.url.startsWith("https://api.openai.com")), false, "Replicate 任務呼叫了 OpenAI");
  }
  console.log("PASS 每個 Replicate 模型：送出欄位＝NA buildInput、成品存檔、origin 與成本正確");
  // 2b. Seedance refusing a real-person reference picture (E005) reads in plain words; other failures keep the vendor text.
  {
    const failed = (model, error) => require("../backend/replicate-video.cjs").status({ id: "pred-x", model, env, fetchImpl: async () => Response.json({ id: "pred-x", status: "failed", error }) });
    const E005 = "Prediction failed: Async prediction failed: ModelError: The input or output was flagged as sensitive. Please try again with different inputs. (E005) (uIJ6l3ruRD)";
    assert.deepEqual(await failed("seedance-2-0-mini", E005), { status: "failed", error: "Seedance 拒絕了這次的圖片或內容。最常見的原因：Seedance 不接受看起來像真人的角色圖，請改用 Gemini Omni 或 Kling。", code: "refused" });
    // Another model's E005 is not about Seedance: the vendor text stays.
    assert.match((await failed(KLING, E005)).error, /^影片供應商狀態：failed（.*E005/);
    assert.match((await failed("seedance-2-0-mini", "CUDA out of memory")).error, /^影片供應商狀態：failed（CUDA out of memory）$/);
    // 2026-11-30 formal run: Seedance refused its own sound as possible copyright; plain words, not billed, try again.
    const COPYRIGHT = "Prediction failed: Async prediction failed: Exception: The request failed because the output audio may be related to copyright restrictions. Request id: 0217";
    for (const m of ["seedance-2-0-mini", "seedance-2-0-fast"]) assert.match((await failed(m, COPYRIGHT)).error, /^Seedance 生成的聲音可能有版權疑慮.*沒有扣錢.*再按一次/);
    assert.match((await failed(KLING, COPYRIGHT)).error, /^影片供應商狀態：failed（/);
  }
  console.log("PASS Seedance E005（真人角色圖被拒）顯示白話；其他失敗照舊顯示供應商原文");
  // 2c. Kling takes png / jpeg only: a WebP picture is refused before anything is sent; Seedance still takes it.
  {
    const webp = "data:image/webp;base64,AAAA", sent = [];
    const create = (model, pics) => require("../backend/replicate-video.cjs").create({ model, prompt: "p", ratio: "16:9", seconds: 5, env, ...pics,
      fetchImpl: async (url) => (sent.push(url), Response.json({ id: "pred-w" })) });
    for (const model of ["kling-v4-flash"])
      for (const pics of [{ imageUrl: webp }, { referenceImageUrls: ["data:image/png;base64,AAAA", webp] }])
        await assert.rejects(create(model, pics), (e) => e.status === 400 && /只接受 PNG、JPEG/.test(e.message), model);
    assert.equal(sent.length, 0, "WebP 被拒前就呼叫了 Replicate");
    assert.equal(await create("seedance-2-0-mini", { imageUrl: webp }), "pred-w");
  }
  console.log("PASS Kling 收到 WebP 圖：送出前就拒、不呼叫供應商；Seedance 照收");
  // 3. Old and unknown model values (an old Sora task resent, an old project's value, none) run the default model.
  for (const model of ["sora-2", "VideoWorkbench V3", undefined]) {
    const fake = fakeProviders();
    const { base } = await isolatedServer("vw-rv-sora-", { fetchImpl: fake.fetchImpl, env });
    const call = api(base);
    const sent = await call("/generations", video(model, { duration: 8 }));
    assert.equal(sent.status, 202, JSON.stringify(sent.body));
    const job = await settle(call, sent.body.id);
    assert.equal(job.status, "succeeded", job.error);
    assert.equal(fake.calls.find((c) => c.url.includes("/v1/models/")).url, "https://api.replicate.com/v1/models/" + MOTION_MODELS[SEED].slug + "/predictions");
    assert.deepEqual(job.result.origin, { kind: "ai_generated", model: MOTION_MODELS[SEED].slug, provider: "Replicate", costUsd: Math.round(8 * VIDEO_MOTION_RATES[SEED].usdPerSec * 1e6) / 1e6 });
    assert.equal(fake.calls.some((c) => c.url.startsWith("https://api.openai.com")), false);
  }
  console.log("PASS 舊值 sora-2／VideoWorkbench V3／無值：改用預設 Seedance 2.0 Mini，價格照它");
  // 4. Refused before any call: a length the model lacks, no Replicate token. (No model needs a picture any more.)
  {
    const fake = fakeProviders();
    const { base } = await isolatedServer("vw-rv-refuse-", { fetchImpl: fake.fetchImpl, env });
    const call = api(base);
    assert.equal(Object.values(MOTION_MODELS).some((m) => m.requiresImage), false);
    const badLength = await call("/generations", video(SEED, { duration: 3 }));
    assert.equal(badLength.status, 400);
    assert.match(badLength.body.error.message, /支援 4、5、/);
    const tooLong = await call("/generations", video(KLING, { duration: 21 }));
    assert.equal(tooLong.status, 400);
    assert.match(tooLong.body.error.message, /支援 3、4、.*、20 秒/);
    const { base: noKey } = await isolatedServer("vw-rv-nokey-", { fetchImpl: fake.fetchImpl });
    const missing = await api(noKey)("/generations", video(SEED, { duration: 4 }));
    assert.equal(missing.status, 503);
    assert.equal(fake.calls.length, 0, "被拒的任務呼叫了供應商");
  }
  console.log("PASS 送出前就拒：Seedance 3 秒、Kling 21 秒、沒有 Replicate 金鑰，皆未呼叫供應商");
  // 4b. More than one picture: each model takes what its vendor takes. Seedance sends 2-9 as reference_images (no first
  // frame beside them); more than the vendor's limit is refused before any call.
  {
    const fake = fakeProviders();
    const { base } = await isolatedServer("vw-rv-multi-", { fetchImpl: fake.fetchImpl, env });
    const call = api(base);
    const ref = "data:image/png;base64," + png.toString("base64");
    const pictures = (n) => ({ references: { images: Array.from({ length: n }, () => ({ url: ref, type: "image/png" })) } });
    for (const [id, max] of [[SEED, 9], [KLING, 10]]) {
      const refused = await call("/generations", video(id, { duration: 5, input: pictures(max + 1) }));
      assert.equal(refused.status, 400, id);
      assert.match(refused.body.error.message, new RegExp("最多放 " + max + " 張"), id);
    }
    // What validate counts is what the run sends: a picture with no file is refused, not dropped.
    const empty = await call("/generations", video(SEED, { duration: 8, input: { references: { images: [{ url: ref, type: "image/png" }, { url: ref, type: "image/png" }, { url: "", type: "image/png" }] } } }));
    assert.equal(empty.status, 400);
    assert.match(empty.body.error.message, /沒有檔案/);
    // A first-frame run keeps its first frame: a second picture is refused instead of turning both into references.
    const framed = await call("/generations", video(SEED, { duration: 8, input: { referenceMode: "first", references: { firstFrame: [{ url: ref, type: "image/png" }], images: [{ url: ref, type: "image/png" }] } } }));
    assert.equal(framed.status, 400);
    assert.match(framed.body.error.message, /首幀參考只能放 1 張/);
    assert.equal(fake.calls.length, 0, "被拒的任務呼叫了供應商");
    const sent = await call("/generations", video(SEED, { duration: 8, input: pictures(3) }));
    assert.equal(sent.status, 202, JSON.stringify(sent.body));
    assert.equal((await settle(call, sent.body.id)).status, "succeeded");
    const body = JSON.parse(fake.calls.find((c) => c.url.includes("/v1/models/")).body).input;
    assert.deepEqual(body.reference_images, [ref, ref, ref]);
    assert.equal("image" in body, false, "角色參考圖與第一格同時送出");
    assert.equal(body.duration, 8);
    assert.match(body.prompt, /^\[Image1\] \[Image2\] \[Image3\] are the character reference images\./);
  }
  console.log("PASS 多張參考圖：超過廠商上限送出前就拒；Seedance 收 3 張送 reference_images");
  // 5. Restart keeps polling the same prediction; cancel stops Replicate billing.
  {
    const fake = fakeProviders({ replicateStatus: "processing" });
    const { base, dataDir, server } = await isolatedServer("vw-rv-restart-", { fetchImpl: fake.fetchImpl, env });
    const sent = await api(base)("/generations", video(SEED, { duration: 4 }));
    assert.equal(sent.status, 202);
    for (let i = 0; i < 50 && !JSON.parse(fs.readFileSync(path.join(dataDir, "jobs.json"), "utf8")).find((j) => j.id === sent.body.id)?.providerId; i++) await new Promise((r) => setTimeout(r, 50));
    server.close();
    const again = require("../server.cjs").createServer({ dataDir, env: { OPENAI_API_KEY: "test-only", ...env }, fetchImpl: fake.fetchImpl });
    await new Promise((r) => again.listen(0, "127.0.0.1", r));
    again.unref();
    const call = api("http://127.0.0.1:" + again.address().port);
    const after = (await call("/generations/" + sent.body.id)).body;
    assert.equal(after.status, "running", "重開後任務不是續輪詢：" + after.status + " " + (after.error || ""));
    assert.equal(after.providerId, "pred-v1");
    const cancelled = await call("/generations/" + sent.body.id + "/cancel", {});
    assert.equal(cancelled.status, 200, JSON.stringify(cancelled.body));
    assert.equal(cancelled.body.status, "cancelled");
    for (let i = 0; i < 20 && !fake.calls.some((c) => c.url.endsWith("/predictions/pred-v1/cancel")); i++) await new Promise((r) => setTimeout(r, 50));
    assert.ok(fake.calls.some((c) => c.url === "https://api.replicate.com/v1/predictions/pred-v1/cancel" && c.method === "POST"), "取消沒有呼叫 Replicate cancel");
  }
  console.log("PASS 重開後續輪詢同一個 Replicate 任務；取消會叫 Replicate 停止計費");
  // 6. Replicate refuses the cancel -> 502 and the job stays running (it is still billing).
  {
    const fake = fakeProviders({ replicateStatus: "processing", cancelOk: false });
    const { base } = await isolatedServer("vw-rv-cancel-refused-", { fetchImpl: fake.fetchImpl, env });
    const call = api(base);
    const sent = await call("/generations", video(SEED, { duration: 4 }));
    let job;
    for (let i = 0; i < 50 && !(job = (await call("/generations/" + sent.body.id)).body).providerId; i++) await new Promise((r) => setTimeout(r, 50));
    const refused = await call("/generations/" + sent.body.id + "/cancel", {});
    assert.equal(refused.status, 502, JSON.stringify(refused.body));
    assert.equal((await call("/generations/" + sent.body.id)).body.status, "running", "Replicate 拒絕取消，任務卻顯示已取消");
  }
  // 7. A cancel during an in-flight poll that answers "succeeded" stays cancelled (no download, no charge).
  {
    let open;
    const gate = new Promise((r) => (open = r));
    const fake = fakeProviders({ statusGate: gate });
    const { base, dataDir } = await isolatedServer("vw-rv-cancel-race-", { fetchImpl: fake.fetchImpl, env });
    const call = api(base);
    const sent = await call("/generations", video(SEED, { duration: 4 }));
    for (let i = 0; i < 50 && !JSON.parse(fs.readFileSync(path.join(dataDir, "jobs.json"), "utf8")).find((j) => j.id === sent.body.id)?.providerId; i++) await new Promise((r) => setTimeout(r, 50));
    const poll = call("/generations/" + sent.body.id);
    await new Promise((r) => setTimeout(r, 100));
    const cancelled = await call("/generations/" + sent.body.id + "/cancel", {});
    assert.equal(cancelled.status, 200);
    open();
    assert.equal((await poll).body.status, "cancelled", "進行中的輪詢蓋掉了取消");
    assert.equal(fake.calls.some((c) => c.url.startsWith("https://replicate.delivery")), false, "已取消仍下載成品");
  }
  console.log("PASS Replicate 拒絕取消時回 502、任務仍在進行；輪詢途中取消不會被蓋成成功");
  // 8. Gemini Omni: default with the key; background interaction body; inline video saved; cost = the reply's usage.
  {
    // usage shaped as Google answered on 2026-11-10 (real 4 s call): video tokens by modality, thinking outside total_output_tokens.
    const usage = { total_input_tokens: 40, total_output_tokens: 46336, total_thought_tokens: 500, output_tokens_by_modality: [{ modality: "video", tokens: 46336 }] };
    let state = "in_progress";
    const calls = [];
    const fetchImpl = async (url, init = {}) => {
      calls.push({ url, method: init.method || "GET", headers: init.headers, body: init.body });
      const g = "https://generativelanguage.googleapis.com/v1beta/interactions";
      if (url === g) return Response.json({ id: "v1_omni", status: "in_progress" });
      if (url === g + "/v1_omni") return Response.json(state === "completed"
        ? { id: "v1_omni", status: "completed", usage, steps: [{ type: "model_output", content: [{ type: "video", mime_type: "video/mp4", data: mp4.toString("base64") }] }] }
        : { id: "v1_omni", status: state });
      if (url === g + "/v1_omni/cancel") return Response.json({ id: "v1_omni", status: "cancelled" });
      throw Error("unexpected provider url " + url);
    };
    const genv = { ...env, GEMINI_API_KEY: "test-only-gemini" };
    const { base, dataDir } = await isolatedServer("vw-rv-omni-", { fetchImpl, env: genv });
    const call = api(base);
    const caps = (await call("/capabilities")).body;
    assert.equal(caps.models.video, OMNI);
    const omni = caps.videoModels[0];
    assert.equal(omni.id, OMNI);
    assert.equal(omni.usdPerSec, Math.round(GEMINI_VIDEO_RATES[OMNI].videoTokensPerSec * GEMINI_VIDEO_RATES[OMNI].outputPerM) / 1e6);
    const ref = "data:image/png;base64," + png.toString("base64");
    const sent = await call("/generations", video(OMNI, { duration: 8, input: { references: { images: [{ url: ref, type: "image/png" }] } } }));
    assert.equal(sent.status, 202, JSON.stringify(sent.body));
    for (let i = 0; i < 50 && !calls.some((c) => c.method === "POST"); i++) await new Promise((r) => setTimeout(r, 50));
    const create = calls.find((c) => c.method === "POST");
    assert.equal(create.headers["x-goog-api-key"], "test-only-gemini");
    assert.deepEqual(JSON.parse(create.body), {
      model: OMNI, background: true,
      input: [{ type: "image", data: png.toString("base64"), mime_type: "image/png" }, { type: "text", text: "海邊日出，鏡頭慢慢推近" }],
      response_format: { type: "video", aspect_ratio: "16:9", duration: "8s", resolution: "720p" },
    });
    assert.equal((await call("/generations/" + sent.body.id)).body.status, "running");
    state = "completed";
    const job = await settle(call, sent.body.id);
    assert.equal(job.status, "succeeded", job.error);
    assert.deepEqual(fs.readFileSync(path.join(dataDir, job.result.url.slice(1))), mp4);
    assert.deepEqual(job.result.origin, { kind: "ai_generated", model: OMNI, provider: "Google", costUsd: Math.round(40 * 1.5 + 46336 * 12 + 500 * 9) / 1e6 });
    // Cancel reaches Google's cancel endpoint.
    state = "in_progress";
    const second = await call("/generations", video(OMNI, { duration: 4 }));
    for (let i = 0; i < 50 && !JSON.parse(fs.readFileSync(path.join(dataDir, "jobs.json"), "utf8")).find((j) => j.id === second.body.id)?.providerId; i++) await new Promise((r) => setTimeout(r, 50));
    assert.equal((await call("/generations/" + second.body.id + "/cancel", {})).status, 200);
    assert.ok(calls.some((c) => c.url.endsWith("/v1_omni/cancel") && c.method === "POST"), "取消沒有呼叫 Google cancel");
    assert.equal(calls.some((c) => /replicate|openai/.test(c.url)), false, "Omni 任務呼叫了別家");
    // Several pictures: every one is sent, in order, before the text, as subject references; a 7th is refused.
    const many = (n) => video(OMNI, { duration: 8, input: { references: { images: Array.from({ length: n }, () => ({ url: ref, type: "image/png" })) } } });
    const posts = () => calls.filter((c) => c.method === "POST" && c.url.endsWith("/interactions"));
    const count = posts().length;
    assert.equal((await call("/generations", many(3))).status, 202);
    for (let i = 0; i < 50 && posts().length === count; i++) await new Promise((r) => setTimeout(r, 50));
    const multi = JSON.parse(posts().at(-1).body), picture = { type: "image", data: png.toString("base64"), mime_type: "image/png" };
    assert.deepEqual(multi.input, [picture, picture, picture, { type: "text", text: "海邊日出，鏡頭慢慢推近" }]);
    assert.deepEqual(multi.generation_config, { video_config: { task: "reference_to_video" } });
    const tooMany = await call("/generations", many(7));
    assert.equal(tooMany.status, 400);
    assert.match(tooMany.body.error.message, /最多放 6 張/);
    // A length Omni is not offered at is refused before any call.
    const before = calls.length;
    assert.equal((await call("/generations", video(OMNI, { duration: 5 }))).status, 400);
    assert.equal(calls.length, before);
  }
  console.log("PASS Gemini Omni：有金鑰即預設；背景任務欄位正確；成品存檔；成本＝回覆 usage；取消叫 Google；5 秒送出前就拒");
  // 9. 靜音 (card W12): Seedance is sent generate_audio:false; Gemini / Kling cannot switch sound off and are refused before
  // any call with a sentence naming Seedance. Price unchanged (a muted run is not measured yet).
  {
    const fake = fakeProviders();
    const { base } = await isolatedServer("vw-rv-mute-", { fetchImpl: fake.fetchImpl, env: { ...env, GEMINI_API_KEY: "test-only-gemini" } });
    const call = api(base);
    const mute = (model, duration = 5) => ({ ...video(model, { duration }), settings: { ...video(model, { duration }).settings, audio: "靜音" } });
    for (const model of [KLING, OMNI]) {
      const refused = await call("/generations", mute(model, 8));
      assert.equal(refused.status, 400, model);
      assert.match(refused.body.error.message, /一定有聲音（關不掉）.*Seedance 2\.0 Mini（可以關掉聲音）/, model);
    }
    assert.equal(fake.calls.length, 0, "靜音被拒的任務呼叫了供應商");
    const sent = await call("/generations", mute(SEED));
    assert.equal(sent.status, 202, JSON.stringify(sent.body));
    const job = await settle(call, sent.body.id);
    assert.equal(job.status, "succeeded", job.error);
    const body = JSON.parse(fake.calls.find((c) => c.url.includes("/v1/models/")).body).input;
    assert.equal(body.generate_audio, false, "靜音沒有送 generate_audio:false");
    assert.equal(job.result.origin.costUsd, Math.round(5 * VIDEO_MOTION_RATES[SEED].usdPerSec * 1e6) / 1e6);
  }
  console.log("PASS 靜音：Seedance 送 generate_audio:false（價格照有聲）；Gemini、Kling 送出前就拒並白話指向 Seedance");
  // 10. Removed models (Runway / Luma / Veo, 2026-11-30) in an old setting or an old job resent: the replacement runs and the
  // job says so once (notice); the length is fitted; 靜音 goes to the model that can mute.
  {
    const fake = fakeProviders();
    const { base } = await isolatedServer("vw-rv-removed-", { fetchImpl: fake.fetchImpl, env: { ...env, GEMINI_API_KEY: "test-only-gemini" } });
    const call = api(base);
    // Gemini key set: default = Omni; Runway's 5 s is not an Omni length -> Omni's default 8 s.
    const runway = (await call("/generations", video("runway-gen4-turbo", { duration: 5 }))).body;
    assert.equal(runway.notice, "Runway Gen-4 Turbo 已停止服務，已改用 Gemini Omni 1.2 Flash（8 秒）");
    assert.deepEqual([runway.input.settings.model, runway.input.settings.duration], [OMNI, 8]);
    const veo = (await call("/generations", video("veo-3-1", { duration: 6 }))).body;
    assert.equal(veo.notice, "Google Veo 3.1 已停止服務，已改用 Gemini Omni 1.2 Flash");
    assert.deepEqual([veo.input.settings.model, veo.input.settings.duration], [OMNI, 6]);
    const silent = (await call("/generations", { ...video("veo-3-1-fast", { duration: 8 }), settings: { ...video("veo-3-1-fast", { duration: 8 }).settings, audio: "靜音" } })).body;
    assert.equal(silent.notice, "Google Veo 3.1 Fast 已停止服務，已改用 Seedance 2.0 Mini");
    assert.equal(silent.input.settings.model, SEED);
    const live = (await call("/generations", video(SEED, { duration: 5 }))).body;
    assert.equal(live.notice, undefined, "沒換模型的任務也有提示");
    // The page prices a rerun (retry button) with the model the server will run: capabilities.retiredReplacements via
    // shared/models.js rerunModel = generation-policy replaceRetired, for each kind of job.
    const caps = (await call("/capabilities")).body;
    // breakout = the cheapest model that may run 破框 (W14: Gemini Omni 6 s is below Seedance 2.0 Mini 5 s); a silent one = Seedance
    assert.deepEqual(caps.retiredReplacements, { default: OMNI, mute: SEED, breakout: OMNI, breakoutMute: SEED });
    const page = { window: {} };
    require("node:vm").runInNewContext(fs.readFileSync(path.join(__dirname, "../shared/models.js"), "utf8"), page);
    const policy = require("../backend/generation-policy.cjs"), genv = { ...env, GEMINI_API_KEY: "test-only-gemini" };
    for (const input of [video("veo-3-1", { duration: 6 }), { ...video("veo-3-1-fast"), settings: { ...video("veo-3-1-fast").settings, audio: "靜音" } }, { ...video("runway-gen4-turbo"), operation: "breakout" }, { ...video("luma-ray-3-2"), operation: "breakout", settings: { ...video("luma-ray-3-2").settings, audio: "靜音" } }, video(KLING)])
      assert.equal(page.window.VideoWorkbenchVideoModels.rerunModel(caps, input), policy.replaceRetired(input, genv)?.input.settings.model ?? input.settings.model, JSON.stringify(input.settings));
  }
  // An old job still running when the removal shipped is polled and charged at the rate it was sent at; an old failed job
  // retried runs the replacement with the notice. Old job records are not rewritten.
  {
    const fake = fakeProviders({ replicateStatus: "processing" });
    const { base, dataDir, server } = await isolatedServer("vw-rv-oldjob-", { fetchImpl: fake.fetchImpl, env });
    const sent = (await api(base)("/generations", video(SEED, { duration: 8 }))).body;
    const file = path.join(dataDir, "jobs.json");
    for (let i = 0; i < 50 && !JSON.parse(fs.readFileSync(file, "utf8")).find((j) => j.id === sent.id)?.providerId; i++) await new Promise((r) => setTimeout(r, 50));
    server.close();
    const records = JSON.parse(fs.readFileSync(file, "utf8")), running = records.find((j) => j.id === sent.id);
    running.input.settings.model = "veo-3-1-fast";
    running.video = { id: "veo-3-1-fast", provider: "Replicate", model: "google/veo-3.1-fast", seconds: 8 };
    const failed = { ...structuredClone(running), id: "old-failed-luma", status: "failed", error: "供應商失敗", providerId: undefined, video: { id: "luma-ray-3-2", provider: "Replicate", model: "luma/ray-3.2", seconds: 5 } };
    failed.input.settings = { ...failed.input.settings, model: "luma-ray-3-2", duration: 5 };
    fs.writeFileSync(file, JSON.stringify([...records, failed]));
    const done = fakeProviders();
    const again = require("../server.cjs").createServer({ dataDir, env: { OPENAI_API_KEY: "test-only", ...env }, fetchImpl: done.fetchImpl });
    await new Promise((r) => again.listen(0, "127.0.0.1", r));
    again.unref();
    const call = api("http://127.0.0.1:" + again.address().port);
    const finished = await settle(call, sent.id);
    assert.equal(finished.status, "succeeded", finished.error);
    assert.equal(finished.result.origin.costUsd, Math.round(8 * 0.10 * 1e6) / 1e6, "舊 Veo 任務沒有照送出時的價格計費");
    assert.equal(finished.input.settings.model, "veo-3-1-fast", "舊任務紀錄被改寫");
    const retried = await call("/generations/old-failed-luma/retry", {});
    assert.equal(retried.status, 202, JSON.stringify(retried.body));
    assert.equal(retried.body.notice, "Luma Ray 3.2 已停止服務，已改用 Seedance 2.0 Mini");
    assert.deepEqual([retried.body.input.settings.model, retried.body.input.settings.duration], [SEED, 5]);
    assert.equal((await call("/generations/old-failed-luma")).body.input.settings.model, "luma-ray-3-2", "舊失敗任務紀錄被改寫");
  }
  console.log("PASS 已移除的 Runway／Luma／Veo：舊設定與舊任務重跑改用替代模型並提示一次（長度配合、靜音給 Seedance）；進行中的舊任務照原價計費、紀錄不改寫");
  // H2: a shot clip sent by hand that fails with a known unbilled error is sent once more on the next model.
  {
    const base0 = fakeProviders(), sentTo = [];
    const fetchImpl = async (url, init = {}) => {
      if (url.includes("/v1/models/")) sentTo.push(url);
      if (url === "https://api.replicate.com/v1/predictions/pred-v1" && sentTo.length === 1) return Response.json({ id: "pred-v1", status: "failed", error: "flagged as sensitive (E005)" });
      return base0.fetchImpl(url, init);
    };
    const { base } = await isolatedServer("vw-h2-", { fetchImpl, env });
    const call = api(base), ref = "data:image/png;base64," + png.toString("base64");
    const put = await call("/state", { revision: 0, version: 1, characters: [], assets: [], jobs: [], projects: [{ id: "p1", title: "t", ratio: "16:9", styleId: "art-d716f30d", assets: { character: [], scene: [], prop: [] }, settings: {},
      episodes: [{ id: "e1", name: "EP1", steps: [], outputs: [], shots: [{ id: "s1", text: "開窗", line: "夜", seconds: 5, image: ref }] }] }] }, "PUT");
    assert.equal(put.status, 200, JSON.stringify(put.body));
    const sent = await call("/generations", video(SEED, { input: { link: { projectId: "p1", episodeId: "e1", shotId: "s1", target: "shot:s1", step: "shot", tool: "generator" }, references: { images: [{ url: ref, type: "image/png" }] } } }));
    assert.equal(sent.status, 202, JSON.stringify(sent.body));
    const first = await settle(call, sent.body.id);
    assert.deepEqual([first.status, first.errorCode], ["failed", "refused"]);
    await call("/generations/" + sent.body.id);
    assert.equal(sentTo.length, 2, "resent exactly once: " + first.error);
    assert.ok(sentTo[1].includes(MOTION_MODELS[KLING].slug));
    // The page learns the new job from the failed one's answer, with the mark and the new model's price.
    const resent = (await call("/generations/" + (await call("/generations/" + sent.body.id)).body.resentJobId)).body;
    assert.deepEqual([resent.input.settings.model, resent.input.resend.from, resent.input.resend.usd],
      [KLING, SEED, Math.round(VIDEO_MOTION_RATES[KLING].usdPerSec * resent.input.settings.duration * 1e6) / 1e6]);
  }
  console.log("PASS H2 手動單鏡：已知且不扣錢的失敗改送第二模型一次");
  process.exit(0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

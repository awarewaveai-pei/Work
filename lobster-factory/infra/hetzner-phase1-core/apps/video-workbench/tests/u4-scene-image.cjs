// Card U4.4: a shot drawn by a main-system scene model (backend/scene-image.cjs). Deploy gate: pure node, no network.
// 1 the buttons come from next-admin's catalog (image-models.js VIDEO_SCENE_MODELS), every row priced;
// 2 the job sends the chosen model; the picture's origin is the one next-admin answered, not the page's;
// 3 an answer naming another model is refused; the workbench never charges it (next-admin bills it).
const assert = require("node:assert/strict"), path = require("node:path");
const sceneImage = require("../backend/scene-image.cjs");
const { paidFeature } = require("../backend/main-system.cjs");
const source = require("../backend/appearance.cjs").resolveSource(path.join(__dirname, ".."), process.env);
const catalog = require(path.join(source, "public/editor-shared/image-models.js"));

(async () => {
  const OWNER = "123e4567-e89b-42d3-a456-426614174099", env = { CODEX_IMAGE_OWNER_USER_ID: OWNER };
  const cap = sceneImage.capability({}, { userKind: "staff", userId: OWNER }, env);
  assert.deepEqual(cap.groups.map((g) => g.group), Object.keys(catalog.VIDEO_SCENE_MODELS));
  assert.deepEqual(cap.groups.flatMap((g) => g.models.map((m) => m.id)), Object.values(catalog.VIDEO_SCENE_MODELS).flat());
  assert.ok(cap.groups.flatMap((g) => g.models).every((m) => Number.isFinite(m.usd) && (m.usd > 0 || m.operatorOnly) && m.label));
  assert.equal(sceneImage.capability(null).available, false);
  const ids = (c) => c.groups.flatMap((g) => g.models.map((m) => m.id));
  for (const who of [undefined, { userKind: "staff", userId: "123e4567-e89b-42d3-a456-426614174077" }, { userKind: "client", userId: OWNER }])
    assert.ok(!ids(sceneImage.capability({}, who, env)).includes("codex-image"), "只有本人看得到 Codex 免費生圖");
  assert.ok(!ids(sceneImage.capability({}, { userKind: "staff", userId: OWNER }, {})).includes("codex-image"), "沒設擁有者＝沒人");
  assert.ok(ids(cap).includes("codex-image"));
  console.log("PASS 1 按鈕清單＝主系統 image-models.js 的影片生圖模型，每顆有單價");

  const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), Buffer.alloc(32)]);
  const url = "https://pub.example.r2.dev/designs/2026-11/a.png";
  let sent = null, answer = (body) => ({ ok: true, url, origin: { kind: "ai_generated", model: body.imageModel, provider: "flux" }, costUsd: 0.025 });
  const main = { organizationId: () => "123e4567-e89b-42d3-a456-426614174001", call: async (route, o) => ((sent = { route, body: o.body }), { ok: true, status: 200, value: answer(o.body) }) };
  const fetchImpl = async (u) => (assert.equal(u, url), { ok: true, status: 200, headers: new Map(), arrayBuffer: async () => png });
  const mediaStore = { ingest: async ({ buffer, ext }) => (assert.equal(ext, "png"), assert.equal(buffer.length, png.length), { url: "/media/" + "a".repeat(64) + "/original.png" }) };
  const input = { operation: "project-shot", type: "image", prompt: "清晨廚房", ratio: "9:16", settings: { imageModel: "flux-dev", ratio: "9:16" }, origin: { kind: "upload" } };
  const job = { id: "job-1", input };
  assert.equal(paidFeature(input, "image"), null, "主系統自己計費，工作台不得再收");
  assert.equal(paidFeature({ operation: "project-shot" }, "image"), "video.image", "預設模型照舊由工作台收費");
  const result = await sceneImage.run(job, { main, fetchImpl, mediaStore, signal: new AbortController().signal });
  assert.equal(sent.route, sceneImage.ROUTE);
  assert.deepEqual([sent.body.imageModel, sent.body.ratio, sent.body.prompt], ["flux-dev", "9x16", "清晨廚房"]);
  assert.deepEqual(result.origin, { kind: "ai_generated", model: "flux-dev", provider: "flux", costUsd: 0.025, jobId: "job-1" });
  console.log("PASS 2 任務送出所選模型；畫面的來源＝主系統回的（不是頁面送的）");

  answer = () => ({ ok: true, url, origin: { kind: "ai_generated", model: "flux-schnell", provider: "flux" }, costUsd: 0.003 });
  await assert.rejects(sceneImage.run(job, { main, fetchImpl, mediaStore, signal: new AbortController().signal }), /與所選模型不符/);
  assert.throws(() => sceneImage.request({ ...input, settings: { imageModel: "not-a-model" } }, main), /生圖模型無效/);
  assert.throws(() => sceneImage.request({ ...input, ratio: "1:1", settings: { imageModel: "flux-dev" } }, main), /16:9、9:16、4:5/);
  assert.throws(() => sceneImage.request(input, null), /需要連上主系統/);
  assert.throws(() => sceneImage.request({ ...input, references: { images: [{ url: "/generated/a.png" }] } }, main), /不使用參考圖/);
  console.log("PASS 3 回的不是所選模型＝拒；清單外的模型、不支援的比例、帶參考圖、沒連主系統＝送出前就拒");

  // Card G4: every model says how many character pictures it takes (image-models.js VIDEO_SCENE_REFS); one that takes them
  // is sent the job's references as data URLs (no more than its limit); a text-only one, a surplus, and a cast model
  // without its one picture are refused before anything is sent.
  const answerWrong = answer;
  answer = (body) => ({ ok: true, url, origin: { kind: "ai_generated", model: body.imageModel, provider: "flux" }, costUsd: 0.025 });
  const row = (id) => cap.groups.flatMap((g) => g.models).find((m) => m.id === id);
  assert.deepEqual(["flux-dev", "flux-kontext-pro", "ideogram-v4-turbo", "ideogram-character", "nano-banana-2", "openai-medium"].map((id) => [id, row(id).refs, !!row(id).cast]),
    [["flux-dev", 0, false], ["flux-kontext-pro", 1, false], ["ideogram-v4-turbo", 0, false], ["ideogram-character", 1, true], ["nano-banana-2", 4, false], ["openai-medium", 4, false]]);
  assert.ok(row("openai-medium").perRefUsd > 0 && row("openai-medium").estimate && !row("flux-kontext-pro").perRefUsd, "token-billed rows price each reference");
  const asData = (u) => "data:image/png;base64," + Buffer.from(u).toString("base64");
  const two = { images: [{ url: "/generated/a.png" }, { url: "/generated/b.png" }] };
  sent = null;
  await sceneImage.run({ id: "job-r", input: { ...input, settings: { imageModel: "nano-banana-2" }, references: two } }, { main, fetchImpl, mediaStore, signal: new AbortController().signal, reference: asData });
  assert.deepEqual([sent.body.imageModel, sent.body.references], ["nano-banana-2", ["/generated/a.png", "/generated/b.png"].map(asData)]);
  sent = null;
  await sceneImage.run({ id: "job-t", input: { ...input, settings: { imageModel: "flux-schnell" } } }, { main, fetchImpl, mediaStore, signal: new AbortController().signal, reference: asData });
  assert.ok(!("references" in sent.body), "沒參考圖的任務不帶 references");
  assert.throws(() => sceneImage.request({ ...input, settings: { imageModel: "flux-kontext-pro" }, references: two }, main), /最多帶 1 張/);
  assert.throws(() => sceneImage.request({ ...input, settings: { imageModel: "ideogram-character" } }, main), /出場角色/);
  assert.doesNotThrow(() => sceneImage.request({ ...input, settings: { imageModel: "ideogram-character" }, references: { images: [{ url: "/generated/a.png" }] } }, main));
  answer = answerWrong;
  console.log("PASS 3b 每個模型標明帶不帶角色圖；能帶的送出參考圖（data URL、不超過上限）；不帶的、超量的、要角色卻沒角色的＝送出前就拒");

  // critic H1: a picture next-admin drew and billed is never lost. The answer is handed to onPaid before the download;
  // a failed download fails the job with it kept, and a retry carrying it downloads without asking next-admin again.
  answer = (body) => ({ ok: true, url, origin: { kind: "ai_generated", model: body.imageModel, provider: "flux" }, costUsd: 0.025 });
  let paid = null, calls = 0;
  const counting = { ...main, call: async (...a) => (calls++, main.call(...a)) };
  const broken = async () => ({ ok: false, status: 503, headers: new Map() });
  await assert.rejects(sceneImage.run({ id: "job-2", input }, { main: counting, fetchImpl: broken, mediaStore, signal: new AbortController().signal, onPaid: (p) => (paid = p) }), /不再收費/);
  assert.equal(calls, 1);
  assert.deepEqual([paid.kind, paid.url, paid.origin.model], ["scene-image", url, "flux-dev"]);
  const retry = { id: "job-3", input, finishing: sceneImage.kept({ input, finishing: paid }) };
  const again = await sceneImage.run(retry, { main: counting, fetchImpl, mediaStore, signal: new AbortController().signal });
  assert.equal(calls, 1, "重試要取回已付費的圖，不得再呼叫主系統");
  assert.deepEqual([again.origin.model, again.origin.costUsd, again.origin.jobId], ["flux-dev", 0.025, "job-3"]);
  assert.equal(sceneImage.kept({ input: { ...input, settings: { imageModel: "flux-schnell" } }, finishing: paid }), null, "換了模型就不是同一張");
  console.log("PASS 4 主系統已計費的圖：下載失敗仍保留；重試直接取回、不再呼叫主系統（不重複收費）");

  // L5: Codex 免費生圖 (owner only): next-admin answers 202 {codexJob}; the workbench polls every 3 s and keeps the picture.
  const realSleep = setTimeout;
  global.setTimeout = (fn, ms, ...a) => realSleep(fn, ms > 100 ? 0 : ms, ...a); // main-route-vendor sleep(3000) -> instant
  const owner = "123e4567-e89b-42d3-a456-426614174099";
  const codexInput = { ...input, settings: { imageModel: "codex-image", ratio: "9:16" } };
  assert.ok(cap.groups.flatMap((g) => g.models).some((m) => m.id === "codex-image" && m.operatorOnly && m.usd === 0));
  const calls2 = [];
  let pending = 2;
  const codexMain = { organizationId: main.organizationId, call: async (route, o = {}) => {
    calls2.push([o.method || "GET", route]);
    if (route === sceneImage.ROUTE) return { ok: true, status: 202, value: { pending: true, codexJob: "cj-1" } };
    if (pending-- > 0) return pending === 1 ? { ok: false, status: 502, value: {} } : { ok: true, status: 202, value: { pending: true } }; // a proxy blip, then pending
    return { ok: true, status: 200, value: answer({ imageModel: "codex-image" }) };
  } };
  answer = (body) => ({ ok: true, url, origin: { kind: "ai_generated", model: body.imageModel, provider: "codex" }, costUsd: 0 });
  const got = await sceneImage.run({ id: "job-c", input: codexInput, createdBy: owner }, { main: codexMain, fetchImpl, mediaStore, signal: new AbortController().signal });
  assert.deepEqual(got.origin, { kind: "ai_generated", model: "codex-image", provider: "codex", costUsd: 0, jobId: "job-c" });
  assert.deepEqual(calls2[1], ["GET", `${sceneImage.ROUTE}/jobs/cj-1?userId=${owner}`]);
  assert.equal(calls2.length, 4, "POST，輪詢 3 次（代理 502、排隊中、完成）");
  console.log("PASS 5 Codex 生圖：202 → 輪詢 → 取回圖");

  const deletes = [];
  const offline = { organizationId: main.organizationId, call: async (route, o = {}) => (o.method === "DELETE" && deletes.push(route), route === sceneImage.ROUTE ? { ok: true, status: 202, value: { codexJob: "cj-2" } } : { ok: true, status: 202, value: { pending: true } }) };
  const realNow = Date.now; let t = realNow();
  Date.now = () => (t += 61000); // each poll step is one minute later: the 4-minute wait runs out
  try { await assert.rejects(sceneImage.run({ id: "job-d", input: codexInput, createdBy: owner }, { main: offline, fetchImpl, mediaStore, signal: new AbortController().signal }), /筆電沒開，Codex 免費生圖無法使用/); } finally { Date.now = realNow; }
  assert.deepEqual(deletes, [`${sceneImage.ROUTE}/jobs/cj-2?userId=${owner}`], "逾時要取消主系統那邊的 Codex 工作");
  assert.equal(sceneImage.cancellable(codexInput), true);
  assert.equal(sceneImage.cancellable(input), false, "付費圖已計費，不可取消");
  const off2 = { organizationId: main.organizationId, call: async () => ({ ok: false, status: 502, value: { ok: false, code: "codex_worker_offline", error: "x" } }) };
  await assert.rejects(sceneImage.run({ id: "job-e", input: codexInput, createdBy: owner }, { main: off2, fetchImpl, mediaStore, signal: new AbortController().signal }), /筆電沒開，Codex 免費生圖無法使用/);
  const aborter = new AbortController(), seen = [];
  const cancelling = { organizationId: main.organizationId, call: async (route, o = {}) => (seen.push(o.method || "GET"), route === sceneImage.ROUTE ? { ok: true, status: 202, value: { codexJob: "cj-3" } } : (aborter.abort(), { ok: true, status: 202, value: {} })) };
  await assert.rejects(sceneImage.run({ id: "job-f", input: codexInput, createdBy: owner }, { main: cancelling, fetchImpl, mediaStore, signal: aborter.signal }));
  assert.ok(seen.includes("DELETE"), "停止時要取消主系統那邊的 Codex 工作");
  global.setTimeout = realSleep;
  console.log("PASS 6 逾時／筆電離線＝「筆電沒開，Codex 免費生圖無法使用」；停止時取消主系統工作");
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});

// Card U4.4: the picture a workbench shot asks for is drawn by the chosen model and billed to the org the workbench named
// (buildSceneAsset runs inside runForOrg for it); the origin comes from the model that ran, never from the caller.
import { beforeEach, describe, expect, it, vi } from "vitest";

const scope = vi.hoisted(() => ({ org: null as string | null }));
const runForOrg = vi.hoisted(() => vi.fn(async (org: string, _actor: string, fn: () => Promise<unknown>) => {
  scope.org = org;
  try { return await fn(); } finally { scope.org = null; }
}));
const buildSceneAsset = vi.hoisted(() => vi.fn());
const stored = vi.hoisted(() => [] as string[]);
vi.mock("@/lib/storage/r2", async (orig) => ({
  ...(await orig<typeof import("@/lib/storage/r2")>()),
  putDesignObject: vi.fn(async (key: string) => (stored.push(key), { ok: true, objectKey: key, publicUrl: "https://pub.example.r2.dev/" + key })),
}));
vi.mock("@/lib/entitlements/grant", () => ({ runForOrg }));
const cleanupVideoInputKeys = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("@/lib/content/blocks/video-pipeline", () => ({
  buildSceneAsset,
  cleanupVideoInputKeys,
  FORMAT_SPEC: { "9x16": { aspectRatio: "9:16", orientation: "portrait", framing: "Vertical." } },
}));

import { POST } from "./route";
import { GET as pollGet, DELETE as pollDelete } from "./jobs/[id]/route";
import { resetCodexBridgeForTests } from "@/lib/tarot/codex-bridge";
import { isTarotModel } from "@/lib/tarot/image-gen";
import { VIDEO_SCENE_MODELS } from "@/public/editor-shared/image-models.js";

const org = "123e4567-e89b-42d3-a456-426614174001";
const url = "https://pub.example.r2.dev/designs/2026-11/a.png";
const call = (body: Record<string, unknown>, token = "internal-secret") => POST(new Request("http://localhost/api/internal/video/workbench/scene-image", {
  method: "POST", headers: { authorization: "Bearer " + token, "content-type": "application/json" },
  body: JSON.stringify({ organizationId: org, prompt: "清晨廚房", imageModel: "flux-dev", ratio: "9x16", ...body }),
}));

const OWNER = "123e4567-e89b-42d3-a456-426614174099";
const poll = (id: string, userId: string, fn: typeof pollGet | typeof pollDelete = pollGet, token = "internal-secret") => fn(
  new Request(`http://localhost/api/internal/video/workbench/scene-image/jobs/${id}?userId=${userId}`, { method: fn === pollGet ? "GET" : "DELETE", headers: { authorization: "Bearer " + token } }),
  { params: Promise.resolve({ id }) },
);

beforeEach(() => {
  vi.clearAllMocks();
  resetCodexBridgeForTests();
  vi.stubEnv("CODEX_IMAGE_OWNER_USER_ID", OWNER);
  vi.stubEnv("VW_INTERNAL_TOKEN", "internal-secret");
  // Records the org the paid ask would bill: the one runForOrg scoped, or none.
  buildSceneAsset.mockImplementation(async (_scene: unknown, opts: { imageModel: string }) => ({
    ok: true, asset: url, billedOrg: scope.org, origin: { kind: "ai_generated", model: opts.imageModel, provider: "flux" },
  }));
});

describe("POST /api/internal/video/workbench/scene-image", () => {
  it("draws with the chosen model, billed to the named org; the origin is the server's", async () => {
    const r = await call({ origin: { kind: "upload", rightsConfirmed: true } });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ok: true, url, origin: { kind: "ai_generated", model: "flux-dev", provider: "flux" }, costUsd: 0.025 });
    expect(buildSceneAsset).toHaveBeenCalledWith(expect.objectContaining({ image_prompt: "清晨廚房", visual: "custom" }), expect.objectContaining({ imageModel: "flux-dev", aspectRatio: "9:16" }));
    expect(await buildSceneAsset.mock.results[0].value).toMatchObject({ billedOrg: org });
  });

  it("refuses a model outside the video list, a bad token, and a picture from another model", async () => {
    expect((await call({ imageModel: "not-a-model" })).status).toBe(400);
    expect((await call({}, "wrong")).status).toBe(401);
    expect(buildSceneAsset).not.toHaveBeenCalled();
    buildSceneAsset.mockResolvedValueOnce({ ok: true, asset: url, origin: { kind: "ai_generated", model: "flux-schnell", provider: "flux" } });
    expect((await call({})).status).toBe(502);
  });

  it("codex-image: a non-owner is refused before anything runs; the owner gets 202 and polls the picture", async () => {
    for (const userId of [undefined, "123e4567-e89b-42d3-a456-426614174077"]) {
      const r = await call({ imageModel: "codex-image", ...(userId ? { userId } : {}) });
      expect([r.status, (await r.json()).code]).toEqual([403, "codex_operator_only"]);
    }
    expect(buildSceneAsset).not.toHaveBeenCalled();

    const r = await call({ imageModel: "codex-image", userId: OWNER });
    expect(r.status).toBe(202);
    const { codexJob } = await r.json();
    expect((await poll(codexJob, "123e4567-e89b-42d3-a456-426614174077")).status).toBe(403);
    const done = await vi.waitFor(async () => { const r = await poll(codexJob, OWNER); if (r.status === 202) throw new Error("pending"); return r; });
    expect(runForOrg).toHaveBeenCalledWith(org, "ops:video:" + OWNER, expect.any(Function));
    expect([done.status, await done.json()]).toEqual([200, { ok: true, url, origin: { kind: "ai_generated", model: "codex-image", provider: "flux" }, costUsd: 0 }]);
    expect((await (await poll(codexJob, OWNER)).json()).code).toBe("codex_job_gone"); // taken = dropped
    expect((await poll(codexJob, OWNER, pollGet, "wrong")).status).toBe(401);
  });

  it("codex-image: an offline laptop answers its code, and the owner can cancel a running job", async () => {
    buildSceneAsset.mockResolvedValueOnce({ ok: false, status: 502, error: "場景 0 圖片生成失敗：codex_worker_offline" });
    const { codexJob } = await (await call({ imageModel: "codex-image", userId: OWNER })).json();
    const failed = await vi.waitFor(async () => { const r = await poll(codexJob, OWNER); if (r.status === 202) throw new Error("pending"); return r; });
    expect([failed.status, (await failed.json()).code]).toEqual([502, "codex_worker_offline"]);

    buildSceneAsset.mockImplementationOnce(() => new Promise(() => {}));
    const second = await (await call({ imageModel: "codex-image", userId: OWNER })).json();
    expect((await poll(second.codexJob, OWNER)).status).toBe(202);
    expect((await poll(second.codexJob, OWNER, pollDelete)).status).toBe(200);
    expect((await poll(second.codexJob, OWNER, pollDelete)).status).toBe(404);
  });

  // Card G4: a model that draws with references gets the shot's pictures, stored in our R2 first and passed with the chosen
  // model kept; a text-only model, a surplus, a non-image and a cast model without its one picture are refused before anything runs.
  it("references: sent to a model that uses them (R2 URLs, model kept); refused for a text-only model or over its limit", async () => {
    const png = "data:image/png;base64," + Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).toString("base64");
    stored.length = 0;
    const r = await call({ imageModel: "nano-banana-2", references: [png, png] });
    expect(r.status).toBe(200);
    expect(stored).toHaveLength(2);
    expect(buildSceneAsset).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ imageModel: "nano-banana-2", referenceImages: stored.map((k) => "https://pub.example.r2.dev/" + k) }));
    expect(cleanupVideoInputKeys).toHaveBeenCalledWith(stored); // the public copies go once the picture is drawn
    buildSceneAsset.mockResolvedValueOnce({ ok: false, status: 502, error: "場景 0 圖片生成失敗：x" });
    stored.length = 0;
    expect((await call({ imageModel: "ideogram-character", references: [png] })).status).toBe(502);
    expect(cleanupVideoInputKeys).toHaveBeenLastCalledWith(stored); // and when it failed
    expect((await call({ imageModel: "ideogram-character", references: [png] })).status).toBe(200);
    buildSceneAsset.mockClear();
    stored.length = 0;
    for (const body of [
      { imageModel: "flux-dev", references: [png] }, // img2img start picture: not a reference
      { imageModel: "ideogram-v4-turbo", references: [png] },
      { imageModel: "flux-kontext-pro", references: [png, png] },
      { imageModel: "ideogram-character", references: [] },
      { imageModel: "nano-banana-2", references: ["https://elsewhere.example/a.png"] },
      { imageModel: "nano-banana-2", references: "x" },
      { imageModel: "nano-banana-2", references: ["data:image/png;base64," + Buffer.from("hello").toString("base64")] }, // not a PNG
    ]) expect((await call(body)).status).toBe(400);
    expect([buildSceneAsset.mock.calls.length, stored.length]).toEqual([0, 0]);
    expect(((await call({})), buildSceneAsset.mock.calls[0][1])).not.toHaveProperty("referenceImages"); // none = as before
  });

  it("laptop models: a non-owner is refused before anything runs (laptop_operator_only); the owner is deferred", async () => {
    for (const model of ["laptop-zimage", "laptop-klein"]) {
      for (const userId of [undefined, "123e4567-e89b-42d3-a456-426614174077"]) {
        const r = await call({ imageModel: model, ...(userId ? { userId } : {}) });
        expect([r.status, (await r.json()).code]).toEqual([403, "laptop_operator_only"]);
      }
    }
    expect(buildSceneAsset).not.toHaveBeenCalled();
    buildSceneAsset.mockResolvedValueOnce({ ok: false, status: 502, error: "場景 0 圖片生成失敗：laptop_oom" });
    const r = await call({ imageModel: "laptop-zimage", userId: OWNER });
    expect(r.status).toBe(202);
    const { codexJob } = await r.json();
    const failed = await vi.waitFor(async () => { const r = await poll(codexJob, OWNER); if (r.status === 202) throw new Error("pending"); return r; });
    expect([failed.status, (await failed.json()).code]).toEqual([502, "laptop_oom"]);
    expect(runForOrg).toHaveBeenCalledWith(org, "ops:video:" + OWNER, expect.any(Function));
  });

  it("every listed video scene model is one buildSceneAsset keeps (it swaps any other id to flux-schnell after billing)", () => {
    const ids = Object.values(VIDEO_SCENE_MODELS).flat();
    expect(ids.filter((id) => !isTarotModel(id))).toEqual([]);
  });
});

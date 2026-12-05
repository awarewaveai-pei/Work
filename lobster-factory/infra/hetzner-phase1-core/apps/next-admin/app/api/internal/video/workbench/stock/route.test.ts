// Card R35: the workbench host's 圖庫 fill searches Pexels with the staff route's own buildSceneAsset (explicit Pexels
// modes, never a paid picture), inside runForOrg for the org it names; only the workbench token may call it.
import { beforeEach, describe, expect, it, vi } from "vitest";

const scope = vi.hoisted(() => ({ org: null as string | null }));
const runForOrg = vi.hoisted(() => vi.fn(async (org: string, _actor: string, fn: () => Promise<unknown>) => {
  scope.org = org;
  try { return await fn(); } finally { scope.org = null; }
}));
const buildSceneAsset = vi.hoisted(() => vi.fn());
vi.mock("@/lib/entitlements/grant", () => ({ runForOrg }));
vi.mock("@/lib/content/blocks/video-pipeline", () => ({
  buildSceneAsset,
  FORMAT_SPEC: { "16x9": { aspectRatio: "16:9", orientation: "landscape", framing: "Wide." }, "9x16": { aspectRatio: "9:16", orientation: "portrait", framing: "Vertical." }, "4x5": { aspectRatio: "4:5", orientation: "portrait", framing: "Vertical." } },
}));

import { POST } from "./route";

const org = "123e4567-e89b-42d3-a456-426614174001";
const call = (body: Record<string, unknown>, token = "internal-secret") => POST(new Request("http://localhost/api/internal/video/workbench/stock", {
  method: "POST", headers: { authorization: "Bearer " + token, "content-type": "application/json" },
  body: JSON.stringify({ organizationId: org, keyword: "night window", kind: "video", ratio: "9x16", ...body }),
}));

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("VW_INTERNAL_TOKEN", "internal-secret");
  buildSceneAsset.mockImplementation(async () => ({ ok: true, asset: "https://videos.pexels.com/v.mp4", billedOrg: scope.org }));
});

describe("POST /api/internal/video/workbench/stock", () => {
  it("searches Pexels clips for the keyword at the ratio, inside runForOrg for the named org", async () => {
    const r = await call({ excludeUrls: ["https://videos.pexels.com/frozen.mp4"], userId: "123e4567-e89b-42d3-a456-426614174099" });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ok: true, url: "https://videos.pexels.com/v.mp4" });
    expect(buildSceneAsset).toHaveBeenCalledWith(
      expect.objectContaining({ image_prompt: "night window", broll_keyword: "night window", visual: "broll" }),
      expect.objectContaining({ imageModel: "pexels-video", aspectRatio: "9:16", orientation: "portrait", excludeAssets: ["https://videos.pexels.com/frozen.mp4"] }),
    );
    expect(runForOrg).toHaveBeenCalledWith(org, "video:123e4567-e89b-42d3-a456-426614174099", expect.any(Function));
    expect(await buildSceneAsset.mock.results[0].value).toMatchObject({ billedOrg: org });
  });

  it("a photo search asks pexels-all (an explicit Pexels mode: never a paid AI picture)", async () => {
    await call({ kind: "photo", ratio: "16x9" });
    expect(buildSceneAsset.mock.calls[0][1]).toMatchObject({ imageModel: "pexels-all", aspectRatio: "16:9" });
  });

  it("passes the search's own failure through", async () => {
    buildSceneAsset.mockResolvedValueOnce({ ok: false, status: 502, error: "場景 0 Pexels 搜圖失敗（keyword: x）" });
    const r = await call({ kind: "photo" });
    expect(r.status).toBe(502);
    expect(await r.json()).toEqual({ ok: false, error: "場景 0 Pexels 搜圖失敗（keyword: x）" });
  });

  it("refuses a wrong token and bad input before searching", async () => {
    expect((await call({}, "wrong")).status).toBe(401);
    for (const bad of [{ organizationId: "x" }, { keyword: "" }, { kind: "ai" }, { ratio: "1x1" }, { excludeUrls: ["http://a"] }, { userId: "me" }])
      expect((await call(bad)).status, JSON.stringify(bad)).toBe(400);
    expect(buildSceneAsset).not.toHaveBeenCalled();
  });
});

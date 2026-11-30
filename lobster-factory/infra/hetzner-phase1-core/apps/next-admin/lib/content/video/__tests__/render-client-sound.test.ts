// Card W19: music + native sound reach video-service only when it says it mixes them (/health audio_mix); an older
// service would ignore the fields and deliver the video without its music, so it is refused, never sent silently.
import { afterEach, describe, expect, it, vi } from "vitest";
import { submitRender } from "../render-client";

const health = (audioMix: boolean) => new Response(JSON.stringify({
  ok: true, formats: ["16x9"],
  capabilities: { native_multiformat: true, format_assets: true, output_dimensions: true, ...(audioMix ? { audio_mix: true } : {}) },
}), { status: 200 });
const send = (sound: { musicUrl?: string; nativeSound: "keep" | "off" }) => submitRender([{ id: 1, narration: "旁白" }], [], "t",
  "http://quick.test", { formats: ["16x9"], formatAssets: { "16x9": ["https://a.test/a.png"] }, sound });

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("submitRender sound (card W19)", () => {
  it("an older service: refused before any render", async () => {
    vi.stubEnv("MEDIA_RENDER_AUTH_TOKEN", "t");
    const fetchMock = vi.fn().mockResolvedValueOnce(health(false));
    vi.stubGlobal("fetch", fetchMock);
    await expect(send({ musicUrl: "https://a.test/m.mp3", nativeSound: "off" })).resolves.toMatchObject({ ok: false, status: 503 });
    expect(fetchMock).toHaveBeenCalledTimes(1); // /health only
  });

  it("a service that mixes: music and keep are sent; off without music sends nothing", async () => {
    vi.stubEnv("MEDIA_RENDER_AUTH_TOKEN", "t");
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(health(true)).mockResolvedValueOnce(new Response(JSON.stringify({ jobId: "j1" }), { status: 202 }))
      .mockResolvedValueOnce(health(false)).mockResolvedValueOnce(new Response(JSON.stringify({ jobId: "j2" }), { status: 202 }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(send({ musicUrl: "https://a.test/m.mp3", nativeSound: "keep" })).resolves.toMatchObject({ ok: true, jobId: "j1" });
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toMatchObject({ music: { asset_url: "https://a.test/m.mp3" }, native_sound: "keep" });
    await expect(send({ nativeSound: "off" })).resolves.toMatchObject({ ok: true, jobId: "j2" });
    const old = JSON.parse(fetchMock.mock.calls[3][1].body);
    expect(old).not.toHaveProperty("music");
    expect(old).not.toHaveProperty("native_sound");
  });
});

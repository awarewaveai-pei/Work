// Card W19: music + native sound reach video-service only when it says it mixes them (/health audio_mix); an older
// service would ignore the fields and deliver the video without its music, so it is refused, never sent silently.
import { afterEach, describe, expect, it, vi } from "vitest";
import { submitRender } from "../render-client";

const health = (audioMix: boolean, shotLength = false) => new Response(JSON.stringify({
  ok: true, formats: ["16x9"],
  capabilities: { native_multiformat: true, format_assets: true, output_dimensions: true, ...(audioMix ? { audio_mix: true } : {}), ...(shotLength ? { shot_length: true } : {}) },
}), { status: 200 });
const send = (sound: { musicUrl?: string; nativeSound: "keep" | "off"; shotLength?: "voice" | "longer"; beatSync?: boolean }) => submitRender([{ id: 1, narration: "旁白" }], [], "t",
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

  // Card D3: beat sync reaches only a service that says so (beat_sync); an older one would cut off the beat, silently.
  it("beatSync: sent with music to a service with beat_sync, refused by one without", async () => {
    vi.stubEnv("MEDIA_RENDER_AUTH_TOKEN", "t");
    const healthBeat = (on: boolean) => new Response(JSON.stringify({ ok: true, formats: ["16x9"], capabilities: {
      native_multiformat: true, format_assets: true, output_dimensions: true, audio_mix: true, ...(on ? { beat_sync: true } : {}) } }), { status: 200 });
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(healthBeat(true)).mockResolvedValueOnce(new Response(JSON.stringify({ jobId: "j5" }), { status: 202 }))
      .mockResolvedValueOnce(healthBeat(false))
      .mockResolvedValueOnce(healthBeat(false)).mockResolvedValueOnce(new Response(JSON.stringify({ jobId: "j6" }), { status: 202 }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(send({ musicUrl: "https://a.test/m.mp3", nativeSound: "off", beatSync: true })).resolves.toMatchObject({ ok: true, jobId: "j5" });
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toMatchObject({ music: { asset_url: "https://a.test/m.mp3" }, beat_sync: true });
    await expect(send({ musicUrl: "https://a.test/m.mp3", nativeSound: "off", beatSync: true })).resolves.toMatchObject({ ok: false, status: 503 });
    // off (the old request): nothing new sent, an older service still takes it
    await expect(send({ musicUrl: "https://a.test/m.mp3", nativeSound: "off" })).resolves.toMatchObject({ ok: true, jobId: "j6" });
    expect(JSON.parse(fetchMock.mock.calls[4][1].body)).not.toHaveProperty("beat_sync");
  });

  // Card D4: J/L offsets reach only a service that says so (speech_cuts); all 0 is the old request.
  it("speechCuts: sent to a service with speech_cuts, refused by one without; all 0 sends nothing", async () => {
    vi.stubEnv("MEDIA_RENDER_AUTH_TOKEN", "t");
    const healthSpeech = (on: boolean) => new Response(JSON.stringify({ ok: true, formats: ["16x9"], capabilities: {
      native_multiformat: true, format_assets: true, output_dimensions: true, ...(on ? { speech_cuts: true } : {}) } }), { status: 200 });
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(healthSpeech(true)).mockResolvedValueOnce(new Response(JSON.stringify({ jobId: "j9" }), { status: 202 }))
      .mockResolvedValueOnce(healthSpeech(false))
      .mockResolvedValueOnce(healthSpeech(false)).mockResolvedValueOnce(new Response(JSON.stringify({ jobId: "j10" }), { status: 202 }));
    vi.stubGlobal("fetch", fetchMock);
    const render = (speechCuts?: number[]) => submitRender([{ id: 1, narration: "一" }, { id: 2, narration: "二" }], [], "t", "http://quick.test",
      { formats: ["16x9"], formatAssets: { "16x9": ["https://a.test/a.png", "https://a.test/b.png"] }, ...(speechCuts ? { speechCuts } : {}) });
    await expect(render([-0.3])).resolves.toMatchObject({ ok: true, jobId: "j9" });
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toMatchObject({ speech_cuts: [-0.3] });
    await expect(render([-0.3])).resolves.toMatchObject({ ok: false, status: 503 });
    await expect(render([0])).resolves.toMatchObject({ ok: true, jobId: "j10" });
    expect(JSON.parse(fetchMock.mock.calls[4][1].body)).not.toHaveProperty("speech_cuts");
  });

  // Card B4: colour matching reaches only a service that says so (color_match); an older one would leave every shot's colour.
  it("colorMatch: sent to a service with color_match, refused by one without", async () => {
    vi.stubEnv("MEDIA_RENDER_AUTH_TOKEN", "t");
    const healthColor = (on: boolean) => new Response(JSON.stringify({ ok: true, formats: ["16x9"], capabilities: {
      native_multiformat: true, format_assets: true, output_dimensions: true, ...(on ? { color_match: true } : {}) } }), { status: 200 });
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(healthColor(true)).mockResolvedValueOnce(new Response(JSON.stringify({ jobId: "j7" }), { status: 202 }))
      .mockResolvedValueOnce(healthColor(false))
      .mockResolvedValueOnce(healthColor(false)).mockResolvedValueOnce(new Response(JSON.stringify({ jobId: "j8" }), { status: 202 }));
    vi.stubGlobal("fetch", fetchMock);
    const render = (colorMatch?: { reference: number }) => submitRender([{ id: 1, narration: "旁白" }], [], "t", "http://quick.test",
      { formats: ["16x9"], formatAssets: { "16x9": ["https://a.test/a.png"] }, ...(colorMatch ? { colorMatch } : {}) });
    await expect(render({ reference: 0 })).resolves.toMatchObject({ ok: true, jobId: "j7" });
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toMatchObject({ color_match: { reference: 0 } });
    await expect(render({ reference: 0 })).resolves.toMatchObject({ ok: false, status: 503 });
    // off (the old request): nothing new sent, an older service still takes it
    await expect(render()).resolves.toMatchObject({ ok: true, jobId: "j8" });
    expect(JSON.parse(fetchMock.mock.calls[4][1].body)).not.toHaveProperty("color_match");
  });

  // Card D2: per-cut joins reach only a service that says so (cut_joins); an older one would join every shot alike.
  it("cuts: sent to a service with cut_joins, refused by one without", async () => {
    vi.stubEnv("MEDIA_RENDER_AUTH_TOKEN", "t");
    const healthCuts = (on: boolean) => new Response(JSON.stringify({ ok: true, formats: ["16x9"], capabilities: {
      native_multiformat: true, format_assets: true, output_dimensions: true, bookends: true, bookend_xfade: true, ...(on ? { cut_joins: true } : {}) } }), { status: 200 });
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(healthCuts(true)).mockResolvedValueOnce(new Response(JSON.stringify({ jobId: "j4" }), { status: 202 }))
      .mockResolvedValueOnce(healthCuts(false));
    vi.stubGlobal("fetch", fetchMock);
    const cut = () => submitRender([{ id: 1, narration: "一" }, { id: 2, narration: "二" }], [], "t", "http://quick.test",
      { formats: ["16x9"], formatAssets: { "16x9": ["https://a.test/a.png", "https://a.test/b.png"] },
        bookends: { transition: "none", transitionSeconds: 1, cuts: [{ transition: "fadeblack", transitionSeconds: 1 }] } });
    await expect(cut()).resolves.toMatchObject({ ok: true, jobId: "j4" });
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toMatchObject({ transition: "none", cuts: [{ transition: "fadeblack", duration: 1 }] });
    await expect(cut()).resolves.toMatchObject({ ok: false, status: 503 });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  // 2026-12-03: a shot as long as its clip (shot_length "longer") reaches only a service that says so; older = refused.
  it("shotLength longer: sent to a service with shot_length, refused by one without", async () => {
    vi.stubEnv("MEDIA_RENDER_AUTH_TOKEN", "t");
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(health(false, true)).mockResolvedValueOnce(new Response(JSON.stringify({ jobId: "j3" }), { status: 202 }))
      .mockResolvedValueOnce(health(true, false));
    vi.stubGlobal("fetch", fetchMock);
    await expect(send({ nativeSound: "off", shotLength: "longer" })).resolves.toMatchObject({ ok: true, jobId: "j3" });
    const body = JSON.parse(fetchMock.mock.calls[1][1].body);
    expect(body).toMatchObject({ shot_length: "longer" });
    expect(body).not.toHaveProperty("native_sound");
    await expect(send({ nativeSound: "off", shotLength: "longer" })).resolves.toMatchObject({ ok: false, status: 503 });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});

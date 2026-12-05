// Card E3: a scene's line already spoken in its character's voice reaches video-service as voice_url, only when the
// service says it uses it (/health scene_voice); an older one would speak it with TTS again, so it is refused. A render
// whose every line is spoken asks no paid narration. An old request (no voice) is sent byte for byte as before.
import { afterEach, describe, expect, it, vi } from "vitest";

const grantFor = vi.hoisted(() => vi.fn(async () => ({ recordUse: vi.fn(async () => {}) })));
vi.mock("@/lib/entitlements/grant", () => ({ grantFor }));
import { submitRender } from "../render-client";

const health = (voice: boolean) => new Response(JSON.stringify({ ok: true, formats: ["16x9"],
  capabilities: { native_multiformat: true, format_assets: true, output_dimensions: true, ...(voice ? { scene_voice: true } : {}) } }), { status: 200 });
const accepted = () => new Response(JSON.stringify({ jobId: "j" }), { status: 202 });
const opts = { formats: ["16x9"], formatAssets: { "16x9": ["https://a.test/a.png", "https://a.test/b.png"] }, ttsProvider: "openai", ttsVoice: "tts-1:nova" };

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); grantFor.mockClear(); });

describe("submitRender scene voice (card E3)", () => {
  it("no voice: the old body, byte for byte", async () => {
    vi.stubEnv("MEDIA_RENDER_AUTH_TOKEN", "t");
    const fetchMock = vi.fn().mockResolvedValueOnce(health(true)).mockResolvedValueOnce(accepted());
    vi.stubGlobal("fetch", fetchMock);
    await submitRender([{ id: 1, narration: "一" }, { id: 2, narration: "二" }], [], "t", "http://quick.test", opts);
    expect(fetchMock.mock.calls[1][1].body).toBe('{"scenes":[{"id":1,"narration":"一"},{"id":2,"narration":"二"}],"out_name":"t",' +
      '"format_assets":{"16x9":["https://a.test/a.png","https://a.test/b.png"]},"formats":["16x9"],"require_native_multiformat":true,' +
      '"tts_provider":"openai","tts_voice":"tts-1:nova"}');
    expect(grantFor).toHaveBeenCalledWith("video.tts");
  });

  it("a voiced scene: sent as voice_url to a service with scene_voice, refused by one without", async () => {
    vi.stubEnv("MEDIA_RENDER_AUTH_TOKEN", "t");
    const fetchMock = vi.fn().mockResolvedValueOnce(health(true)).mockResolvedValueOnce(accepted()).mockResolvedValueOnce(health(false));
    vi.stubGlobal("fetch", fetchMock);
    const scenes = [{ id: 1, narration: "一" }, { id: 2, narration: "二", voice_url: "https://a.test/v.mp3" }];
    await expect(submitRender(scenes, [], "t", "http://quick.test", opts)).resolves.toMatchObject({ ok: true });
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).scenes).toEqual(scenes);
    expect(grantFor).toHaveBeenCalledTimes(1); // scene 1 is still narrated by OpenAI
    await expect(submitRender(scenes, [], "t", "http://quick.test", opts)).resolves.toMatchObject({ ok: false, status: 503 });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("every line spoken: no paid narration asked or metered", async () => {
    vi.stubEnv("MEDIA_RENDER_AUTH_TOKEN", "t");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(health(true)).mockResolvedValueOnce(accepted()));
    await submitRender([{ id: 1, narration: "一", voice_url: "https://a.test/1.mp3" }, { id: 2, narration: "二", voice_url: "https://a.test/2.mp3" }], [], "t", "http://quick.test", opts);
    expect(grantFor).not.toHaveBeenCalled();
  });
});

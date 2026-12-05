// B1 (bridge request_id): the WebP derivative of a designs/ picture is content-addressed, so publishing the same article
// twice re-encodes to the same R2 URL, sends the same /post body, and so the same request_id. Another picture -> another key.
import { beforeEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";

const puts = vi.hoisted(() => [] as string[]);
vi.mock("../../storage/r2", async (orig) => ({
  ...(await orig<typeof import("../../storage/r2")>()),
  putDesignObject: vi.fn(async (key: string) => {
    puts.push(key);
    return { ok: true, publicUrl: `https://designs.example/${key}` };
  }),
}));

const fetchMock = vi.hoisted(() => vi.fn());
vi.stubGlobal("fetch", fetchMock);

const { normalizeManyForWp } = await import("../wp-web-image");
const { bridgePublishRequestId } = await import("../../content/publish/wordpress-core");

const png = (r: number) =>
  sharp({ create: { width: 400, height: 300, channels: 3, background: { r, g: 40, b: 90 } } }).png().toBuffer();

const HERO = "https://designs.example/designs/2026-12/11111111-1111-4111-8111-111111111111.png";
const INLINE = "https://designs.example/designs/2026-12/22222222-2222-4222-8222-222222222222.png";

beforeEach(async () => {
  puts.length = 0;
  const bytes = new Map([[HERO, await png(200)], [INLINE, await png(10)]]);
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (url: string) => {
    const b = bytes.get(url) as Buffer;
    return new Response(new Uint8Array(b), { status: 200, headers: { "content-type": "image/png" } });
  });
});

/** The bridge-path steps of publishToWordPress: re-encode our pictures, then the request_id of the body sent. */
async function publishOnce(): Promise<string> {
  const web = await normalizeManyForWp([HERO, INLINE]);
  return bridgePublishRequestId("https://bridge.example", {
    title: "T",
    blocks: [{ type: "image", url: web.get(INLINE) }],
    featured_image_url: web.get(HERO),
    status: "draft",
  });
}

describe("content-addressed WebP derivatives", () => {
  it("the same article published twice sends the same request_id; another picture gets another key", async () => {
    const first = await publishOnce();
    const keysFirst = [...puts];
    const second = await publishOnce();

    expect(second).toBe(first);
    expect(puts.slice(keysFirst.length).sort()).toEqual([...keysFirst].sort());
    expect(keysFirst).toHaveLength(2);
    expect(new Set(keysFirst).size).toBe(2); // different source pictures -> different keys
    for (const k of keysFirst) expect(k).toMatch(/^web\/[0-9a-f]{64}\.webp$/);
  });
});

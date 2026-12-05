// B1 (bridge 0.26.0): createPost sends the caller's request_id in the signed body and never resends on its own (plugins
// before 0.26.0 ignore request_id, so a resend there would create a second post). The publish path derives the id from
// the body it sends, so a second click with the same body sends the same id; a replay of a deleted post is redone.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/system-modes/production-change-gate", () => ({
  checkProductionChangeAllowed: vi.fn(async () => ({ allowed: true, mode: "normal" })),
}));
vi.mock("@/lib/supabase-server", () => ({ getSupabaseWriteClient: () => null }));

const fetchMock = vi.hoisted(() => vi.fn());
vi.stubGlobal("fetch", fetchMock);

const SEED_B64 = Buffer.alloc(32, 7).toString("base64");
const savedEnv = { ...process.env };

const { createPost } = await import("../woo");
const { bridgePublishRequestId, createBridgePost } = await import("../../content/publish/wordpress-core");

const bodyOf = (call: unknown[]) => JSON.parse(String((call[1] as { body: string }).body)) as Record<string, unknown>;

beforeEach(() => {
  fetchMock.mockReset();
  process.env.WPBRIDGE_BASE_URL = "https://bridge.example";
  process.env.WPBRIDGE_KEY_ID = "key-1";
  process.env.WPBRIDGE_PRIVATE_KEY = SEED_B64;
});
afterEach(() => {
  process.env = { ...savedEnv };
  vi.restoreAllMocks();
});

describe("createPost request_id", () => {
  it("sends the caller's request_id once and does not resend after a network error", async () => {
    fetchMock.mockRejectedValueOnce(new Error("socket hang up"));

    const r = await createPost({ title: "T", blocks: [] }, undefined, "job-1234567890abcdef");

    expect(r).toEqual({ ok: false, error: "bridge_network_error" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(bodyOf(fetchMock.mock.calls[0]).request_id).toBe("job-1234567890abcdef");
  });

  it("the same body to the same site gives the same request_id; another site or body does not", () => {
    const spec = { title: "T", blocks: [{ type: "paragraph", text: "x" }], status: "draft" as const };
    const id = bridgePublishRequestId("https://bridge.example", spec);
    expect(id).toMatch(/^[A-Za-z0-9_-]{16,64}$/);
    expect(bridgePublishRequestId("https://BRIDGE.example", { ...spec })).toBe(id);
    expect(bridgePublishRequestId("https://two.example", spec)).not.toBe(id);
    expect(bridgePublishRequestId("https://bridge.example", { ...spec, title: "U" })).not.toBe(id);
  });

  it("a replay of a post since deleted creates the post again under a fresh id", async () => {
    fetchMock
      .mockResolvedValueOnce({ ok: true, json: async () => ({ status: "committed", post_id: 42, idempotent_replay: true }) })
      .mockResolvedValueOnce({ ok: false, status: 404, json: async () => ({ ok: false, status: "refused", reason: "post_not_found" }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ status: "committed", post_id: 43 }) });

    const r = await createBridgePost("https://bridge.example", { title: "T", blocks: [] }, "");

    expect(r).toEqual({ ok: true, value: { status: "committed", post_id: 43 } });
    const ids = fetchMock.mock.calls.map(bodyOf).map((b) => b.request_id);
    expect(ids[0]).toBe(bridgePublishRequestId("https://bridge.example", { title: "T", blocks: [] }));
    expect(ids[2]).toMatch(/^[A-Za-z0-9_-]{16,64}$/);
    expect(ids[2]).not.toBe(ids[0]);
  });
});

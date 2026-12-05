// B1 (bridge 0.26.0): createPost sends a request_id in the signed body, and its one retry after a lost answer reuses
// the same request_id and body, so the plugin answers the first result instead of creating a second post.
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
  it("sends a request_id and reuses it (same body) on the retry after a network error", async () => {
    fetchMock
      .mockRejectedValueOnce(new Error("socket hang up"))
      .mockResolvedValueOnce({ ok: true, json: async () => ({ status: "committed", post_id: 42, idempotent_replay: true }) });

    const r = await createPost({ title: "T", blocks: [] });

    expect(r).toEqual({ ok: true, value: { status: "committed", post_id: 42, idempotent_replay: true } });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [first, second] = fetchMock.mock.calls.map(bodyOf);
    expect(first.request_id).toMatch(/^[A-Za-z0-9_-]{16,64}$/);
    expect(second).toEqual(first);
  });

  it("uses the caller's request_id and does not retry a refusal", async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 422, json: async () => ({ ok: false, error: "invalid_kadence_blocks" }) });

    const r = await createPost({ title: "T", blocks: [] }, undefined, "job-1234567890abcdef");

    expect(r.ok).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(bodyOf(fetchMock.mock.calls[0]).request_id).toBe("job-1234567890abcdef");
  });
});

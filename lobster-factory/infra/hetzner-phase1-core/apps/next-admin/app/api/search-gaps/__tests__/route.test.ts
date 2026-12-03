import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ count: 0, writes: 0 }));
vi.mock("@/lib/supabase-server", () => ({ getSupabaseWriteClient: () => ({ from: () => {
  const q = { select: () => q, eq: () => q, insert: async () => { state.writes++; return { error: null }; },
    then: (resolve: (value: { count: number; error: null }) => unknown) => Promise.resolve(resolve({ count: state.count, error: null })) };
  return q;
} }) }));
vi.mock("@/lib/portal/doors", () => ({ doorForHost: () => ({ kind: "product", product: { key: "content" } }) }));
import { POST } from "../route";

const headers = { "x-ops-user-kind": "client", "x-ops-user-id": "00000000-0000-4000-8000-0000000000d1",
  "x-ops-org-id": "00000000-0000-4000-8000-0000000000c1" };
const post = (body: object, h: Record<string, string> = headers) => POST(new Request("https://content.aware-wave.com/api/search-gaps", {
  method: "POST", headers: { ...h, host: "content.aware-wave.com" }, body: JSON.stringify(body),
}));

describe("/api/search-gaps", () => {
  beforeEach(() => { state.count = 0; state.writes = 0; });
  it("rejects missing identity and staff callers", async () => {
    expect((await post({ kind: "no_result", query: "brief" }, { ...headers, "x-ops-user-kind": "" })).status).toBe(401);
    expect((await post({ kind: "no_result", query: "brief" }, { ...headers, "x-ops-user-kind": "staff" })).status).toBe(403);
    expect(state.writes).toBe(0);
  });
  it("rejects empty or excessive messages and the sixth daily request", async () => {
    for (const message of ["", "x".repeat(501)])
      expect((await post({ kind: "request", query: "slides", message })).status).toBe(400);
    state.count = 5;
    expect((await post({ kind: "request", query: "slides", message: "please" })).status).toBe(429);
    expect(state.writes).toBe(0);
  });
});

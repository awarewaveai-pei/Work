import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = { user_id: string; organization_id: string; item_key: string };
const ORG = "00000000-0000-4000-8000-0000000000c1";
const OTHER_ORG = "00000000-0000-4000-8000-0000000000c2";
const SELF = "00000000-0000-4000-8000-0000000000d1";
const OTHER = "00000000-0000-4000-8000-0000000000d2";
const h = vi.hoisted(() => ({ rows: [] as Row[] }));

// Execute the real helpers against a query double that applies the supplied filters to rows.
vi.mock("@/lib/supabase-server", () => ({
  getSupabaseWriteClient: () => ({
    from: (table: string) => {
      expect(table).toBe("member_favorites");
      let removing = false;
      const filters: Array<[keyof Row, string]> = [];
      const q = {
        select: () => q,
        delete: () => { removing = true; return q; },
        eq: (key: keyof Row, value: string) => { filters.push([key, value]); return q; },
        order: () => q,
        upsert: async (row: Row, options: { onConflict: string; ignoreDuplicates: boolean }) => {
          expect(options).toEqual({ onConflict: "user_id,item_key", ignoreDuplicates: true });
          if (!h.rows.some((r) => r.user_id === row.user_id && r.item_key === row.item_key)) h.rows.push(row);
          return { error: null };
        },
        then: (resolve: (result: { data: Row[]; error: null }) => unknown) => {
          const matches = (r: Row) => filters.every(([k, v]) => r[k] === v);
          const data = h.rows.filter(matches);
          if (removing) h.rows = h.rows.filter((r) => !matches(r));
          return Promise.resolve(resolve({ data, error: null }));
        },
      };
      return q;
    },
  }),
}));

import { DELETE, GET, POST } from "../route";

const URL_ = "https://portal.aware-wave.com/portal/api/favorites";
const headers = { "x-ops-user-kind": "client", "x-ops-org-id": ORG, "x-ops-user-id": SELF };
const post = (item_key: unknown) => POST(new Request(URL_, {
  method: "POST", headers, body: JSON.stringify({ item_key, user_id: OTHER, organization_id: OTHER_ORG }),
}));
const del = (key: string) => DELETE(new Request(`${URL_}?item_key=${encodeURIComponent(key)}&user_id=${OTHER}&organization_id=${OTHER_ORG}`, { method: "DELETE", headers }));

describe("/portal/api/favorites (U20)", () => {
  beforeEach(() => { h.rows = []; });

  it("another user's favorites are never returned nor deleted; organization also scopes the owner", async () => {
    h.rows = [
      { user_id: SELF, organization_id: ORG, item_key: "content" },
      { user_id: OTHER, organization_id: ORG, item_key: "social" },
      { user_id: OTHER, organization_id: ORG, item_key: "content" },
      { user_id: SELF, organization_id: OTHER_ORG, item_key: "social" },
      { user_id: OTHER, organization_id: OTHER_ORG, item_key: "content" },
    ];
    expect.soft(await (await GET(new Request(`${URL_}?user_id=${OTHER}&organization_id=${OTHER_ORG}`, { headers }))).json())
      .toEqual({ ok: true, items: ["content"] });
    expect((await del("social")).status).toBe(200);
    expect.soft(h.rows).toHaveLength(5);
    expect((await del("content")).status).toBe(200);
    expect(h.rows).toEqual([
      { user_id: OTHER, organization_id: ORG, item_key: "social" },
      { user_id: OTHER, organization_id: ORG, item_key: "content" },
      { user_id: SELF, organization_id: OTHER_ORG, item_key: "social" },
      { user_id: OTHER, organization_id: OTHER_ORG, item_key: "content" },
    ]);
  });

  it("unknown item_key returns 400 without writing", async () => {
    for (const key of ["unknown.product", "toString", "", null, 42]) {
      const res = await post(key);
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ ok: false, error: "unknown_item" });
    }
    const res = await del("unknown.product");
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ ok: false, error: "unknown_item" });
    expect(h.rows).toEqual([]);
  });

  it("adding a product or feature twice keeps one row owned by the caller", async () => {
    for (const key of ["content", "content.article"]) {
      expect((await post(key)).status).toBe(200);
      expect((await post(key)).status).toBe(200);
    }
    expect(h.rows).toEqual([
      { user_id: SELF, organization_id: ORG, item_key: "content" },
      { user_id: SELF, organization_id: ORG, item_key: "content.article" },
    ]);
    expect(await (await GET(new Request(URL_, { headers }))).json())
      .toEqual({ ok: true, items: ["content", "content.article"] });
  });
});

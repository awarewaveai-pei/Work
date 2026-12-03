import { expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { readExtras } from "../member-tags-reads";
import { memberTags } from "../member-tags";

it("only live buyout rows produce the 買斷 way", async () => {
  const seen: Array<[string, unknown]> = [];
  const db = {
    from: (table: string) => {
      const q = {
        select: () => q,
        eq: () => q,
        like: () => q,
        is: (field: string, value: unknown) => { seen.push([field, value]); return q; },
        limit: async () => ({ data: table === "buyout_installs" ? [{ organization_id: "root", product_key: "content" }] : [], error: null }),
      };
      return q;
    },
    rpc: async () => ({ data: [], error: null }),
  } as unknown as SupabaseClient;
  const { extras, failed } = await readExtras(db);
  expect(failed).toBe(false);
  expect(seen).toContainEqual(["retired_at", null]);
  const base = { kind: "customer" as const, contracts: [], operations: [], entitlements: [], balance: 0 };
  expect(memberTags({ ...base, buyouts: extras.buyouts.get("root") ?? [] }).ways).toContain("buyout");
  expect(memberTags({ ...base, buyouts: extras.buyouts.get("other") ?? [] }).ways).not.toContain("buyout");
});

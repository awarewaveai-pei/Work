import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { BUYOUT_DOMAIN_RE, liveBuyouts, setBuyout, retireBuyout } from "../buyouts";

function memoryDb() {
  const rows = new Map<string, Record<string, unknown>>();
  const key = (r: Record<string, unknown>) => `${r.organization_id}:${r.product_key}`;
  const db = { from: () => ({
    upsert: async (row: Record<string, unknown>) => { rows.set(key(row), { ...rows.get(key(row)), ...row }); return { error: null }; },
    update: (values: Record<string, unknown>) => ({ eq: (_a: string, accountId: string) => ({ eq: (_b: string, productKey: string) => ({
      is: () => ({ select: async () => { const row = rows.get(`${accountId}:${productKey}`); if (row) Object.assign(row, values); return { data: row ? [row] : [], error: null }; } }),
    }) }) }),
    select: () => ({ eq: (_a: string, accountId: string) => ({ is: async () => ({ data: [...rows.values()].filter((r) => r.organization_id === accountId && r.retired_at == null), error: null }) }) }),
  }) } as unknown as SupabaseClient;
  return db;
}

describe("buyout install records", () => {
  it("rejects unknown product and unsafe domains; normalizes a trailing dot", async () => {
    const db = memoryDb();
    const base = { accountId: "a", productKey: "content", installedOn: "2026-01-01", updatesUntil: null, actor: "staff" };
    expect(await setBuyout({ ...base, productKey: "missing", domain: "x.com" }, db)).toBe("unknown_product");
    for (const domain of ["https://x.com", "x.com/a", "javascript:alert(1)"])
      expect(await setBuyout({ ...base, domain }, db)).toBe("invalid_domain");
    expect(await setBuyout({ ...base, domain: "X.COM." }, db)).toBe("set");
    expect((await liveBuyouts("a", db))[0].domain).toBe("x.com");
  });

  it("retire then re-register leaves one live row", async () => {
    const db = memoryDb();
    const base = { accountId: "a", productKey: "content", domain: "x.com", installedOn: "2026-01-01", updatesUntil: null, actor: "staff" };
    await setBuyout(base, db);
    await retireBuyout({ accountId: "a", productKey: "content", actor: "staff" }, db);
    expect(await liveBuyouts("a", db)).toEqual([]);
    await setBuyout(base, db);
    expect(await liveBuyouts("a", db)).toHaveLength(1);
  });

  it("domain regex matches the migration", () => {
    const sql = readFileSync(resolve(process.cwd(), "../../../../packages/db/migrations/0187_buyout_installs.sql"), "utf8");
    expect(sql).toContain(`domain ~ '${BUYOUT_DOMAIN_RE.source}'`);
  });
});

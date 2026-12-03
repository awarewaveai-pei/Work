import { describe, expect, it } from "vitest";
import { gapsReport, normalizeGapQuery, recordNoResult } from "../search-gaps";
import type { SupabaseClient } from "@supabase/supabase-js";

describe("search gaps", () => {
  it("normalizes useful terms and rejects personal data", () => {
    expect(normalizeGapQuery("  做  簡報 ")).toBe("做 簡報");
    for (const value of ["a@b.com", "http://x", "0912345678"]) expect(normalizeGapQuery(value)).toBeNull();
    expect(normalizeGapQuery("x".repeat(80))).toHaveLength(60);
  });

  it("treats the unique index's duplicate as a successful no-op", async () => {
    const rows: string[] = [];
    const db = { from: () => ({ insert: async (row: { query: string }) => {
      if (rows.includes(row.query)) return { error: { code: "23505", message: "duplicate" } };
      rows.push(row.query); return { error: null };
    } }) } as unknown as SupabaseClient;
    const owner = { userId: "user", orgId: "org" };
    await recordNoResult(db, owner, { query: "Hello", productKey: null });
    await recordNoResult(db, owner, { query: "hello", productKey: null });
    expect(rows).toEqual(["hello"]);
  });

  it("returns only anonymous report fields", async () => {
    const rows = [
      { kind: "no_result", user_id: "u1", organization_id: "o1", day: "2026-12-01", product_key: "content", query: "brief", message: null },
      { kind: "request", user_id: "u2", organization_id: "o2", day: "2026-12-02", product_key: "content", query: "slides", message: "make slides" },
    ];
    const q = { select: () => q, gte: () => q, lt: () => q, order: () => q,
      range: async () => ({ data: rows, error: null }) };
    const db = { from: () => q } as unknown as SupabaseClient;
    const result = await gapsReport(db, "2026-12-01");
    expect(result.noResults).toEqual([{ query: "brief", people: 1 }]);
    expect(result.requests).toEqual([{ day: "2026-12-02", productKey: "content", query: "slides", message: "make slides" }]);
    expect(JSON.stringify(result)).not.toMatch(/user_id|organization_id/);
  });
});

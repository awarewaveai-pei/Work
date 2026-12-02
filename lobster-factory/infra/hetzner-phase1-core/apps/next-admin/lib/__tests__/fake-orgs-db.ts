// A minimal Supabase stand-in for the client-list tests: organizations rows filtered by eq / in, ordered by
// created_at; any other table reads empty. Records the filters each read used.
import type { SupabaseClient } from "@supabase/supabase-js";

export interface OrgFixture { id: string; slug: string; name: string; status: string; created_at: string }

export function fakeOrgsDb(rows: OrgFixture[]) {
  const reads: Array<{ table: string; columns: string; filters: string[] }> = [];
  const from = (table: string) => {
    const read = { table, columns: "", filters: [] as string[] };
    reads.push(read);
    let out: Record<string, unknown>[] = table === "organizations" ? rows.map((r) => ({ ...r })) : [];
    const b = {
      select(columns: string) { read.columns = columns; return b; },
      eq(col: string, v: unknown) { read.filters.push(`eq:${col}=${String(v)}`); out = out.filter((r) => r[col] === v); return b; },
      in(col: string, vs: unknown[]) { read.filters.push(`in:${col}`); out = out.filter((r) => vs.includes(r[col])); return b; },
      order(col: string) { out = [...out].sort((a, z) => String(a[col]).localeCompare(String(z[col]))); return b; },
      limit() { return b; },
      then<T>(ok: (v: { data: unknown[]; error: null; count: number }) => T) { return Promise.resolve({ data: out, error: null, count: out.length }).then(ok); },
    };
    return b;
  };
  return { sb: { from } as unknown as SupabaseClient, reads };
}

// The two production organizations of the operator's report (2026-11-30): same name, one inactive.
export const SOULFUL_PAIR: OrgFixture[] = [
  { id: "2bf60452-3d4d-47c2-9970-b9046ed1a35a", slug: "soulful-expression", name: "Soulful Expression Art Therapy", status: "active", created_at: "2026-05-08" },
  { id: "ee33a23c-4f7d-4846-98b0-0543cdbe0dd2", slug: "wp-member-7", name: "Soulful Expression Art Therapy", status: "inactive", created_at: "2026-10-30" },
];

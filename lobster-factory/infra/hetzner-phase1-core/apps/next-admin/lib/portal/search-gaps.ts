import type { SupabaseClient } from "@supabase/supabase-js";
import { PRODUCTS } from "@/lib/portal/products";
import type { Owner } from "@/lib/portal/favorites";

export function normalizeGapQuery(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const query = raw.trim().replace(/\s+/g, " ").toLowerCase();
  if (!query || /@|http|\d{6,}/i.test(query)) return null;
  return query.slice(0, 60).trim() || null;
}

export function validProductKey(key: unknown): string | null {
  return typeof key === "string" && PRODUCTS.some((p) => p.key === key) ? key : null;
}

const taipeiDay = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Taipei" });

export async function recordNoResult(db: SupabaseClient, owner: Owner, input: { query: string; productKey: string | null }): Promise<void> {
  const query = normalizeGapQuery(input.query);
  if (!query) throw new Error("invalid_query");
  // PostgREST cannot infer a partial unique index for upsert; duplicate insert is the expected no-op.
  const { error } = await db.from("search_gaps").insert({ kind: "no_result", user_id: owner.userId,
    organization_id: owner.orgId, product_key: validProductKey(input.productKey), query, day: taipeiDay() });
  if (error && error.code !== "23505") throw new Error(error.message);
}

export async function addRequest(db: SupabaseClient, owner: Owner, input: { query: string; message: string; productKey: string | null }): Promise<"ok" | "too_many"> {
  const query = normalizeGapQuery(input.query);
  const message = typeof input.message === "string" ? input.message.trim() : "";
  if (!query || !message || message.length > 500) throw new Error("invalid_request");
  const day = taipeiDay();
  const { count, error: countError } = await db.from("search_gaps").select("id", { count: "exact", head: true })
    .eq("kind", "request").eq("user_id", owner.userId).eq("day", day);
  if (countError) throw new Error(countError.message);
  if ((count ?? 0) >= 5) return "too_many";
  const { error } = await db.from("search_gaps").insert({ kind: "request", user_id: owner.userId,
    organization_id: owner.orgId, product_key: validProductKey(input.productKey), query, message, day });
  if (error?.code === "23514" && error.message.includes("too_many")) return "too_many";
  if (error) throw new Error(error.message);
  return "ok";
}

type GapRow = { kind: string; user_id: string; day: string; product_key: string | null; query: string; message: string | null };
export type GapsReport = { noResults: { query: string; people: number }[];
  requests: { day: string; productKey: string | null; query: string; message: string }[] };

export async function gapsReport(db: SupabaseClient, monthStart: string): Promise<GapsReport> {
  if (!/^\d{4}-(0[1-9]|1[0-2])-01$/.test(monthStart)) throw new Error("invalid_month");
  const [year, month] = monthStart.split("-").map(Number);
  const end = `${Math.floor((year * 12 + month) / 12)}-${String((month % 12) + 1).padStart(2, "0")}-01`;
  const rows: GapRow[] = [];
  for (let offset = 0;; offset += 1000) {
    const { data, error } = await db.from("search_gaps").select("kind,user_id,day,product_key,query,message")
      .gte("day", monthStart).lt("day", end).order("id", { ascending: true }).range(offset, offset + 999);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []) as GapRow[]);
    if (!data || data.length < 1000) break;
  }
  const people = new Map<string, Set<string>>();
  for (const row of rows) if (row.kind === "no_result") {
    if (!people.has(row.query)) people.set(row.query, new Set());
    people.get(row.query)!.add(row.user_id);
  }
  return {
    noResults: [...people].map(([query, users]) => ({ query, people: users.size }))
      .sort((a, b) => b.people - a.people || a.query.localeCompare(b.query)).slice(0, 50),
    requests: rows.filter((row) => row.kind === "request" && row.message !== null)
      .map((row) => ({ day: row.day, productKey: row.product_key, query: row.query, message: row.message! })),
  };
}

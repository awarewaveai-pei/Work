// Service-role queries must always name both the session user and organization.
import type { SupabaseClient } from "@supabase/supabase-js";
import { PRODUCTS } from "@/lib/portal/products";

export interface FavoriteItem { itemKey: string; name: string; productKey: string; productName: string; kind: "product" | "feature" }

const ITEMS: ReadonlyMap<string, FavoriteItem> = new Map<string, FavoriteItem>(PRODUCTS.flatMap((p) => [
  [p.key, { itemKey: p.key, name: p.name, productKey: p.key, productName: p.name, kind: "product" as const }] as const,
  ...p.features.map((f) => [f.feature_key, { itemKey: f.feature_key, name: f.name, productKey: p.key, productName: p.name, kind: "feature" as const }] as const),
]));

/** The registry entry for a key, or null (= 400 for a writer, skipped for a reader). */
export const favoriteItem = (key: unknown): FavoriteItem | null => (typeof key === "string" && ITEMS.get(key)) || null;

export interface Owner { orgId: string; userId: string }

/** The person's stars in this unit, oldest first, registry keys only. */
export async function listFavorites(db: SupabaseClient, o: Owner): Promise<FavoriteItem[]> {
  const { data, error } = await db.from("member_favorites").select("item_key")
    .eq("user_id", o.userId).eq("organization_id", o.orgId).order("created_at", { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []).flatMap((r: { item_key: string }) => favoriteItem(r.item_key) ?? []);
}

/** Star once: a second star of the same item is a no-op (primary key (user_id, item_key), ignoreDuplicates). */
export async function addFavorite(db: SupabaseClient, o: Owner, itemKey: string): Promise<void> {
  const { error } = await db.from("member_favorites")
    .upsert({ user_id: o.userId, organization_id: o.orgId, item_key: itemKey }, { onConflict: "user_id,item_key", ignoreDuplicates: true });
  if (error) throw new Error(error.message);
}

export async function removeFavorite(db: SupabaseClient, o: Owner, itemKey: string): Promise<void> {
  const { error } = await db.from("member_favorites").delete()
    .eq("user_id", o.userId).eq("organization_id", o.orgId).eq("item_key", itemKey);
  if (error) throw new Error(error.message);
}

import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseWriteClient } from "@/lib/supabase-server";
import { PRODUCTS } from "@/lib/portal/products";

export const BUYOUT_DOMAIN_RE = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$/;
export type Buyout = { productKey: string; domain: string; installedOn: string; updatesUntil: string | null };
const validProduct = (key: string) => PRODUCTS.some((p) => p.key === key);
export const normalizeBuyoutDomain = (value: string) => value.trim().toLowerCase().replace(/\.$/, "");
const validDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`))
  && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;

export async function liveBuyouts(rootOrgId: string, client: SupabaseClient | null = getSupabaseWriteClient()): Promise<Buyout[]> {
  if (!client) throw new Error("entitlements_db_unavailable");
  const { data, error } = await client.from("buyout_installs")
    .select("product_key,domain,installed_on,updates_until").eq("organization_id", rootOrgId).is("retired_at", null);
  if (error) throw new Error(error.message);
  return ((data ?? []) as Array<{ product_key: string; domain: string; installed_on: string; updates_until: string | null }>)
    .filter((r) => validProduct(r.product_key) && BUYOUT_DOMAIN_RE.test(r.domain))
    .map((r) => ({ productKey: r.product_key, domain: r.domain, installedOn: r.installed_on, updatesUntil: r.updates_until }));
}

export async function setBuyout(change: { accountId: string; productKey: string; domain: string; installedOn: string; updatesUntil: string | null; actor: string },
  client: SupabaseClient | null = getSupabaseWriteClient()): Promise<string> {
  if (!validProduct(change.productKey)) return "unknown_product";
  const domain = normalizeBuyoutDomain(change.domain);
  if (!BUYOUT_DOMAIN_RE.test(domain)) return "invalid_domain";
  if (!validDate(change.installedOn) || (change.updatesUntil !== null && !validDate(change.updatesUntil))) return "invalid_date";
  if (!client) throw new Error("entitlements_db_unavailable");
  const { error } = await client.from("buyout_installs").upsert({
    organization_id: change.accountId, product_key: change.productKey, domain,
    installed_on: change.installedOn, updates_until: change.updatesUntil, retired_at: null,
    created_by: change.actor, updated_by: change.actor,
  }, { onConflict: "organization_id,product_key" });
  if (error) {
    const code = /buyout:([a-z_]+)/.exec(error.message)?.[1];
    if (code) return code;
    throw new Error(error.message);
  }
  return "set";
}

export async function retireBuyout(change: { accountId: string; productKey: string; actor: string },
  client: SupabaseClient | null = getSupabaseWriteClient()): Promise<string> {
  if (!validProduct(change.productKey)) return "unknown_product";
  if (!client) throw new Error("entitlements_db_unavailable");
  const { data, error } = await client.from("buyout_installs").update({ retired_at: new Date().toISOString(), updated_by: change.actor })
    .eq("organization_id", change.accountId).eq("product_key", change.productKey).is("retired_at", null).select("product_key");
  if (error) throw new Error(error.message);
  return data?.length ? "retired" : "not_found";
}

// Product and portal host names from config (ADR 018 §1): PUBLIC_BASE_DOMAIN (default aware-wave.com), PORTAL_HOST,
// PRODUCT_HOST_<KEY>. Kept apart from doors.ts (request routing) so a page can name a host without importing the router.
import type { PortalProduct } from "./products";

type Env = Record<string, string | undefined>;

export const cleanHost = (v: string | undefined) => (v ?? "").trim().toLowerCase();
export function baseDomain(env: Env = process.env): string {
  return cleanHost(env.PUBLIC_BASE_DOMAIN) || "aware-wave.com";
}

export function portalHost(env: Env = process.env): string {
  return cleanHost(env.PORTAL_HOST) || `portal.${baseDomain(env)}`;
}

/** The staff console's hosts (STAFF_HOSTS, comma-separated; default app.<base>). The first is where staff are sent. */
export function staffHosts(env: Env = process.env): string[] {
  return (env.STAFF_HOSTS ?? `app.${baseDomain(env)}`).split(",").map(cleanHost).filter(Boolean);
}

/** Where a not-yet-bought product is explained and sold: the WordPress shop (SHOP_URL overrides). */
export function shopUrl(env: Env = process.env): string {
  return (env.SHOP_URL ?? "").trim() || `https://${baseDomain(env)}/shop/`;
}

/** Where a manager buys points: the WooCommerce category holding the credit packs (slug `credits`, made on aware-wave.com
 *  2026-12-04; BUY_CREDITS_URL overrides). A pack is a product with _awarewave_credit_units (store plugin ProductFields.php). */
export function buyCreditsUrl(env: Env = process.env): string {
  return (env.BUY_CREDITS_URL ?? "").trim() || `https://${baseDomain(env)}/product-category/credits/`;
}

export function productHost(p: PortalProduct, env: Env = process.env): string {
  return cleanHost(env[`PRODUCT_HOST_${p.key.toUpperCase()}`]) || `${p.subdomain}.${baseDomain(env)}`;
}


// Which door a request came through (ADR 018 §1-2). The only place a hostname is mapped to a door: middleware.ts and
// pages ask here. Hosts come from config, never literals: PUBLIC_BASE_DOMAIN (default aware-wave.com), PORTAL_HOST,
// PRODUCT_HOST_<KEY> -- a buyout install on a customer's domain sets these and changes no code.

import { PRODUCTS, type PortalProduct, type ProductDoor } from "./products";
import { cleanHost as clean, portalHost, productHost, staffHosts } from "./hosts";

export { baseDomain, portalHost, productHost, staffHosts } from "./hosts";

type Env = Record<string, string | undefined>;
export type NextAdminProduct = PortalProduct & { door: Extract<ProductDoor, { app: "next-admin" }> };

/** Subdomains a product may not take: the staff and portal doors, and the public site. */
export const RESERVED_SUBDOMAINS: readonly string[] = ["app", "portal", "www"];

export function nextAdminProducts(): NextAdminProduct[] {
  return PRODUCTS.filter((p): p is NextAdminProduct => p.door.app === "next-admin");
}

/** Registration reserves a host before page/DNS/nginx rollout. Legacy doors predate this field. A built but closed door's
 *  page still renders on the staff host: that is the staff preview before go-live; a customer there gets only /portal
 *  (middleware.ts isClientOutsideDoor). */
export function servedNextAdminProducts(): NextAdminProduct[] {
  return nextAdminProducts().filter((p) => p.door.enabled !== false);
}

export type Door = { kind: "none" } | { kind: "probe" } | { kind: "staff" } | { kind: "portal" } | { kind: "product"; product: NextAdminProduct };

/** Only configured staff hosts may reach the staff door (ADR 018 §1). */
export function doorForHost(host: string, env: Env = process.env): Door {
  const h = clean(host.split(",")[0]).replace(/:\d+$/, "");
  if (!h) return { kind: "none" };
  if (h === portalHost(env)) return { kind: "portal" };
  const product = servedNextAdminProducts().find((p) => productHost(p, env) === h);
  if (product) return { kind: "product", product };
  const staff = staffHosts(env);
  if (env.NODE_ENV === "development") staff.push("localhost");
  if (staff.includes(h)) return { kind: "staff" };
  // Existing compose and sg-deploy probes use loopback. This is never a staff door.
  return h === "127.0.0.1" ? { kind: "probe" } : { kind: "none" };
}

const under = (pathname: string, prefix: string) => pathname === prefix || pathname.startsWith(`${prefix}/`);

/** The data-free static files pages load by a fixed URL -- the one list (lib/portal/staff-tools.ts STAFF_PLATFORM.pages
 *  takes it too). /editor-shared: editor scripts and the intro style previews (content/sites IntroStyleButtons);
 *  /vector-pro-dock, /photo-pro-dock: our docks (design door /design/pro, /design/canvas); /banner-fonts: the Banner tool's
 *  self-hosted OFL fonts (/tools/banner, /design/banner). These four are public/ folders
 *  next-admin serves to a signed-in identity on a product door (otherwise rewritten under the product's page prefix,
 *  /content/editor-shared/... -> 404: card R9) and to staff on the staff door. /vector-pro, /photo-pro: the VectorCraft /
 *  PhotoCraft builds nginx serves itself, without login (nginx/default.conf); next-admin sees them only in dev
 *  (next.config.ts rewrites). Never a route: lib/portal/__tests__/door-static-files.test.ts fails if one of these names
 *  becomes an app/ route or is neither a public/ folder nor an nginx location. */
export const STATIC_PAGES: readonly string[] = ["/banner-fonts", "/editor-shared", "/vector-pro", "/vector-pro-dock", "/photo-pro", "/photo-pro-dock"];

/** A path the product serves with no login (registry `door.anonymous`, e.g. /smartlink). */
export function isAnonymousPath(pathname: string, product: NextAdminProduct): boolean {
  return (product.door.anonymous ?? []).some((a) => under(pathname, a));
}

/** Shared APIs every product door serves (ADR 018 §2 開門規則 1). Each must authorize by organization
 *  (lib/tenant-guard); lib/portal/__tests__/registry-code.test.ts enforces it. */
// designs: the shared saved-designs library. entitlements/features: the signed list that greys unbought buttons.
// events/upcoming: the shared holiday calendar, read-only (events/sync, which writes it, stays staff-only).
// image/process: the export bar (components/tools/OutputTrackBar) every image studio shows -- WebP / print file from the
// request image, no database, no paid model.
// search-gaps: one member API must pass on every product door; its route checks the caller and derives the product from the host.
export const PLATFORM_APIS: readonly string[] = ["/api/tools/designs", "/api/entitlements/features", "/api/tools/events/upcoming", "/api/tools/image/process", "/api/search-gaps"];
/** Staff-only APIs every product door also serves, so staff on a product subdomain get the same client rail as on the
 *  staff host (ADR 020; card U4). Exact paths, never a prefix: nothing below them passes. Kept out of PLATFORM_APIS and
 *  isProductPath on purpose: a customer on the door is still refused by middleware (isClientOutsideDoor -> 403) and by
 *  the route's own staffOnly (registry-code.test.ts); staff still pass their tool gate (staffToolDenial). */
export const STAFF_DOOR_APIS: readonly string[] = ["/api/ops/org-search"];
/** Shared staff pages any door may list in door.nav (ADR 018 §2 rule 3); each reads only PLATFORM_APIS. tools/designs:
 *  the saved-works library every image and video studio writes to (media_assets), so a door's "我的作品" is this page. */
export const PLATFORM_PAGES: readonly string[] = ["tools/designs"];
/** The app/ route groups whose pages the staff door serves: (shell) with the sidebar, (full) full window without it.
 *  The registry tests read staff pages from every one of them. */
export const STAFF_ROUTE_GROUPS: readonly string[] = ["(shell)", "(full)"];

/** The APIs a product door serves: its own, those of the products installed with it (dependsOn, transitively), and
 *  the platform's. An optional product's APIs are not served: its buttons hide on the door. */
export function doorApis(product: NextAdminProduct): string[] {
  const seen = new Set<string>([product.key]);
  const todo = [...product.modules.dependsOn];
  const apis = [...product.door.api, ...PLATFORM_APIS];
  while (todo.length) {
    const key = todo.pop()!;
    if (seen.has(key)) continue;
    seen.add(key);
    const dep = PRODUCTS.find((p) => p.key === key);
    if (!dep) continue;
    if (dep.door.app === "next-admin") apis.push(...dep.door.api);
    todo.push(...dep.modules.dependsOn);
  }
  return apis;
}

/** The product's own page, the APIs its door serves, and its no-login paths. */
export function isProductPath(pathname: string, product: NextAdminProduct): boolean {
  return under(pathname, product.door.page) || doorApis(product).some((a) => under(pathname, a)) || isAnonymousPath(pathname, product)
    || STATIC_PAGES.some((s) => under(pathname, s));
}

/** A page path some product serves only on its own door (e.g. /social or /smartlink on the staff host). */
export function productPageOwner(pathname: string): NextAdminProduct | null {
  return servedNextAdminProducts().find((p) => under(pathname, p.door.page) || isAnonymousPath(pathname, p)) ?? null;
}

export type ProductRoute = { action: "pass" } | { action: "rewrite"; pathname: string } | { action: "not_found" };

/** On a product door: its own paths pass; any other API is 404; every other page path is served under the product's
 *  page prefix ("/" -> "/social"), so a staff page such as /ops becomes /social/ops and 404s on its own. */
export function routeOnProductDoor(pathname: string, product: NextAdminProduct): ProductRoute {
  if (isProductPath(pathname, product) || STAFF_DOOR_APIS.includes(pathname)) return { action: "pass" };
  if (pathname.startsWith("/api/") || pathname === "/api" || pathname.startsWith("/portal/api/")) return { action: "not_found" };
  return { action: "rewrite", pathname: pathname === "/" ? product.door.page : `${product.door.page}${pathname}` };
}

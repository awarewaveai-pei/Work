import { requestActor } from "@/lib/entitlements/subject";
import { codexAllowed } from "./codex-bridge";

/** F3: is the page being rendered for the operator herself (codexAllowed, the only rule)? A staff page or layout calls
 *  this with `await headers()` and passes the boolean down, so no client component fetches a route to find out. Product
 *  door pages never call it: they render without the *Staff.tsx files, i.e. as "not the owner". */
export function isSubscriptionOwner(h: Headers): boolean {
  return codexAllowed(requestActor(new Request("http://page.local/", { headers: h })));
}

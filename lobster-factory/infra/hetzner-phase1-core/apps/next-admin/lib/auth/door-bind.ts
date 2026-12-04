// Ties a one-time door link to the browser that pressed 「進入」, so that browser walks straight in (operator 2026-12-04:
// 「按進入就直達」) while a link copied to anyone else still stops at the two questions in WpSignIn (login fixation,
// critic 2026-10-25 M). The press sets a short-lived cookie holding a random nonce on the base domain; the link carries
// sha256(nonce). The door's /login/wp page skips the questions only when its own request (a) carries that cookie and
// (b) was a same-site navigation (Sec-Fetch-Site), i.e. it came from the press on aware-wave.com or the portal.
// Residual (supervisor RISKS): a host under the base domain that runs someone else's script (a client site, an XSS)
// could plant the cookie and link from there; WpSignIn therefore still shows the signed-in email with 「不是我的帳號」
// for a moment instead of jumping blind. That is weaker than the old forced 「繼續」 (explicit consent became a 1.5 s
// notice): the class stays open until no third party can run script under the base domain. (WordPress login CSRF is
// closed: aware-wave-store 1.6.5 LoginOriginGuard refuses a cross-site password login.)
// Writers: app/portal/api/door/route.ts (portal press) and the store plugin's MyAccountDoors::handle (same name, path,
// lifetime -- keep the two in step). Reader: app/login/wp/page.tsx.
import { createHash, randomBytes } from "node:crypto";

// __Secure-: a browser refuses this name from a plain-http response, so a network attacker cannot plant it (critic M1).
export const DOOR_BIND_COOKIE = "__Secure-aw_door_bind";
export const DOOR_BIND_PATH = "/login/wp";
export const DOOR_BIND_SECONDS = 120;
/** What the link's `bind` and the signed hand-off body's `bind` must look like: sha256 hex. */
export const BIND_HASH = /^[0-9a-f]{64}$/;
const NONCE = /^[A-Za-z0-9_-]{32,100}$/;

export const newBindNonce = (): string => randomBytes(32).toString("base64url");

export const bindHash = (nonce: string): string => createHash("sha256").update(nonce, "utf8").digest("hex");

/** Set-Cookie value for the press response. HttpOnly: only the door's server reads it. */
export function doorBindCookie(nonce: string, domain: string): string {
  return `${DOOR_BIND_COOKIE}=${nonce}; Domain=${domain}; Path=${DOOR_BIND_PATH}; Max-Age=${DOOR_BIND_SECONDS}; Secure; HttpOnly; SameSite=Lax`;
}

/** The hash the door page hands WpSignIn, or null (= ask the two questions): the cookie must be well formed and the
 *  page request a same-site navigation. A missing Sec-Fetch-Site (old browser) asks too. */
export function pressedHere(cookieValue: string | undefined, secFetchSite: string | null): string | null {
  if (!cookieValue || !NONCE.test(cookieValue)) return null;
  if (secFetchSite !== "same-site" && secFetchSite !== "same-origin") return null;
  return bindHash(cookieValue);
}

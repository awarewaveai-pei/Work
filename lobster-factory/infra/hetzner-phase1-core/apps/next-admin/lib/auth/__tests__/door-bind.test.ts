import { describe, expect, it } from "vitest";
import { bindHash, doorBindCookie, newBindNonce, pressedHere } from "../door-bind";

describe("pressedHere (the door page decides whether this browser pressed 「進入」)", () => {
  const n = newBindNonce();
  it("a well-formed press cookie on a same-site navigation -> its sha256", () => {
    expect(pressedHere(n, "same-site")).toBe(bindHash(n));
    expect(pressedHere(n, "same-origin")).toBe(bindHash(n));
  });
  it.each([
    ["no cookie", undefined, "same-site"],
    ["malformed cookie", "short", "same-site"],
    ["link opened from another site (mail, chat)", n, "cross-site"],
    ["link typed or pasted", n, "none"],
    ["browser without Sec-Fetch-Site", n, null],
  ])("%s -> null (ask the two questions)", (_why, cookie, site) => {
    expect(pressedHere(cookie as string | undefined, site as string | null)).toBeNull();
  });
  it("cookie is HttpOnly, Secure, scoped to /login/wp on the base domain, 120 s", () => {
    expect(doorBindCookie(n, "aware-wave.com")).toBe(`__Secure-aw_door_bind=${n}; Domain=aware-wave.com; Path=/login/wp; Max-Age=120; Secure; HttpOnly; SameSite=Lax`);
  });
});

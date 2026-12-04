import { describe, expect, it } from "vitest";
import { AuthRetryableFetchError, AuthSessionMissingError } from "@supabase/supabase-js";
import { firstStep, noSession, pressedByThisBrowser, readWpBind, readWpNext, readWpUid, sameAccount } from "../WpSignIn";

describe("readWpNext (where the door lands after the one-time exchange)", () => {
  it.each([
    ["#token_hash=t&type=recovery&next=%2Fworks", "/works"],
    ["#token_hash=t&type=recovery&next=%2Fa%2Fb-c", "/a/b-c"],
    ["#token_hash=t&type=recovery&next=%2F", "/"],
    ["#token_hash=t&type=recovery", "/"],
    ["", "/"],
    ["#next=%2F%2Fevil.com", "/"],
    ["#next=%2F%2Fevil", "/"],
    ["#next=%2F%2Fevil%2Fworks", "/"],
    ["#next=https%3A%2F%2Fx", "/"],
    ["#next=%2Fa%3Fb", "/"],
    ["#next=%2FWorks", "/"],
    ["#next=works", "/"],
    ["#next=%2Fa%5Cb", "/"],
  ])("%s -> %s", (hash, expected) => {
    expect(readWpNext(hash)).toBe(expected);
  });
});

describe("a door already signed in (screenshot 2026-10-30: the same member was asked to sign out)", () => {
  const U = "ee33a23c-4f7d-4846-98b0-0543cdbe0dd2";
  it("continues without a question only when the open session is the account the link is for", () => {
    expect(sameAccount(U, readWpUid(`#token_hash=t&type=recovery&uid=${U}`))).toBe(true);
    expect(sameAccount("11111111-1111-4111-8111-111111111111", readWpUid(`#token_hash=t&type=recovery&uid=${U}`))).toBe(false);
    expect(sameAccount(U, readWpUid("#token_hash=t&type=recovery"))).toBe(false);   // a link naming no account asks
    expect(readWpUid("#uid=not-an-id")).toBe("");
  });
});

describe("direct entry (operator 2026-12-04: 按進入就直達) -- only the browser that pressed skips the questions", () => {
  const B = "b".repeat(64);
  it("goes straight in when the page's press hash equals the link's bind", () => {
    expect(pressedByThisBrowser(B, readWpBind(`#token_hash=t&type=recovery&bind=${B}`))).toBe(true);
  });
  it("asks when the link was not pressed here, names no bind, or names a malformed one", () => {
    expect(pressedByThisBrowser(null, readWpBind(`#token_hash=t&bind=${B}`))).toBe(false);          // forwarded link
    expect(pressedByThisBrowser("c".repeat(64), readWpBind(`#token_hash=t&bind=${B}`))).toBe(false); // another press
    expect(pressedByThisBrowser(B, readWpBind("#token_hash=t&type=recovery"))).toBe(false);         // old link
    expect(readWpBind("#bind=XYZ")).toBe("");
  });
});

describe("direct entry never replaces a session it could not see (Codex oracle 2026-12-04)", () => {
  it("goes straight in only when the door answered: no session", () => {
    expect(noSession(null)).toBe(true);
    expect(noSession(new AuthSessionMissingError())).toBe(true);
  });
  it("a failed lookup (network, server) asks the questions instead", () => {
    expect(noSession(new AuthRetryableFetchError("fetch failed", 0))).toBe(false);
    expect(noSession(new Error("boom"))).toBe(false);
  });
});

describe("firstStep (screenshot 2026-12-04: another account's session on the door swallowed the member's 進入)", () => {
  const A = "ee33a23c-4f7d-4846-98b0-0543cdbe0dd2";
  const OTHER = "11111111-1111-4111-8111-111111111111";
  it("the browser that pressed 進入 replaces another account's session", () => {
    expect(firstStep(OTHER, null, A, true, true)).toBe("switch");
  });
  it("a forwarded link never replaces an open session", () => {
    expect(firstStep(OTHER, null, A, true, false)).toBe("alreadyIn");
    expect(firstStep(OTHER, null, A, false, true)).toBe("alreadyIn");
  });
  it("same account continues; no session enters directly only after a clean 'no session' answer", () => {
    expect(firstStep(A, null, A, true, false)).toBe("continue");
    expect(firstStep("", null, A, true, true)).toBe("enter");
    expect(firstStep("", new Error("boom"), A, true, true)).toBe("ask");
    expect(firstStep("", null, A, true, false)).toBe("ask");
  });
});

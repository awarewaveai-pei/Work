// F3: the server-render owner check every staff page passes down (no client fetch asks it). Same rule as codexAllowed.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isSubscriptionOwner } from "../subscription-owner";

const OWNER = "11111111-2222-3333-4444-555555555555";
const h = (userId: string, kind = "staff") =>
  new Headers({ "x-ops-claims-role": "owner", "x-ops-user-id": userId, "x-ops-user-kind": kind, "x-ops-org-id": "org-1" });

beforeEach(() => { vi.stubEnv("CODEX_IMAGE_OWNER_USER_ID", OWNER); });
afterEach(() => { vi.unstubAllEnvs(); });

describe("isSubscriptionOwner", () => {
  it("is true for the operator herself only; another staff member and a client with her id are not", () => {
    expect(isSubscriptionOwner(h(OWNER))).toBe(true);
    expect(isSubscriptionOwner(h("99999999-2222-3333-4444-555555555555"))).toBe(false);
    expect(isSubscriptionOwner(h(OWNER, "client"))).toBe(false);
  });
});

// M4 card tests only: tags outside the prefix are never claimed, the managed set is replaced (not added to), a repeat run
// sends the same thing, a TEST unit's member gets the TEST role.
import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { MANAGED_TAG_PREFIX, MEMBER_CONTACT_STATUS, memberSyncSignature, syncMemberCrm, type MemberCrmDeps } from "../member-crm-sync";
import type { Extras } from "../member-tags-reads";
import type { BillingLedger } from "../tables";

vi.mock("@/lib/payments/sites", () => ({
  AWARE_WAVE_KEY_ID: "aware-wave-com",
  findSiteByKeyId: async () => ({ id: "site-1", host: "aware-wave.com", keyId: "aware-wave-com", sellerOrganizationId: "org-aw", sellerKind: "internal",
    verifyAlg: "hmac-env", publicKey: null, envVar: "PAYMENTS_WOO_SECRET", handoffPublicKey: null, handoffEnvVar: null, status: "active" }),
}));

const CUST = "11111111-1111-4111-8111-111111111111";
const TEST = "22222222-2222-4222-8222-222222222222";
const identities = [{ organization_id: CUST, external_id: "7" }, { organization_id: TEST, external_id: "9" }];

function fakeDb(): SupabaseClient {
  const q = { select: () => q, eq: () => q, limit: async () => ({ data: identities, error: null }) };
  return { from: () => q } as unknown as SupabaseClient;
}
const ledgerRow = (organization_id: string, kind: "customer" | "test", contracts: Array<{ product_key: string; status: string }> = []) =>
  ({ organization_id, name: "", slug: "", kind, balance: 0, granted_30d: 0, spent_30d: 0, frozen_since: null, reasons: [], contracts: contracts.map((c) => ({ ...c, plan_key: "p", current_period_end: null })), last_payment: null }) as unknown as BillingLedger["rows"][number];

function setup(ops: Array<{ productKey: string; operatedBy: string }>, cust: Partial<{ balance: number; spent_30d: number }> = {}) {
  const extras: Extras = { held: new Map(), operations: new Map([[CUST, ops]]), buyouts: new Map(), resell: new Map(), partial: false };
  const storeCalls: Array<{ body: string; headers: Record<string, string> }> = [];
  const upserts: Array<Record<string, unknown>> = [];
  const deps: MemberCrmDeps = {
    db: fakeDb(),
    env: { PAYMENTS_WOO_SECRET: "s3cret" },
    now: () => 1_800_000_000_000,
    nonce: () => "fixed-nonce",
    gate: async () => ({ allowed: true, mode: "normal" as never }),
    bridgeClients: async () => [{ id: "env:aw", name: "aw", baseUrl: "https://aware-wave.com" }],
    ledger: async () => ({ rows: [{ ...ledgerRow(CUST, "customer", [{ product_key: "content", status: "active" }]), ...cust }, ledgerRow(TEST, "test")], partial: false }),
    extras: async () => ({ extras, failed: false }),
    fetchImpl: (async (_url: string, init: RequestInit) => {
      storeCalls.push({ body: String(init.body), headers: init.headers as Record<string, string> });
      const members = (JSON.parse(String(init.body)) as { members: Array<{ wp_user_id: number; test: boolean }> }).members;
      return new Response(JSON.stringify({ ok: true, users: members.map((m) => ({ wp_user_id: m.wp_user_id, email: `u${m.wp_user_id}@example.com`, test: m.test, changed: false })), missing: [] }), { status: 200 });
    }) as unknown as typeof fetch,
    upsert: (async (spec: Record<string, unknown>) => { upserts.push(spec); return { ok: true, value: { status: "committed", contact_id: 1, tags_attached: 0, tags_detached: 0 } }; }) as unknown as MemberCrmDeps["upsert"],
  };
  return { deps, storeCalls, upserts };
}

describe("syncMemberCrm (M4)", () => {
  it("claims only prefixed tags: every tag sent and the managed prefix are MANAGED_TAG_PREFIX", async () => {
    const { deps, upserts } = setup([]);
    expect((await syncMemberCrm({}, deps)).ok).toBe(true);
    expect(upserts).toHaveLength(2);
    for (const u of upserts) {
      expect(u.managed_tag_prefix).toBe(MANAGED_TAG_PREFIX);
      for (const t of u.tags as string[]) expect(t.startsWith(MANAGED_TAG_PREFIX)).toBe(true);
    }
  });

  it("replaces the managed set: the tags sent are the whole computed set, a way the data lost is absent", async () => {
    const before = setup([{ productKey: "content", operatedBy: "awarewave" }]);
    await syncMemberCrm({}, before.deps);
    const custBefore = before.upserts.find((u) => u.email === "u7@example.com")!.tags as string[];
    expect(custBefore).toEqual(expect.arrayContaining([`${MANAGED_TAG_PREFIX}客戶`, `${MANAGED_TAG_PREFIX}內容行銷／代操`, `${MANAGED_TAG_PREFIX}代操`]));
    const after = setup([]);   // AwareWave stopped operating it
    await syncMemberCrm({}, after.deps);
    const custAfter = after.upserts.find((u) => u.email === "u7@example.com")!.tags as string[];
    expect(custAfter).toEqual([`${MANAGED_TAG_PREFIX}內容行銷／訂閱`, `${MANAGED_TAG_PREFIX}客戶`, `${MANAGED_TAG_PREFIX}訂閱`]);
    expect(custAfter.some((t) => t.includes("代操"))).toBe(false);
  });

  it("is idempotent: two runs on the same data send identical store and contact payloads", async () => {
    const { deps, storeCalls, upserts } = setup([]);
    const a = await syncMemberCrm({}, deps);
    const b = await syncMemberCrm({}, deps);
    expect(a).toEqual(b);
    expect(storeCalls.slice(0, 2)).toEqual(storeCalls.slice(2));
    expect(upserts.slice(0, 2)).toEqual(upserts.slice(2));
    expect(storeCalls[0].headers["X-AwareWave-Member-Sync-Signature"]).toBe(memberSyncSignature("s3cret", 1_800_000_000, storeCalls[0].body));
  });

  it("gives a TEST unit's member the TEST role and tag, a customer's member neither", async () => {
    const { deps, storeCalls, upserts } = setup([]);
    await syncMemberCrm({}, deps);
    expect(storeCalls.flatMap((c) => JSON.parse(c.body).members)).toEqual([{ wp_user_id: 7, test: false }, { wp_user_id: 9, test: true }]);
    expect(upserts.find((u) => u.email === "u9@example.com")!.tags).toEqual([`${MANAGED_TAG_PREFIX}TEST`]);
    expect((upserts.find((u) => u.email === "u7@example.com")!.tags as string[]).includes(`${MANAGED_TAG_PREFIX}TEST`)).toBe(false);
  });

  it("never gives marketing consent: every contact it may create is transactional", async () => {
    const { deps, upserts } = setup([]);
    await syncMemberCrm({}, deps);
    expect(MEMBER_CONTACT_STATUS).toBe("transactional");
    expect(upserts.map((u) => u.new_contact_status)).toEqual(["transactional", "transactional"]);
  });

  it("sends AW·點數快用完 while a customer's points run low, and drops it once topped up", async () => {
    const tags = async (cust: { balance: number; spent_30d: number }) => {
      const { deps, upserts } = setup([], cust);
      await syncMemberCrm({}, deps);
      return upserts.find((u) => u.email === "u7@example.com")!.tags as string[];
    };
    expect(await tags({ balance: 12, spent_30d: 38 })).toContain(`${MANAGED_TAG_PREFIX}點數快用完`);
    expect(await tags({ balance: 300, spent_30d: 38 })).not.toContain(`${MANAGED_TAG_PREFIX}點數快用完`);
  });
});

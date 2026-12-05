// POST /api/content/topics/campaigns: a campaign never covers a month that already has a proposal (plan-due B1). Those
// topics were planned without it and may be reviewed already; the route refuses and names the months, nothing written.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ hasProposal: vi.fn(), insertCampaign: vi.fn(), proposeMonth: vi.fn() }));
vi.mock("@/lib/supabase-server", () => ({ getSupabaseWriteClient: () => ({}) }));
vi.mock("@/lib/content/brand-voice-store", () => ({ loadSiteBrand: async () => ({ siteId: "s1", organizationId: "org-a", name: "Soulful", defaults: {} }) }));
vi.mock("@/lib/entitlements/grant", () => ({ withFeature: (_k: string, h: (r: Request, g: unknown) => unknown) => (r: Request) => h(r, {}) }));
vi.mock("@/lib/content/topics/plan", () => ({ proposeMonth: m.proposeMonth, planAsker: () => async () => "" }));
vi.mock("@/lib/content/topics/plan-due", () => ({ planDueDeps: () => ({ hasProposal: m.hasProposal }) }));
vi.mock("@/lib/content/topics/campaigns", async (orig) => ({ ...(await orig<typeof import("@/lib/content/topics/campaigns")>()),
  listCampaigns: async () => [], insertCampaign: m.insertCampaign }));

import { POST } from "../route";

const STAFF = { "x-ops-claims-role": "operator", "x-ops-user-kind": "staff", "content-type": "application/json" };
const post = (body: unknown) => POST(new Request("http://localhost/api/content/topics/campaigns", { method: "POST", headers: STAFF, body: JSON.stringify(body) }));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-05T04:00:00Z"));   // Taipei 2026-12
  for (const f of Object.values(m)) f.mockReset();
  m.insertCampaign.mockImplementation(async (_sb: unknown, row: object) => ({ id: "c1", ...row, status: "active" }));
  m.proposeMonth.mockResolvedValue([{ id: "t1" }]);
});
afterEach(() => { vi.useRealTimers(); });

describe("POST /api/content/topics/campaigns", () => {
  it("a campaign over an already proposed month is refused with the month named; nothing is written or paid", async () => {
    m.hasProposal.mockImplementation(async (_s: string, month: string) => month === "2026-12-01");
    const r = await post({ siteId: "s1", period: "quarter", startMonth: "2026-12", topicsPerMonth: 10 });
    expect(r.status).toBe(409);
    expect(await r.json()).toMatchObject({ ok: false, plannedMonths: ["2026-12"] });
    expect(m.insertCampaign).not.toHaveBeenCalled();
    expect(m.proposeMonth).not.toHaveBeenCalled();
  });

  it("no month proposed yet: the campaign is created and this month is proposed with it", async () => {
    m.hasProposal.mockResolvedValue(false);
    const r = await post({ siteId: "s1", period: "quarter", startMonth: "2026-12", theme: "年底", topicsPerMonth: 10 });
    expect(await r.json()).toMatchObject({ ok: true, added: 1 });
    expect(m.proposeMonth.mock.calls[0][1]).toMatchObject({ month: "2026-12-01", campaign: { campaignId: "c1", count: 10, theme: "年底" } });
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  staffOnly: vi.fn(), resolveOpsRole: vi.fn(), staffGrantOf: vi.fn(), staffUnrestricted: vi.fn(),
  staffMayUseTool: vi.fn(), resolveSubject: vi.fn(), setBuyout: vi.fn(), retireBuyout: vi.fn(),
}));
vi.mock("@/lib/tenant-guard", () => ({ staffOnly: mocks.staffOnly }));
vi.mock("@/lib/ops-role", () => ({ resolveOpsRole: mocks.resolveOpsRole, canWriteTenantConfig: () => true }));
vi.mock("@/lib/staff-access", () => ({ staffGrantOf: mocks.staffGrantOf, staffUnrestricted: mocks.staffUnrestricted, staffMayUseTool: mocks.staffMayUseTool }));
vi.mock("@/lib/entitlements/subject", () => ({ resolveSubject: mocks.resolveSubject, isCustomerKind: () => true, requestActor: () => "staff" }));
vi.mock("@/lib/entitlements/buyouts", () => ({ setBuyout: mocks.setBuyout, retireBuyout: mocks.retireBuyout, liveBuyouts: async () => [] }));
vi.mock("@/lib/ops-audit", () => ({ recordOpsAudit: async () => {} }));
import { DELETE, PUT } from "./route";

const ctx = { params: Promise.resolve({ slug: "client" }) };
const request = (method: string, body: object) => new Request("http://localhost/api/ops/clients/client/buyouts", {
  method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
});
beforeEach(() => {
  vi.clearAllMocks();
  mocks.staffOnly.mockReturnValue(null);
  mocks.resolveOpsRole.mockReturnValue({ role: "owner", source: "session" });
  mocks.staffUnrestricted.mockReturnValue(true);
  mocks.resolveSubject.mockResolvedValue({ orgId: "root", kind: "customer" });
});
describe("staff buyout API", () => {
  it("client caller gets 403 on PUT and DELETE before any write", async () => {
    mocks.staffOnly.mockReturnValue(new Response(null, { status: 403 }));
    expect((await PUT(request("PUT", { product: "content", domain: "x.com", installedOn: "2026-01-01" }), ctx)).status).toBe(403);
    expect((await DELETE(request("DELETE", { product: "content" }), ctx)).status).toBe(403);
    expect(mocks.setBuyout).not.toHaveBeenCalled();
    expect(mocks.retireBuyout).not.toHaveBeenCalled();
  });

  it("unknown product returns 400", async () => {
    mocks.setBuyout.mockResolvedValue("unknown_product");
    expect((await PUT(request("PUT", { product: "missing", domain: "x.com", installedOn: "2026-01-01" }), ctx)).status).toBe(400);
  });
});

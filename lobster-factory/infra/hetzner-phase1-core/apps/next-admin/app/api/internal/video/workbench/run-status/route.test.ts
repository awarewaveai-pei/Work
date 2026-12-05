// Card R35: the workbench host reads the episode project's row (stage, stop reason, the run's budget record) for 一鍵成片's
// 草稿 check, scoped to the org it names; only the workbench token may call it.
import { beforeEach, describe, expect, it, vi } from "vitest";

const query = vi.hoisted(() => ({ filters: [] as unknown[][], result: { data: [] as unknown[], error: null as unknown } }));
vi.mock("@/lib/supabase-server", () => ({
  getSupabaseWriteClient: () => {
    const q: Record<string, unknown> = {};
    for (const m of ["select", "eq", "neq", "order", "limit"]) q[m] = (...a: unknown[]) => (query.filters.push([m, ...a]), m === "limit" ? Promise.resolve(query.result) : q);
    return { from: (t: string) => (query.filters.push(["from", t]), q) };
  },
}));

import { GET } from "./route";

const org = "123e4567-e89b-42d3-a456-426614174001";
const call = (qs: string, token = "internal-secret") => GET(new Request("http://localhost/api/internal/video/workbench/run-status?" + qs, { headers: { authorization: "Bearer " + token } }));

beforeEach(() => {
  query.filters = [];
  query.result = { data: [], error: null };
  vi.stubEnv("VW_INTERNAL_TOKEN", "internal-secret");
});

describe("GET /api/internal/video/workbench/run-status", () => {
  it("answers the newest live row of that org's project", async () => {
    query.result = { data: [{ lifecycle_stage: "measure", last_error: null, brief_json: { autoBudget: { runId: "run-1", spentTwd: 12 }, other: 1 } }], error: null };
    const r = await call(`organizationId=${org}&sourceRef=p1`);
    expect(await r.json()).toEqual({ ok: true, item: { lifecycleStage: "measure", lastError: null, autoBudget: { runId: "run-1", spentTwd: 12 } } });
    expect(query.filters).toEqual(expect.arrayContaining([["eq", "organization_id", org], ["eq", "source_ref", "p1"], ["neq", "lifecycle_stage", "archived"]]));
  });

  it("no row yet = item null", async () => {
    expect(await (await call(`organizationId=${org}&sourceRef=p1`)).json()).toEqual({ ok: true, item: null });
  });

  it("refuses a wrong token and bad input", async () => {
    expect((await call(`organizationId=${org}&sourceRef=p1`, "wrong")).status).toBe(401);
    expect((await call(`organizationId=x&sourceRef=p1`)).status).toBe(400);
    expect((await call(`organizationId=${org}&sourceRef=a b`)).status).toBe(400);
    expect(query.filters).toEqual([]);
  });
});

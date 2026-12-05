// T17: checkProductionChangeAllowed gates this route before any host-gate call or audit-run
// write. checkProductionChangeAllowed itself is mocked (covered by
// lib/system-modes/__tests__/production-change-gate.test.ts) -- this file only proves the wiring.
// U2 (soulful content program): the route updates through the host gate only. The gate transport is a fake that
// records each command and answers the gate's last-line JSON from `answers` (aw-hosting-gate.sh plugin-update).
import type { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { blockedChangeBody } from "@/lib/system-modes/blocked-change";

const checkProductionChangeAllowed = vi.hoisted(() =>
  vi.fn(async (_client: unknown, _org: string | null): Promise<{ allowed: boolean; mode: string; reason?: string }> => ({
    allowed: true,
    mode: "normal",
  })),
);
vi.mock("../../../../../../lib/system-modes/production-change-gate", () => ({ checkProductionChangeAllowed }));

const beginOpsActionRun = vi.hoisted(() => vi.fn(async () => "run-1"));
const finishOpsActionRun = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("../../../../../../lib/ops-actions/record", () => ({ beginOpsActionRun, finishOpsActionRun }));

vi.mock("../../../../../../lib/ops-role", () => ({
  resolveOpsRole: () => ({ role: "operator" }),
  canSyncWpReport: () => true,
}));

vi.mock("../../../../../../lib/ops-inbox/verifyIngestToken", () => ({ timingSafeEqual: () => false }));

const ORG_ROW = {
  id: "11111111-1111-1111-1111-111111111111",
  slug: "acme",
  name: "Acme",
  metadata: {
    client_config: {
      host_slug: "acme",
      waves: { wave1: ["some-plugin"], wave2: ["first", "licensed", "breaks", "never-reached"], wave3: [] } as Record<string, string[]>,
      license_gated: ["licensed"],
    },
  },
};

// rows: what each successive maybeSingle() returns (the last one repeats); updates: every update() payload
function fakeSupabase(rows: unknown[] = [ORG_ROW]) {
  const updates: Array<Record<string, unknown>> = [];
  let n = 0;
  const maybeSingle = vi.fn(async () => ({ data: rows[Math.min(n++, rows.length - 1)], error: null }));
  const eq = vi.fn(() => ({ maybeSingle }));
  const select = vi.fn(() => ({ eq }));
  const update = (payload: Record<string, unknown>) => {
    updates.push(payload);
    return { eq: async () => ({ error: null }) };
  };
  const from = vi.fn(() => ({ select, update }));
  return { from, updates };
}

const getSupabaseServerClient = vi.hoisted(() => vi.fn());
const getSupabaseWriteClient = vi.hoisted(() => vi.fn());
vi.mock("../../../../../../lib/supabase-server", () => ({ getSupabaseServerClient, getSupabaseWriteClient }));

// plugin -> the gate's answer; default = updated 1.0 -> 1.1
const answers = new Map<string, { code: number; stdout: string; stderr: string }>();
const gateCommands = vi.hoisted(() => [] as string[]);
let onExec: ((plugin: string) => void) | null = null;
const sshGateTransport = vi.hoisted(() => vi.fn());
vi.mock("../../../../../../lib/site-flow/gate-client", async (orig) => ({
  ...(await orig<typeof import("../../../../../../lib/site-flow/gate-client")>()),
  sshGateTransport,
}));

const { POST } = await import("./route");
let serverFake: ReturnType<typeof fakeSupabase>;
let writeFake: ReturnType<typeof fakeSupabase>;

function post(wave = "wave1", signal?: AbortSignal) {
  const request = new Request(`http://localhost/api/ops/clients/acme/wp-update`, {
    method: "POST",
    body: JSON.stringify({ wave }),
    signal,
  });
  return POST(request as unknown as NextRequest, { params: Promise.resolve({ slug: "acme" }) });
}

beforeEach(() => {
  checkProductionChangeAllowed.mockClear();
  beginOpsActionRun.mockClear();
  gateCommands.length = 0;
  answers.clear();
  onExec = null;
  sshGateTransport.mockReset();
  sshGateTransport.mockImplementation(() => ({
    exec: async (command: string) => {
      gateCommands.push(command);
      const plugin = command.split(" ")[3];
      onExec?.(plugin);
      return answers.get(plugin) ?? { code: 0, stdout: `{"state":"updated","plugin":"${plugin}","from":"1.0","to":"1.1","detail":""}\n`, stderr: "" };
    },
  }));
  serverFake = fakeSupabase();
  writeFake = fakeSupabase();
  getSupabaseServerClient.mockReturnValue(serverFake);
  getSupabaseWriteClient.mockReturnValue(writeFake);
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("POST /api/ops/clients/[slug]/wp-update -- system-mode gate", () => {
  it("blocked: 423 with system_mode_blocks_change, no host-gate call and no audit run", async () => {
    checkProductionChangeAllowed.mockResolvedValueOnce({ allowed: false, mode: "emergency_stop", reason: "system in emergency_stop" });
    const res = await post();
    expect(res.status).toBe(423);
    expect(await res.json()).toEqual(blockedChangeBody("emergency_stop"));
    expect(sshGateTransport).not.toHaveBeenCalled();
    expect(beginOpsActionRun).not.toHaveBeenCalled();
  });

  it("allowed: continues past the gate to the host-gate call", async () => {
    const res = await post();
    expect(res.status).toBe(200); // SSE stream started
    await res.text();
    expect(gateCommands).toEqual(["site-wp acme plugin-update some-plugin"]);
  });

  it("gates on the org row's own id (looked up from the slug), not the slug itself", async () => {
    checkProductionChangeAllowed.mockResolvedValueOnce({ allowed: false, mode: "unavailable", reason: "system_modes unreadable (fail closed)" });
    await post();
    expect(checkProductionChangeAllowed).toHaveBeenCalledWith(writeFake, ORG_ROW.id);
  });
});

// WpUpdateButtons.tsx (line ~58) calls this route as
// `POST .../wp-update?wave=${wave}` with NO body -- the route used to only read a JSON body, so
// request.json() on the empty body threw and every click was a 400 "Invalid JSON". Query now wins
// when present; the body read only happens as a fallback.
describe("POST /api/ops/clients/[slug]/wp-update -- wave from query parameter (button fix)", () => {
  function postQuery(wave: string | null) {
    const url = `http://localhost/api/ops/clients/acme/wp-update${wave !== null ? `?wave=${wave}` : ""}`;
    const request = new Request(url, { method: "POST" }); // no body -- exactly what WpUpdateButtons.tsx sends
    return POST(request as unknown as NextRequest, { params: Promise.resolve({ slug: "acme" }) });
  }

  it("?wave=wave1 with no body is not a 400 (reaches the gate/SSH path, same as a JSON-body call)", async () => {
    const res = await postQuery("wave1");
    expect(res.status).not.toBe(400);
    expect(res.status).toBe(200);
  });

  it("a JSON body of null is a 400, not a 500", async () => {
    const request = new Request("http://localhost/api/ops/clients/acme/wp-update", { method: "POST", body: "null" });
    const res = await POST(request as unknown as NextRequest, { params: Promise.resolve({ slug: "acme" }) });
    expect(res.status).toBe(400);
  });

  it("no query and no body: 400 (both are missing, same as before)", async () => {
    const res = await postQuery(null);
    expect(res.status).toBe(400);
  });
});

// U2: one gate call per plugin, in the wave's order; refused = skipped_license; rolled_back stops the wave as a failure;
// plugins in client_config.license_gated carry the gate's `license-gated` argument.
describe("POST /api/ops/clients/[slug]/wp-update -- host gate plugin-update (U2)", () => {
  async function run(wave: string, signal?: AbortSignal) {
    const res = await post(wave, signal);
    const events = (await res.text()).split("\n").filter((l) => l.startsWith("data: ")).map((l) => JSON.parse(l.slice(6)));
    return events.find((e) => e.type === "done")?.result as Record<string, unknown> & { results: Array<{ plugin: string; status: string }> };
  }
  const gateJson = (state: string, plugin: string, from = "1.0", to = from) =>
    ({ code: 0, stdout: `{"state":"${state}","plugin":"${plugin}","from":"${from}","to":"${to}","detail":"x"}\n`, stderr: "" });

  it("calls the gate once per plugin, in the wave's order, with the plugin-update timeout", async () => {
    await run("wave2");
    expect(gateCommands.map((c) => c.split(" ")[3])).toEqual(["first", "licensed", "breaks", "never-reached"]);
    expect(sshGateTransport).toHaveBeenCalledWith(600_000);
  });

  it("a plugin in license_gated is sent with license-gated; the others are not", async () => {
    await run("wave2");
    expect(gateCommands).toContain("site-wp acme plugin-update licensed license-gated");
    expect(gateCommands).toContain("site-wp acme plugin-update first");
  });

  it("refused is recorded as skipped_license and the wave goes on", async () => {
    answers.set("licensed", gateJson("refused", "licensed"));
    const result = await run("wave2");
    expect(result.results.find((r) => r.plugin === "licensed")?.status).toBe("skipped_license");
    expect(result.skipped_license_count).toBe(1);
    expect(gateCommands).toHaveLength(4);
    expect(result.ok).toBe(true);
  });

  it("rolled_back stops the wave and the run is a failure", async () => {
    answers.set("breaks", gateJson("rolled_back", "breaks", "2.0"));
    const result = await run("wave2");
    expect(gateCommands.map((c) => c.split(" ")[3])).toEqual(["first", "licensed", "breaks"]);
    expect(result.results.find((r) => r.plugin === "breaks")?.status).toBe("failed");
    expect(result).toMatchObject({ ok: false, stopped: true, rollback: true, failed_count: 1 });
    expect(finishOpsActionRun).toHaveBeenCalledWith("run-1", false, expect.anything());
  });

  it("a gate failure (exit != 0, incl. timeout) stops the wave as a failure", async () => {
    answers.set("licensed", { code: 3, stdout: "", stderr: "restore failed" });
    const result = await run("wave2");
    expect(gateCommands.map((c) => c.split(" ")[3])).toEqual(["first", "licensed"]);
    expect(result).toMatchObject({ ok: false, stopped: true, rollback: false, failed_count: 1 });
  });

  it("a state the route does not know stops the wave as a failure", async () => {
    answers.set("first", gateJson("half_done", "first"));
    const result = await run("wave2");
    expect(gateCommands).toHaveLength(1);
    expect(result).toMatchObject({ ok: false, stopped: true, failed_count: 1 });
  });

  it("the stop button (client abort) sends no further plugin; the run is recorded as aborted", async () => {
    const ctrl = new AbortController();
    onExec = (plugin) => {
      if (plugin === "first") ctrl.abort();
    };
    const res = await post("wave2", ctrl.signal);
    await res.body?.getReader().read().catch(() => undefined);
    await vi.waitFor(() => expect(finishOpsActionRun).toHaveBeenCalled());
    expect(gateCommands.map((c) => c.split(" ")[3])).toEqual(["first"]);
    const latest = writeFake.updates.at(-1)?.metadata as { wp_update_latest: Record<string, unknown> };
    expect(latest.wp_update_latest).toMatchObject({ ok: false, stopped: true, aborted: true, updated_count: 1 });
    expect(finishOpsActionRun).toHaveBeenCalledWith("run-1", false, expect.anything());
  });

  it("stop pressed while the LAST plugin is at the gate: recorded aborted, not ok", async () => {
    const ctrl = new AbortController();
    onExec = (plugin) => {
      if (plugin === "some-plugin") ctrl.abort();
    };
    const res = await post("wave1", ctrl.signal);
    await res.body?.getReader().read().catch(() => undefined);
    await vi.waitFor(() => expect(finishOpsActionRun).toHaveBeenCalled());
    expect(gateCommands).toHaveLength(1);
    const latest = writeFake.updates.at(-1)?.metadata as { wp_update_latest: Record<string, unknown> };
    expect(latest.wp_update_latest).toMatchObject({ ok: false, aborted: true, updated_count: 1 });
    expect(finishOpsActionRun).toHaveBeenCalledWith("run-1", false, expect.anything());
  });

  it("the result is merged into the metadata re-read at the end, not the copy read when the wave started", async () => {
    const editedMeanwhile = { ...ORG_ROW, metadata: { ...ORG_ROW.metadata, departments: ["seo"] } };
    writeFake = fakeSupabase([editedMeanwhile]);
    getSupabaseWriteClient.mockReturnValue(writeFake);
    await run("wave1");
    const meta = writeFake.updates.at(-1)?.metadata as Record<string, unknown>;
    expect(meta.departments).toEqual(["seo"]);
    expect(meta.wp_update_latest).toMatchObject({ ok: true, updated_count: 1 });
  });

  it("400 before any gate call: host_slug missing, or a plugin name the gate would not accept", async () => {
    for (const client_config of [
      { waves: { wave1: ["ok-plugin"] } },
      { host_slug: "acme", waves: { wave1: ["--path=/etc"] } },
    ]) {
      serverFake = fakeSupabase([{ ...ORG_ROW, metadata: { client_config } }]);
      getSupabaseServerClient.mockReturnValue(serverFake);
      const res = await post("wave1");
      expect(res.status).toBe(400);
    }
    expect(gateCommands).toHaveLength(0);
    expect(beginOpsActionRun).not.toHaveBeenCalled();
  });
});

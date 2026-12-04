// Codex pictures run on the operator's own plan: only she may queue one, the laptop's answer reaches the caller, and a
// laptop that is off fails fast instead of holding the request for 4 minutes.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cancelCodexWork, claimJob, codexAllowed, COMFY_LEASE_MS, completeJob, deferCodexWork, QUEUE_WAIT_MS, resetCodexBridgeForTests, RUN_LEASE_MS, runOnLaptop, takeCodexResult, workerLeft, workerOnline } from "../codex-bridge";

vi.mock("@/lib/ai/gateway", () => ({ providerUrl: () => "https://unused.invalid" }));
const logged = vi.hoisted(() => [] as Record<string, unknown>[]);
vi.mock("@/lib/ai/log-ai-call", () => ({
  logImageResult: (_r: unknown, args: Record<string, unknown>) => { logged.push(args); },
  holdCost: async () => ({ id: "hold-1", units: 0, settle: async () => ({ charged: 0, shortfall: 0 }) }),
}));

const OWNER = "11111111-2222-3333-4444-555555555555";
const PNG = "data:image/png;base64,iVBORw0KGgo=";

beforeEach(() => { resetCodexBridgeForTests(); vi.stubEnv("CODEX_IMAGE_OWNER_USER_ID", OWNER); });
afterEach(() => { vi.unstubAllEnvs(); vi.useRealTimers(); });

describe("codexAllowed", () => {
  it("lets only the operator acting herself through", () => {
    expect(codexAllowed(`ops:owner:${OWNER}`)).toBe(true);
    expect(codexAllowed(`ops:staff:99999999-2222-3333-4444-555555555555`)).toBe(false);
    expect(codexAllowed(`client:org-1:${OWNER}`)).toBe(false);
    expect(codexAllowed("ops:owner")).toBe(false);
  });
  it("lets nobody through when the owner id is unset", () => {
    vi.stubEnv("CODEX_IMAGE_OWNER_USER_ID", "");
    expect(codexAllowed(`ops:owner:${OWNER}`)).toBe(false);
  });
});

describe("laptop queue", () => {
  it("fails fast when no worker has polled", async () => {
    await expect(runOnLaptop({ prompt: "p", aspectRatio: "2:3", refs: [] }, new AbortController().signal))
      .resolves.toEqual({ ok: false, error: "codex_worker_offline" });
  });

  it("hands the worker's picture to the waiting caller", async () => {
    await claimJob(0); // worker online, nothing queued
    const waiting = runOnLaptop({ prompt: "a lantern", aspectRatio: "1:1", refs: [] }, new AbortController().signal);
    const job = await claimJob(0);
    expect(job).toMatchObject({ prompt: "a lantern", aspectRatio: "1:1" });
    expect(completeJob(job!.id, { ok: true, image: PNG })).toBe(true);
    await expect(waiting).resolves.toEqual({ ok: true, image: PNG });
    expect(completeJob(job!.id, { ok: true, image: PNG })).toBe(false); // answered once
  });

  it("counts a worker busy drawing (no poll for over 45 s) as online", async () => {
    vi.useFakeTimers();
    await claimJob(0);
    void runOnLaptop({ prompt: "first", aspectRatio: "2:3", refs: [] }, new AbortController().signal);
    expect(await claimJob(0)).toMatchObject({ prompt: "first" }); // now drawing, not polling
    vi.advanceTimersByTime(60_000);
    const second = runOnLaptop({ prompt: "second", aspectRatio: "2:3", refs: [] }, new AbortController().signal);
    const raced = await Promise.race([second, Promise.resolve("queued")]);
    expect(raced).toBe("queued");
  });

  it("a job the laptop never takes fails after the queue wait, not on the caller's clock", async () => {
    vi.useFakeTimers();
    await claimJob(0);
    void runOnLaptop({ prompt: "first", aspectRatio: "2:3", refs: [] }, new AbortController().signal);
    await claimJob(0); // drawing the first
    const late = runOnLaptop({ prompt: "late", aspectRatio: "2:3", refs: [] }, new AbortController().signal);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(await Promise.race([late, Promise.resolve("waiting")])).toBe("waiting");
    await vi.advanceTimersByTimeAsync(QUEUE_WAIT_MS - 120_000);
    // The first job's lease ran out too and the worker never polled again: it is offline by now, and says so.
    await expect(late).resolves.toEqual({ ok: false, error: "codex_worker_offline" });
  });

  it("is offline at once after the worker reports a spent allowance (it exits)", async () => {
    await claimJob(0);
    void runOnLaptop({ prompt: "p", aspectRatio: "2:3", refs: [] }, new AbortController().signal);
    const job = await claimJob(0);
    const queued = runOnLaptop({ prompt: "queued", aspectRatio: "2:3", refs: [] }, new AbortController().signal);
    completeJob(job!.id, { ok: false, error: "codex_quota_exhausted" });
    await expect(queued).resolves.toEqual({ ok: false, error: "codex_quota_exhausted" }); // not after its own 90 s
    await expect(runOnLaptop({ prompt: "next", aspectRatio: "2:3", refs: [] }, new AbortController().signal))
      .resolves.toEqual({ ok: false, error: "codex_worker_offline" });
  });

  it("empties the queue on a spent allowance even when that job's caller already timed out", async () => {
    await claimJob(0);
    const ctl = new AbortController();
    void runOnLaptop({ prompt: "first", aspectRatio: "2:3", refs: [] }, ctl.signal);
    const first = await claimJob(0);
    expect(first!.timeLeftMs).toBe(RUN_LEASE_MS); // the worker stops drawing after this
    const queued = runOnLaptop({ prompt: "queued", aspectRatio: "2:3", refs: [] }, new AbortController().signal);
    ctl.abort(); // first caller gave up
    expect(completeJob(first!.id, { ok: false, error: "codex_quota_exhausted" })).toBe(false); // 404 to the worker
    await expect(queued).resolves.toEqual({ ok: false, error: "codex_quota_exhausted" });
  });

  it("drops a job whose caller gave up", async () => {
    await claimJob(0);
    const ctl = new AbortController();
    const waiting = runOnLaptop({ prompt: "p", aspectRatio: "2:3", refs: [] }, ctl.signal);
    ctl.abort();
    await expect(waiting).resolves.toEqual({ ok: false, error: "codex_timeout" });
    expect(await claimJob(0)).toBeNull();
  });
});

describe("generateTarotImage codex-image", () => {
  const grant = (actor: string) => ({ actor, subject: { orgId: "org-1", kind: "internal" } }) as never;

  it("refuses anyone but the operator before anything is queued", async () => {
    const { generateTarotImage } = await import("../image-gen");
    await claimJob(0);
    const r = await generateTarotImage({ model: "codex-image", prompt: "p" }, grant("ops:staff:someone-else"));
    expect(r).toEqual({ ok: false, error: "codex_operator_only" });
    expect(await claimJob(0)).toBeNull();
  });

  it("refuses to wait in-request: only a deferred caller may run it (no browser request waits for Codex)", async () => {
    const { generateTarotImage } = await import("../image-gen");
    await claimJob(0);
    const r = await generateTarotImage({ model: "codex-image", prompt: "p" }, grant(`ops:owner:${OWNER}`));
    expect(r).toEqual({ ok: false, error: "codex_not_deferred" });
    expect(await claimJob(0)).toBeNull();
  });

  // Acceptance (2026-11-15): Codex took 92 s and the app had already given up at 90 s. Fake clock, 120 s draw.
  it("a picture that takes 120 s reaches its caller, logged once at no cost, and only once", async () => {
    vi.useFakeTimers();
    const { generateTarotImage } = await import("../image-gen");
    const actor = `ops:owner:${OWNER}`;
    await claimJob(0);
    logged.length = 0;
    const accepted = deferCodexWork(actor, async () => Response.json(await generateTarotImage({ model: "codex-image", prompt: "p", aspectRatio: "2:3" }, grant(actor))));
    expect(accepted.status).toBe(202);
    const id = accepted.headers.get("X-Codex-Job")!;
    let job = null;
    for (let i = 0; i < 50 && !job; i++) { job = await claimJob(0); if (!job) await vi.advanceTimersByTimeAsync(1); }
    expect(job).not.toBeNull();
    await vi.advanceTimersByTimeAsync(120_000);
    expect(takeCodexResult(id, actor)).toEqual({ state: "running" });
    expect(completeJob(job!.id, { ok: true, image: PNG, usage: { codex_input_tokens: 34653, codex_5h_used_pct: 50, codex_week_used_pct: 37 } })).toBe(true);
    await vi.advanceTimersByTimeAsync(1);
    expect(takeCodexResult(id, actor)).toMatchObject({ state: "done", status: 200, body: { ok: true, image: PNG, seed: null, costUsd: 0 } });
    expect(takeCodexResult(id, actor)).toEqual({ state: "unknown" }); // taken = dropped
    expect(logged).toHaveLength(1);
    expect(logged[0]).toMatchObject({ model: "codex-image", metadata: { codex_input_tokens: 34653, codex_5h_used_pct: 50, codex_week_used_pct: 37, free: true } });
  });

  it("a deferred result is handed only to the person who asked for it", async () => {
    const actor = `ops:owner:${OWNER}`;
    const id = deferCodexWork(actor, async () => Response.json({ ok: true, image: PNG })).headers.get("X-Codex-Job")!;
    await new Promise((r) => setTimeout(r, 0));
    expect(takeCodexResult(id, "ops:owner:99999999-2222-3333-4444-555555555555")).toEqual({ state: "unknown" });
    expect(takeCodexResult(id, actor)).toMatchObject({ state: "done", body: { ok: true, image: PNG } });
  });

  it("停止: only the person who asked can cancel; the work's signal aborts and the result is gone", async () => {
    const actor = `ops:owner:${OWNER}`;
    let seen: AbortSignal | undefined;
    const id = deferCodexWork(actor, (signal) => { seen = signal; return new Promise<Response>(() => {}); }).headers.get("X-Codex-Job")!;
    expect(cancelCodexWork(id, "ops:owner:99999999-2222-3333-4444-555555555555")).toBe(false);
    expect(seen!.aborted).toBe(false);
    expect(takeCodexResult(id, actor)).toEqual({ state: "running" });
    expect(cancelCodexWork(id, actor)).toBe(true);
    expect(seen!.aborted).toBe(true);
    expect(takeCodexResult(id, actor)).toEqual({ state: "unknown" });
    expect(cancelCodexWork(id, actor)).toBe(false);
  });
});

describe("worker stopping on its own", () => {
  it("is offline at once and fails what was queued since its last claim", async () => {
    await claimJob(0);
    const pending = runOnLaptop({ prompt: "a cat", aspectRatio: "1:1", refs: [] }, new AbortController().signal);
    workerLeft();
    expect(workerOnline()).toBe(false);
    await expect(pending).resolves.toEqual({ ok: false, error: "codex_worker_offline" });
  });
});

// PLAN §L9: the laptop's local ComfyUI models ride the same bridge as tool "comfy", owner only, NT$0.
describe("comfy (laptop local image models)", () => {
  const grant = (actor: string) => ({ actor, subject: { orgId: "org-1", kind: "internal" } }) as never;
  const REF = { mime: "image/png", b64: "iVBORw0KGgo=" };

  it("a claimed picture job carries every input field as given (refRole and engine included)", async () => {
    await claimJob(0, "owner", ["codex", "comfy"]);
    const input = { prompt: "a mug on a desk", aspectRatio: "16:9", refs: [REF], refRole: "subject" as const, engine: "klein" as const };
    void runOnLaptop(input, new AbortController().signal);
    const job = await claimJob(0, "owner", ["codex", "comfy"]);
    const { id, kind, tool, timeLeftMs, ...carried } = job as Record<string, unknown>;
    expect([typeof id, kind, tool, timeLeftMs]).toEqual(["string", "image", "comfy", COMFY_LEASE_MS]);
    expect(carried).toEqual(input);
  });

  it("only a worker whose claim lists comfy takes a comfy job; one that does not leaves it queued", async () => {
    await claimJob(0, "owner", ["codex", "claude"]);
    await expect(runOnLaptop({ prompt: "p", aspectRatio: "2:3", refs: [], engine: "zimage" }, new AbortController().signal))
      .resolves.toEqual({ ok: false, error: "laptop_worker_offline" }); // laptop on, local engine not offered: says 筆電
    await claimJob(0, "owner", ["codex", "comfy"]);
    void runOnLaptop({ prompt: "p", aspectRatio: "2:3", refs: [], engine: "zimage" }, new AbortController().signal);
    expect(await claimJob(0)).toBeNull(); // an old picture-only worker
    expect(await claimJob(0, "owner", ["codex", "claude"])).toBeNull();
    expect(await claimJob(0, "schedule", ["codex", "claude", "comfy"])).toBeNull(); // never the host lane
    expect(await claimJob(0, "owner", ["comfy"])).toMatchObject({ kind: "image", tool: "comfy", engine: "zimage" });
  });

  it("refuses anyone but the operator before anything is queued", async () => {
    const { generateTarotImage } = await import("../image-gen");
    await claimJob(0, "owner", ["comfy"]);
    for (const model of ["laptop-zimage", "laptop-klein", "laptop-qwen-edit"] as const) {
      const r = await generateTarotImage({ model, prompt: "p", referenceImages: [PNG] }, grant("ops:staff:someone-else"));
      expect(r).toEqual({ ok: false, error: "laptop_operator_only" });
    }
    expect(await claimJob(0, "owner", ["comfy"])).toBeNull();
  });

  it("reference counts per engine (zimage none, klein ≤2, qwen-edit 1-2); a good call reaches the laptop and costs 0", async () => {
    const { generateTarotImage } = await import("../image-gen");
    const actor = `ops:owner:${OWNER}`;
    await claimJob(0, "owner", ["comfy"]);
    const run = (model: "laptop-zimage" | "laptop-klein" | "laptop-qwen-edit", refs: number) =>
      deferCodexWork(actor, async () => Response.json(await generateTarotImage({ model, prompt: "p", aspectRatio: "16:9", referenceImages: Array(refs).fill(PNG) }, grant(actor))));
    const result = async (res: Response) => {
      const id = res.headers.get("X-Codex-Job")!;
      return vi.waitFor(() => { const r = takeCodexResult(id, actor); if (r.state !== "done") throw new Error("pending"); return r.body; });
    };
    for (const [model, refs] of [["laptop-zimage", 1], ["laptop-klein", 3], ["laptop-qwen-edit", 0], ["laptop-qwen-edit", 3]] as const) {
      expect(await result(run(model, refs)), `${model} ${refs}`).toEqual({ ok: false, error: "laptop_bad_refs" });
    }
    logged.length = 0;
    const res = run("laptop-qwen-edit", 1);
    const job = await vi.waitFor(async () => { const j = await claimJob(0, "owner", ["comfy"]); if (!j) throw new Error("none"); return j; });
    expect(job).toMatchObject({ kind: "image", tool: "comfy", engine: "qwen-edit", aspectRatio: "16:9", refs: [{ mime: "image/png" }] });
    expect(completeJob(job.id, { ok: true, image: PNG })).toBe(true);
    expect(await result(res)).toMatchObject({ ok: true, image: PNG, costUsd: 0 });
    expect(logged).toHaveLength(1);
    expect(logged[0]).toMatchObject({ model: "laptop-qwen-edit", metadata: { free: true } });
  });

  it("a laptop picture has its own lease (COMFY_LEASE_MS, cold ComfyUI); a Codex picture keeps RUN_LEASE_MS", async () => {
    vi.useFakeTimers();
    expect(COMFY_LEASE_MS).toBe(8 * 60_000);
    expect(RUN_LEASE_MS).toBe(4 * 60_000);
    await claimJob(0, "owner", ["codex", "comfy"]);
    const comfy = runOnLaptop({ prompt: "p", aspectRatio: "16:9", refs: [REF], engine: "qwen-edit" }, new AbortController().signal);
    const cj = await claimJob(0, "owner", ["codex", "comfy"]);
    const codex = runOnLaptop({ prompt: "p", aspectRatio: "16:9", refs: [] }, new AbortController().signal);
    const xj = await claimJob(0, "owner", ["codex", "comfy"]);
    expect([cj!.timeLeftMs, xj!.timeLeftMs]).toEqual([COMFY_LEASE_MS, RUN_LEASE_MS]);
    await vi.advanceTimersByTimeAsync(RUN_LEASE_MS + 1);
    await expect(codex).resolves.toEqual({ ok: false, error: "codex_worker_timeout" });
    expect(workerOnline("owner", "comfy", "image", Date.now())).toBe(true); // still drawing inside its own lease
    expect(completeJob(cj!.id, { ok: true, image: PNG })).toBe(true); // 233 s and beyond still lands
    await expect(comfy).resolves.toEqual({ ok: true, image: PNG });
    const late = runOnLaptop({ prompt: "p", aspectRatio: "16:9", refs: [REF], engine: "qwen-edit" }, new AbortController().signal);
    const lj = await claimJob(0, "owner", ["comfy"]);
    await vi.advanceTimersByTimeAsync(COMFY_LEASE_MS + 1);
    await expect(late).resolves.toEqual({ ok: false, error: "laptop_worker_timeout" });
    expect(completeJob(lj!.id, { ok: true, image: PNG })).toBe(false);
    const { friendlyImageError } = await import("@/lib/studio/image-errors");
    expect(friendlyImageError("laptop_worker_timeout")).toContain(`${COMFY_LEASE_MS / 60_000} 分鐘`);
  });

  it("the engine's own failure reaches the caller as its laptop_* code", async () => {
    await claimJob(0, "owner", ["comfy"]);
    const waiting = runOnLaptop({ prompt: "p", aspectRatio: "2:3", refs: [], engine: "klein" }, new AbortController().signal);
    const job = await claimJob(0, "owner", ["comfy"]);
    expect(completeJob(job!.id, { ok: false, error: "laptop_gpu_busy" })).toBe(true);
    await expect(waiting).resolves.toEqual({ ok: false, error: "laptop_gpu_busy" });
  });

  it("the bridge models are exactly the catalog's operatorOnly rows and image-gen's codex / laptop providers", async () => {
    const { TAROT_MODELS } = await import("../image-gen");
    const { BRIDGE_IMAGE_MODELS } = await import("../codex-bridge");
    const viaBridge = Object.entries(TAROT_MODELS).filter(([, c]) => c.provider === "codex" || c.provider === "laptop").map(([m]) => m);
    expect([...BRIDGE_IMAGE_MODELS].sort()).toEqual(viaBridge.sort());
    expect([...BRIDGE_IMAGE_MODELS].sort()).toEqual(["codex-image", "laptop-klein", "laptop-qwen-edit", "laptop-zimage"]);
  });
});

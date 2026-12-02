// G4: the MCP door's internal route over the real acceptExternalSubmission, with an in-memory topic table behind its
// ports: no secret is refused, a customer's site is refused, a good submission is 202, the same request_id is the same
// topic. S4: hand-ins queue, and the 5-minute queue (advance-started.ts) makes one at a time, restart or not.
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { AcceptPorts } from "@/lib/content/topics/external-submission";
import { makeQueuedExternal, queuedExternalToMake, type ExternalQueueDeps } from "@/lib/content/topics/advance-started";
import { NEXT, type NewTopic, type Topic } from "@/lib/content/topics/store";
import type { TickDeps } from "@/lib/content/topics/tick";

const world = vi.hoisted(() => ({ ports: undefined as unknown }));
vi.mock("@/lib/content/topics/external-submission", async (load) => {
  const real = await load<typeof import("@/lib/content/topics/external-submission")>();
  return { ...real, acceptExternalSubmission: (i: never, w: never) => real.acceptExternalSubmission(i, w, world.ports as AcceptPorts) };
});

import { POST } from "../route";

const BASE = "https://pub-a88b06f569bd41a3b9e27e29644d520e.r2.dev";
const url = (n: number) => `${BASE}/web/2026-11/0000000${n}-0000-4000-8000-000000000000.webp`;
const markdown = [
  "<!-- CONTENT_META_START -->", "SEO_TITLE: 正念呼吸 7 個方法", "META_DESC: 描述", "FOCUS_KEYWORD: 正念",
  "COVER_TITLE: 正念呼吸入門", "COVER_SUBTITLE: 五分鐘找回平靜", "<!-- CONTENT_META_END -->", "# 正念呼吸",
  ...[1, 2, 3].map((n) => `段落 ${n}\n\n![圖${n}](IMAGE_PLACEHOLDER_${n} "Scene ${n}")`),
].join("\n\n");
const body = { site_id: "aware-wave", request_id: "req-0001", markdown, body_images: [1, 2, 3].map(url), cover_image: url(4), social: {} };
const send = (over: Record<string, unknown> = {}, secret: string | null = "s3cret") =>
  POST(new Request("http://next-admin:3000/api/internal/content/external-submission", {
    method: "POST", headers: secret ? { authorization: `Bearer ${secret}` } : {}, body: JSON.stringify({ ...body, ...over }),
  }));

const state = { rows: [] as Topic[], allowed: true };
const put = (r: Topic) => { state.rows[state.rows.findIndex((x) => x.id === r.id)] = r; return r; };
world.ports = {
  site: async (id) => (id === "wp-1" ? { organizationId: "org1", defaults: { externalIntake: true, externalDailyCount: 10 } } : null),
  mcpToday: async () => 0,
  subscriptionAllowed: async () => state.allowed,
  connectedKeys: async () => [],
  byRequest: async (_site, requestId) => state.rows.find((r) => r.source_ref.request_id === requestId) ?? null,
  insert: async (n: NewTopic) => {
    const t = { ...n, id: `t${state.rows.length + 1}`, status: "proposed", version: 1, artifacts: {}, review: null, last_error: null,
      started_on: null, created_at: "", updated_at: "", source_ref: n.source_ref ?? {}, formats: n.formats ?? [] } as Topic;
    state.rows.push(t);
    return t;
  },
  blocker: async () => null,
  approve: async (t) => put({ ...t, status: "approved" }),
  queuePlace: async (t) => state.rows.filter((r) => r.status === "approved").findIndex((r) => r.id === t.id) + 1,
} satisfies AcceptPorts;

/** The queue over the same table, as one process sees it: a new one = the container restarted. `made` = topics made,
 *  in order; a making waits on `hold` when set (the firing's making still running when the next firing comes). */
function queue(made: string[], hold?: Promise<void>): ExternalQueueDeps {
  const current = (t: Topic) => state.rows.find((r) => r.id === t.id && r.status === t.status && r.version === t.version);
  const step = (t: Topic, to: Topic["status"], patch = {}) => (current(t) && NEXT[t.status].includes(to) ? put({ ...t, ...patch, status: to, version: t.version + 1 }) : null);
  const pipeline = {
    now: () => new Date(),
    blocker: async () => null,
    start: async (t: Topic) => step(t, "generating" as never) ?? null,
    move: async (t: Topic, to: Topic["status"], patch?: object) => step(t, to, patch),
    make: async (t: Topic) => { await hold; made.push(t.id); return { artifacts: { article: { wp_post_id: 1 } }, review: { pass: true } }; },
  } as unknown as TickDeps;
  return {
    making: async () => state.rows.some((r) => r.status === "generating"),
    next: async () => state.rows.find((r) => r.status === "approved") ?? null,
    pipeline: async () => pipeline,
  };
}
/** One run-due firing: the topic named before the answer, made after it. */
async function firing(q: ExternalQueueDeps): Promise<void> {
  const t = await queuedExternalToMake(q);
  if (t) await makeQueuedExternal(q, t);
}

const saved = { secret: process.env.CONTENT_INTAKE_SECRET, map: process.env.CONTENT_INTAKE_SITE_MAP };
beforeEach(() => {
  Object.assign(state, { rows: [], allowed: true });
  process.env.CONTENT_INTAKE_SECRET = "s3cret";
  process.env.CONTENT_INTAKE_SITE_MAP = JSON.stringify({ "aware-wave": "wp-1" });
});
afterAll(() => {
  for (const [k, v] of [["CONTENT_INTAKE_SECRET", saved.secret], ["CONTENT_INTAKE_SITE_MAP", saved.map]] as const) {
    if (v === undefined) delete process.env[k]; else process.env[k] = v;
  }
});

describe("POST /api/internal/content/external-submission (G4)", () => {
  it("401 without the secret, with a wrong one, and while none is set; nothing is written", async () => {
    expect((await send({}, null)).status).toBe(401);
    expect((await send({}, "wrong")).status).toBe(401);
    delete process.env.CONTENT_INTAKE_SECRET;
    expect((await send()).status).toBe(401);
    expect(state.rows).toEqual([]);
  });

  it("403 for a customer's site", async () => {
    state.allowed = false;
    expect((await send()).status).toBe(403);
    expect(state.rows).toEqual([]);
  });

  it("202 with the topic, and the same request_id is the same topic", async () => {
    const first = await send();
    expect(first.status).toBe(202);
    expect(await first.json()).toMatchObject({ ok: true, topicId: "t1", status: "approved", created: true, note: "已收到，排第 1 件" });
    expect(state.rows[0]).toMatchObject({ site_id: "wp-1", created_by: "mcp:gpt", source_ref: { submitted_via: "mcp", cover_base: url(4) } });
    expect(await (await send()).json()).toMatchObject({ topicId: "t1", created: false, note: "已收到，排第 1 件" });
    expect(state.rows.length).toBe(1);
  });

  it("S4: three hand-ins are 202 and queued; a firing starts one, three firings make all three once each", async () => {
    for (const n of [1, 2, 3]) {
      const r = await send({ request_id: `req-000${n}` });
      expect(r.status).toBe(202);
      expect(await r.json()).toMatchObject({ topicId: `t${n}`, status: "approved", note: `已收到，排第 ${n} 件` });
    }
    const made: string[] = [];
    let release!: () => void;
    const q = queue(made, new Promise<void>((r) => { release = r; }));
    const first = firing(q);   // its making still runs when the next firing comes
    await vi.waitFor(() => expect(state.rows.map((r) => r.status)).toEqual(["generating", "approved", "approved"]));
    expect(await (await send({ request_id: "req-0001" })).json()).toMatchObject({ topicId: "t1", status: "generating", note: "製作中" });
    await firing(q);
    expect(state.rows.map((r) => r.status)).toEqual(["generating", "approved", "approved"]);
    release();
    await first;
    await firing(q);
    await firing(q);
    expect(made).toEqual(["t1", "t2", "t3"]);
    expect(state.rows.map((r) => [r.id, r.status])).toEqual([["t1", "reviewed"], ["t2", "reviewed"], ["t3", "reviewed"]]);
    await firing(q);   // nothing left: nothing made again
    expect(made).toHaveLength(3);
  });

  it("S4: after a restart (a new process's queue) the queued hand-ins are still made", async () => {
    for (const n of [1, 2]) await send({ request_id: `req-000${n}` });
    const made: string[] = [];
    await firing(queue(made));
    await firing(queue(made));
    expect(made).toEqual(["t1", "t2"]);
    expect(state.rows.every((r) => r.status === "reviewed")).toBe(true);
  });
});

// G4: the MCP door's internal route over the real acceptExternalSubmission, with an in-memory topic table behind its
// ports: no secret is refused, a customer's site is refused, a good submission is 202, the same request_id is the same
// topic, and one the daily cap held back is started by sending it again.
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { AcceptPorts } from "@/lib/content/topics/external-submission";
import type { NewTopic, Topic } from "@/lib/content/topics/store";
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

const state = { rows: [] as Topic[], runs: 0, capFull: false, allowed: true };
const put = (r: Topic) => { state.rows[state.rows.findIndex((x) => x.id === r.id)] = r; return r; };
world.ports = {
  site: async (id) => (id === "wp-1" ? { organizationId: "org1", defaults: { externalIntake: true, externalDailyCount: 10 } } : null),
  externalSince: async () => 0,
  subscriptionAllowed: async () => state.allowed,
  connectedKeys: async () => [],
  byRequest: async (_site, requestId) => state.rows.find((r) => r.source_ref.request_id === requestId) ?? null,
  insert: async (n: NewTopic) => {
    const t = { ...n, id: `t${state.rows.length + 1}`, status: "proposed", version: 1, artifacts: {}, review: null, last_error: null,
      started_on: null, created_at: "", updated_at: "", source_ref: n.source_ref ?? {}, formats: n.formats ?? [] } as Topic;
    state.rows.push(t);
    return t;
  },
  pipeline: async () => ({
    cap: 2,
    deps: {
      blocker: async () => null,
      start: async (t: Topic) => (state.capFull ? null : put({ ...t, status: "generating", started_on: "2026-11-29" })),
    } as unknown as TickDeps,
  }),
  approve: async (t) => put({ ...t, status: "approved" }),
  later: () => { state.runs++; },
} satisfies AcceptPorts;

const saved = { secret: process.env.CONTENT_INTAKE_SECRET, map: process.env.CONTENT_INTAKE_SITE_MAP };
beforeEach(() => {
  Object.assign(state, { rows: [], runs: 0, capFull: false, allowed: true });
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
    expect(await first.json()).toMatchObject({ ok: true, topicId: "t1", status: "generating", created: true });
    expect(state.rows[0]).toMatchObject({ site_id: "wp-1", created_by: "mcp:gpt", source_ref: { submitted_via: "mcp", cover_base: url(4) } });
    expect(await (await send()).json()).toMatchObject({ topicId: "t1", created: false });
    expect([state.rows.length, state.runs]).toEqual([1, 1]);
  });

  it("a topic the daily cap held back is started by sending the same request again", async () => {
    state.capFull = true;
    expect(await (await send()).json()).toMatchObject({ topicId: "t1", status: "approved" });
    expect(await (await send()).json()).toMatchObject({ topicId: "t1", status: "approved", created: false });
    expect(state.runs).toBe(0);
    state.capFull = false;
    expect(await (await send()).json()).toMatchObject({ topicId: "t1", status: "generating", created: false });
    expect([state.rows.length, state.runs]).toEqual([1, 1]);
  });
});

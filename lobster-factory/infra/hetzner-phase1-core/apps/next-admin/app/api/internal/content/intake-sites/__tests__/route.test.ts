// S1+S2: both read-only intake routes over the real intakeSites / intakeBrief, with in-memory ports behind them:
// no secret = 401, a site with externalIntake off and a customer's site are not listed, nothing returned carries a key,
// and today's remaining hand-ins = externalDailyCount minus today's external topics.
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { IntakePorts, IntakeSiteRow } from "@/lib/content/topics/intake-sites";

const world = vi.hoisted(() => ({ ports: undefined as unknown }));
vi.mock("@/lib/content/topics/intake-sites", async (load) => {
  const real = await load<typeof import("@/lib/content/topics/intake-sites")>();
  return { ...real, intakeSites: () => real.intakeSites(world.ports as IntakePorts), intakeBrief: (id: string) => real.intakeBrief(id, world.ports as IntakePorts) };
});

import { GET as sitesGET } from "../route";
import { GET as briefGET } from "../../intake-brief/route";

const KEY = "-----BEGIN PRIVATE KEY-----MC4CAQAwBQYDK2VwBCIEIKEY";
const row = (id: string, org: string, d: Record<string, unknown>): IntakeSiteRow =>
  ({ id, name: `Site ${id}`, url: `https://${id}.test`, organization_id: org, content_defaults: d as IntakeSiteRow["content_defaults"],
    // columns a careless select could carry along: none may reach the answer
    ...({ private_key: KEY, key_id: "kid-1", app_password: KEY } as object) });
const state = { today: 0 };
const rows = [
  row("wp-aw", "org-own", { externalIntake: true, externalDailyCount: 3, language: "繁體中文", tone: "溫暖", marketing: { forbiddenClaims: "保證治癒、最便宜" }, requiredBlocks: ["本文不構成醫療建議"] }),
  row("wp-off", "org-own", { externalIntake: false, externalDailyCount: 5 }),
  row("wp-client", "org-client", { externalIntake: true }),
];
world.ports = {
  sites: async (ids) => rows.filter((r) => ids.includes(r.id)),
  subscriptionAllowed: async (org) => org === "org-own",
  connectedKeys: async () => ["facebook", "threads"],
  recent: async () => [{ title: "舊題目", keyword: "舊關鍵字" }],
  month: async () => [
    { title: "待寫", keyword: "k1", status: "approved", scheduled_for: null, site_id: "wp-aw", started_on: null },
    { title: "提案", keyword: "k2", status: "proposed", scheduled_for: null, site_id: null, started_on: null },
    { title: "做過", keyword: "k3", status: "drafted", scheduled_for: null, site_id: "wp-aw", started_on: "2026-11-29" },
    { title: "別站", keyword: "k4", status: "approved", scheduled_for: null, site_id: "wp-off", started_on: null },
  ],
  externalToday: async () => state.today,
} satisfies IntakePorts;

const get = (handler: (r: Request) => Promise<Response>, path: string, secret: string | null = "s3cret") =>
  handler(new Request(`http://next-admin:3000/api/internal/content/${path}`, { headers: secret ? { authorization: `Bearer ${secret}` } : {} }));

const saved = { secret: process.env.CONTENT_INTAKE_SECRET, map: process.env.CONTENT_INTAKE_SITE_MAP };
beforeEach(() => {
  state.today = 0;
  process.env.CONTENT_INTAKE_SECRET = "s3cret";
  process.env.CONTENT_INTAKE_SITE_MAP = JSON.stringify({ "aware-wave": "wp-aw", off: "wp-off", client: "wp-client", gone: "wp-missing" });
});
afterAll(() => {
  for (const [k, v] of [["CONTENT_INTAKE_SECRET", saved.secret], ["CONTENT_INTAKE_SITE_MAP", saved.map]] as const) {
    if (v === undefined) delete process.env[k]; else process.env[k] = v;
  }
});

describe("GET /api/internal/content/intake-sites (S1)", () => {
  it("401 without the secret, with a wrong one, and while none is set", async () => {
    expect((await get(sitesGET, "intake-sites", null)).status).toBe(401);
    expect((await get(sitesGET, "intake-sites", "wrong")).status).toBe(401);
    delete process.env.CONTENT_INTAKE_SECRET;
    expect((await get(sitesGET, "intake-sites", "s3cret")).status).toBe(401);
  });

  it("lists only sites with externalIntake on, of an organization the subscription may serve, in the map; no key", async () => {
    const res = await get(sitesGET, "intake-sites");
    const text = await res.text();
    expect(res.status).toBe(200);
    expect(JSON.parse(text)).toEqual({ ok: true, sites: [
      { site_id: "aware-wave", name: "Site wp-aw", url: "https://wp-aw.test", channels: ["facebook", "threads"], daily_count: 3 },
    ] });
    expect(text).not.toMatch(/PRIVATE KEY|private_key|key_id|app_password|kid-1/);
  });
});

describe("GET /api/internal/content/intake-brief (S2)", () => {
  it("401 without the secret", async () => {
    expect((await get(briefGET, "intake-brief?site_id=aware-wave", null)).status).toBe(401);
  });

  it("404 for a site with externalIntake off, a customer's site, and one not in the map", async () => {
    for (const id of ["off", "client", "gone", "nope"]) expect((await get(briefGET, `intake-brief?site_id=${id}`)).status).toBe(404);
  });

  it("the brief: strategy, channels with limits, recent and open topics, format; no key", async () => {
    const res = await get(briefGET, "intake-brief?site_id=aware-wave");
    const text = await res.text();
    const { brief } = JSON.parse(text);
    expect(res.status).toBe(200);
    expect(brief.strategy).toMatchObject({ language: "繁體中文", tone: "溫暖", forbidden_terms: ["保證治癒", "最便宜"], required_blocks: ["本文不構成醫療建議"] });
    expect(brief.channels).toEqual([
      { key: "facebook", limit: { max: 63206, unit: "characters" } },
      { key: "threads", limit: { max: 500, unit: "utf8_bytes" } },
    ]);
    expect(brief.recent_topics).toEqual([{ title: "舊題目", keyword: "舊關鍵字" }]);
    expect(brief.pending_topics.map((t: { title: string }) => t.title)).toEqual(["待寫", "提案"]);
    expect(brief.format.cover_image.ratio).toBe("16:9");
    expect(brief.format.body_images.ratio).toBe("3:2");
    expect(text).not.toMatch(/PRIVATE KEY|private_key|key_id|app_password|kid-1/);
  });

  it("today's remaining = externalDailyCount minus today's external topics, never below 0", async () => {
    const daily = async () => (await (await get(briefGET, "intake-brief?site_id=aware-wave")).json()).brief.daily;
    expect(await daily()).toEqual({ allowed: 3, submitted_today: 0, remaining: 3 });
    state.today = 2;
    expect(await daily()).toEqual({ allowed: 3, submitted_today: 2, remaining: 1 });
    state.today = 5;
    expect(await daily()).toEqual({ allowed: 3, submitted_today: 5, remaining: 0 });
  });
});

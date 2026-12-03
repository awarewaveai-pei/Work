// A site's publish mode (AUTO_CONTENT plan D1, I5) changes only through its own PATCH field, staff only: a whole-defaults
// save from a page opened before the mode changed keeps the stored mode, and a save that races a mode switch is refused.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { aiPicksTopics, autoPublishes, externalDailyCount, externalIntakeOn } from "@/lib/content/brand-voice";

const ORG = vi.hoisted(() => "11111111-1111-4111-8111-111111111111");
const db = vi.hoisted(() => ({ stored: {} as Record<string, unknown>, updated: [] as Record<string, unknown>[], filters: [] as unknown[][], raced: false }));
vi.mock("@/lib/supabase-server", () => {
  const q = {
    select: () => q,
    eq: (...a: unknown[]) => { db.filters.push(["eq", ...a]); return q; },
    is: (...a: unknown[]) => { db.filters.push(["is", ...a]); return q; },
    maybeSingle: async () => ({ data: { organization_id: ORG, url: "https://shop.example.com", content_defaults: db.stored }, error: null }),
    single: async () => db.raced ? { data: null, error: { code: "PGRST116", message: "0 rows" } } : ({ data: { id: "s1", name: "n", url: "https://shop.example.com", color: "#5855d0", active: true, note: null, created_at: "t",
      token: "x", username: "u", content_defaults: db.updated.at(-1)?.content_defaults ?? db.stored }, error: null }),
    update: (row: Record<string, unknown>) => { db.updated.push(row); return q; },
  };
  return { getSupabaseWriteClient: () => ({ from: () => q }) };
});
import { PATCH } from "../[id]/route";

const staff = { "x-ops-user-kind": "staff", "x-ops-claims-role": "operator" };
const client = { "x-ops-user-kind": "client", "x-ops-org-id": ORG };
const edit = (b: object, h: Record<string, string> = staff) => PATCH(new Request("https://app.aware-wave.com/api/content/sites/s1", {
  method: "PATCH", headers: { "content-type": "application/json", ...h }, body: JSON.stringify(b),
}), { params: Promise.resolve({ id: "s1" }) });
const written = () => db.updated.at(-1)?.content_defaults as Record<string, unknown> | undefined;

beforeEach(() => { db.stored = { tone: "Warm", publishMode: "human_review" }; db.updated = []; db.filters = []; db.raced = false; });

describe("site publish mode", () => {
  it("is set by its own field and kept beside the stored defaults", async () => {
    expect((await edit({ publishMode: "ai_review_auto" })).status).toBe(200);
    expect(written()).toEqual({ tone: "Warm", publishMode: "ai_review_auto" });
  });

  it("a whole-defaults save from a stale page keeps the stored mode", async () => {
    db.stored = { tone: "Warm", publishMode: "human_review" };
    expect((await edit({ contentDefaults: { tone: "Bold", publishMode: "ai_review_auto" } })).status).toBe(200);
    expect(written()).toEqual({ tone: "Bold", publishMode: "human_review" });
    db.stored = { tone: "Warm", publishMode: "ai_review_auto" };
    await edit({ contentDefaults: { tone: "Bold" } });
    expect(written()).toEqual({ tone: "Bold", publishMode: "ai_review_auto" });
  });

  it("the write is conditional on the mode it read; a save that lost the race gets 409", async () => {
    await edit({ contentDefaults: { tone: "Bold" } });
    expect(db.filters).toContainEqual(["eq", "content_defaults->>publishMode", "human_review"]);
    db.raced = true;
    expect((await edit({ contentDefaults: { tone: "Bold" } })).status).toBe(409);
  });

  it("a customer may save its defaults but not set the mode", async () => {
    expect((await edit({ publishMode: "ai_review_auto" }, client)).status).toBe(403);
    expect(db.updated).toEqual([]);
    expect((await edit({ contentDefaults: { tone: "Bold", publishMode: "ai_review_auto" } }, client)).status).toBe(200);
    expect(written()).toEqual({ tone: "Bold", publishMode: "human_review" });
  });

  it("a malformed stored mode can still be overwritten (compared as stored, not as null)", async () => {
    db.stored = { publishMode: true };
    expect((await edit({ publishMode: "human_review" })).status).toBe(200);
    expect(db.filters).toContainEqual(["eq", "content_defaults->>publishMode", "true"]);
  });

  it("refuses any other value and writes nothing", async () => {
    expect((await edit({ publishMode: "auto" })).status).toBe(400);
    expect(db.updated).toEqual([]);
  });
});

describe("site topic mode (P9.2, B4)", () => {
  it("is its own field: switching it leaves publishMode alone, and the write is conditional on both", async () => {
    expect((await edit({ topicMode: "ai_pick" })).status).toBe(200);
    expect(written()).toEqual({ tone: "Warm", publishMode: "human_review", topicMode: "ai_pick" });
    expect(db.filters).toContainEqual(["is", "content_defaults->>topicMode", null]);
    expect((await edit({ publishMode: "ai_review_auto" })).status).toBe(200);
    expect(written()).toEqual({ tone: "Warm", publishMode: "ai_review_auto" });
  });

  it("a whole-defaults save from a stale page keeps the stored topic mode", async () => {
    db.stored = { tone: "Warm", topicMode: "human_pick" };
    await edit({ contentDefaults: { tone: "Bold", topicMode: "ai_pick" } });
    expect(written()).toEqual({ tone: "Bold", topicMode: "human_pick" });
  });

  it("a customer cannot set it; another value is refused and writes nothing", async () => {
    expect((await edit({ topicMode: "ai_pick" }, client)).status).toBe(403);
    expect((await edit({ topicMode: "auto" })).status).toBe(400);
    expect(db.updated).toEqual([]);
  });
});

describe("aiPicksTopics", () => {
  it("only the exact stored value lets the schedule approve", () => {
    expect(aiPicksTopics({ topicMode: "ai_pick" })).toBe(true);
    for (const v of [undefined, "human_pick", "AI_PICK", "ai_pick ", true]) expect(aiPicksTopics({ topicMode: v as never })).toBe(false);
    expect(aiPicksTopics({ publishMode: "ai_review_auto" })).toBe(false);
    expect(aiPicksTopics(undefined)).toBe(false);
  });
});

describe("autoPublishes", () => {
  it("only the exact stored value turns auto publish on", () => {
    expect(autoPublishes({ publishMode: "ai_review_auto" })).toBe(true);
    for (const v of [undefined, "human_review", "AI_REVIEW_AUTO", "ai_review_auto ", true]) {
      expect(autoPublishes({ publishMode: v as never })).toBe(false);
    }
    expect(autoPublishes(undefined)).toBe(false);
  });
});

describe("GPT intake switch and daily count (S3)", () => {
  it("old data reads as off and 1 a day", () => {
    expect(externalIntakeOn({})).toBe(false);
    expect(externalDailyCount({})).toBe(1);
    expect(externalDailyCount({ externalDailyCount: 11 })).toBe(1);
  });

  it("each is its own staff field; a count outside 1-10 is refused and writes nothing", async () => {
    expect((await edit({ externalIntake: true })).status).toBe(200);
    expect(written()).toEqual({ tone: "Warm", publishMode: "human_review", externalIntake: true });
    expect((await edit({ externalDailyCount: 4 })).status).toBe(200);
    expect(written()).toMatchObject({ externalDailyCount: 4 });
    db.updated = [];
    for (const n of [0, 11, 2.5, "3"]) expect((await edit({ externalDailyCount: n })).status).toBe(400);
    expect((await edit({ externalIntake: true }, client)).status).toBe(403);
    expect(db.updated).toEqual([]);
  });
});

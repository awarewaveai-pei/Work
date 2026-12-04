import { beforeEach, expect, it, vi } from "vitest";
import { fakeDb } from "@/lib/content/video/__tests__/fake-db";
vi.mock("@/lib/supabase-server", () => ({ getSupabaseWriteClient: () => fakeDb(() => ({ wp_sites: [
  { id: "foreign-site", organization_id: "other", name: "他人的網站", active: true, content_defaults: {} },
] })) }));
vi.mock("@/lib/social/store", () => ({ listAccounts: async () => [{ id: "fb", platform: "facebook", status: "connected" }] }));
import { POST } from "./route";
import { IMAGE_RATES } from "@/lib/ai/cost-model";
import { creditsForCost, creditsForTwd } from "@/lib/entitlements/credit-price";
import { MAX_WRITER_CALLS } from "@/lib/social/write-posts";
beforeEach(() => {
  vi.stubEnv("VW_INTERNAL_TOKEN", "test-only");
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ capabilities: { openai_tts: false } })));
});
const call = async (until: string) => (await POST(new Request("http://localhost/api/internal/video/workbench/quick-render/quote", {
  method: "POST", headers: { authorization: "Bearer test-only", "content-type": "application/json" },
  body: JSON.stringify({ organizationId: "123e4567-e89b-42d3-a456-426614174001", scenes: 2, ttsChars: 4, ratios: ["16x9"], until, scriptText: "豆花很好吃",
    fill: { mode: "ai", pictures: 2, shots: [{ id: "s1", imageModel: "flux-schnell" }, { id: "s2", imageModel: "openai-high" }] } }),
}))).json();
it("quotes each missing shot's actual selected model", async () => {
  const q = await call("video");
  expect(q.ok).toBe(true);
  expect(q.fill.byShotTwd.s1).toBeLessThan(q.fill.byShotTwd.s2);
  expect(q.totalUsd).toBe(q.fill.usd + q.perRatioUsd);
});
it("includes social writer calls only when the stop point is drafts", async () => {
  const q = await call("drafts");
  expect(q.draftsUsd).toBeGreaterThan(0);
  expect(q.totalUsd).toBe(q.fill.usd + q.perRatioUsd + q.draftsUsd);
});
it("adds script and score to the server's whole-trip total", async () => {
  const res = await POST(new Request("http://localhost/quote", { method: "POST", headers: { authorization: "Bearer test-only" }, body: JSON.stringify({
    organizationId: "123e4567-e89b-42d3-a456-426614174001", scenes: 2, ttsChars: 4, ratios: ["16x9"],
    scriptPlan: { model: "claude-haiku-5-5", sceneCount: 2, fields: { topic: "主題" } },
  }) }));
  const q = await res.json();
  expect(q.scriptUpperTwd).toBeGreaterThan(0);
  expect(q.totalTwd).toBeGreaterThanOrEqual(q.scriptUpperTwd);
});
it("a customer's one-click-to-drafts credits = every call and job rounded up on its own, never credits of the NT$ total", async () => {
  const res = await POST(new Request("http://localhost/quote", { method: "POST", headers: { authorization: "Bearer test-only" }, body: JSON.stringify({
    organizationId: "123e4567-e89b-42d3-a456-426614174001", scenes: 2, ttsChars: 4, ratios: ["16x9"], until: "drafts", scriptText: "豆花很好吃",
    fill: { mode: "ai", pictures: 2, shots: [{ id: "s1", imageModel: "flux-schnell" }, { id: "s2", imageModel: "openai-high" }] },
    scriptPlan: { model: "claude-haiku-5-5", sceneCount: 2, fields: { topic: "主題" } },
  }) }));
  const q = await res.json();
  const pictures = creditsForCost(IMAGE_RATES["flux-schnell"].usd) + creditsForCost(IMAGE_RATES["openai-high"].usd);
  const reserved = 2 * creditsForCost(IMAGE_RATES["openai-high"].usd);   // the max reserves every picture at the dearest shot
  const writer = creditsForCost(q.draftsUsd / MAX_WRITER_CALLS), render = creditsForCost(q.perRatioUsd);
  // script + score: two calls, each at least 1 credit
  expect(q.maxCredits - reserved - render - writer * MAX_WRITER_CALLS).toBeGreaterThanOrEqual(2);
  expect(q.maxCredits).toBeGreaterThanOrEqual(creditsForTwd(q.maxTwd));
  expect(q.typicalCredits).toBeLessThanOrEqual(q.maxCredits);
  expect(q.typicalCredits).toBeGreaterThanOrEqual(pictures + writer + 2);
});
it("refuses a script site's brand from another organization before quoting", async () => {
  const res = await POST(new Request("http://localhost/quote", { method: "POST", headers: { authorization: "Bearer test-only" }, body: JSON.stringify({
    organizationId: "123e4567-e89b-42d3-a456-426614174001", scenes: 2, ttsChars: 4, ratios: ["16x9"],
    scriptPlan: { model: "claude-haiku-5-5", sceneCount: 2, fields: { topic: "主題" }, siteId: "foreign-site" },
  }) }));
  expect(res.status).toBe(404);
});

// Plan U5 快速輸出: a scene names an asset id; only this org's registered assets render (url and rights read from the row),
// another org's id is refused before any render call.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb } from "@/lib/content/video/__tests__/fake-db";

const getSupabaseWriteClient = vi.hoisted(() => vi.fn());
const submitDraftRender = vi.hoisted(() => vi.fn());
const ensureWorkbenchProject = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase-server", () => ({ getSupabaseWriteClient }));
vi.mock("@/lib/content/video/draft-render", () => ({ submitDraftRender, renderAssetHostError: async () => null }));
vi.mock("@/lib/content/video/projects", async (actual) => ({ ...(await actual<typeof import("@/lib/content/video/projects")>()), ensureWorkbenchProject }));

import { POST } from "./route";

const org = "123e4567-e89b-42d3-a456-426614174001", other = "123e4567-e89b-42d3-a456-426614174009";
const mine = "123e4567-e89b-42d3-a456-426614174002", theirs = "123e4567-e89b-42d3-a456-426614174003";
const project = "123e4567-e89b-42d3-a456-426614174004";
const myIntro = "123e4567-e89b-42d3-a456-426614174006", theirIntro = "123e4567-e89b-42d3-a456-426614174007";
const site = "123e4567-e89b-42d3-a456-426614174008", myMusic = "123e4567-e89b-42d3-a456-426614174010";
const myVoice = "123e4567-e89b-42d3-a456-426614174011", theirVoice = "123e4567-e89b-42d3-a456-426614174012";
const rights = [{ kind: "ai_generated", model: "gpt-image-2", provider: "OpenAI", url: "/generated/a.png" }];
const tables = () => ({
  media_assets: [
    { id: mine, organization_id: org, object_url: "https://v.example.com/video/workbench/a.png", mime_type: "image/png", metadata: { rightsSources: rights } },
    { id: theirs, organization_id: other, object_url: "https://v.example.com/video/workbench/b.png", mime_type: "image/png", metadata: {} },
    { id: myIntro, organization_id: org, object_url: "https://v.example.com/video/workbench/intro.mp4", mime_type: "video/mp4", metadata: {} },
    { id: theirIntro, organization_id: other, object_url: "https://v.example.com/video/workbench/x.mp4", mime_type: "video/mp4", metadata: {} },
    { id: myMusic, organization_id: org, object_url: "https://v.example.com/video/workbench/m.mp3", mime_type: "audio/mpeg", metadata: {} },
    { id: myVoice, organization_id: org, object_url: "https://v.example.com/video/workbench/voice.mp3", mime_type: "audio/mpeg", metadata: {} },
    { id: theirVoice, organization_id: other, object_url: "https://v.example.com/video/workbench/x.mp3", mime_type: "audio/mpeg", metadata: {} },
  ],
  media_production_projects: [{ id: project, organization_id: org, updated_at: "2026-11-18T00:00:00.000Z", autonomy: "guided", brief_json: { autoDrafts: { count: 1 } } as Record<string, unknown> }],
  wp_sites: [{ id: site, organization_id: org }],
});
const call = (assetId: string, more: Record<string, unknown> = {}) => POST(new Request("http://localhost/api/internal/video/workbench/quick-render", {
  method: "POST", headers: { authorization: "Bearer internal-secret", "content-type": "application/json" },
  body: JSON.stringify({ organizationId: org, sourceRef: "proj-1", title: "第一集", ratio: "9x16", scenes: [{ narration: "第一句旁白", assetId }], ...more }),
}));
let t: ReturnType<typeof tables>;

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("VW_INTERNAL_TOKEN", "internal-secret");
  t = tables();
  getSupabaseWriteClient.mockReturnValue(fakeDb(() => t));
  ensureWorkbenchProject.mockResolvedValue({ ok: true, item: { id: project }, created: true });
  submitDraftRender.mockResolvedValue({ ok: true, jobId: "123e4567-e89b-42d3-a456-426614174005" });
});

describe("POST /api/internal/video/workbench/quick-render", () => {
  it("another org's asset id: refused, nothing rendered", async () => {
    expect((await call(theirs)).status).toBe(404);
    expect(submitDraftRender).not.toHaveBeenCalled();
  });

  it("this org's asset: rendered from the row's url and rights, in the workbench project, deleting nothing", async () => {
    const r = await call(mine);
    expect(r.status).toBe(202);
    expect(submitDraftRender).toHaveBeenCalledWith(expect.objectContaining({
      organizationId: org, formatAssets: { "9x16": ["https://v.example.com/video/workbench/a.png"] }, formats: ["9x16"],
      scenes: [{ id: 1, narration: "第一句旁白" }], r2Keys: [], rightsSources: rights, projectId: project,
    }));
  });

  // Plan U5.4: a template intro is an asset id like a scene; another org's is refused before any render (mutation:
  // drop the organization filter of the asset lookup -> red).
  it("another org's intro asset id: refused, nothing rendered", async () => {
    expect((await call(mine, { intro: { kind: "template", assetId: theirIntro }, transition: "crossfade" })).status).toBe(404);
    expect(submitDraftRender).not.toHaveBeenCalled();
  });

  it("template intro + title outro + crossfade: joined by the service from the rows' urls", async () => {
    expect((await call(mine, { intro: { kind: "template", assetId: myIntro }, outro: { kind: "title", title: "謝謝收看", seconds: 3 }, transition: "crossfade", transitionSeconds: 0.5 })).status).toBe(202);
    expect(submitDraftRender).toHaveBeenCalledWith(expect.objectContaining({
      bookends: { intro: { assetUrl: "https://v.example.com/video/workbench/intro.mp4" }, outro: { title: "謝謝收看", duration: 3 }, transition: "fade", transitionSeconds: 0.5 },   // an old name, sent as FFmpeg's
    }));
    expect(submitDraftRender.mock.calls[0][0]).not.toHaveProperty("introTitle");
  });

  // Operator 2026-11-30: 轉場就是片子之間 -- a transition with no 片頭／片尾 still reaches video-service (joins the shots).
  it("transition alone: sent as bookends without intro or outro", async () => {
    expect((await call(mine, { transition: "crossfade", transitionSeconds: 0.5 })).status).toBe(202);
    expect(submitDraftRender).toHaveBeenCalledWith(expect.objectContaining({ bookends: { intro: undefined, outro: undefined, transition: "fade", transitionSeconds: 0.5 } }));
  });

  // Card D2: one join per cut between scenes reaches video-service as wire names; a wrong count or name is refused.
  it("cuts: one per cut, sent with the bookends; refused when the count or a name is wrong", async () => {
    const two = { scenes: [{ narration: "第一句", assetId: mine }, { narration: "第二句", assetId: mine }] };
    expect((await call(mine, { ...two, transition: "none", cuts: [{ transition: "crossfade", transitionSeconds: 1 }] })).status).toBe(202);
    expect(submitDraftRender).toHaveBeenCalledWith(expect.objectContaining({ bookends: { intro: undefined, outro: undefined, transition: "none", transitionSeconds: 0.5, cuts: [{ transition: "fade", transitionSeconds: 1 }] } }));
    submitDraftRender.mockClear();
    expect((await call(mine, { ...two, cuts: [] })).status).toBe(400);
    expect((await call(mine, { ...two, cuts: [{ transition: "nope" }] })).status).toBe(400);
    expect((await call(mine, { ...two, cuts: [{ transition: "fade", transitionSeconds: 3 }] })).status).toBe(400);
    expect(submitDraftRender).not.toHaveBeenCalled();
  });

  // Card W19: the music is an audio asset of this org (url read from the row, host-checked like the scenes); missing
  // sound fields = the old sound (no sound sent).
  it("music of this org + keep: sent as sound from the row's url; another org's music refused", async () => {
    expect((await call(mine, { music: { assetId: myMusic }, nativeSound: "keep" })).status).toBe(202);
    expect(submitDraftRender).toHaveBeenCalledWith(expect.objectContaining({
      sound: { musicUrl: "https://v.example.com/video/workbench/m.mp3", nativeSound: "keep" },
    }));
    submitDraftRender.mockClear();
    expect((await call(mine, { music: { assetId: theirIntro } })).status).toBe(404);
    expect((await call(mine, { music: { assetId: myIntro } })).status).toBe(400); // a video is not music
    expect((await call(mine, { nativeSound: "loud" })).status).toBe(400);
    expect(submitDraftRender).not.toHaveBeenCalled();
  });

  // Card E3: a scene's spoken line is an audio asset of this org; its url (from the row) is that scene's voice. Another
  // org's file or a picture refuses the whole request (400), never skipped (mutation: drop the voice check -> red).
  it("scene voice: this org's audio is sent as the scene's voiceUrl; another org's or a non-audio asset refuses the request", async () => {
    const two = (voiceAssetId: string) => ({ scenes: [{ narration: "旁白", assetId: mine }, { narration: "角色說的", assetId: mine, voiceAssetId }] });
    expect((await call(mine, two(myVoice))).status).toBe(202);
    expect(submitDraftRender.mock.calls[0][0].scenes).toEqual([{ id: 1, narration: "旁白" }, { id: 2, narration: "角色說的", voiceUrl: "https://v.example.com/video/workbench/voice.mp3" }]);
    submitDraftRender.mockClear();
    for (const bad of [theirVoice, mine]) {
      const r = await call(mine, two(bad));
      expect(r.status).toBe(400);
      expect((await r.json()).error).toBe("a scene voice must be an audio asset of this organization");
    }
    expect((await call(mine, two("not-a-uuid"))).status).toBe(400);
    expect(submitDraftRender).not.toHaveBeenCalled();
  });

  it("shotLength longer: sent as sound.shotLength; anything else refused; missing = not sent", async () => {
    expect((await call(mine, { shotLength: "longer" })).status).toBe(202);
    expect(submitDraftRender).toHaveBeenCalledWith(expect.objectContaining({ sound: { nativeSound: "off", shotLength: "longer" } }));
    submitDraftRender.mockClear();
    expect((await call(mine, { shotLength: "clip" })).status).toBe(400);
    expect((await call(mine, { shotLength: "voice" })).status).toBe(202);
    for (const [arg] of submitDraftRender.mock.calls) expect(arg).not.toHaveProperty("sound");
  });

  // Card D4: speechCuts, one per cut between scenes; anything else is refused, absent sends nothing.
  it("speechCuts: sent with one offset per cut; refused with a wrong count or a value out of range", async () => {
    const three = { scenes: [{ narration: "一", assetId: mine }, { narration: "二", assetId: mine }, { narration: "三", assetId: mine }] };
    expect((await call(mine, { ...three, speechCuts: [-0.3, 0.3] })).status).toBe(202);
    expect(submitDraftRender).toHaveBeenCalledWith(expect.objectContaining({ speechCuts: [-0.3, 0.3] }));
    submitDraftRender.mockClear();
    for (const bad of [[-0.3], [-0.3, 0, 0], [-1.5, 0], ["0.3", 0], [null, 0], -0.3])
      expect((await call(mine, { ...three, speechCuts: bad })).status).toBe(400);
    expect(submitDraftRender).not.toHaveBeenCalled();
    expect((await call(mine)).status).toBe(202);
    expect(submitDraftRender.mock.calls[0][0]).not.toHaveProperty("speechCuts");
  });

  // Card B4: colorMatch names a scene by its index; anything else is refused, absent sends nothing.
  it("colorMatch: sent as colorMatch with a scene index; refused out of range or not an integer", async () => {
    const two = { scenes: [{ narration: "一", assetId: mine }, { narration: "二", assetId: mine }] };
    expect((await call(mine, { ...two, colorMatch: { reference: 1 } })).status).toBe(202);
    expect(submitDraftRender).toHaveBeenCalledWith(expect.objectContaining({ colorMatch: { reference: 1 } }));
    submitDraftRender.mockClear();
    for (const bad of [{ reference: 2 }, { reference: -1 }, { reference: 0.5 }, { reference: "0" }, {}, true])
      expect((await call(mine, { ...two, colorMatch: bad })).status).toBe(400);
    expect(submitDraftRender).not.toHaveBeenCalled();
    expect((await call(mine)).status).toBe(202);
    expect(submitDraftRender.mock.calls[0][0]).not.toHaveProperty("colorMatch");
  });

  // Card D3: beatSync rides with the music only; anything but a boolean, or without music, is refused.
  it("beatSync: sent as sound.beatSync with music; refused without music or when not a boolean", async () => {
    expect((await call(mine, { music: { assetId: myMusic }, beatSync: true })).status).toBe(202);
    expect(submitDraftRender).toHaveBeenCalledWith(expect.objectContaining({
      sound: { musicUrl: "https://v.example.com/video/workbench/m.mp3", nativeSound: "off", beatSync: true },
    }));
    submitDraftRender.mockClear();
    expect((await call(mine, { beatSync: true })).status).toBe(400);
    expect((await call(mine, { music: { assetId: myMusic }, beatSync: "yes" })).status).toBe(400);
    expect(submitDraftRender).not.toHaveBeenCalled();
    expect((await call(mine, { music: { assetId: myMusic }, beatSync: false })).status).toBe(202);
    expect(submitDraftRender.mock.calls[0][0].sound).not.toHaveProperty("beatSync");
  });

  it("no music and no nativeSound (or off): no sound sent", async () => {
    expect((await call(mine)).status).toBe(202);
    expect((await call(mine, { music: null, nativeSound: "off" })).status).toBe(202);
    for (const [arg] of submitDraftRender.mock.calls) expect(arg).not.toHaveProperty("sound");
  });

  it("no transition and no 片頭／片尾: no bookends", async () => {
    expect((await call(mine, { transition: "none" })).status).toBe(202);
    expect(submitDraftRender.mock.calls[0][0]).not.toHaveProperty("bookends");
  });

  // Plan §12/§13 C3: a pressed button goes at most to drafts; full_auto (the topic queue's outward publish) is refused.
  it("full_auto: refused, nothing rendered", async () => {
    expect((await call(mine, { autonomy: "full_auto" })).status).toBe(400);
    expect(submitDraftRender).not.toHaveBeenCalled();
  });

  it("embedSiteId: kept for the schedule only with auto_after_render, on this org's site", async () => {
    expect((await call(mine, { embedSiteId: site, autonomy: "guided" })).status).toBe(400);
    expect((await call(mine, { embedSiteId: site, autonomy: "auto_after_render" })).status).toBe(202);
    expect(t.media_production_projects[0].brief_json).toEqual({ autoDrafts: { count: 1 }, autoEmbed: { siteId: site } });
  });
  it("a new run clears completion marks; another ratio of the same run preserves them", async () => {
    const budget = { runId: "run-one", budgetTwd: 20, spentTwd: 0 };
    Object.assign(t.media_production_projects[0].brief_json, { autoEmbedded: { postId: 7 } });
    expect((await call(mine, { autonomy: "auto_after_render", autoBudget: budget, embedSiteId: site })).status).toBe(202);
    expect(t.media_production_projects[0].brief_json).not.toHaveProperty("autoEmbedded");
    expect(t.media_production_projects[0].brief_json).not.toHaveProperty("autoDrafts");
    Object.assign(t.media_production_projects[0].brief_json, { autoEmbedded: { postId: 8 } });
    await call(mine, { autonomy: "auto_after_render", autoBudget: budget, ratio: "16x9", embedSiteId: site });
    expect(t.media_production_projects[0].brief_json).toHaveProperty("autoEmbedded.postId", 8);
    await call(mine, { autonomy: "auto_after_render", autoBudget: { ...budget, runId: "run-two" }, embedSiteId: site });
    expect(t.media_production_projects[0].brief_json).not.toHaveProperty("autoEmbedded");
  });

  // U5 C1: a run a person stopped (brief_json.autoStop) sends no render; a stop that lands while a render is submitted is
  // kept (merged on a fresh read), so that render never re-arms the row.
  it("a stopped run: refused before any render; a stop landing during the submit leaves the row unarmed", async () => {
    const budget = { runId: "run-one", budgetTwd: 20, spentTwd: 0 };
    ensureWorkbenchProject.mockResolvedValueOnce({ ok: true, item: { id: project, brief_json: { autoStop: "run-one" } }, created: false });
    expect((await call(mine, { autonomy: "auto_after_render", autoBudget: budget })).status).toBe(409);
    expect(submitDraftRender).not.toHaveBeenCalled();
    submitDraftRender.mockImplementationOnce(async () => {
      Object.assign(t.media_production_projects[0], { autonomy: "guided", updated_at: "2026-11-18T00:00:01.000Z", brief_json: { ...t.media_production_projects[0].brief_json, autoStop: "run-one" } });
      return { ok: true, jobId: "123e4567-e89b-42d3-a456-426614174005" };
    });
    expect((await call(mine, { autonomy: "auto_after_render", autoBudget: budget })).status).toBe(202);
    expect(t.media_production_projects[0]).toMatchObject({ autonomy: "guided", brief_json: { autoStop: "run-one", autoBudget: { runId: "run-one" } } });
  });

  // Oracle 2026-11-18 F2: a resume raised the limit while this render was submitted; the request's older limit never wins.
  it("same run: the row's raised limit is kept, spent only grows", async () => {
    const budget = { runId: "run-one", budgetTwd: 10, spentTwd: 4 };
    submitDraftRender.mockImplementationOnce(async () => {
      Object.assign(t.media_production_projects[0], { updated_at: "2026-11-18T00:00:01.000Z", brief_json: { ...t.media_production_projects[0].brief_json, autoBudget: { runId: "run-one", budgetTwd: 20, spentTwd: 6 } } });
      return { ok: true, jobId: "123e4567-e89b-42d3-a456-426614174005" };
    });
    expect((await call(mine, { autonomy: "auto_after_render", autoBudget: budget })).status).toBe(202);
    expect(t.media_production_projects[0].brief_json).toMatchObject({ autoBudget: { runId: "run-one", budgetTwd: 20, spentTwd: 6 } });
  });
});

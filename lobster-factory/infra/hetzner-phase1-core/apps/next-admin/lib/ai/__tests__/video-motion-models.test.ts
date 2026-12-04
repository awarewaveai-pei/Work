// video-motion-models.ts is the one Replicate video-model list; video-workbench loads it with Node type stripping.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { MOTION_MODELS, isVideoMotionModel } from "../video-motion-models";
import { MEDIA_MODELS, RETIRED_VIDEO_MOTION_RATES, VIDEO_MOTION_RATES } from "../cost-model";

describe("video-motion-models", () => {
  it("every model has a rate with the same default duration, and an active MEDIA_MODELS slug", () => {
    expect(Object.keys(VIDEO_MOTION_RATES).sort()).toEqual(Object.keys(MOTION_MODELS).sort());
    for (const [id, m] of Object.entries(MOTION_MODELS)) {
      expect(VIDEO_MOTION_RATES[id as keyof typeof VIDEO_MOTION_RATES].defaultDurationSec).toBe(m.defaultDurationSec);
      expect(m.durations).toContain(m.defaultDurationSec);
      expect(MEDIA_MODELS[m.slug]?.status).toBe("active");
    }
  });

  it("card I1: every resolution a model sends has a price (720p = usdPerSec, the lower one = lowRes) and reaches Seedance's input", () => {
    for (const [id, m] of Object.entries(MOTION_MODELS)) {
      const rate = VIDEO_MOTION_RATES[id as keyof typeof VIDEO_MOTION_RATES];
      expect(m.resolutions.at(-1)).toBe("720p");
      expect(m.resolutions.filter((r) => r !== "720p")).toEqual(rate.lowRes ? [rate.lowRes.resolution] : []);
      if (rate.lowRes) expect(rate.lowRes.usdPerSec).toBeLessThan(rate.usdPerSec);
    }
    expect(MOTION_MODELS["seedance-2-0-mini"].buildInput({ prompt: "p", aspectRatio: "16:9", durationSec: 5, imageUrl: "u", resolution: "480p" }).resolution).toBe("480p");
    expect(MOTION_MODELS["kling-v4-flash"].resolutions).toEqual(["720p"]);
  });

  it("imports nothing (video-workbench requires it without the next-admin build)", () => {
    const src = readFileSync(path.join(__dirname, "../video-motion-models.ts"), "utf8");
    expect(src).not.toMatch(/^\s*import\s/m);
  });

  it("Seedance 2.0 Mini, Kling 4.0 Flash, and Seedance 2.0 Fast for 破框 only (operator 2026-11-30); the removed four are not motion models", () => {
    expect(Object.keys(MOTION_MODELS)).toEqual(["seedance-2-0-mini", "seedance-2-0-fast", "kling-v4-flash"]);
    expect(Object.fromEntries(Object.entries(MOTION_MODELS).map(([id, m]) => [id, m.maxReferenceImages]))).toEqual({ "seedance-2-0-mini": 9, "seedance-2-0-fast": 9, "kling-v4-flash": 10 });
    // 破框 = the models that declare it (Kling 4.0 Flash never left the photo); Fast is reserved for it, so next-admin's own
    // pipelines (isVideoMotionModel) never run it
    expect(Object.entries(MOTION_MODELS).filter(([, m]) => m.breakout).map(([id]) => id)).toEqual(["seedance-2-0-mini", "seedance-2-0-fast"]);
    expect(MOTION_MODELS["seedance-2-0-fast"].onlyFor).toBe("breakout");
    expect(isVideoMotionModel("seedance-2-0-fast")).toBe(false);
    expect(isVideoMotionModel("seedance-2-0-mini")).toBe(true);
    expect(MOTION_MODELS["seedance-2-0-fast"].buildInput({ prompt: "p", aspectRatio: "9:16", durationSec: 5, imageUrl: "u", audio: true })).toEqual({ image: "u", prompt: "p", aspect_ratio: "9:16", duration: 5, resolution: "720p", generate_audio: true });
    // An old saved id: false, so the draft route drops it, the pipeline keeps the scenes static and the estimate is $0
    // (app/api/video/draft/route.ts, lib/content/blocks/video-pipeline.ts, lib/content/video/video-cost.ts).
    for (const id of ["runway-gen4-turbo", "veo-3-1-fast", "veo-3-1", "luma-ray-3-2", "sora-2", "toString"]) expect(isVideoMotionModel(id)).toBe(false);
    for (const slug of ["runwayml/gen4-turbo", "google/veo-3.1-fast", "google/veo-3.1", "luma/ray-3.2"]) expect(MEDIA_MODELS[slug]?.status).toBe("retired");
    // Their rates stay only for a job sent before the removal (video-workbench provider-cost.cjs), never as a live row.
    expect(Object.keys(RETIRED_VIDEO_MOTION_RATES).filter((id) => Object.hasOwn(VIDEO_MOTION_RATES, id))).toEqual([]);
  });

  it("靜音: Seedance sends generate_audio:false; Kling cannot mute", () => {
    const base = { prompt: "p", aspectRatio: "16:9" as const, durationSec: 5 };
    expect(MOTION_MODELS["seedance-2-0-mini"].canMute).toBe(true);
    expect(MOTION_MODELS["seedance-2-0-mini"].buildInput({ ...base, audio: false })).toMatchObject({ generate_audio: false });
    expect(MOTION_MODELS["kling-v4-flash"].canMute).toBe(false);
    expect(MOTION_MODELS["kling-v4-flash"].buildInput({ ...base, audio: false })).not.toHaveProperty("generate_audio");
  });

  it("Seedance / Kling: character pictures replace the first frame and are named in the prompt's first line", () => {
    const base = { prompt: "p", aspectRatio: "16:9" as const, durationSec: 5 };
    const both = { ...base, imageUrl: "u", referenceImageUrls: ["a", "b"] };
    expect(MOTION_MODELS["seedance-2-0-mini"].buildInput(both)).toEqual({ reference_images: ["a", "b"], prompt: "[Image1] [Image2] are the character reference images.\np", aspect_ratio: "16:9", duration: 5, resolution: "720p", generate_audio: true });
    expect(MOTION_MODELS["seedance-2-0-mini"].buildInput({ ...base, imageUrl: "u" })).toEqual({ image: "u", prompt: "p", aspect_ratio: "16:9", duration: 5, resolution: "720p", generate_audio: true });
    expect(MOTION_MODELS["kling-v4-flash"].buildInput(both)).toEqual({ reference_images: ["a", "b"], prompt: "@image_1 @image_2 are the character reference images.\np", aspect_ratio: "16:9", duration: 5 });
    expect(MOTION_MODELS["kling-v4-flash"].buildInput({ ...base, imageUrl: "u" })).toEqual({ start_image: "u", prompt: "p", aspect_ratio: "16:9", duration: 5 });
    // C2: last frame only beside a first frame on a model with lastFrame (Seedance); Kling has no such field.
    expect(MOTION_MODELS["seedance-2-0-mini"].buildInput({ ...base, imageUrl: "u", endImageUrl: "e" })).toMatchObject({ image: "u", last_frame_image: "e" });
    expect(MOTION_MODELS["seedance-2-0-mini"].buildInput({ ...both, endImageUrl: "e" })).not.toHaveProperty("last_frame_image");
    expect(Object.entries(MOTION_MODELS).filter(([, m]) => m.lastFrame).map(([id]) => id)).toEqual(["seedance-2-0-mini", "seedance-2-0-fast"]);
    for (const id of ["seedance-2-0-mini", "kling-v4-flash"] as const) expect(MOTION_MODELS[id].audio).toBe(true);
  });
});

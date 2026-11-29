// video-motion-models.ts is the one Replicate video-model list; video-workbench loads it with Node type stripping.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { MOTION_MODELS, isVideoMotionModel } from "../video-motion-models";
import { MEDIA_MODELS, VIDEO_MOTION_RATES } from "../cost-model";

describe("video-motion-models", () => {
  it("every model has a rate with the same default duration, and an active MEDIA_MODELS slug", () => {
    expect(Object.keys(VIDEO_MOTION_RATES).sort()).toEqual(Object.keys(MOTION_MODELS).sort());
    for (const [id, m] of Object.entries(MOTION_MODELS)) {
      expect(VIDEO_MOTION_RATES[id as keyof typeof VIDEO_MOTION_RATES].defaultDurationSec).toBe(m.defaultDurationSec);
      expect(m.durations).toContain(m.defaultDurationSec);
      expect(MEDIA_MODELS[m.slug]?.status).toBe("active");
    }
  });

  it("imports nothing (video-workbench requires it without the next-admin build)", () => {
    const src = readFileSync(path.join(__dirname, "../video-motion-models.ts"), "utf8");
    expect(src).not.toMatch(/^\s*import\s/m);
  });

  it("image is sent only when given; Runway requires it", () => {
    const base = { prompt: "p", aspectRatio: "16:9" as const, durationSec: 5 };
    expect(MOTION_MODELS["runway-gen4-turbo"].requiresImage).toBe(true);
    expect(MOTION_MODELS["veo-3-1-fast"].buildInput(base)).not.toHaveProperty("image");
    expect(MOTION_MODELS["veo-3-1-fast"].buildInput({ ...base, imageUrl: "u", resolution: "720p" })).toMatchObject({ image: "u", resolution: "720p", generate_audio: false });
    expect(MOTION_MODELS["luma-ray-3-2"].buildInput({ ...base, imageUrl: "u" })).toMatchObject({ start_image: "u", resolution: "720p" });
    // Subject references: only Veo 3.1 has the field; they replace the first frame, and the others ignore them.
    expect(MOTION_MODELS["veo-3-1"].buildInput({ ...base, imageUrl: "u", referenceImageUrls: ["a", "b"] })).toMatchObject({ reference_images: ["a", "b"] });
    expect(MOTION_MODELS["veo-3-1"].buildInput({ ...base, imageUrl: "u", referenceImageUrls: ["a", "b"] })).not.toHaveProperty("image");
    expect(MOTION_MODELS["veo-3-1-fast"].buildInput({ ...base, referenceImageUrls: ["a", "b"] })).not.toHaveProperty("reference_images");
    expect(Object.fromEntries(Object.entries(MOTION_MODELS).map(([id, m]) => [id, m.maxReferenceImages]))).toEqual({ "runway-gen4-turbo": 1, "veo-3-1-fast": 1, "veo-3-1": 3, "luma-ray-3-2": 1, "seedance-2-0-mini": 9, "kling-v4-flash": 10 });
    expect(isVideoMotionModel("sora-2")).toBe(false);
    expect(isVideoMotionModel("toString")).toBe(false);
  });

  it("the four older models send exactly what they sent before the 2026-11-30 three were added", () => {
    const o = { imageUrl: "u", referenceImageUrls: ["a", "b"], prompt: "p", aspectRatio: "9:16" as const, durationSec: 8, resolution: "720p" as const };
    expect(MOTION_MODELS["runway-gen4-turbo"].buildInput(o)).toEqual({ image: "u", prompt: "p", aspect_ratio: "9:16", duration: 8 });
    expect(MOTION_MODELS["veo-3-1-fast"].buildInput(o)).toEqual({ image: "u", prompt: "p", aspect_ratio: "9:16", duration: 8, generate_audio: false, resolution: "720p" });
    expect(MOTION_MODELS["veo-3-1"].buildInput(o)).toEqual({ reference_images: ["a", "b"], prompt: "p", aspect_ratio: "9:16", duration: 8, generate_audio: false, resolution: "720p" });
    expect(MOTION_MODELS["luma-ray-3-2"].buildInput(o)).toEqual({ start_image: "u", prompt: "p", aspect_ratio: "9:16", duration: 8, resolution: "720p" });
  });

  it("Seedance / Kling: character pictures replace the first frame and are named in the prompt's first line", () => {
    const base = { prompt: "p", aspectRatio: "16:9" as const, durationSec: 5 };
    const both = { ...base, imageUrl: "u", referenceImageUrls: ["a", "b"] };
    expect(MOTION_MODELS["seedance-2-0-mini"].buildInput(both)).toEqual({ reference_images: ["a", "b"], prompt: "[Image1] [Image2] are the character reference images.\np", aspect_ratio: "16:9", duration: 5, resolution: "720p", generate_audio: true });
    expect(MOTION_MODELS["seedance-2-0-mini"].buildInput({ ...base, imageUrl: "u" })).toEqual({ image: "u", prompt: "p", aspect_ratio: "16:9", duration: 5, resolution: "720p", generate_audio: true });
    expect(MOTION_MODELS["kling-v4-flash"].buildInput(both)).toEqual({ reference_images: ["a", "b"], prompt: "@image_1 @image_2 are the character reference images.\np", aspect_ratio: "16:9", duration: 5 });
    expect(MOTION_MODELS["kling-v4-flash"].buildInput({ ...base, imageUrl: "u" })).toEqual({ start_image: "u", prompt: "p", aspect_ratio: "16:9", duration: 5 });
    for (const id of ["seedance-2-0-mini", "kling-v4-flash"] as const) expect(MOTION_MODELS[id].audio).toBe(true);
  });
});

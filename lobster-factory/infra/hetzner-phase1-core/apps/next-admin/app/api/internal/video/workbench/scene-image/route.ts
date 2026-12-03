import { NextResponse } from "next/server";
import { runForOrg } from "@/lib/entitlements/grant";
import { EntitlementRequired } from "@/lib/entitlements/can";
import { imageCostUsd } from "@/lib/ai/cost-calculator";
import { workbenchAuthorized } from "@/lib/content/video/workbench-internal";
import { VIDEO_SCENE_MODELS, VIDEO_SCENE_REFS, sceneRefLimit } from "@/public/editor-shared/image-models.js";
import { buildDesignKey, parseImageDataUrl, putDesignObject } from "@/lib/storage/r2";
import { isTarotModel } from "@/lib/tarot/image-gen";
import { codexAllowed, deferIfCodex, isBridgeImageModel } from "@/lib/tarot/codex-bridge";
import { friendlyImageError } from "@/lib/studio/image-errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Card U4.4: a workbench shot's picture drawn by one of the video scene models (image-models.js VIDEO_SCENE_MODELS: FLUX,
 * Ideogram, Google, OpenAI), run by the staff draft's own code (lib/content/blocks/video-pipeline.ts buildSceneAsset).
 * Bearer = VW_INTERNAL_TOKEN; unset = every call 401.
 * POST {organizationId, prompt, imageModel, ratio: 16x9|9x16|4x5, userId?} -> 200 {url, origin, costUsd}.
 * The picture's paid ask (video.image, buildSceneAsset grantFor) runs inside runForOrg for that org, as the staff route
 * regenerate-image's withFeature scopes it. origin is made here from the model that ran, never taken from the caller;
 * buildSceneAsset swaps an unknown model for flux-schnell, so a result naming another model is refused, not returned.
 * Bridge models (codex-bridge.ts BRIDGE_IMAGE_MODELS: codex-image, the laptop-* local models; free, owner only): the owner's
 * actor is `ops:video:<userId>`, the shape codexAllowed (the one owner rule, CODEX_IMAGE_OWNER_USER_ID) reads; anyone else is
 * refused 403 codex_operator_only / laptop_operator_only before anything runs. For the owner the route answers 202
 * {pending, codexJob} at once and the picture is drawn detached (deferIfCodex); poll scene-image/jobs/<id>?userId=.
 * Card G4: references = the shot's reference pictures as data URLs (PNG/JPEG/WebP, at most image-models.js sceneRefLimit
 * for the model, each <= 8 MB; "cast" models need exactly one). Stored in our R2 for the call only (an https URL every
 * provider path of image-gen.ts takes; Replicate is not sent megabytes inline), drawn by the CHOSEN model (buildSceneAsset
 * referenceImages), then deleted. Before any charge: a bad or surplus reference is 400 and nothing runs.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RATIOS = new Set(["16x9", "9x16", "4x5"]);
const MODELS = new Set<string>(Object.values(VIDEO_SCENE_MODELS).flat());
const MAX_PROMPT = 4000;
const MAX_REF_BYTES = 8 * 1024 * 1024;
// The bytes must be the image the data URL names (signature check), so a non-image never reaches a paid model.
const isImage = ({ mime, buffer: b }: Ref) =>
  mime === "image/png" ? b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  : mime === "image/jpeg" ? b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff
  : mime === "image/webp" ? b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP"
  : false;
type Body = Record<string, unknown>;
const obj = (v: unknown): Body | null => (v && typeof v === "object" && !Array.isArray(v) ? v as Body : null);
const fail = (status: number, error: string, code?: string) => NextResponse.json({ ok: false, error, ...(code ? { code } : {}) }, { status });

type Ref = { mime: string; buffer: Buffer };
type Parsed = { organizationId: string; prompt: string; imageModel: string; ratio: string; actor: string; refs: Ref[] };
function parse(b: Body | null): Parsed | string {
  if (!b) return "invalid_json";
  const organizationId = typeof b.organizationId === "string" ? b.organizationId : "";
  const prompt = typeof b.prompt === "string" ? b.prompt.trim() : "";
  const imageModel = typeof b.imageModel === "string" ? b.imageModel : "";
  const ratio = typeof b.ratio === "string" ? b.ratio : "";
  if (!UUID.test(organizationId)) return "organizationId required";
  if (!prompt || prompt.length > MAX_PROMPT) return `prompt must be 1-${MAX_PROMPT} characters`;
  if (!MODELS.has(imageModel) || !isTarotModel(imageModel)) return "imageModel is not a video scene model";
  if (!RATIOS.has(ratio)) return "ratio must be 16x9, 9x16 or 4x5";
  const sent = b.references === undefined ? [] : b.references;
  if (!Array.isArray(sent) || sent.length > sceneRefLimit(imageModel)) return `references: at most ${sceneRefLimit(imageModel)} for ${imageModel}`;
  if (VIDEO_SCENE_REFS[imageModel as keyof typeof VIDEO_SCENE_REFS] === "cast" && sent.length !== 1) return `${imageModel} needs one character picture`;
  const refs: Ref[] = [];
  for (const r of sent) {
    const parsed = typeof r === "string" ? parseImageDataUrl(r) : null;
    if (!parsed || !isImage(parsed) || parsed.buffer.byteLength > MAX_REF_BYTES) return "references must be PNG, JPEG or WebP data URLs up to 8 MB";
    refs.push(parsed);
  }
  if (b.userId !== undefined && (typeof b.userId !== "string" || !UUID.test(b.userId))) return "invalid userId";
  // The workbench keeps only the signed userId of the person (no role); codexAllowed alone decides whether that id is the owner.
  const actor = isBridgeImageModel(imageModel) && b.userId ? "ops:video:" + b.userId : "video:" + (b.userId ?? "workbench");
  return { organizationId, prompt, imageModel, ratio, actor, refs };
}

export async function POST(req: Request): Promise<Response> {
  if (!workbenchAuthorized(req)) return fail(401, "unauthorized");
  const p = parse(obj(await req.json().catch(() => null)));
  if (typeof p === "string") return fail(400, p);
  if (isBridgeImageModel(p.imageModel) && !codexAllowed(p.actor)) {
    const code = p.imageModel === "codex-image" ? "codex_operator_only" : "laptop_operator_only";
    return fail(403, friendlyImageError(code), code);
  }
  return deferIfCodex(p.imageModel, p.actor, async () => {
    const { buildSceneAsset, cleanupVideoInputKeys, FORMAT_SPEC } = await import("@/lib/content/blocks/video-pipeline");
    const spec = FORMAT_SPEC[p.ratio];
    // Invariant: a stored reference (a public URL of someone's character picture) lives only while its call runs: the
    // provider has read it once buildSceneAsset returns, and every key put here is deleted on every way out.
    const refKeys: string[] = [];
    try {
      const referenceImages: string[] = [];
      for (const ref of p.refs) {
        const key = buildDesignKey(ref.mime);
        const put = key ? await putDesignObject(key, ref.buffer, ref.mime) : null;
        if (!put?.ok) return fail(503, "reference picture could not be stored");
        refKeys.push(put.objectKey);
        referenceImages.push(put.publicUrl);
      }
      let r;
      try {
        // Invariant: the paid picture bills the org the workbench named; outside runForOrg it would bill the internal account.
        r = await runForOrg(p.organizationId, p.actor, () => buildSceneAsset(
          { id: 0, image_prompt: p.prompt, broll_keyword: "", visual: "custom" },
          { imageModel: p.imageModel, aspectRatio: spec.aspectRatio, orientation: spec.orientation, framing: spec.framing, ...(referenceImages.length ? { referenceImages } : {}) },
        ));
      } catch (e) {
        if (e instanceof EntitlementRequired) return fail(403, e.code);
        if (e instanceof Error && e.message === "subject_not_found") return fail(404, "organization not found"); // lib/entitlements/subject.ts
        throw e;
      }
      if (r.ok === false) {
        // buildSceneAsset words a failure as "場景 0 圖片生成失敗：<code>"; the bridge codes get their friendly line and stay machine-readable.
        const code = isBridgeImageModel(p.imageModel) ? /(?:codex|laptop)_[a-z_]+/.exec(r.error)?.[0] : undefined;
        return code ? fail(r.status, friendlyImageError(code), code) : fail(r.status, r.error);
      }
      if (r.origin?.kind !== "ai_generated" || r.origin.model !== p.imageModel || !/^https:\/\//.test(r.asset)) return fail(502, "scene image did not come from the asked model");
      return NextResponse.json({ ok: true, url: r.asset, origin: r.origin, costUsd: imageCostUsd(r.origin.model) });
    } finally {
      if (refKeys.length) await cleanupVideoInputKeys(refKeys);
    }
  });
}

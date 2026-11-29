import { NextResponse } from "next/server";
import { canCreateAiImageJob, resolveOpsRole } from "../../../../../lib/ops-role";
import { withFeature } from "@/lib/entitlements/grant";
import type { Grant } from "@/lib/entitlements/can";
import { providerUrl } from "@/lib/ai/gateway";
import { geminiUsageTokens, logAiCall, type GeminiUsageLike } from "@/lib/ai/log-ai-call";
import { LOCATE_GENERATION_CONFIG, LOCATE_MODEL } from "@/lib/studio/locate-product";

export const runtime = "nodejs";
export const maxDuration = 30;

// R4-E (banner): where the product really is on a generated picture -- the AI draws it 2-2.4x the asked height (T1,
// R4-E runs), so the 16:9 master is framed on this measured box, never on the asked area. One Gemini call (box_2d).
const MODEL = LOCATE_MODEL; // the call and its price: lib/studio/locate-product.ts
const ROUTE = "tools/studio/locate-product";
const MAX_IMAGE_CHARS = 12_000_000;
const DATA_URL_RE = /^data:(image\/(?:png|jpe?g|webp));base64,(.+)$/;

export const POST = withFeature("studio.image", handlePost);

interface Body { image?: unknown; product?: unknown }
interface LocatedBox { x0: number; y0: number; x1: number; y1: number }

/** Gemini's answer `[{ "box_2d": [ymin, xmin, ymax, xmax] }]` (0-1000) as shares of the picture; null = no real box. */
function boxFromAnswer(raw: string): LocatedBox | null {
  let v: unknown;
  try { v = JSON.parse(raw); } catch { return null; }
  const first = Array.isArray(v) ? v[0] : v;
  const b = (first as { box_2d?: unknown } | null)?.box_2d;
  if (!Array.isArray(b) || b.length !== 4 || !b.every((n) => typeof n === "number" && Number.isFinite(n))) return null;
  const [y0, x0, y1, x1] = (b as number[]).map((n) => Math.min(1000, Math.max(0, n)) / 1000);
  return x1 - x0 > 0.01 && y1 - y0 > 0.01 ? { x0, y0, x1, y1 } : null;
}

const part = (dataUrl: string) => {
  const m = DATA_URL_RE.exec(dataUrl);
  return m ? { inlineData: { mimeType: m[1], data: m[2] } } : null;
};

/** {image, product?} (data URLs) -> {ok, box} (shares of `image`) or {ok:false, error}. */
async function handlePost(request: Request, grant: Grant) {
  // the same switch as the studio routes it works beside (generate, genfill): off = no paid call
  if (process.env.POD_DESIGNS_ENABLED !== "true") {
    return NextResponse.json({ ok: false, error: "pod_designs_disabled" }, { status: 503 });
  }
  const resolved = resolveOpsRole(request);
  if (!canCreateAiImageJob(resolved.role)) {
    return NextResponse.json({ ok: false, error: "forbidden_role", role: resolved.role }, { status: 403 });
  }
  let body: Body;
  try { body = (await request.json()) as Body; } catch { return NextResponse.json({ ok: false, error: "invalid_json" }, { status: 400 }); }
  const pic = typeof body.image === "string" && body.image.length <= MAX_IMAGE_CHARS ? part(body.image) : null;
  const ref = typeof body.product === "string" && body.product.length <= MAX_IMAGE_CHARS ? part(body.product) : null;
  if (!pic || (body.product !== undefined && body.product !== null && !ref)) {
    return NextResponse.json({ ok: false, error: "image must be a png/jpeg/webp base64 data URL (~9MB limit)" }, { status: 400 });
  }
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return NextResponse.json({ ok: false, error: "GEMINI_API_KEY not configured" });

  const ask = ref
    ? "The first image is a product photo. Find that same product in the second image (a scene it was composited into)."
    : "Find the main product in this image.";
  const res = await fetch(providerUrl(grant, "gemini", `/v1beta/models/${MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`), {
    method: "POST", signal: AbortSignal.timeout(25_000), headers: { "content-type": "application/json" },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [...(ref ? [ref] : []), pic, { text: `${ask} Return a JSON list with one object {"box_2d": [ymin, xmin, ymax, xmax]} (0-1000) tightly around the whole product, including any lid, cap or label.` }] }],
      generationConfig: LOCATE_GENERATION_CONFIG,
    }),
  }).catch((e: unknown) => e as Error);
  if (res instanceof Error) return NextResponse.json({ ok: false, error: `gemini_${res.name === "TimeoutError" ? "timeout" : "fetch_failed"}` });
  if (!res.ok) return NextResponse.json({ ok: false, error: `gemini_${res.status}` });
  const json = (await res.json().catch(() => ({}))) as { usageMetadata?: GeminiUsageLike; candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
  void logAiCall({ route: ROUTE, model: MODEL, ...geminiUsageTokens(json.usageMetadata), grant, actorRole: resolved.role, tool: "banner" });
  const box = boxFromAnswer((json.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? "").join(""));
  return NextResponse.json(box ? { ok: true, box } : { ok: false, error: "product_not_found" });
}

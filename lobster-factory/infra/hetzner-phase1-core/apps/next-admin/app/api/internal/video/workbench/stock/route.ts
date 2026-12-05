import { NextResponse } from "next/server";
import { runForOrg } from "@/lib/entitlements/grant";
import { workbenchAuthorized } from "@/lib/content/video/workbench-internal";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Card R35: 一鍵成片's 圖庫 fill on the workbench host (backend/auto-run.cjs), with no page open. The same Pexels search the
 * staff route regenerate-image runs for a shot (buildSceneAsset, imageModel pexels-video / pexels-all: free, and an
 * explicit Pexels mode never becomes a paid AI picture -- video-pipeline.ts). Bearer = VW_INTERNAL_TOKEN.
 * POST {organizationId, keyword, kind: "video"|"photo", ratio: 16x9|9x16|4x5, excludeUrls?: https[] (<= 10), userId?}
 * -> 200 {ok, url} | 4xx/5xx {ok:false, error}. Runs inside runForOrg for that org, as scene-image does.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RATIOS = new Set(["16x9", "9x16", "4x5"]);
const MAX_KEYWORD = 200;
const fail = (status: number, error: string) => NextResponse.json({ ok: false, error }, { status });

type Parsed = { organizationId: string; keyword: string; kind: "video" | "photo"; ratio: string; excludeUrls: string[]; actor: string };
function parse(b: Record<string, unknown> | null): Parsed | string {
  if (!b || typeof b !== "object" || Array.isArray(b)) return "invalid_json";
  const organizationId = typeof b.organizationId === "string" ? b.organizationId : "";
  const keyword = typeof b.keyword === "string" ? b.keyword.trim() : "";
  const ratio = typeof b.ratio === "string" ? b.ratio : "";
  if (!UUID.test(organizationId)) return "organizationId required";
  if (!keyword || keyword.length > MAX_KEYWORD) return `keyword must be 1-${MAX_KEYWORD} characters`;
  if (b.kind !== "video" && b.kind !== "photo") return "kind must be video or photo";
  if (!RATIOS.has(ratio)) return "ratio must be 16x9, 9x16 or 4x5";
  const sent = b.excludeUrls === undefined ? [] : b.excludeUrls;
  if (!Array.isArray(sent) || sent.length > 10 || sent.some((u) => typeof u !== "string" || !u.startsWith("https://"))) return "excludeUrls: at most 10 https URLs";
  if (b.userId !== undefined && (typeof b.userId !== "string" || !UUID.test(b.userId))) return "invalid userId";
  return { organizationId, keyword, kind: b.kind, ratio, excludeUrls: [...new Set(sent as string[])], actor: "video:" + (b.userId ?? "workbench") };
}

export async function POST(req: Request): Promise<Response> {
  if (!workbenchAuthorized(req)) return fail(401, "unauthorized");
  const p = parse(await req.json().catch(() => null));
  if (typeof p === "string") return fail(400, p);
  const { buildSceneAsset, FORMAT_SPEC } = await import("@/lib/content/blocks/video-pipeline");
  const spec = FORMAT_SPEC[p.ratio];
  const r = await runForOrg(p.organizationId, p.actor, () => buildSceneAsset(
    { id: 0, image_prompt: p.keyword, broll_keyword: p.keyword, visual: "broll" },
    { imageModel: p.kind === "video" ? "pexels-video" : "pexels-all", aspectRatio: spec.aspectRatio, orientation: spec.orientation, framing: spec.framing,
      ...(p.excludeUrls.length ? { excludeAssets: p.excludeUrls } : {}) },
  ));
  if (!r.ok) {
    const err = r as { ok: false; status: number; error: string };
    return fail(err.status || 502, err.error);
  }
  return NextResponse.json({ ok: true, url: r.asset });
}

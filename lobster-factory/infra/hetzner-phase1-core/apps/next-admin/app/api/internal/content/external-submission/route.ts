// /api/internal/content/external-submission -- the MCP door (G4) for an article handed in from outside. Called only by
// aw-image-probe over lobster-net. The app vhost forwards /api/internal/* too and the middleware does not run here, so
// Bearer CONTENT_INTAKE_SECRET is the only guard.
//   POST { site_id, request_id, markdown, body_images: url[], cover_image: url, square_image?: url, social }
//        -> 202 { ok, topicId, status, created, missingSocial, note? }
//   GET  ?site_id=&request_id=  -> 200 { ok, topicId, status, lastError }
// site_id is the probe's own name for a site. CONTENT_INTAKE_SITE_MAP (JSON { "<probe site_id>": "<wp_sites.id>" })
// turns it into ours (lib/content/topics/intake-sites.ts, shared with the S1 site list).
import { NextResponse } from "next/server";
import { getSupabaseWriteClient } from "@/lib/supabase-server";
import { acceptExternalSubmission, EXTERNAL_FORMATS, type AcceptResult, type ExternalInput } from "@/lib/content/topics/external-submission";
import { externalTopicByRequest } from "@/lib/content/topics/store";
import { intakeAuthorized as authorized, ourSiteId } from "@/lib/content/topics/intake-sites";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/** The topic's making runs after the answer (next/server after). */
export const maxDuration = 800;

const HTTP: Record<Extract<AcceptResult, { ok: false }>["code"], number> =
  { invalid: 400, site_not_found: 404, forbidden: 403, duplicate_keyword: 409, blocked: 409 };
const refuse = (status: number, code: string, error: string) => NextResponse.json({ ok: false, code, error }, { status });

const unlisted = () => refuse(404, "site_not_found", "這個 site_id 不在交稿網站清單（CONTENT_INTAKE_SITE_MAP）");

export async function POST(req: Request): Promise<Response> {
  if (!authorized(req)) return refuse(401, "unauthorized", "unauthorized");
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== "object") return refuse(400, "invalid", "要是 JSON 物件");
  const siteId = ourSiteId(body.site_id);
  if (!siteId) return unlisted();
  // acceptExternalSubmission checks every field before it reads or writes anything
  const input = {
    siteId, requestId: body.request_id, markdown: body.markdown, bodyImages: body.body_images, coverBase: body.cover_image,
    squareBase: body.square_image ?? null, social: body.social ?? {}, formats: EXTERNAL_FORMATS,
  } as ExternalInput;
  const r = await acceptExternalSubmission(input, { actor: "mcp:gpt", via: "mcp" });
  return "code" in r ? refuse(HTTP[r.code], r.code, r.error) : NextResponse.json(r, { status: 202 });
}

export async function GET(req: Request): Promise<Response> {
  if (!authorized(req)) return refuse(401, "unauthorized", "unauthorized");
  const q = new URL(req.url).searchParams;
  const siteId = ourSiteId(q.get("site_id"));
  if (!siteId) return unlisted();
  const sb = getSupabaseWriteClient();
  if (!sb) throw new Error("Supabase not configured");
  const t = await externalTopicByRequest(sb, siteId, q.get("request_id") ?? "");
  return t ? NextResponse.json({ ok: true, topicId: t.id, status: t.status, lastError: t.last_error })
    : refuse(404, "topic_not_found", "沒有這個 request_id 的題目");
}

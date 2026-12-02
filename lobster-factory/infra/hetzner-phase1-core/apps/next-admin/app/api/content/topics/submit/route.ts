// POST /api/content/topics/submit (multipart) -- W1, the web door for an article written elsewhere (GPT subscription):
// siteId, requestId (made once by the form, reused on a resend), markdown, social (JSON: channel -> text), and the
// files body_images (3-4, in placeholder order), cover_image, square_image (optional). Same checks as 「核准並開始」:
// the role, the site's organization (a site the caller cannot see is 404) and content.article. Each file becomes a WebP
// in our bucket (web/ key, lib/studio/wp-web-image.ts); its ratio is not touched here (make.ts submittedImages cuts it).
// Then acceptExternalSubmission (G3) as the person, via "web"; its codes map as the MCP door's (G4). A refused or
// repeated submission leaves none of the pictures it uploaded behind.
import { NextResponse } from "next/server";
import { resolveOpsRole, canCreateAiImageJob } from "@/lib/ops-role";
import { canAccessOrg } from "@/lib/tenant-guard";
import { getSupabaseWriteClient } from "@/lib/supabase-server";
import { thenRun, withFeature } from "@/lib/entitlements/grant";
import { requestActor } from "@/lib/entitlements/subject";
import { loadSiteBrand } from "@/lib/content/brand-voice-store";
import { externalTopicByRequest } from "@/lib/content/topics/store";
import { acceptExternalSubmission, type AcceptResult } from "@/lib/content/topics/external-submission";
import { toWebUnder150KB } from "@/lib/studio/wp-web-image";
import { buildWebImageKey, deleteDesignObject, putDesignObject } from "@/lib/storage/r2";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** One picture at most: a GPT image is ~2-4 MB as PNG, a phone photo up to ~8 MB. */
const MAX_FILE_BYTES = 10 * 1024 * 1024;
/** The whole request: up to 6 pictures, kept under next-admin's 50 MB body limit (next.config middlewareClientMaxBodySize,
 *  nginx client_max_body_size 50M) so this route answers the size itself instead of the proxy cutting it. */
const MAX_TOTAL_BYTES = 40 * 1024 * 1024;
const IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);

/** G3's codes as HTTP (the MCP door, G4, maps them the same). */
const STATUS_OF: Record<Extract<AcceptResult, { ok: false }>["code"], number> = {
  invalid: 400, site_not_found: 404, forbidden: 403, duplicate_keyword: 409, blocked: 409,
};

const fail = (status: number, error: string) => NextResponse.json({ ok: false, error }, { status });
const str = (v: FormDataEntryValue | null) => (typeof v === "string" ? v : "");

export async function POST(req: Request): Promise<Response> {
  const { role } = resolveOpsRole(req);
  if (!canCreateAiImageJob(role)) return new NextResponse("forbidden", { status: 403 });
  if (Number(req.headers.get("content-length") ?? "0") > MAX_TOTAL_BYTES) return fail(413, `全部檔案加起來不能超過 ${MAX_TOTAL_BYTES / 1024 / 1024} MB`);
  let form: FormData;
  try { form = await req.formData(); } catch { return fail(400, "要用 multipart/form-data 送出"); }
  const siteId = str(form.get("siteId"));
  if (!siteId) return fail(400, "沒有指定網站");
  const sb = getSupabaseWriteClient();
  if (!sb) return fail(503, "Supabase not configured");
  const site = await loadSiteBrand(sb, siteId).catch((e) => { console.error("[content/topics/submit] site read failed:", e); return undefined; });
  if (site === undefined) return fail(500, "讀不到網站");
  const orgId = site?.organizationId;
  // a site the caller cannot see answers as one that does not exist (ids are not probed)
  if (!orgId || !canAccessOrg(req, orgId)) return fail(404, "網站不存在");

  const run = async (): Promise<Response> => {
    const requestId = str(form.get("requestId"));
    const body = form.getAll("body_images").filter((f): f is File => f instanceof File);
    const cover = form.get("cover_image"), square = form.get("square_image");
    const files = [...body, ...(cover instanceof File ? [cover] : []), ...(square instanceof File && square.size ? [square] : [])];
    if (!(cover instanceof File) || !cover.size) return fail(400, "沒有封面底圖");
    if (body.length < 3 || body.length > 4) return fail(400, `內文圖要 3 或 4 張，收到 ${body.length} 張`);
    const big = files.find((f) => f.size > MAX_FILE_BYTES);
    if (big) return fail(413, `「${big.name}」超過 ${MAX_FILE_BYTES / 1024 / 1024} MB`);
    if (files.reduce((n, f) => n + f.size, 0) > MAX_TOTAL_BYTES) return fail(413, `全部檔案加起來不能超過 ${MAX_TOTAL_BYTES / 1024 / 1024} MB`);
    const odd = files.find((f) => !IMAGE_TYPES.has(f.type));
    if (odd) return fail(400, `「${odd.name}」不是 PNG、JPEG 或 WebP`);
    let social: Record<string, string>;
    try { social = JSON.parse(str(form.get("social")) || "{}"); } catch { return fail(400, "社群文字不是正確的 JSON"); }

    // the same request again: its topic, without uploading its pictures a second time
    const earlier = requestId ? await externalTopicByRequest(sb, siteId, requestId) : null;
    if (earlier && earlier.organization_id === orgId) {
      return NextResponse.json({ ok: true, topicId: earlier.id, status: earlier.status, created: false, missingSocial: [] }, { status: 202 });
    }

    const keys: string[] = [];
    const store = async (f: File): Promise<string> => {
      const key = buildWebImageKey();
      const put = await putDesignObject(key, await toWebUnder150KB(Buffer.from(await f.arrayBuffer())), "image/webp");
      if (!put.ok) throw new Error((put as { error: string }).error);
      keys.push(key);
      return put.publicUrl;
    };
    const drop = () => Promise.all(keys.map((k) => deleteDesignObject(k).catch((e) => console.error(`[content/topics/submit] ${k} left behind:`, e))));
    try {
      const bodyImages: string[] = [];
      for (const f of body) bodyImages.push(await store(f));   // one at a time, in order: picture N = placeholder N
      const coverBase = await store(cover);
      const squareBase = square instanceof File && square.size ? await store(square) : null;
      const r = await acceptExternalSubmission({ siteId, requestId, markdown: str(form.get("markdown")), bodyImages, coverBase, squareBase,
        social, formats: ["article", "social"] }, { actor: requestActor(req), via: "web" });
      if (!r.ok || !r.created) await drop();
      if (!r.ok) return fail(STATUS_OF[(r as Extract<AcceptResult, { ok: false }>).code], (r as { error: string }).error);
      return NextResponse.json(r, { status: 202 });
    } catch (e) {
      await drop();
      console.error("[content/topics/submit] failed:", e);
      return fail(500, `交稿失敗：${e instanceof Error ? e.message : String(e)}`);
    }
  };
  return withFeature("content.article", thenRun, { org: () => orgId })(req, run);
}

import { NextResponse } from "next/server";
import { getSupabaseWriteClient } from "@/lib/supabase-server";
import { workbenchAuthorized } from "@/lib/content/video/workbench-internal";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Card R35: 一鍵成片's 草稿 check on the workbench host (backend/auto-run.cjs), with no page open: the main system's project
 * row of the episode's project (source_ref), read as the projects page read it through the person's session (GET
 * /api/video/projects?sourceRef: newest not archived). Read only. Bearer = VW_INTERNAL_TOKEN.
 * GET ?organizationId=&sourceRef= -> 200 {ok, item: {lifecycleStage, lastError, autoBudget} | null}.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REF = /^[A-Za-z0-9._:-]{1,200}$/;
const fail = (status: number, error: string) => NextResponse.json({ ok: false, error }, { status });

export async function GET(req: Request): Promise<Response> {
  if (!workbenchAuthorized(req)) return fail(401, "unauthorized");
  const q = new URL(req.url).searchParams, organizationId = q.get("organizationId") ?? "", sourceRef = q.get("sourceRef") ?? "";
  if (!UUID.test(organizationId) || !REF.test(sourceRef)) return fail(400, "organizationId and sourceRef required");
  const db = getSupabaseWriteClient(); if (!db) return fail(503, "db_unavailable");
  const { data, error } = await db.from("media_production_projects").select("lifecycle_stage, last_error, brief_json")
    .eq("organization_id", organizationId).eq("source_ref", sourceRef).neq("lifecycle_stage", "archived")
    .order("updated_at", { ascending: false }).limit(1);
  if (error) return fail(502, "project_lookup_failed");
  const row = data?.[0];
  if (!row) return NextResponse.json({ ok: true, item: null });
  const brief = row.brief_json && typeof row.brief_json === "object" && !Array.isArray(row.brief_json) ? row.brief_json as Record<string, unknown> : {};
  return NextResponse.json({ ok: true, item: { lifecycleStage: row.lifecycle_stage ?? null, lastError: row.last_error ?? null, autoBudget: brief.autoBudget ?? null } });
}

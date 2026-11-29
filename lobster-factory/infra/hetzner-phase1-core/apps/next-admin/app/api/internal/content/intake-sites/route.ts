// /api/internal/content/intake-sites -- S1: the sites GPT may hand articles to (aw-image-probe get_sites and
// submit_article's site check). Read only; Bearer CONTENT_INTAKE_SECRET is the only guard (the middleware does not run
// on /api/internal/*). Rules in lib/content/topics/intake-sites.ts.
//   GET -> 200 { ok, sites: [{ site_id, name, url, channels: writerKey[], daily_count }] }
import { NextResponse } from "next/server";
import { intakeAuthorized, intakeSites } from "@/lib/content/topics/intake-sites";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request): Promise<Response> {
  if (!intakeAuthorized(req)) return NextResponse.json({ ok: false, code: "unauthorized", error: "unauthorized" }, { status: 401 });
  return NextResponse.json({ ok: true, sites: await intakeSites() });
}

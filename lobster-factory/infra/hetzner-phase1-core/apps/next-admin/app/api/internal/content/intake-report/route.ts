// /api/internal/content/intake-report -- S7: one day's hand-ins per listed site (aw-image-probe get_daily_report). Read
// only; Bearer CONTENT_INTAKE_SECRET is the only guard. Rules in lib/content/topics/intake-report.ts.
//   GET ?date=YYYY-MM-DD (absent = each organization's today) -> 200 { ok, sites: ReportSite[] } | 400 bad_date
import { NextResponse } from "next/server";
import { intakeAuthorized } from "@/lib/content/topics/intake-sites";
import { intakeReport, isDay } from "@/lib/content/topics/intake-report";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request): Promise<Response> {
  if (!intakeAuthorized(req)) return NextResponse.json({ ok: false, code: "unauthorized", error: "unauthorized" }, { status: 401 });
  const date = new URL(req.url).searchParams.get("date")?.trim() || null;
  if (date && !isDay(date)) return NextResponse.json({ ok: false, code: "bad_date", error: "date 要是 YYYY-MM-DD" }, { status: 400 });
  return NextResponse.json({ ok: true, sites: await intakeReport(date) });
}

// /api/internal/content/intake-brief -- S2: one site's writing brief for GPT (aw-image-probe get_brief): strategy,
// channels and their limits, the last 90 days' topics, this month's open topics, today's remaining hand-ins, the
// submission format. Read only; Bearer CONTENT_INTAKE_SECRET is the only guard. Rules in lib/content/topics/intake-sites.ts.
//   GET ?site_id=<probe site_id> -> 200 { ok, brief } | 404 site_not_found (not listed for hand-ins)
import { NextResponse } from "next/server";
import { intakeAuthorized, intakeBrief } from "@/lib/content/topics/intake-sites";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request): Promise<Response> {
  if (!intakeAuthorized(req)) return NextResponse.json({ ok: false, code: "unauthorized", error: "unauthorized" }, { status: 401 });
  const brief = await intakeBrief(new URL(req.url).searchParams.get("site_id") ?? "");
  return brief ? NextResponse.json({ ok: true, brief })
    : NextResponse.json({ ok: false, code: "site_not_found", error: "這個 site_id 不在交稿網站清單" }, { status: 404 });
}

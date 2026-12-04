import { NextResponse } from "next/server";
import { workbenchAuthorized } from "@/lib/content/video/workbench-internal";
import { cancelCodexWork, codexAllowed, takeCodexResult } from "@/lib/tarot/codex-bridge";
import { friendlyImageError } from "@/lib/studio/image-errors";

// The workbench's poll for a Codex picture scene-image answered 202 for (lib/tarot/codex-bridge.ts deferCodexWork).
// GET    ?userId=<uuid>: 202 {pending} | the scene-image route's own status/body when done (taken = dropped)
//                        | 200 {ok:false, code:codex_job_gone} unknown, expired, taken, or another person's job
// DELETE ?userId=<uuid>: abort the detached work and drop its result; 404 {code:codex_job_gone} when there is none
// Bearer = VW_INTERNAL_TOKEN. The actor is rebuilt exactly as scene-image builds it (`ops:video:<userId>`), so only the
// owner who started a job can take it, and codexAllowed stays the one owner rule.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const NO_STORE = { "Cache-Control": "no-store" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function actorOf(req: Request): string | Response {
  if (!workbenchAuthorized(req)) return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  const userId = new URL(req.url).searchParams.get("userId") ?? "";
  const actor = "ops:video:" + userId;
  if (!UUID.test(userId) || !codexAllowed(actor)) return NextResponse.json({ ok: false, error: friendlyImageError("codex_operator_only"), code: "codex_operator_only" }, { status: 403, headers: NO_STORE });
  return actor;
}

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const actor = actorOf(req);
  if (typeof actor !== "string") return actor;
  const r = takeCodexResult((await params).id, actor);
  if (r.state === "running") return NextResponse.json({ pending: true }, { status: 202, headers: NO_STORE });
  if (r.state === "unknown") return NextResponse.json({ ok: false, error: friendlyImageError("codex_job_gone"), code: "codex_job_gone" }, { headers: NO_STORE });
  return NextResponse.json(r.body, { status: r.status, headers: NO_STORE });
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const actor = actorOf(req);
  if (typeof actor !== "string") return actor;
  if (!cancelCodexWork((await params).id, actor)) return NextResponse.json({ ok: false, code: "codex_job_gone" }, { status: 404, headers: NO_STORE });
  return NextResponse.json({ ok: true }, { headers: NO_STORE });
}

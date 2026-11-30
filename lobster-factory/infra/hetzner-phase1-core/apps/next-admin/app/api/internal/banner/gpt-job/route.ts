// /api/internal/banner/gpt-job -- the MCP's side of the banner's 「GPT 訂閱」 (aw-image-probe get_banner_job /
// submit_banner_result; lib/banner/gpt-jobs.ts). Bearer CONTENT_INTAKE_SECRET is the only guard (the middleware does not
// run on /api/internal/*), the same secret the probe already holds for content hand-ins.
//   GET  ?code&wait=<ms>  -> { ok, code, done } | { ok, code, step, kind, instructions, refs, count }
//   POST { code, step, text? , images?: [designs-bucket url] } -> { ok } | { ok:false, error }
import { NextResponse } from "next/server";
import { intakeAuthorized } from "@/lib/content/topics/intake-sites";
import { isMintedDesignUrl } from "@/lib/storage/r2";
import { answerStep, latestCode, nextStep, stepInstructions } from "@/lib/banner/gpt-jobs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CODE = /^BN-[A-Z0-9]{5}$/;

export async function GET(req: Request): Promise<Response> {
  if (!intakeAuthorized(req)) return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  const u = new URL(req.url);
  // no code = the newest banner job (she says only 「做 banner」 in ChatGPT)
  const code = (u.searchParams.get("code") ?? "").trim().toUpperCase() || latestCode() || "";
  if (!code) return NextResponse.json({ ok: false, error: "job_not_found" }, { status: 404 });
  if (!CODE.test(code)) return NextResponse.json({ ok: false, error: "bad_code" }, { status: 400 });
  const step = await nextStep(code, Number(u.searchParams.get("wait") ?? 0) || 0);
  if (step === null) return NextResponse.json({ ok: false, error: "job_not_found" }, { status: 404 });
  if (step === "none") return NextResponse.json({ ok: true, code, done: true });
  return NextResponse.json({ ok: true, code, step: step.id, kind: step.kind, instructions: stepInstructions(code, step),
    refs: step.kind === "images" ? step.refs : [], count: step.kind === "images" ? step.prompts.length : 0,
    aspects: step.kind === "images" ? step.prompts.map((p) => p.aspect) : [] });
}

export async function POST(req: Request): Promise<Response> {
  if (!intakeAuthorized(req)) return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  const b = await req.json().catch(() => null) as { code?: unknown; step?: unknown; text?: unknown; images?: unknown } | null;
  const code = typeof b?.code === "string" ? b.code.trim().toUpperCase() : "";
  if (!b || !CODE.test(code) || typeof b.step !== "string") return NextResponse.json({ ok: false, error: "bad_request" }, { status: 400 });
  const images = Array.isArray(b.images) ? b.images : undefined;
  if (images && !images.every(isMintedDesignUrl)) return NextResponse.json({ ok: false, error: "images_not_ours" }, { status: 400 });
  const err = answerStep(code, b.step, { text: typeof b.text === "string" ? b.text : undefined, images: images as string[] | undefined });
  return err ? NextResponse.json({ ok: false, error: err }, { status: 409 }) : NextResponse.json({ ok: true });
}

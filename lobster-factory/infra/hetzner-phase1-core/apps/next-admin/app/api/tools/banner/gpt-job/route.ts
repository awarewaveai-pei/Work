// /api/tools/banner/gpt-job -- the banner page's side of 「GPT 訂閱」 (lib/banner/gpt-jobs.ts). Owner only (codexAllowed,
// the same check as the other subscriptions): a job asks her own ChatGPT.
//   POST { code?, kind: "text", task, fields }            -> { ok, code, step }  (the prompt is built here, like script-forge)
//   POST { code?, kind: "images", prompts: [{prompt, aspect}], refs: [dataURL | https] } -> { ok, code, step }
//   GET  ?code&step  -> { ok, state, text?, images?, error? }
//   DELETE ?code     -> { ok }  (停止: the job takes no more answers)
import { NextResponse } from "next/server";
import { requestActor } from "@/lib/entitlements/subject";
import { codexAllowed } from "@/lib/tarot/codex-bridge";
import { forgePrompt } from "@/lib/script-forge/modules";
import { buildDesignKey, isDesignsAsset, parseImageDataUrl, putDesignObject } from "@/lib/storage/r2";
import { addStep, closeJob, readStep } from "@/lib/banner/gpt-jobs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const deny = () => NextResponse.json({ ok: false, error: "GPT 訂閱只限擁有者本人使用。" }, { status: 403 });
const bad = (error: string) => NextResponse.json({ ok: false, error }, { status: 400 });
const ASPECT = /^\d{1,2}:\d{1,2}$/;

/** A reference ChatGPT can open: a data URL is put in the designs bucket; one of ours stays as it is. */
async function refUrl(ref: unknown): Promise<string | null> {
  if (isDesignsAsset(ref)) return ref;
  if (typeof ref !== "string") return null;
  const img = parseImageDataUrl(ref);
  const key = img && buildDesignKey(img.mime);
  if (!img || !key) return null;
  const put = await putDesignObject(key, img.buffer, img.mime);
  return put.ok ? put.publicUrl : null;
}

export async function POST(req: Request): Promise<Response> {
  const actor = requestActor(req);
  if (!codexAllowed(actor)) return deny();
  const body = await req.json().catch(() => null) as Record<string, unknown> | null;
  if (!body) return bad("invalid_json");
  const code = typeof body.code === "string" ? body.code : null;
  if (body.kind === "text") {
    const fields = body.fields && typeof body.fields === "object" && !Array.isArray(body.fields) ? body.fields as Record<string, unknown> : {};
    const built = forgePrompt("banner", String(body.task ?? ""), fields as never, { lang: "繁體中文", sceneCount: 6, customScenes: 3, brand: null } as never);
    if (!built) return bad("unknown_task");
    return NextResponse.json({ ok: true, ...addStep(String(actor), code, { kind: "text", system: built.system, prompt: built.prompt }) });
  }
  if (body.kind === "images") {
    const prompts = Array.isArray(body.prompts) ? body.prompts : [];
    if (!prompts.length || prompts.length > 12) return bad("prompts_1_to_12");
    const clean: Array<{ prompt: string; aspect: string }> = [];
    for (const p of prompts as Array<{ prompt?: unknown; aspect?: unknown }>) {
      if (typeof p?.prompt !== "string" || !p.prompt.trim() || p.prompt.length > 8000) return bad("bad_prompt");
      clean.push({ prompt: p.prompt, aspect: typeof p.aspect === "string" && ASPECT.test(p.aspect) ? p.aspect : "16:9" });
    }
    const refs: string[] = [];
    for (const r of (Array.isArray(body.refs) ? body.refs : []).slice(0, 4)) {
      const u = await refUrl(r);
      if (!u) return NextResponse.json({ ok: false, error: "參考圖存不進圖庫，請再按一次。" }, { status: 502 });
      refs.push(u);
    }
    return NextResponse.json({ ok: true, ...addStep(String(actor), code, { kind: "images", prompts: clean, refs }) });
  }
  return bad("unknown_kind");
}

export async function GET(req: Request): Promise<Response> {
  const actor = requestActor(req);
  if (!codexAllowed(actor)) return deny();
  const u = new URL(req.url);
  const step = readStep(String(actor), u.searchParams.get("code") ?? "", u.searchParams.get("step") ?? "");
  if (!step) return NextResponse.json({ ok: false, state: "gone", error: "這個 GPT 工作不見了（伺服器剛重啟或已過一小時），請再按一次。" }, { headers: { "Cache-Control": "no-store" } });
  return NextResponse.json({ ok: true, state: step.state, text: step.text, images: step.images, error: step.error }, { headers: { "Cache-Control": "no-store" } });
}

export async function DELETE(req: Request): Promise<Response> {
  const actor = requestActor(req);
  if (!codexAllowed(actor)) return deny();
  return NextResponse.json({ ok: closeJob(String(actor), new URL(req.url).searchParams.get("code") ?? "") });
}

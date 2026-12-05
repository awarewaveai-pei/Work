// POST /api/internal/oracle-text
//
// 算命站引擎(oracle-web,另一個服務)用 GPT 訂閱寫解讀的入口(操作者 2026-12-05「做成 2 個都可以」:訂閱或 API)。
// 引擎沒有自己的訂閱工人;這裡把它的一段文字工作排進訂閱通道的主機線(lane "schedule",主機 daemon 領工作),
// 等答案回來就回給引擎。不成功只回錯誤碼,由引擎自己決定要不要退回 OpenAI API(訂閱 → API 的鏈在引擎那邊)。
//
// 只收 Codex 訂閱模型:這是給付費客人的內容,Claude 訂閱只給擁有者本人用(訂閱通道 PLAN 已定)。
// 自己的 bearer token(ORACLE_SUB_TEXT_TOKEN),不和別的內部入口共用:一把外洩不能偽造別的。
// 不記 ai_call_logs:訂閱段成本 0,且這裡沒有付費主體(grant);用量照樣回給引擎記。
import { NextResponse } from "next/server";
import { timingSafeEqual } from "@/lib/security/timingSafeEqual";
import { runSubJob } from "@/lib/tarot/codex-bridge";
import { subTextSpec } from "@/lib/ai/text-model-options";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/** 深度報告一章在訂閱上可能寫到幾分鐘;多留一點給排隊。 */
export const maxDuration = 600;

const MAX_CHARS = 200_000;
const WAIT_MS = 540_000;

export async function POST(request: Request): Promise<Response> {
  const expected = process.env.ORACLE_SUB_TEXT_TOKEN;
  const bearer = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!expected || !bearer || !timingSafeEqual(bearer, expected)) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "bad_request" }, { status: 400 });
  }
  const b = (body ?? {}) as Record<string, unknown>;
  const spec = subTextSpec(b.model);
  if (!spec || spec.tool !== "codex") return NextResponse.json({ ok: false, error: "sub_unknown_model" }, { status: 400 });
  if (typeof b.system !== "string" || typeof b.prompt !== "string" || !b.prompt || b.system.length + b.prompt.length > MAX_CHARS) {
    return NextResponse.json({ ok: false, error: "bad_request" }, { status: 400 });
  }
  const out = await runSubJob(
    { tool: "codex", lane: "schedule", cliModel: spec.cliModel, system: b.system, prompt: b.prompt },
    AbortSignal.any([request.signal, AbortSignal.timeout(WAIT_MS)]),
  ).catch(() => ({ ok: false as const, error: "sub_exec_failed" }));
  if ("error" in out) return NextResponse.json({ ok: false, error: out.error }, { status: 200 });
  return NextResponse.json({ ok: true, text: out.text, usage: out.usage ?? {}, answeredModel: out.answeredModel ?? null });
}

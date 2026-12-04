import { doorForHost } from "@/lib/portal/doors";
import { addRequest, normalizeGapQuery, recordNoResult } from "@/lib/portal/search-gaps";
import type { Owner } from "@/lib/portal/favorites";
import { getSupabaseWriteClient } from "@/lib/supabase-server";
import { PortalAccessError, requireClientOrg } from "@/lib/tenant-guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const json = (body: unknown, status: number) => new Response(JSON.stringify(body),
  { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

function owner(req: Request): Owner | Response {
  if (!req.headers.get("x-ops-user-kind")) return json({ ok: false, error: "unauthorized" }, 401);
  let orgId: string;
  try { ({ orgId } = requireClientOrg(req)); }
  catch (error) {
    if (error instanceof PortalAccessError) return json({ ok: false, error: "forbidden" }, 403);
    throw error;
  }
  const userId = req.headers.get("x-ops-user-id")?.trim();
  if (!userId) return json({ ok: false, error: "unauthorized" }, 401);
  return { orgId, userId };
}

export async function POST(req: Request): Promise<Response> {
  const caller = owner(req);
  if (caller instanceof Response) return caller;
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "";
  const door = doorForHost(host);
  if (door.kind !== "product") return json({ ok: false, error: "forbidden" }, 403);
  let input: Record<string, unknown>;
  try { input = await req.json(); }
  catch { return json({ ok: false, error: "invalid_json" }, 400); }
  if (!input || typeof input !== "object") return json({ ok: false, error: "invalid_request" }, 400);
  const query = normalizeGapQuery(input.query);
  if (!query || (input.kind !== "request" && input.kind !== "no_result")) return json({ ok: false, error: "invalid_request" }, 400);
  const message = typeof input.message === "string" ? input.message.trim() : "";
  if (input.kind === "request" && (!message || message.length > 500)) return json({ ok: false, error: "invalid_request" }, 400);
  try {
    const db = getSupabaseWriteClient();
    if (!db) throw new Error("no service client");
    const productKey = door.product.key;
    if (input.kind === "no_result") {
      await recordNoResult(db, caller, { query, productKey });
      return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
    }
    const result = await addRequest(db, caller, { query, message, productKey });
    return result === "too_many" ? json({ ok: false, error: "too_many" }, 429) : json({ ok: true }, 200);
  } catch (error) {
    console.error("[api/search-gaps] failed", String(error).slice(0, 200));
    return json({ ok: false, error: "unavailable" }, 503);
  }
}

// Portal-only endpoint: owner identity comes exclusively from middleware headers.
import { addFavorite, favoriteItem, listFavorites, removeFavorite, type Owner } from "@/lib/portal/favorites";
import { getSupabaseWriteClient } from "@/lib/supabase-server";
import { PortalAccessError, requireClientOrg } from "@/lib/tenant-guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

function owner(req: Request): Owner | Response {
  if (!req.headers.get("x-ops-user-kind")) return json({ ok: false, error: "unauthorized" }, 401);
  let orgId: string;
  try {
    ({ orgId } = requireClientOrg(req));
  } catch (e) {
    if (e instanceof PortalAccessError) return json({ ok: false, error: "forbidden" }, 403);
    throw e;
  }
  const userId = req.headers.get("x-ops-user-id")?.trim() ?? "";
  if (!userId) return json({ ok: false, error: "unauthorized" }, 401);
  return { orgId, userId };
}

async function run(req: Request, act: (o: Owner) => Promise<Response>): Promise<Response> {
  const o = owner(req);
  if (o instanceof Response) return o;
  try {
    return await act(o);
  } catch (error) {
    console.error("[portal/api/favorites] failed", String(error).slice(0, 200));
    return json({ ok: false, error: "unavailable" }, 503);
  }
}

const db = () => {
  const c = getSupabaseWriteClient();
  if (!c) throw new Error("no service client");
  return c;
};

export const GET = (req: Request) => run(req, async (o) =>
  json({ ok: true, items: (await listFavorites(db(), o)).map((f) => f.itemKey) }));

export async function POST(req: Request): Promise<Response> {
  return run(req, async (o) => {
    let key: unknown;
    try {
      key = ((await req.json()) as { item_key?: unknown } | null)?.item_key;
    } catch {
      return json({ ok: false, error: "invalid_json" }, 400);
    }
    const item = favoriteItem(key);
    if (!item) return json({ ok: false, error: "unknown_item" }, 400);
    await addFavorite(db(), o, item.itemKey);
    return json({ ok: true });
  });
}

export const DELETE = (req: Request) => run(req, async (o) => {
  const item = favoriteItem(new URL(req.url).searchParams.get("item_key"));
  if (!item) return json({ ok: false, error: "unknown_item" }, 400);
  await removeFavorite(db(), o, item.itemKey);
  return json({ ok: true });
});

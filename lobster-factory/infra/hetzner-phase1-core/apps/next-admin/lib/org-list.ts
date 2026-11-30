// The one client list (C1, operator 2026-11-30: /ops/schedules listed an inactive duplicate of an active client).
// Every page, picker, API and bot that lists organizations starts its query here, so the filter (active only) and the
// order (oldest first) are the same everywhere; reading one organization by id or slug does not need it.
// org-list.test.ts fails on any other organizations list query in app/ or lib/.
import type { SupabaseClient } from "@supabase/supabase-js";

export interface OrgListOptions {
  /** Also list inactive organizations: only a page that manages clients; the page shows orgListName's 已停用 mark. */
  includeInactive?: boolean;
  /** Ask for the exact row count of the same filter (the "N 個客戶" totals). */
  count?: boolean;
}

/** organizations rows to list, oldest first: status = active, or every status with includeInactive (status is then
 *  selected so orgListName can mark the inactive ones). Callers chain their own search / limit / scope filters.
 *  Row = the caller's row type for `columns`. Not a literal `Q extends string` handed to select(): the return type then
 *  is supabase's select-string parser over an unresolved Q, which declaration emit cannot name and expands until the
 *  heap runs out -- incremental tsc emits it to sign every changed file (F2, 2026-11-30). */
export function orgList<Row>(sb: SupabaseClient, columns: string, opts: OrgListOptions = {}) {
  const cols = opts.includeInactive && !/\bstatus\b/.test(columns) ? `${columns}, status` : columns;
  const query = sb.from("organizations").select<string, Row>(cols, opts.count ? { count: "exact" } : undefined);
  return (opts.includeInactive ? query : query.eq("status", "active")).order("created_at", { ascending: true });
}

export const INACTIVE_MARK = "已停用";

/** A client's name as every list shows it: name, else slug; an inactive one carries （已停用）. */
export function orgListName(row: { slug: string; name?: string | null; status?: string | null }): string {
  const name = row.name || row.slug;
  return row.status === "inactive" ? `${name}（${INACTIVE_MARK}）` : name;
}

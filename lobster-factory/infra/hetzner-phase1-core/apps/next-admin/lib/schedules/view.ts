// Assembles the schedules table: every client x (registry jobs + site-watch), plus the read-only host
// rows on the all-clients view. One loader for /ops/schedules and the client page's 維護 tab.
import type { SupabaseClient } from "@supabase/supabase-js";
import { siteWatchCells, SITE_WATCH_JOB } from "./adapters/site-watch";
import { hostStatusRows } from "./adapters/host-status";
import { CLIENT_JOBS, asRegistered, dailyLimitOf, jobAppliesTo, perTopicCapOf } from "./jobs";
import { listSchedules } from "./store";
import { orgList, orgListName } from "../org-list";
import type { ScheduleCell, SchedulesView } from "./types";

interface OrgRow {
  id: string;
  slug: string;
  name: string | null;
  status: string | null;
  site_url: unknown;
  chatwoot: unknown;
}

const ORG_COLS = "id, slug, name, status, site_url:metadata->client_config->site_url, chatwoot:metadata->client_config->chatwoot";

/** null = the slug names no client. */
export async function loadSchedulesView(sb: SupabaseClient, opts: { slug?: string; now?: Date } = {}): Promise<SchedulesView | null> {
  const now = opts.now ?? new Date();
  // one client's tab reads it by slug (whatever its status); the all-clients grid is the shared active list
  const { data, error } = opts.slug ? await sb.from("organizations").select(ORG_COLS).eq("slug", opts.slug) : await orgList<OrgRow>(sb, ORG_COLS);
  if (error) throw new Error(`schedules_db:orgs:${error.message}`);
  const orgs = (data ?? []) as OrgRow[];
  if (opts.slug && !orgs.length) return null;

  const stored = await listSchedules(opts.slug ? orgs[0].id : undefined);
  const sites = await sb.from("wp_sites").select("organization_id").eq("active", true).in("organization_id", orgs.map((o) => o.id));
  if (sites.error) throw new Error(`schedules_db:wp_sites:${sites.error.message}`);
  const wpSites = new Map<string, number>();
  for (const s of (sites.data ?? []) as Array<{ organization_id: string }>) wpSites.set(s.organization_id, (wpSites.get(s.organization_id) ?? 0) + 1);
  const cells: ScheduleCell[] = [];
  for (const job of CLIENT_JOBS) {
    for (const org of orgs) {
      if (!jobAppliesTo(job, org.slug)) continue;
      const row = stored.find((s) => s.organizationId === org.id && s.jobKey === job.key);
      const unavailable = job.unavailable?.({ siteUrl: org.site_url, chatwoot: org.chatwoot, wpSites: wpSites.get(org.id) ?? 0, slug: org.slug }) ?? null;
      cells.push(
        row
          ? { ...asRegistered(row), dailyLimit: dailyLimitOf(job, row.dailyLimit), perTopicCap: perTopicCapOf(job, row.perTopicCapTwd), stored: true, version: null, unavailable }
          : {
              jobKey: job.key,
              organizationId: org.id,
              stored: false,
              enabled: false,
              ...job.defaults,
              weekdayHours: job.defaults.weekdayHours ?? null,
              dailyLimit: dailyLimitOf(job, null),
              perTopicCap: perTopicCapOf(job, null),
              lastRunAt: null,
              lastError: null,
              lastErrorAt: null,
              updatedBy: null,
              updatedAt: null,
              version: null,
              unavailable,
            },
      );
    }
  }
  cells.push(...(await siteWatchCells(sb, orgs.map((o) => ({ id: o.id, status: o.status, siteUrl: o.site_url })))));

  const today = now.toISOString().slice(0, 10);
  return {
    jobs: [...CLIENT_JOBS.map(({ key, label, description, cost, frequencies, dailyLimit, perTopicCap, group }) => ({ key, label, description, cost, frequencies, ...(dailyLimit ? { dailyLimit } : {}), ...(perTopicCap ? { perTopicCap } : {}), ...(group ? { group } : {}) })), SITE_WATCH_JOB],
    orgs: orgs.map((o) => ({ id: o.id, slug: o.slug, name: orgListName(o) })),
    cells,
    system: opts.slug ? [] : await hostStatusRows(now.getTime()),
    summary: {
      enabled: cells.filter((c) => c.enabled && !c.unavailable).length,
      ranToday: cells.filter((c) => c.lastRunAt?.slice(0, 10) === today).length,
      failing: cells.filter((c) => c.lastError).length,
    },
  };
}

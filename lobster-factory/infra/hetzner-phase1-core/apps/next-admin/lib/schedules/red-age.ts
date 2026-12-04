// Red-light age (handoffs/2026-12-04-harness-self-maintenance card B1): a row red for RED_AGE_DAYS or more is listed in
// the daily report every day until it is fixed or accepted until a date. Same 7 days as check-ci-health.ps1
// ENTRENCHED_DAYS. red-acceptances.json ([{key, until: "YYYY-MM-DD", reason}]) is shared with the laptop leg
// (scripts/check-smoke-tests.ps1, keys "smoke:<check>"); host rows use "host-schedule:<key>". An acceptance only
// mutes the age reminder -- the row stays in the report -- and one past today + MAX_ACCEPT_DAYS does not count.
import type { SystemRow } from "./types";

export const RED_AGE_DAYS = 7;
export const MAX_ACCEPT_DAYS = 30;
const DAY_MS = 86_400_000;
const TPE_OFFSET_MS = 8 * 3_600_000; // Asia/Taipei, no DST: "until" is the operator's calendar day

export interface Acceptance {
  key: string;
  until: string;
  reason: string;
}

export type AcceptVerdict =
  | { kind: "accepted"; until: string; reason: string }
  | { kind: "expired"; until: string }
  | { kind: "invalid"; why: string }
  | { kind: "none" };

const tpeDay = (ms: number) => new Date(ms + TPE_OFFSET_MS).toISOString().slice(0, 10);

/**
 * Malformed, duplicated or too-far entries are reported, never silently honoured. The same rules, in the same order,
 * are in scripts/check-smoke-tests.ps1 (laptop leg): change both together.
 */
export function acceptanceFor(key: string, list: unknown, now: Date): AcceptVerdict {
  if (!Array.isArray(list)) return { kind: "invalid", why: "file_not_a_list" };
  const hits = list.filter((a) => a && typeof a === "object" && (a as Acceptance).key === key) as Partial<Acceptance>[];
  if (!hits.length) return { kind: "none" };
  if (hits.length > 1) return { kind: "invalid", why: "duplicate_key" }; // a renewal edits the entry, never appends
  const entry = hits[0];
  const until = String(entry.until ?? "");
  // round trip: 2026-02-30 parses (rolls to 03-02) but is not a real day
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(until) ? new Date(`${until}T00:00:00Z`) : null;
  if (!parsed || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== until) return { kind: "invalid", why: "until_not_a_date" };
  if (!String(entry.reason ?? "").trim()) return { kind: "invalid", why: "no_reason" };
  const today = tpeDay(now.getTime());
  if (until < today) return { kind: "expired", until };
  if (until > tpeDay(now.getTime() + MAX_ACCEPT_DAYS * DAY_MS)) return { kind: "invalid", why: "over_max_days" };
  return { kind: "accepted", until, reason: String(entry.reason).trim() };
}

/**
 * When this red began. episodeStart = the open schedule episode's last_seen_at (the alert upserts once per episode, so
 * that is the episode's start, reopen included). Rows that never get an episode (the quiet laptop group) fall back to
 * lastAt, the last time they were fine -- an over-estimate by the row's stale window, named as such in the text.
 */
export function redSince(row: SystemRow, episodeStart: string | undefined): { since: string; basis: "episode" | "last_ok" } | null {
  if (episodeStart) return { since: episodeStart, basis: "episode" };
  if (row.state === "stale" && row.lastAt) return { since: row.lastAt, basis: "last_ok" };
  return null;
}

export const ageDays = (sinceIso: string, now: Date): number => Math.floor((now.getTime() - Date.parse(sinceIso)) / DAY_MS);

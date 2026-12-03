// No imports on purpose: SearchBox (browser) uses this, and the product registry must never reach the browser bundle.
export function normalizeGapQuery(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const query = raw.trim().replace(/\s+/g, " ").toLowerCase();
  if (!query || /@|http|\d{6,}/i.test(query)) return null;
  return query.slice(0, 60).trim() || null;
}

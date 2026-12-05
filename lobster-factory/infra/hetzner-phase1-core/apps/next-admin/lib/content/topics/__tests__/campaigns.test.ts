// Content campaigns (0190, soulful-content-program C1): which months a campaign covers and which campaign a month takes.
import { describe, expect, it } from "vitest";
import { campaignForMonth, campaignMonths, type Campaign } from "../campaigns";

const c = (over: Partial<Campaign>): Campaign => ({ id: "c", organization_id: "o", site_id: "s", start_month: "2026-12-01", period: "month", theme: null,
  topics_per_month: 28, status: "active", created_by: "x", created_at: "2026-12-01T00:00:00Z", updated_at: "", ...over });

describe("campaign months", () => {
  it("a month covers 1 month, a quarter 3, a year 12, across the year's end", () => {
    expect(campaignMonths(c({ period: "month" }))).toEqual(["2026-12-01"]);
    expect(campaignMonths(c({ period: "quarter" }))).toEqual(["2026-12-01", "2027-01-01", "2027-02-01"]);
    const year = campaignMonths(c({ period: "year" }));
    expect(year).toHaveLength(12);
    expect([year[0], year[11]]).toEqual(["2026-12-01", "2027-11-01"]);
  });

  it("a month takes the site's active campaign covering it; paused, other sites and months outside take none", () => {
    const q = c({ id: "q", period: "quarter" });
    expect(campaignForMonth([q], "s", "2027-02-01")?.id).toBe("q");
    expect(campaignForMonth([q], "s", "2027-03-01")).toBeNull();
    expect(campaignForMonth([q], "other", "2027-01-01")).toBeNull();
    expect(campaignForMonth([c({ period: "year", status: "paused" })], "s", "2027-01-01")).toBeNull();
    expect(campaignForMonth([c({ period: "year", status: "done" })], "s", "2027-01-01")).toBeNull();
  });
});

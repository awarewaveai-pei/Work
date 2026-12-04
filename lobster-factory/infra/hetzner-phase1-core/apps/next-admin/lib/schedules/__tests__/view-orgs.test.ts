// /ops/schedules (operator 2026-11-30): an inactive organization with the same name as an active one is not a second row.
import { describe, expect, it, vi } from "vitest";
import { fakeOrgsDb, SOULFUL_PAIR } from "../../__tests__/fake-orgs-db";

vi.mock("../store", () => ({ listSchedules: async () => [] }));
vi.mock("../adapters/site-watch", async (orig) => ({ ...(await orig<object>()), siteWatchCells: async () => [] }));
vi.mock("../adapters/host-status", () => ({ hostStatusRows: async () => [] }));

describe("loadSchedulesView client rows", () => {
  it("lists the active Soulful once and not its inactive namesake", async () => {
    const { loadSchedulesView } = await import("../view");
    const { sb } = fakeOrgsDb(SOULFUL_PAIR);
    const view = await loadSchedulesView(sb);
    expect(view?.orgs.map((o) => o.id)).toEqual([SOULFUL_PAIR[0].id]);
    expect(view?.cells.some((c) => c.organizationId === SOULFUL_PAIR[1].id)).toBe(false);
  });
});

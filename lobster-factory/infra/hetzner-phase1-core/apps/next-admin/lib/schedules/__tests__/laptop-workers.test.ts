import { describe, expect, it, vi } from "vitest";

const status = vi.hoisted(() => ({ owner: { online: false, lastPollAt: 0 } }));
vi.mock("@/lib/tarot/codex-bridge", () => ({ subWorkerStatus: () => ({ owner: { ...status.owner, tools: [], text: false, quotaBlockedUntil: {} } }) }));
import { laptopWorkerRow } from "../adapters/laptop-workers";
import { QUIET_GROUPS } from "../alerts";

describe("筆電工人列（/ops/schedules，筆電群組）", () => {
  it("在線 = ok，最後時間 = 工人最後一次來領工作", () => {
    status.owner = { online: true, lastPollAt: Date.UTC(2026, 11, 4, 1, 0) };
    const r = laptopWorkerRow();
    expect(r).toMatchObject({ key: "laptop_workers", group: "laptop", state: "ok", detail: "在線", lastAt: "2026-12-04T01:00:00.000Z" });
  });
  it("離線 = stale；從沒連過 = 伺服器重啟後還沒連線；筆電群組不推播", () => {
    status.owner = { online: false, lastPollAt: Date.UTC(2026, 11, 4, 1, 0) };
    expect(laptopWorkerRow()).toMatchObject({ state: "stale", detail: "離線：筆電關機、睡眠或沒網路" });
    status.owner = { online: false, lastPollAt: 0 };
    expect(laptopWorkerRow()).toMatchObject({ state: "stale", lastAt: null, detail: "伺服器重啟後還沒連線" });
    expect(QUIET_GROUPS).toContain("laptop");
  });
});

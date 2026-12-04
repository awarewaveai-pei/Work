// For a screen test that checks the staff wording (cost in NT$) without mounting the frame:
//   vi.mock("@/lib/pricing/use-viewer-money", async () => (await import("@/lib/pricing/testing")).staffMoney);
// Without it a screen rendered outside the frame shows credits (use-viewer-money.ts: unknown viewer = customer).
import { capFromInput, capShown, capUnit, viewerBatch, viewerCalls, viewerText, viewerTwd } from "./viewer-money";

export const staffMoney = {
  useViewerMoney: () => ({
    viewer: "staff" as const,
    twd: (n: number | string) => viewerTwd("staff", n),
    text: (s: string) => viewerText("staff", s),
    batch: (perCallTwd: number, calls: number, staffTotal: number | string) => viewerBatch("staff", perCallTwd, calls, staffTotal),
    calls: (staffText: string, perCallTwd: readonly number[]) => viewerCalls("staff", staffText, perCallTwd),
    capShown: (twd: number) => capShown("staff", twd),
    capFromInput: (typed: number) => capFromInput("staff", typed),
    capUnit: capUnit("staff"),
  }),
};

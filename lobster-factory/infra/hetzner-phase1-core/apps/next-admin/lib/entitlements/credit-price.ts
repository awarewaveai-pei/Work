import { TWD_RATE } from "@/lib/ai/cost-model";

// Price (ADR 017 4b-11): 1 credit = NT$1; a delivered vendor call costs its own cost x CREDIT_MARKUP, rounded up, at least 1.
// Pure, so the browser can show the same number the ledger takes (lib/pricing/viewer-money.ts). ledger.ts re-exports these.
export const CREDIT_MARKUP = 3;
/** toFixed first: 0.25 * 32 * 3 is 24.000000000000004 in floating point, which would round up to 25. */
export const creditsForTwd = (costTwd: number): number =>
  costTwd > 0 ? Math.max(1, Math.ceil(Number((costTwd * CREDIT_MARKUP).toFixed(6)))) : 0;
export const creditsForCost = (costUsd: number): number =>
  costUsd > 0 ? Math.max(1, Math.ceil(Number((costUsd * TWD_RATE * CREDIT_MARKUP).toFixed(6)))) : 0;

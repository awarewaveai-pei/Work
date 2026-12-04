// What a money figure reads as, by who is looking. Our cost figures (cost-model, costNt, costUsd) are what WE pay the vendor;
// a customer is charged credits = cost x CREDIT_MARKUP (lib/entitlements/credit-price.ts). Staff see the cost in NT$;
// a customer sees the credits, never the cost. Every tool screen goes through here
// (lib/pricing/__tests__/no-raw-cost-on-tool-screens.test.ts keeps it so).
import { TWD_RATE } from "@/lib/ai/cost-model";
import { CREDIT_MARKUP, creditsForTwd } from "@/lib/entitlements/credit-price";

export type MoneyViewer = "staff" | "client";

/** One cost figure in NT$. Staff: `NT$<figure as given>`. Customer: `<credits> 點`. */
export function viewerTwd(viewer: MoneyViewer, twd: number | string): string {
  if (viewer === "staff") return `NT$${twd}`;
  const n = Number(twd);
  return Number.isFinite(n) ? `${creditsForTwd(n)} 點` : "— 點";
}

/** A batch of calls, each charged on its own: staff read the summed cost (as the screen already rounds it), a customer
 *  reads calls x credits-per-call -- the ledger rounds every call up, so credits of the sum would come out short. */
export function viewerBatch(viewer: MoneyViewer, perCallTwd: number, calls: number, staffTotal: number | string): string {
  return viewer === "staff" ? `NT$${staffTotal}` : `${creditsForTwd(perCallTwd) * calls} 點`;
}

/** Several calls behind one button, each charged on its own (a picture + measuring it, N candidates). Staff read the
 *  label the screen already built; a customer reads the sum of each call's credits -- never credits worked out from the
 *  label's rounded total (3 pictures at NT$0.096 are 3 credits, not the 1 that 「約 NT$0.3」 would give). */
export function viewerCalls(viewer: MoneyViewer, staffText: string, perCallTwd: readonly number[]): string {
  if (viewer === "staff") return staffText;
  const paid = perCallTwd.filter((c) => c > 0);
  return paid.length ? `${paid.reduce((a, c) => a + creditsForTwd(c), 0)} 點` : viewerText(viewer, staffText);
}

/** A cap the viewer types: staff type NT$ of cost, a customer types credits. Both directions for the input box. */
export const capShown = (viewer: MoneyViewer, twd: number): number => (viewer === "staff" ? twd : creditsForTwd(twd));
export const capFromInput = (viewer: MoneyViewer, typed: number): number => (viewer === "staff" ? typed : typed / CREDIT_MARKUP);
export const capUnit = (viewer: MoneyViewer): string => (viewer === "staff" ? "NT$" : "點");

// NT$1.3 | NT$ 0.5 | US$0.003 | US$0.003–0.01 | 不到 NT$0.01 | < NT$0.01
const FIGURE = /(?:不到\s*|<\s*)?(NT|US)\$\s?(\d+(?:\.\d+)?)(?:\s?[–-]\s?(\d+(?:\.\d+)?))?/g;

/** A sentence that carries cost figures (a label built in lib/, a server message, a stored note). Staff: unchanged.
 *  Customer: each figure becomes credits. 「不到 NT$0.01」 becomes 「1 點」: a charged call takes at least one credit. */
export function viewerText(viewer: MoneyViewer, text: string): string {
  if (viewer === "staff" || !text) return text;
  return text.replace(FIGURE, (_all, cur: string, a: string, b?: string) => {
    const twd = (n: string) => Number(n) * (cur === "US" ? TWD_RATE : 1);
    return b === undefined ? `${creditsForTwd(twd(a))} 點` : `${creditsForTwd(twd(a))}–${creditsForTwd(twd(b))} 點`;
  });
}

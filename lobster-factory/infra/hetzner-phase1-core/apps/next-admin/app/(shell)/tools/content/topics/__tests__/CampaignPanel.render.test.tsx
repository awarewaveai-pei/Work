// @vitest-environment jsdom
//
// 「內容活動」: switching sites cancels the old site's read; a late answer for site A never shows on site B's panel.
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CampaignPanel } from "../CampaignPanel";

vi.mock("@/lib/pricing/use-viewer-money", () => ({ useViewerMoney: () => ({ twd: (n: number) => `NT$${n}` }) }));

const row = (site: string, theme: string) => ({ id: `c-${site}`, organization_id: "o", site_id: site, start_month: "2026-12-01", period: "month", theme,
  topics_per_month: 28, status: "active", created_by: "x", created_at: "", updated_at: "", progress: [{ month: "2026-12-01", state: "pending" }] });
const answer = (site: string, theme: string) => new Response(JSON.stringify({ ok: true, month: "2026-12-01", campaigns: [row(site, theme)] }));

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("CampaignPanel", () => {
  it("site A answering after the switch to site B shows only B's campaigns", async () => {
    let answerA!: () => void;
    vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => {
      if (url.includes("siteId=A")) return new Promise<Response>((resolve, reject) => {
        answerA = () => resolve(answer("A", "A 站主題"));
        init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
      });
      return Promise.resolve(answer("B", "B 站主題"));
    }));
    const { rerender } = render(<CampaignPanel siteId="A" onPlanned={() => {}} />);
    rerender(<CampaignPanel siteId="B" onPlanned={() => {}} />);
    expect(await screen.findByText("主題：B 站主題")).toBeTruthy();
    await act(async () => { answerA(); await Promise.resolve(); });
    expect(screen.queryByText("主題：A 站主題")).toBeNull();
    expect(screen.getByText("主題：B 站主題")).toBeTruthy();
  });
});

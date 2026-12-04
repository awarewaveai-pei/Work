// @vitest-environment jsdom
//
// Card S3: the site's GPT intake switch and daily count -- off and 1 for a site that never set them, each button saves
// only its own field.
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ManagedSite } from "@/app/api/content/sites/route";
import type { SiteContentDefaults } from "@/lib/content/brand-voice";
import ExternalIntakeButtons from "../ExternalIntakeButtons";

const site = (d: SiteContentDefaults = {}): ManagedSite => ({
  id: "s1", name: "Shop", url: "https://shop.example.com", color: "#5855d0", active: true, tokenSet: true, usernameSet: true,
  note: null, source: "db", createdAt: "t", contentDefaults: d,
});
const pressed = (name: string) => screen.getByRole("button", { name }).getAttribute("aria-pressed");

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("ExternalIntakeButtons", () => {
  it("the buttons switch and send only their own field", async () => {
    const fetchMock = vi.fn(async (_u: string, i: RequestInit) =>
      new Response(JSON.stringify({ ok: true, site: site(JSON.parse(i.body as string)) })));
    vi.stubGlobal("fetch", fetchMock);
    const onSaved = vi.fn();
    const { rerender } = render(<ExternalIntakeButtons site={site()} onSaved={onSaved} />);
    expect(pressed("關")).toBe("true");
    expect(pressed("1")).toBe("true");

    fireEvent.click(screen.getByRole("button", { name: "開" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    expect(fetchMock.mock.calls[0][0]).toBe("/api/content/sites/s1");
    expect(JSON.parse(fetchMock.mock.calls[0][1].body as string)).toEqual({ externalIntake: true });

    rerender(<ExternalIntakeButtons site={onSaved.mock.calls[0][0]} onSaved={onSaved} />);
    expect(pressed("開")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "5" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(2));
    expect(JSON.parse(fetchMock.mock.calls[1][1].body as string)).toEqual({ externalDailyCount: 5 });
  });
});

// @vitest-environment jsdom
// F3: the laptop button is the owner's; the server page decides it. Not the owner = nothing shown, no request at all.
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CodexLaptopButton } from "../CodexLaptopButton";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("CodexLaptopButton", () => {
  it("renders nothing and never calls /api/tools/codex-laptop when owner=false", () => {
    const fetchSpy = vi.fn(async () => new Response("{}"));
    vi.stubGlobal("fetch", fetchSpy);
    const { container } = render(<CodexLaptopButton owner={false} variant="page" />);
    expect(container.innerHTML).toBe("");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("shows the laptop state when owner=true", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: true, online: true }))));
    render(<CodexLaptopButton owner variant="page" />);
    expect(await screen.findByText("Codex 筆電：在線")).toBeTruthy();
  });
});

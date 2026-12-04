// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { ClientContext, type ClientContextValue } from "@/lib/client-context/use-client-context";
import { useViewerMoney } from "../use-viewer-money";

function Price() {
  const money = useViewerMoney();
  return <p>{money.twd(1.3)}｜{money.text("約 NT$4")}</p>;
}
const frame = (viewer: "staff" | "client") => ({ viewer }) as unknown as ClientContextValue;

describe("useViewerMoney", () => {
  it("staff inside the frame read our cost", () => {
    const { container } = render(<ClientContext.Provider value={frame("staff")}><Price /></ClientContext.Provider>);
    expect(container.textContent).toBe("NT$1.3｜約 NT$4");
  });
  it("a customer reads credits", () => {
    const { container } = render(<ClientContext.Provider value={frame("client")}><Price /></ClientContext.Provider>);
    expect(container.textContent).toBe("4 點｜約 12 點");
  });
  it("no frame = viewer unknown = credits, never the cost", () => {
    const { container } = render(<Price />);
    expect(container.textContent).not.toMatch(/NT\$/);
  });
});

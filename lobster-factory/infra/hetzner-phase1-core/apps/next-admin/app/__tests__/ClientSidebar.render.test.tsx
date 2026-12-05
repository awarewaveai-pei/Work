// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ClientSidebar } from "../ClientSidebar";
import { MobileShell } from "../MobileShell";

vi.mock("next/navigation", () => ({ usePathname: () => "/ops/clients", useSearchParams: () => new URLSearchParams() }));
afterEach(cleanup);

describe("client sidebar", () => {
  it.each(["client-panel", "client-rail"] as const)("%s: collapse and reopen preserves the mounted picker and search", (className) => {
    const { container } = render(
      <ClientSidebar className={className} label="客戶欄">
        <input aria-label="搜尋客戶" defaultValue="Oracle" />
      </ClientSidebar>,
    );
    const input = screen.getByRole("textbox");
    fireEvent.change(input, { target: { value: "Soulful" } });
    fireEvent.click(screen.getByRole("button", { name: "收起客戶欄" }));
    expect(container.querySelector(`.${className}`)?.getAttribute("data-client-collapsed")).toBe("true");
    const expand = screen.getByRole("button", { name: "展開客戶欄" });
    expect(expand.getAttribute("aria-expanded")).toBe("false");
    expect(document.getElementById(expand.getAttribute("aria-controls")!)?.contains(input)).toBe(true);
    fireEvent.click(expand);
    expect(container.querySelector(`.${className}`)?.hasAttribute("data-client-collapsed")).toBe(false);
    expect(screen.getByRole("textbox")).toBe(input);
    expect((input as HTMLInputElement).value).toBe("Soulful");
  });

  it("both columns collapse independently without replacing the workspace", () => {
    const { container } = render(
      <MobileShell items={[]} collapsibleSidebar>
        <nav id="staff-sidebar" className="sidebar">主選單</nav>
        <main className="main">
          <ClientSidebar className="client-panel" label="客戶列表" as="nav">Oracle</ClientSidebar>
          <textarea aria-label="文章" defaultValue="保留編輯內容" />
        </main>
      </MobileShell>,
    );
    const editor = screen.getByRole("textbox", { name: "文章" });
    fireEvent.click(screen.getByRole("button", { name: "收起側邊欄" }));
    fireEvent.click(screen.getByRole("button", { name: "收起客戶欄" }));
    expect(container.querySelector(".shell")?.getAttribute("data-sidebar-collapsed")).toBe("true");
    expect(container.querySelector(".client-panel")?.getAttribute("data-client-collapsed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "展開客戶欄" }));
    expect(screen.getByRole("button", { name: "展開側邊欄" })).toBeTruthy();
    expect(screen.getByRole("textbox", { name: "文章" })).toBe(editor);
  });
});

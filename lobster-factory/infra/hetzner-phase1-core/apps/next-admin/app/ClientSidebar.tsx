"use client";

import { useId, useState, type ReactNode } from "react";
import "./sidebar-collapse.css";

/** Keep the picker mounted so collapsing never discards its search or selection. */
export function ClientSidebar({ children, className, label, as: Tag = "aside" }: {
  children: ReactNode;
  className: "client-rail" | "client-panel";
  label: string;
  as?: "aside" | "nav";
}) {
  const [collapsed, setCollapsed] = useState(false);
  const contentId = useId();
  const action = collapsed ? "展開客戶欄" : "收起客戶欄";
  return (
    <Tag className={`${className} client-sidebar`} aria-label={label} data-client-collapsed={collapsed ? "true" : undefined}>
      <button type="button" className="client-sidebar-toggle" aria-label={action} title={action}
        aria-expanded={!collapsed} aria-controls={contentId} onClick={() => setCollapsed((value) => !value)}>
        <span className="client-sidebar-toggle-label">客戶</span>
        <span aria-hidden="true">{collapsed ? "❯" : "❮"}</span>
      </button>
      <div id={contentId} className="client-sidebar-content">{children}</div>
    </Tag>
  );
}

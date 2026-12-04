import type { ReactNode } from "react";
import { headers } from "next/headers";
import { userKindOf } from "@/lib/tenant-guard";
import { MoneyViewerProvider } from "@/lib/pricing/use-viewer-money";

// Full-window staff pages: no sidebar (operator 2026-11-05: the VectorCraft editor is too small beside it). Login and
// staff tool grants are still middleware.ts's (its matcher covers every path here); the sidebar opens these in a new tab.
// No frame here, so this layout says who is looking (lib/pricing): staff read our cost, a customer session credits.
export default async function FullWindowLayout({ children }: { children: ReactNode }) {
  const viewer = userKindOf(await headers()) === "client" ? "client" : "staff";
  return <MoneyViewerProvider viewer={viewer}>{children}</MoneyViewerProvider>;
}

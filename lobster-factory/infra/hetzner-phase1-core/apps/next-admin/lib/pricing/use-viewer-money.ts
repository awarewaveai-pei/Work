"use client";
// The viewer comes from the frame (ClientContextProvider: a customer session = "client"). No frame around the screen
// = we do not know who is looking = show credits: the cost is shown only when we know the viewer is staff.
import { createContext, createElement, useContext, useMemo, type ReactNode } from "react";
import { useClientContextState } from "@/lib/client-context/use-client-context";
import { capFromInput, capShown, capUnit, viewerBatch, viewerCalls, viewerText, viewerTwd, type MoneyViewer } from "./viewer-money";

// A page that renders outside the frame (app/(full): the full-window editors) is told the viewer by its own layout.
const Viewer = createContext<MoneyViewer | null>(null);
export function MoneyViewerProvider({ viewer, children }: { viewer: MoneyViewer; children: ReactNode }) {
  return createElement(Viewer.Provider, { value: viewer }, children);
}

export function useViewerMoney() {
  const told = useContext(Viewer);
  const viewer: MoneyViewer = told ?? useClientContextState()?.viewer ?? "client";
  return useMemo(() => ({
    viewer,
    /** One cost figure in NT$ -> 「NT$1.3」 (staff) or 「4 點」 (customer). */
    twd: (n: number | string) => viewerTwd(viewer, n),
    /** A sentence carrying NT$ / US$ figures -> the same sentence in credits for a customer. */
    text: (s: string) => viewerText(viewer, s),
    /** calls x one call: a customer reads what the calls are charged one by one. */
    batch: (perCallTwd: number, calls: number, staffTotal: number | string) => viewerBatch(viewer, perCallTwd, calls, staffTotal),
    /** One button, several calls of different prices: the staff label, or the customer's credits call by call. */
    calls: (staffText: string, perCallTwd: readonly number[]) => viewerCalls(viewer, staffText, perCallTwd),
    capShown: (twd: number) => capShown(viewer, twd),
    capFromInput: (typed: number) => capFromInput(viewer, typed),
    capUnit: capUnit(viewer),
  }), [viewer]);
}

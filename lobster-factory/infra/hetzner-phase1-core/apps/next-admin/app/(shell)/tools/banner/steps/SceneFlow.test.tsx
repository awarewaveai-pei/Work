// @vitest-environment jsdom
//
// F1: 「GPT 訂閱生圖」 is the operator's alone. The design door renders BannerStudio without the staff api, so the hook
// gets no probe: the model is never listed and /api/tools/codex-laptop is never called there.

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { INIT, type State } from "../banner-state";
import { SUBSCRIPTION_MODEL, bannerModels } from "../scene-flow";
import { useSceneFlow } from "./SceneFlow";

vi.mock("@/lib/entitlements/use-paid-features", () => ({ usePaidFeatures: () => ({ canUse: () => true, why: () => null }) }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
afterEach(() => { act(() => root?.unmount()); root = null; vi.unstubAllGlobals(); });

async function listedModels(subscriptionOwner?: () => Promise<boolean>): Promise<string[]> {
  let models: string[] = [];
  function Probe() {
    const flow = useSceneFlow({ sRef: { current: INIT as State }, setS: () => {}, kitColors: null, subscriptionOwner });
    models = bannerModels(flow.owner).map((m) => m.value);
    return null;
  }
  root = createRoot(document.createElement("div"));
  await act(async () => { root!.render(<Probe />); });
  return models;
}

describe("banner 「GPT 訂閱生圖」 on a design door", () => {
  it("is not listed and its route is never called without the staff probe", async () => {
    const fetchSpy = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchSpy);
    expect(await listedModels()).not.toContain(SUBSCRIPTION_MODEL);
    expect(fetchSpy.mock.calls.map((c) => String((c as unknown[])[0]))).not.toContainEqual(expect.stringContaining("/api/tools/codex-laptop"));
  });

  it("is listed on the staff page when the probe says the operator is signed in", async () => {
    expect(await listedModels(async () => true)).toContain(SUBSCRIPTION_MODEL);
    act(() => root?.unmount());
    expect(await listedModels(async () => false)).not.toContain(SUBSCRIPTION_MODEL);
  });
});

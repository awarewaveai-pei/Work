// @vitest-environment jsdom
//
// F1/F3: 「GPT 訂閱生圖」 is the operator's alone. Whether she is signed in comes from the server render (owner flag); the
// design door renders BannerStudio without the staff api (owner=false): the model is never listed, and no page ever calls
// /api/tools/codex-laptop to ask.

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

async function listedModels(subscriptionOwner: boolean): Promise<string[]> {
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
  it("is not listed with owner=false and /api/tools/codex-laptop is never called", async () => {
    const fetchSpy = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchSpy);
    expect(await listedModels(false)).not.toContain(SUBSCRIPTION_MODEL);
    expect(fetchSpy.mock.calls.map((c) => String((c as unknown[])[0]))).not.toContainEqual(expect.stringContaining("/api/tools/codex-laptop"));
  });

  it("is listed with owner=true, still without asking /api/tools/codex-laptop", async () => {
    const fetchSpy = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchSpy);
    expect(await listedModels(true)).toContain(SUBSCRIPTION_MODEL);
    expect(fetchSpy.mock.calls.map((c) => String((c as unknown[])[0]))).not.toContainEqual(expect.stringContaining("/api/tools/codex-laptop"));
  });
});

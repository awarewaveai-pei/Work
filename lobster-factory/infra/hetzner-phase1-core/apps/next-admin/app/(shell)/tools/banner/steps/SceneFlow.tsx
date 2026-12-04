"use client";
// R4-D: the React side of scene-flow.ts -- the hook both entries (AI 一鍵設計, 畫面「AI 合成進場景」) hold, the candidate
// count buttons and the candidate grid; a click puts the candidate's 16:9 picture on every size through its own crop
// (R4-H, no outpaint) and the sizes no crop holds get their own priced drawing.
import { usePaidFeatures } from "@/lib/entitlements/use-paid-features";
import { useRef, useState, type Dispatch, type MutableRefObject, type SetStateAction } from "react";
import { DEFAULT_SCENE_COUNT, SCENE_COUNTS } from "../banner-design";
import { presetLabel, selectedSizes, type PresetKey, type State } from "../banner-state";
import { EMPTY_VIEW, SIZE_DRAWING, candidateCalls, candidatesLabel, guardOnDrawn, otherSizesCalls, otherSizesPrice, refineSource, sceneFlow, type FlowView, type OkCell, type OtherSizesMode, type SceneSource } from "../scene-flow";
import { useViewerMoney } from "@/lib/pricing/use-viewer-money";

const modeFromUrl = (): OtherSizesMode =>
  typeof window !== "undefined" && new URLSearchParams(window.location.search).get("otherSizes") === "regenerate" ? "regenerate" : "extend";

export function useSceneFlow(o: { sRef: MutableRefObject<State>; setS: Dispatch<SetStateAction<State>>; kitColors: readonly string[] | null;
  subscriptionOwner: boolean }) {
  const [view, setView] = useState<FlowView>(EMPTY_VIEW);
  const [count, setCount] = useState<number>(DEFAULT_SCENE_COUNT);
  const kit = useRef(o.kitColors);
  kit.current = o.kitColors;
  // a product candidate measures its product (studio.image): an account without it is stopped before its picture is
  // billed (the flow reads this at each draw)
  const { canUse, why } = usePaidFeatures();
  const gate = useRef<() => string | null>(() => null);
  gate.current = () => (canUse("studio.image") ? null : why("studio.image") ?? "studio.image");
  const [flow] = useState(() => sceneFlow({ current: () => o.sRef.current, apply: o.setS, view: setView, check: (st) => guardOnDrawn(st, kit.current),
    blocked: () => gate.current() }));
  const [mode] = useState(modeFromUrl);
  // 「GPT 訂閱生圖」 is the operator's own: true only from the staff page's server render (BannerStudioStaff.tsx), so a
  // design door never lists it (the server refuses everyone but her too)
  const owner = o.subscriptionOwner;
  const busy = view.cells.some((c) => c.state === "wait") || Object.values(view.sizeJobs).includes(SIZE_DRAWING);
  // why a product candidate cannot be drawn on this account (null = it can): AI 一鍵設計 checks it before its paid design call
  return { ...flow, view, count, setCount, busy, mode, owner, compositeBlocked: gate.current() };
}
export type SceneFlowHandle = ReturnType<typeof useSceneFlow>;

/** 候選張數 buttons, each with its price (scene-flow.ts candidatesLabel). */
export function SceneCountRow({ flow, label }: { flow: SceneFlowHandle; label: (n: number) => string }) {
  const money = useViewerMoney();
  return (
    <div style={{ display: "flex", gap: 4, flexWrap: "wrap", alignItems: "center" }} data-testid="banner-scene-count">
      <span style={{ fontSize: 12, minWidth: 56 }}>候選張數</span>
      {SCENE_COUNTS.map((n) => (
        <button key={n} type="button" className={flow.count === n ? "btn btn-primary" : "btn btn-ghost"}
          style={{ fontSize: 11, padding: "2px 7px", lineHeight: 1.3 }} onClick={() => flow.setCount(n)} data-testid={`banner-scene-count-${n}`}>
          {n} 張<span style={{ opacity: 0.75, marginLeft: 4 }}>{money.text(label(n))}</span>
        </button>
      ))}
    </div>
  );
}

/** R4-L 對話調整: one sentence under the picked candidate redraws it as a NEW candidate (the old ones stay, free to click
 *  back). The button is priced on the model picked now (a subscription picture: 訂閱，0 元). */
function RefineBox({ flow, s, cell, src }: { flow: SceneFlowHandle; s: State; cell: OkCell; src: SceneSource }) {
  const money = useViewerMoney();
  const [line, setLine] = useState("");
  const from = refineSource(src, cell, s), off = flow.busy || s.generating;
  const send = () => { if (!off && line.trim()) void flow.refine(cell, line, from).then((ok) => { if (ok) setLine(""); }); };
  return (
    <div style={{ display: "flex", gap: 6, alignItems: "center" }} data-testid="banner-scene-refine">
      <input className="form-input" style={{ flex: 1, fontSize: 12 }} value={line} placeholder="對選中的這張說一句，例：光線暖一點、商品再大一點"
        onChange={(e) => setLine(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) send(); }} data-testid="banner-scene-refine-input" />
      <button type="button" className="btn btn-primary" style={{ fontSize: 12, whiteSpace: "nowrap" }} disabled={off || !line.trim()} onClick={send} data-testid="banner-scene-refine-send">
        {`送出（${money.calls(candidatesLabel(from.model, !!from.product), candidateCalls(from.model, !!from.product))}）`}
      </button>
    </div>
  );
}

/** The candidates (16:9 pictures): a click (free) puts one on every picked size -- with a product through each size's
 *  own crop around the measured product; sizes no crop holds get their own priced drawing. */
export function ScenePicker({ flow, s }: { flow: SceneFlowHandle; s: State }) {
  const money = useViewerMoney();
  const { cells, picked, sizeJobs, src } = flow.view;
  if (!cells.length || !src) return null;
  const pickedCell = picked === null ? undefined : cells[picked];
  const own = flow.leftOf(s, pickedCell);
  const added = flow.addedOf(s, pickedCell);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4 }} data-testid="banner-scenes">
      <p className="form-hint" style={{ margin: 0 }}>{src.product
        ? "點一張套用到所有尺寸（免費；商品位置已量好，每個尺寸從這張 16:9 圖裁出自己的範圍；文字仍可編輯，背景可在預覽上拖動、縮放）。"
        : "點一張當背景（免費；每個尺寸都用它裁切）。"}</p>
      <div style={{ display: "grid", gridTemplateColumns: `repeat(${Math.min(cells.length, 3)}, minmax(0, 1fr))`, gap: 6 }}>
        {cells.map((c, i) => c.state === "ok" ? (
          <button key={i} type="button" className="choice-card" aria-pressed={picked === i} data-testid={`banner-scene-${i}`} disabled={flow.busy || s.generating}
            onClick={() => void flow.pick(i, c)} style={{ padding: 2 }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={c.image} alt={`場景 ${i + 1}`} style={{ display: "block", width: "100%", aspectRatio: "16 / 9", objectFit: "contain", background: "var(--card-bg)", borderRadius: 4 }} />
          </button>
        ) : (
          <div key={i} className="choice-card" data-testid={`banner-scene-${i}`} title={c.state === "err" ? c.code : undefined}
            style={{ fontSize: 11, aspectRatio: "16 / 9", display: "flex", alignItems: "center", justifyContent: "center", textAlign: "center",
            ...(c.state === "err" ? { color: "var(--badge-red-text)" } : {}) }}>
            {c.state === "wait" ? "生成中…" : money.text(c.error ?? "")}
          </div>
        ))}
      </div>
      {pickedCell?.state === "ok" && <RefineBox flow={flow} s={s} cell={pickedCell} src={src} />}
      {pickedCell?.state === "ok" && added.length > 0 && (
        <button type="button" className="btn btn-primary" style={{ alignSelf: "flex-start", fontSize: 12 }} disabled={flow.busy || s.generating}
          onClick={() => void flow.placeAdded(pickedCell)} data-testid="banner-scene-place-added">
          {`新加的 ${added.map(presetLabel).join("、")} 也套用這張（免費）`}
        </button>
      )}
      {pickedCell?.state === "ok" && own.length > 0 && (
        <>
          <p className="form-hint" style={{ margin: 0 }}>這張底圖裁不進：{own.map(presetLabel).join("、")}（暫用底圖置中）。</p>
          <button type="button" className="btn btn-ghost" style={{ alignSelf: "flex-start", fontSize: 12 }} disabled={flow.busy || s.generating}
            onClick={() => void flow.drawOthers(pickedCell, src, flow.mode)} data-testid="banner-scene-other-sizes">
            {`另外畫這 ${own.length} 個尺寸（${money.calls(otherSizesPrice(own.length, src.model, flow.mode), otherSizesCalls(own.length, src.model, flow.mode))}）`}
          </button>
        </>
      )}
      {Object.entries(sizeJobs).map(([k, msg]) => (
        <p key={k} className="form-hint" data-testid={`banner-scene-size-${k}`} style={{ margin: 0, ...(msg === SIZE_DRAWING ? {} : { color: "var(--badge-red-text)" }) }}>
          {presetLabel(k as PresetKey)}：{msg === SIZE_DRAWING ? "以選中的圖延伸成這個尺寸的比例中…"
            : money.text(selectedSizes(s).includes(k as PresetKey) ? `${msg}；這個尺寸暫用主尺寸的圖裁切` : msg)}
        </p>
      ))}
    </div>
  );
}

"use client";
// R4-D: the React side of scene-flow.ts -- the hook both entries (AI 一鍵設計, 畫面「AI 合成進場景」) hold, the candidate
// count buttons and the candidate grid with the priced 「套用到所有尺寸」 button (R4-E) and, for sizes it cannot crop, their
// own priced drawing.
import { usePaidFeatures } from "@/lib/entitlements/use-paid-features";
import { useRef, useState, type Dispatch, type MutableRefObject, type SetStateAction } from "react";
import { DEFAULT_SCENE_COUNT, SCENE_COUNTS, ntdLabel } from "../banner-design";
import { PRESETS, mainOf, presetLabel, selectedSizes, type PresetKey, type State } from "../banner-state";
import {
  EMPTY_VIEW, SIZE_DRAWING, applyAllLabel, applySizesOf, guardOnDrawn, leftSizesOf, otherSizesNtd, sceneFlow, type FlowView, type OtherSizesMode,
} from "../scene-flow";

const modeFromUrl = (): OtherSizesMode =>
  typeof window !== "undefined" && new URLSearchParams(window.location.search).get("otherSizes") === "regenerate" ? "regenerate" : "extend";

export function useSceneFlow(o: { sRef: MutableRefObject<State>; setS: Dispatch<SetStateAction<State>>; kitColors: readonly string[] | null }) {
  const [view, setView] = useState<FlowView>(EMPTY_VIEW);
  const [count, setCount] = useState<number>(DEFAULT_SCENE_COUNT);
  const kit = useRef(o.kitColors);
  kit.current = o.kitColors;
  const [flow] = useState(() => sceneFlow({ current: () => o.sRef.current, apply: o.setS, view: setView, check: (st) => guardOnDrawn(st, kit.current) }));
  const [mode] = useState(modeFromUrl);
  const busy = view.applying || view.cells.some((c) => c.state === "wait") || Object.values(view.sizeJobs).includes(SIZE_DRAWING);
  return { ...flow, view, count, setCount, busy, mode };
}
export type SceneFlowHandle = ReturnType<typeof useSceneFlow>;

/** 候選張數 buttons, each with its price. */
export function SceneCountRow({ flow, eachNtd }: { flow: SceneFlowHandle; eachNtd: number }) {
  return (
    <div style={{ display: "flex", gap: 4, flexWrap: "wrap", alignItems: "center" }} data-testid="banner-scene-count">
      <span style={{ fontSize: 12, minWidth: 56 }}>候選張數</span>
      {SCENE_COUNTS.map((n) => (
        <button key={n} type="button" className={flow.count === n ? "btn btn-primary" : "btn btn-ghost"}
          style={{ fontSize: 11, padding: "2px 7px", lineHeight: 1.3 }} onClick={() => flow.setCount(n)} data-testid={`banner-scene-count-${n}`}>
          {n} 張<span style={{ opacity: 0.75, marginLeft: 4 }}>{ntdLabel(n * eachNtd)}</span>
        </button>
      ))}
    </div>
  );
}

/** The candidates: a click previews one (free); 「套用到所有尺寸」 (priced) frames one master for every size; sizes it
 *  cannot crop get their own priced drawing. */
export function ScenePicker({ flow, s }: { flow: SceneFlowHandle; s: State }) {
  const { canUse, why } = usePaidFeatures();
  const { cells, picked, sizeJobs, src, applying, applied, left, note } = flow.view;
  if (!cells.length || !src) return null;
  const main = PRESETS[mainOf(s).preset];
  const pickedCell = picked === null ? undefined : cells[picked];
  const applyTo = applySizesOf(s, pickedCell, applied);
  const isApplied = !!applied && pickedCell?.state === "ok" && applied.cell === pickedCell.image;
  const own = leftSizesOf(s, pickedCell, applied, left);
  // 「套用到所有尺寸」 measures (studio.image) and may outpaint (studio.fill: the master when nothing was framed on this
  // picture yet, 9:16's column when it has none). An account without one of them is stopped HERE, before the measure is
  // billed and the outpaint refused (403) -- worker RISK, 2026-11-29.
  const paid = pickedCell?.state === "ok" ? flow.paidOf(pickedCell.image) : null;
  const fills = !paid?.frame || (applyTo.includes("r9x16") && !paid.own.r9x16);
  const blockedBy = !canUse("studio.image") ? "studio.image" : fills && !canUse("studio.fill") ? "studio.fill" : null;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4 }} data-testid="banner-scenes">
      <p className="form-hint" style={{ margin: 0 }}>{src.product
        ? "點一張預覽（免費；商品已合成在 16:9 場景裡，文字仍可編輯）。滿意再按「套用到所有尺寸」：先量出商品真正的位置，同一張底圖裁成每個尺寸，之後每個尺寸都能在預覽上拖動、縮放背景。"
        : "點一張當背景（免費；每個尺寸都用它裁切）。"}</p>
      <div style={{ display: "grid", gridTemplateColumns: `repeat(${cells.length}, minmax(0, 1fr))`, gap: 6 }}>
        {cells.map((c, i) => c.state === "ok" ? (
          <button key={i} type="button" className="choice-card" aria-pressed={picked === i} data-testid={`banner-scene-${i}`} disabled={flow.busy || s.generating}
            onClick={() => void flow.pick(i, c)} style={{ padding: 2 }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={c.image} alt={`場景 ${i + 1}`} style={{ display: "block", width: "100%", aspectRatio: c.product ? "16 / 9" : `${main.w} / ${main.h}`, objectFit: "cover", borderRadius: 4 }} />
          </button>
        ) : (
          <div key={i} className="choice-card" data-testid={`banner-scene-${i}`} style={{ fontSize: 11, minHeight: 60, display: "flex", alignItems: "center", justifyContent: "center", textAlign: "center",
            ...(c.state === "err" ? { color: "var(--badge-red-text)" } : {}) }}>
            {c.state === "wait" ? "生成中…" : c.error}
          </div>
        ))}
      </div>
      {pickedCell?.state === "ok" && applyTo.length > 0 && (
        <button type="button" className="btn btn-primary" style={{ alignSelf: "flex-start", fontSize: 12 }} disabled={flow.busy || s.generating || !!blockedBy}
          title={blockedBy ? why(blockedBy) : undefined} onClick={() => void flow.applyAll(pickedCell)} data-testid="banner-scene-apply-all">
          {applying ? "量商品、擴圖、套用中…" : applyAllLabel(applyTo, paid)}
        </button>
      )}
      {isApplied && <p className="form-hint" style={{ margin: 0 }} data-testid="banner-scene-applied">已套用：每個尺寸用同一張底圖，各自的位置可在預覽上拖動、滾輪縮放。</p>}
      {note && <p className="form-hint" style={{ margin: 0, color: "var(--badge-red-text)" }} data-testid="banner-scene-note">{note}</p>}
      {pickedCell?.state === "ok" && own.length > 0 && (
        <>
          <p className="form-hint" style={{ margin: 0 }}>這張底圖裁不進：{own.map(presetLabel).join("、")}（暫用底圖置中）。</p>
          <button type="button" className="btn btn-ghost" style={{ alignSelf: "flex-start", fontSize: 12 }} disabled={flow.busy || s.generating}
            onClick={() => void flow.drawOthers(pickedCell, src, flow.mode, own)} data-testid="banner-scene-other-sizes">
            {`另外畫這 ${own.length} 個尺寸（${ntdLabel(otherSizesNtd(own.length, src.model, flow.mode))}）`}
          </button>
        </>
      )}
      {Object.entries(sizeJobs).map(([k, msg]) => (
        <p key={k} className="form-hint" data-testid={`banner-scene-size-${k}`} style={{ margin: 0, ...(msg === SIZE_DRAWING ? {} : { color: "var(--badge-red-text)" }) }}>
          {presetLabel(k as PresetKey)}：{msg === SIZE_DRAWING ? "以選中的圖延伸成這個尺寸的比例中…"
            : selectedSizes(s).includes(k as PresetKey) ? `${msg}；這個尺寸暫用主尺寸的圖裁切` : msg}
        </p>
      ))}
    </div>
  );
}

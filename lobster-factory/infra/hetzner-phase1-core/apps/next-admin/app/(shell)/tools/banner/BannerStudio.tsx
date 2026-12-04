"use client";

import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { useCanvasReturn } from "@/components/tools/useCanvasReturn";
import { BANNER_RETURN_TOOL, applyBannerCanvasReturn } from "./banner-canvas-return";
import { renderBannerLayers, type ElemBox, type ElemKey, type TypeSizes } from "./banner-layers";
import { STACK_KEYS } from "./banner-layout";
import { clampField } from "./field-ranges";
import { useBrandKit } from "./kit/useBrandKit";
import { useSceneFlow } from "./steps/SceneFlow";
import {
  BANNER_FONTS_CSS, INIT, PRESETS, RATIO_PRESET, TEMPLATES, applyLayout, canClear, clearDesign, clearSizeTweak, editShown, editingSizeOf, enterSize, isUntouched, leaveSize,
  presetLabel, pushHistory, restoreSnapshot, selectedSizes, templatePatch, variantOf,
  type BannerStaffApi, type PresetKey, type State,
} from "./banner-state";
import { thumbOf } from "./steps/export-files";
import { stepRef, stepsFor, type StepSlot } from "./steps/order";
import StepStart from "./steps/StepStart";
import StepAi from "./steps/StepAi";
import StepTemplate from "./steps/StepTemplate";
import StepSize from "./steps/StepSize";
import StepText from "./steps/StepText";
import StepCanvas from "./steps/StepCanvas";
import StepMarketing from "./steps/StepMarketing";
import StepStyle from "./steps/StepStyle";
import StepExport from "./steps/StepExport";
import { useViewerMoney } from "@/lib/pricing/use-viewer-money";


// ---------------------------------------------------------------------------
// Canvas export — single source of truth (preview renders this too). The drawing lives in banner-layers.ts as one
// canvas per part; the PNG draws the same parts on one canvas (flat), the PSD / SVG keep them apart (text stays editable).
// ---------------------------------------------------------------------------

/** The preview: the flat PNG plus where each element landed (hit-testing for dragging). */
async function renderPreview(state: State): Promise<{ url: string; boxes: Partial<Record<ElemKey, ElemBox>>; type: TypeSizes; textTravel: number }> {
  const doc = await renderBannerLayers(state, PRESETS[state.preset], { flat: true });
  return { url: doc.layers[0].canvas.toDataURL("image/png"), boxes: doc.boxes, type: doc.type, textTravel: doc.textTravel };
}
/** Topmost first: what a click on the preview grabs. */
const HIT_ORDER: readonly ElemKey[] = ["badge", "logo", "cta", "trust", "price", "subtext", "headline", "product"];
/** Snap lines (shares of the canvas): centre and thirds. */
const SNAP_AT = [1 / 3, 0.5, 2 / 3];
const SNAP_DIST = 0.015;
const snap = (v: number) => {
  const hit = SNAP_AT.find((a) => Math.abs(v - a) < SNAP_DIST);
  return hit === undefined ? { v, line: null } : { v: hit, line: hit };
};

/** Narrow layout only: the size strip is a fixed band. Wide layout: the column is one window-high sticky box, the strip takes what the preview card leaves. */
const STRIP_H = 132;
/** Wide + several sizes: the preview card's share of the column (fixed, whatever the canvas ratio). */
const PREVIEW_SHARE = "58%";

/** Two columns need preview basis 520 + gap 24 + controls basis 340. Measured on the page container itself (the sidebar and padding are already out of it), never the window. */
const TWO_COL_MIN_PX = 884;
/** Sticky two-column layout only when the container fits both columns; narrower, the preview sits above the controls. */
function useWide(ref: React.RefObject<HTMLElement | null>): boolean {
  const [wide, setWide] = useState(true);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWide(el.clientWidth >= TWO_COL_MIN_PX));
    ro.observe(el);
    setWide(el.clientWidth >= TWO_COL_MIN_PX);
    return () => ro.disconnect();
  }, [ref]);
  return wide;
}

export default function BannerStudio({ staff }: { staff?: BannerStaffApi }) {
  const money = useViewerMoney();
  const [s, setS]         = useState<State>(INIT);
  // 傳回 (C8.3): decide from the latest render and place the image at once (the dock waits ~2 s for the ack).
  const sRef = useRef(s);
  sRef.current = s;
  // dragging the background picture on the preview (pointer start + the offsets then); while set the preview renders at once
  const bgDragRef = useRef<{ x: number; y: number; bx: number; by: number; w: number; h: number } | null>(null);
  // C4: an element being dragged (pointer start, its centre then as a canvas share, the preview's on-screen size)
  const elemDragRef = useRef<{ key: ElemKey; x: number; y: number; cx: number; cy: number; w: number; h: number } | null>(null);
  // R4-J: Shift + drag on a word of the automatic stack = the whole group up / down (sets textPos; pointer start, textPos
  // then, the preview's on-screen height, the stack's travel in canvas px)
  const textDragRef = useRef<{ y: number; v: number; h: number; travel: number } | null>(null);
  const textTravelRef = useRef(0);
  const [previewBoxes, setPreviewBoxes] = useState<Partial<Record<ElemKey, ElemBox>>>({});
  const [drawnType, setDrawnType] = useState<TypeSizes | null>(null);
  const [guides, setGuides] = useState<{ key: ElemKey; v: number | null; h: number | null } | null>(null);
  const [hoverHit, setHoverHit] = useState<ElemKey | null>(null);
  const previewImgRef = useRef<HTMLImageElement>(null);
  useCanvasReturn(BANNER_RETURN_TOOL, (slot, image) => {
    if (!applyBannerCanvasReturn(sRef.current, slot, image)) return false;
    setS((prev) => applyBannerCanvasReturn(prev, slot, image) ?? prev);
    return true;
  });
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  // self-hosted fonts: one stylesheet; each finished font load re-renders the preview (the first draw may be a fallback)
  const [fontEpoch, setFontEpoch] = useState(0);
  useEffect(() => {
    if (!document.querySelector(`link[href="${BANNER_FONTS_CSS}"]`)) {
      const link = document.createElement("link");
      link.rel = "stylesheet"; link.href = BANNER_FONTS_CSS;
      link.onload = () => setFontEpoch((e) => e + 1);
      document.head.appendChild(link);
    }
    const bump = () => setFontEpoch((e) => e + 1);
    document.fonts?.addEventListener?.("loadingdone", bump);
    return () => document.fonts?.removeEventListener?.("loadingdone", bump);
  }, []);

  const set = useCallback(<K extends keyof State>(key: K, val: State[K]) =>
    setS((prev) => ({ ...editShown(prev, { [key]: val } as Partial<State>), saved: key === "saved" ? (val as boolean) : false, error: null }))
  , []);

  const p        = PRESETS[s.preset];

  // Live preview renders the REAL exportToPng output (single source of truth — preview
  // always matches the downloaded PNG). Debounced so typing stays smooth; images are cached.
  useEffect(() => {
    let cancelled = false;
    const t = setTimeout(() => {
      renderPreview(s).then(({ url, boxes, type, textTravel }) => {
        if (!cancelled) { setPreviewUrl(url); setPreviewBoxes(boxes); setDrawnType(type); textTravelRef.current = textTravel; }
      }).catch(() => { /* mid-edit, ignore */ });
    }, bgDragRef.current || elemDragRef.current || textDragRef.current ? 16 : 220);
    return () => { cancelled = true; clearTimeout(t); };
  }, [s, fontEpoch]);

  // Card R3: opened from the video editor or a site's intro setting (/tools/banner?ratio=16:9&title=...&template=opener-center
  // &org=<uuid>): that video's shape, its title as the headline, the opener layout, and the organization 存到我的設計 saves
  // into (staff work for a customer; the designs route checks access). Read once; unknown values are ignored.
  const [saveOrg, setSaveOrg] = useState<string | null>(null);
  const [saveOrgName, setSaveOrgName] = useState<string | null>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const wide = useWide(rowRef);
  // C8: the brand kit of the organization this banner is saved for (null = own / default organization)
  const brand = useBrandKit(saveOrg);
  // R4-D: ONE scene flow for both entries (AI 一鍵設計, 畫面「AI 合成進場景」): one lane, newest pick wins across them
  const sceneFlow = useSceneFlow({ sRef, setS, kitColors: brand.kit?.colors.length ? brand.kit.colors : null, subscriptionOwner: staff?.subscriptionOwner === true });
  const saveOrgRef = useRef(saveOrg);
  saveOrgRef.current = saveOrg;
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const org = q.get("org") ?? "";
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(org)) setSaveOrg(org);
    const preset = RATIO_PRESET[q.get("ratio") ?? ""], title = (q.get("title") ?? "").trim().slice(0, 80);
    const t = TEMPLATES.find((x) => x.group === "opener" && x.key === q.get("template"));
    if (!preset && !title && !t) return;
    setS((prev) => ({ ...(t ? applyLayout(prev, templatePatch(t, preset ?? prev.preset)) : prev), ...(preset ? { preset } : {}), ...(title ? { headline: title } : {}) }));
  }, []);

  // ── undo / redo (Banner's whole design is ONE serializable State; unchanged image
  //    strings are shared by reference across snapshots, so history is memory-cheap) ──
  const historyRef  = useRef<State[]>([INIT]);
  const histIdxRef  = useRef(0);
  const restoringRef = useRef(false);
  const [, bumpHist] = useState(0);
  const record = useCallback((st: State, oneClick = false) => {
    const r = pushHistory(historyRef.current, histIdxRef.current, st, oneClick);
    if (r.hist === historyRef.current) return;
    historyRef.current = r.hist;
    histIdxRef.current = r.idx;
    bumpHist((v) => v + 1);
  }, []);
  // typing is recorded 500 ms after it stops; a one-click change goes through commitHistoryNow so the step before it is
  // never lost to that pending timer, and both steps compare everything visible (undo must always return)
  useEffect(() => {
    if (restoringRef.current) { restoringRef.current = false; return; }
    const t = setTimeout(() => record(s), 500);
    return () => clearTimeout(t);
  }, [s, record]);
  const commitHistoryNow = useCallback((next: State) => {
    record(sRef.current, true);
    record(next, true);
    setS(next);
  }, [record]);
  const undo = useCallback(() => {
    if (histIdxRef.current <= 0) return;
    histIdxRef.current -= 1;
    restoringRef.current = true;
    const snap = historyRef.current[histIdxRef.current];
    setS((prev) => restoreSnapshot(snap, prev));
    bumpHist((v) => v + 1);
  }, []);
  const redo = useCallback(() => {
    if (histIdxRef.current >= historyRef.current.length - 1) return;
    histIdxRef.current += 1;
    restoringRef.current = true;
    const snap = historyRef.current[histIdxRef.current];
    setS((prev) => restoreSnapshot(snap, prev));
    bumpHist((v) => v + 1);
  }, []);
  const canUndo = histIdxRef.current > 0;
  const canRedo = histIdxRef.current < historyRef.current.length - 1;

  // ── C5: the picked sizes' thumbnails (the strip under the preview) ──
  const [thumbs, setThumbs] = useState<Partial<Record<PresetKey, string>>>({});
  useEffect(() => {
    const sel = selectedSizes(s);
    if (sel.length < 2) { setThumbs({}); return; }
    let cancelled = false;
    const t = setTimeout(async () => {
      const out: Partial<Record<PresetKey, string>> = {};
      for (const k of sel) {
        try { out[k] = await thumbOf(variantOf(s, k)); } catch { /* mid-edit */ }
        if (cancelled) return;
      }
      setThumbs(out);
    }, 600);
    return () => { cancelled = true; clearTimeout(t); };
  }, [s, fontEpoch]);
  const picked = selectedSizes(s);
  const multi = picked.length > 1;
  const editing = editingSizeOf(s);

  // the background picture is placed on the preview: drag = move, Ctrl/⌘ + wheel or a trackpad pinch (ctrlKey) = zoom.
  // A plain wheel scrolls the page. Non-passive so the zoom gesture does not also zoom the browser page.
  const bgMovable = (s.bgMode === "upload" || s.bgMode === "ai") && !!s.bgImage;
  useEffect(() => {
    const el = previewImgRef.current;
    if (!el || !bgMovable) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      setS((prev) => ({ ...editShown(prev, { bgImgScale: clampField("bgImgScale", prev.bgImgScale * Math.exp(-e.deltaY * 0.0015)) ?? prev.bgImgScale }), saved: false, error: null }));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [bgMovable, previewUrl]);
  const clampOff = (v: number) => Math.max(-1.5, Math.min(1.5, v));
  /** The element under a point of the preview (canvas pixels), topmost first. */
  const hitAt = (e: React.PointerEvent<HTMLImageElement>): ElemKey | null => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * p.w, y = ((e.clientY - r.top) / r.height) * p.h;
    return HIT_ORDER.find((k) => { const b = previewBoxes[k]; return !!b && x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h; }) ?? null;
  };
  const endDrag = () => { bgDragRef.current = null; elemDragRef.current = null; textDragRef.current = null; setGuides(null); };
  const hasPositions = Object.keys(s.positions).length > 0;
  // C13: nothing designed yet (no words, pictures, button, badge or logo) -> a line of guidance instead of an empty canvas
  const blank = isUntouched(s) && !s.designing;
  // preview card height never follows the canvas ratio: wide = fixed share of the window-high column (all of it for one size); narrow = 60vh
  const previewCardH = wide ? (multi ? PREVIEW_SHARE : "100%") : "60vh";
  // 清除設計: the cleared state itself, so the note shows until the next change (or 復原)
  const [cleared, setCleared] = useState<State | null>(null);
  const busy = s.generating || s.designing || s.productRemoving || s.saving || s.copyGenerating;
  const ctx = { s, set, setS };
  const renderStep = (slot: StepSlot) => {
    switch (slot.key) {
      case "start": return staff && <StepStart slot={slot} setS={setS} staff={staff} brand={brand} saveOrg={saveOrg} setSaveOrg={setSaveOrg}
        saveOrgName={saveOrgName} setSaveOrgName={setSaveOrgName} />;
      case "ai": return staff && <StepAi slot={slot} {...ctx} flow={sceneFlow} sRef={sRef} staff={staff} brand={brand} saveOrg={saveOrg} saveOrgRef={saveOrgRef} />;
      case "template": return <StepTemplate slot={slot} {...ctx} />;
      case "size": return <StepSize slot={slot} {...ctx} />;
      case "text": return <StepText slot={slot} {...ctx} drawnType={drawnType} />;
      case "canvas": return <StepCanvas slot={slot} {...ctx} flow={sceneFlow} />;
      case "marketing": return <StepMarketing slot={slot} {...ctx} />;
      case "style": return <StepStyle slot={slot} {...ctx} sRef={sRef} brand={brand} drawnType={drawnType} />;
      case "export": return <StepExport slot={slot} {...ctx} saveOrg={saveOrg} />;
    }
  };

  return (
    <div className="page">
      {s.error && (
        <div className="form-message" style={{ marginBottom: 16, color: "var(--badge-red-text)" }}>
          ⚠ {money.text(s.error)}
        </div>
      )}

      <div ref={rowRef} style={{ display: "flex", gap: 24, alignItems: "flex-start", flexWrap: "wrap" }}>

        {/* ── Controls (right side) ── */}
        <div style={{ order: 2, flex: "1 1 340px", maxWidth: wide ? 420 : "100%", minWidth: 0,
          display: "flex", flexDirection: "column", gap: 16 }}>

          {stepsFor(!!staff).map((slot) => <Fragment key={slot.key}>{renderStep(slot)}</Fragment>)}

        </div>

        {/* ── Preview (left side, sticky) ── */}
        <div style={{
          order: 1, flex: "1.7 1 520px", minWidth: 0,
          ...(wide ? { position: "sticky" as const, top: 16, alignSelf: "flex-start", height: "calc(100vh - 32px)",
            display: "flex", flexDirection: "column", gap: 16 } : {}),
        }}>

          {/* Preview */}
          <div className="card" style={{ margin: 0, height: previewCardH, flex: wide ? (multi ? "0 0 auto" : 1) : undefined,
            boxSizing: "border-box", display: "flex", flexDirection: "column", minHeight: 0 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12, flexShrink: 0 }}>
              <h2 style={{ fontSize: 15, margin: 0 }}>
                預覽 · {presetLabel(s.preset)}
                <span style={{ fontWeight: 400, opacity: 0.6, fontSize: 12, marginLeft: 6 }}>{p.w}×{p.h}</span>
              </h2>
              <div style={{ display: "flex", gap: 4 }}>
                <button className="btn btn-ghost" style={{ fontSize: 13, padding: "2px 9px" }}
                  disabled={!canUndo} onClick={undo} title="復原">↩ 復原</button>
                <button className="btn btn-ghost" style={{ fontSize: 13, padding: "2px 9px" }}
                  disabled={!canRedo} onClick={redo} title="重做">↪ 重做</button>
                <button className="btn btn-ghost" style={{ fontSize: 13, padding: "2px 9px" }} data-testid="banner-clear"
                  disabled={busy || !canClear(s)} title="回到空白設計（保留客戶與已選尺寸）"
                  onClick={() => { const next = clearDesign(s); setCleared(next); commitHistoryNow(next); }}>清除設計</button>
                {hasPositions && (
                  <button className="btn btn-ghost" style={{ fontSize: 13, padding: "2px 9px" }} data-testid="banner-auto-layout"
                    onClick={() => setS((prev) => ({ ...editShown(prev, { positions: {} }), saved: false, error: null }))}>回到自動排版</button>
                )}
              </div>
            </div>
            {/* the card's free area is the size box (cq units): the canvas scales to fit it, centred */}
            <div style={{ flex: 1, minHeight: 0, containerType: "size", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <div style={{
              display: blank ? "block" : "inline-block", maxWidth: "100%", maxHeight: "100%", minHeight: previewUrl || blank ? undefined : 240,
              position: "relative", borderRadius: 6, overflow: "hidden",
              background: "var(--chip-surface)",
            }}>
              {blank && (
                <div data-testid="banner-empty-hint" style={{
                  width: 720, maxWidth: "100%", aspectRatio: `${p.w} / ${p.h}`, maxHeight: "100cqh", minHeight: 160,
                  display: "flex", alignItems: "center", justifyContent: "center", textAlign: "center", padding: 16,
                  border: "1px dashed var(--border)", borderRadius: 6, color: "var(--text-muted)", fontSize: 14,
                }}>
                  {staff ? `先在${stepRef("ai", true)}輸入主題，再按 ✨ AI 一鍵設計` : `先在${stepRef("text", false)}輸入標題，或在${stepRef("canvas", false)}放背景與產品圖`}
                </div>
              )}
              {previewUrl && !blank && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={previewUrl} alt="banner preview" ref={previewImgRef} draggable={false} data-testid="banner-preview"
                  onPointerDown={(e) => {
                    if (e.button !== 0) return;
                    const r = e.currentTarget.getBoundingClientRect();
                    const key = hitAt(e);
                    if (key && e.shiftKey && (STACK_KEYS as readonly ElemKey[]).includes(key) && !s.positions[key]) {
                      // R4-J: a word of the automatic stack with Shift: the whole text group, vertically only
                      textDragRef.current = { y: e.clientY, v: s.textPos, h: r.height, travel: textTravelRef.current };
                      setGuides({ key, v: null, h: null });
                    } else if (key) {
                      // an element: drag it (its box centre, snapping to the centre / thirds lines)
                      const b = previewBoxes[key]!;
                      elemDragRef.current = { key, x: e.clientX, y: e.clientY, cx: (b.x + b.w / 2) / p.w, cy: (b.y + b.h / 2) / p.h, w: r.width, h: r.height };
                      setGuides({ key, v: null, h: null });
                    } else if (bgMovable) {
                      bgDragRef.current = { x: e.clientX, y: e.clientY, bx: s.bgImgX, by: s.bgImgY, w: r.width, h: r.height };
                    } else return;
                    e.currentTarget.setPointerCapture(e.pointerId);
                    e.preventDefault();
                  }}
                  onPointerMove={(e) => {
                    const td = textDragRef.current;
                    if (td) {
                      if (td.travel <= 0) return;   // the stack fills its band: nowhere to move
                      const v = Math.max(0, Math.min(1, td.v + ((e.clientY - td.y) / td.h) * p.h / td.travel));
                      setS((prev) => ({ ...editShown(prev, { textPos: Math.round(v * 100) / 100 }), saved: false, error: null }));
                      return;
                    }
                    const el = elemDragRef.current;
                    if (el) {
                      const x = snap(Math.max(0, Math.min(1, el.cx + (e.clientX - el.x) / el.w)));
                      const y = snap(Math.max(0, Math.min(1, el.cy + (e.clientY - el.y) / el.h)));
                      setGuides({ key: el.key, v: x.line, h: y.line });
                      setS((prev) => ({ ...editShown(prev, { positions: { ...prev.positions, [el.key]: { x: x.v, y: y.v } } }), saved: false, error: null }));
                      return;
                    }
                    const d = bgDragRef.current;
                    if (!d) { setHoverHit(hitAt(e)); return; }
                    setS((prev) => ({ ...editShown(prev, { bgImgX: clampOff(d.bx + (e.clientX - d.x) / d.w), bgImgY: clampOff(d.by + (e.clientY - d.y) / d.h) }), saved: false, error: null }));
                  }}
                  onPointerUp={endDrag}
                  onPointerCancel={endDrag}
                  onPointerLeave={() => setHoverHit(null)}
                  style={{ display: "block", maxHeight: "100cqh", maxWidth: "100cqw", width: "auto", height: "auto",
                    cursor: hoverHit || guides ? "move" : bgMovable ? "grab" : undefined, touchAction: "none" }} />
              )}
              {previewUrl && !blank && guides && (
                // C4 drag guides: a 10% grid, the thirds, the centre; the line the element snapped to and its box highlighted
                <svg viewBox={`0 0 ${p.w} ${p.h}`} preserveAspectRatio="none" data-testid="banner-drag-guides"
                  style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none" }}>
                  {Array.from({ length: 9 }, (_, i) => (i + 1) / 10).map((f) => (
                    <g key={f} stroke="rgba(255,255,255,0.18)" strokeWidth={p.w / 900}>
                      <line x1={f * p.w} y1={0} x2={f * p.w} y2={p.h} /><line x1={0} y1={f * p.h} x2={p.w} y2={f * p.h} />
                    </g>
                  ))}
                  {SNAP_AT.map((f) => (
                    <g key={`s${f}`} stroke="rgba(255,255,255,0.5)" strokeWidth={p.w / 600} strokeDasharray={`${p.w / 120} ${p.w / 160}`}>
                      <line x1={f * p.w} y1={0} x2={f * p.w} y2={p.h} /><line x1={0} y1={f * p.h} x2={p.w} y2={f * p.h} />
                    </g>
                  ))}
                  <g stroke="var(--accent)" strokeWidth={p.w / 300}>
                    {guides.v !== null && <line x1={guides.v * p.w} y1={0} x2={guides.v * p.w} y2={p.h} />}
                    {guides.h !== null && <line x1={0} y1={guides.h * p.h} x2={p.w} y2={guides.h * p.h} />}
                  </g>
                  {previewBoxes[guides.key] && (() => { const b = previewBoxes[guides.key]!; return (
                    <rect x={b.x} y={b.y} width={b.w} height={b.h} fill="none" stroke="var(--accent)" strokeWidth={p.w / 500} />
                  ); })()}
                </svg>
              )}
              {(s.generating || s.productRemoving || s.designing) && (
                <div style={{
                  position: "absolute", inset: 0, background: "rgba(0,0,0,0.6)",
                  display: "flex", alignItems: "center", justifyContent: "center",
                  color: "var(--btn-primary-text)", fontSize: 14,
                }}>
                  {s.productRemoving ? "去背中…" : s.designing ? "AI 設計中…" : "AI 生成中…"}
                </div>
              )}
            </div>
            </div>
            {cleared === s && (
              <p className="form-hint" role="status" data-testid="banner-cleared" style={{ margin: "8px 0 0", flexShrink: 0 }}>已清除，可按「↩ 復原」找回。</p>
            )}
          </div>

          {multi && (
            <div className="card" data-testid="banner-multi-card"
              style={{ margin: 0, ...(wide ? { flex: 1, minHeight: 0 } : { height: STRIP_H }), boxSizing: "border-box", padding: "8px 12px", display: "flex", flexDirection: "column", gap: 6, overflow: "hidden" }}>
              <div style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 12, minHeight: 24 }}>
                <b style={{ flexShrink: 0 }}>{picked.length} 個尺寸</b>
                <span style={{ color: "var(--text-muted)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0 }}>
                  {s.editingSize ? `單獨微調 ${presetLabel(s.editingSize.key)}：位置、字級、對齊只改這張` : "拖曳、位置、字級只改上面這張；點縮圖改那個尺寸"}
                </span>
                {/* R4-K: since R4-I a main-size edit pins values into every other size, so "has an override" no longer means "you
                    tweaked it" (the old "tweaked" mark showed on every thumbnail). Inside a size's own tweak this button still does
                    one plain thing: that size drops its own values and follows the main size again. */}
                {s.editingSize && (
                  <button className="btn btn-ghost" style={{ fontSize: 11, padding: "1px 6px", flexShrink: 0 }} data-testid="banner-multi-clear-tweak"
                    onClick={() => setS((prev) => ({ ...clearSizeTweak(prev, editing), saved: false }))}>這張改回跟主尺寸一樣</button>
                )}
                {s.editingSize && (
                  <button className="btn btn-primary" style={{ fontSize: 11, padding: "1px 8px", flexShrink: 0, marginLeft: "auto" }} data-testid="banner-multi-done"
                    onClick={() => setS((prev) => ({ ...leaveSize(prev), saved: false }))}>完成，回主尺寸</button>
                )}
              </div>
              <div style={{ display: "flex", gap: 8, overflow: "auto", flex: 1, minHeight: 0, alignItems: "stretch", containerType: "size" }}>
                {picked.map((k) => {
                  return (
                    <button key={k} type="button" className="choice-card" aria-pressed={editing === k} data-testid={`banner-multi-thumb-${k}`}
                      style={{ width: "auto", flexShrink: 0, padding: 4, display: "flex", flexDirection: "column", alignItems: "center", gap: 2 }}
                      onClick={() => setS((prev) => ({ ...enterSize(prev, k), saved: false }))} title="點一下單獨微調這個尺寸">
                      {thumbs[k]
                        // eslint-disable-next-line @next/next/no-img-element
                        ? <img src={thumbs[k]} alt={presetLabel(k)} style={{ display: "block", flex: "none", width: "auto", maxWidth: "none", height: "max(24px, calc(100cqh - 34px))", aspectRatio: `${PRESETS[k].w} / ${PRESETS[k].h}` }} />
                        : <span style={{ display: "flex", alignItems: "center", flex: 1, fontSize: 11 }}>產生中…</span>}
                      <span style={{ fontSize: 11 }}><b>{presetLabel(k)}</b></span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

        </div>
      </div>
    </div>
  );
}

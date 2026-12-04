"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import ImageEditPromptPanel from "@/components/tools/ImageEditPromptPanel";
import ModelLibraryStudio from "./ModelLibraryStudio";
import ModelMockupPanel from "./ModelMockupPanel";
import { readJson, type LibraryPhoto } from "./modelLibrary";
import {
  STUDIO_MODEL_OPTIONS,
  type AspectRatio,
  type StudioModel,
} from "@/lib/studio/model-options";
import {
  GARMENTS,
  FLAT_SURFACES,
  FLAT_ARRANGEMENTS,
  FLAT_LIGHTING,
  FLAT_PROPS,
  GARMENT_PLACEMENT,
  CATEGORY_OPTIONS,
  REFERENCE_KIND_OPTIONS,
  productCategoryFromType,
  buildFlatMockupPrompt,
  type GarmentColor,
  type MockupMode,
  type ProductCategory,
  type ReferenceKind,
} from "@/lib/studio/mockup-prompt";
import { buildSemanticBase, buildUniqueFilename, extOfDataUrl } from "@/lib/studio/semantic-filename";
import { CANVAS_STAFF_HREF, openInCanvas } from "@/components/tools/canvas-handoff";
import { useDoorHref } from "@/app/DoorContext";
import { useCanvasReturn } from "@/components/tools/useCanvasReturn";
import { fetchAwaitingCodex } from "@/lib/studio/codex-wait";
import { saveDesign, urlToBlob } from "@/lib/studio/design-upload";
import { useViewerMoney } from "@/lib/pricing/use-viewer-money";


// 平拍 sends the design as a reference image: a model that takes none would ignore it, and Ideogram Character reads
// its one reference as a character's face, not a product (operator, 2026-11-02).
const MOCKUP_MODELS = STUDIO_MODEL_OPTIONS.filter((m) => m.maxRefs > 0 && m.value !== "ideogram-character");

export interface CatalogProduct {
  id: number;
  title: string;
  image: string;
  typeName: string;
  typeCode: string;
}

interface ProductMockupResult {
  productId: number;
  productTitle: string;
  productImage: string;
  status: "generating" | "done" | "error";
  mockups?: MockupView[];
  error?: string;
}

interface DesignAsset {
  id: string;
  object_url: string | null;
  metadata: { prompt?: string | null; subject?: string | null; theme?: string | null } | null;
}

/** Filename part for the picked design: subject → theme → first words of the prompt. */
function designLabel(d: DesignAsset): string {
  return d.metadata?.subject || d.metadata?.theme || (d.metadata?.prompt ?? "").replace(/^\[[^\]]*\]\s*/, "").slice(0, 30);
}

// Every saved preset row: model photos (模特兒圖, used by the 模特 tab and 【模特兒印製】) and product presets.
type PresetAsset = LibraryPhoto;

interface MockupView {
  url: string;
  label: string;
  group: string;
  view: string;
  lifestyle: boolean;
}

interface GenState {
  status: "idle" | "generating" | "done" | "error";
  image?: string;
  error?: string;
  /** Download-name parts captured when the image was made: picking another design later must not rename it. */
  fileMeta?: { subject: string; track: string };
}

interface SaveMockupState {
  [url: string]: "idle" | "saving" | "saved" | "error";
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error("file_read_failed"));
    reader.readAsDataURL(file);
  });
}

function getImageNaturalDims(src: string): Promise<{ width: number; height: number } | null> {
  return new Promise((resolve) => {
    const img = new window.Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/** Apply opacity to a design image (data URL only). Returns original if R2 URL or opacity=100. */
async function applyDesignOpacity(src: string, opacityPct: number): Promise<string> {
  if (opacityPct >= 100 || !src.startsWith("data:")) return src;
  return new Promise((resolve) => {
    const img = new window.Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext("2d");
      if (!ctx) { resolve(src); return; }
      ctx.globalAlpha = opacityPct / 100;
      ctx.drawImage(img, 0, 0);
      resolve(canvas.toDataURL("image/png"));
    };
    img.onerror = () => resolve(src);
    img.src = src;
  });
}

/** Reusable catalog product grid (multi-select). */
function CatalogGrid({
  catalog,
  catalogLoading,
  selectedIds,
  onToggle,
  onSelectAll,
  onClearAll,
}: {
  catalog: CatalogProduct[];
  catalogLoading: boolean;
  selectedIds: Set<number>;
  onToggle: (id: number) => void;
  onSelectAll: () => void;
  onClearAll: () => void;
}) {
  return (
    <>
      <div style={{ fontSize: 13, marginBottom: 4 }}>
        選擇產品（多選）
        {selectedIds.size > 0 && (
          <span style={{ marginLeft: 8, color: "var(--accent-text)", fontSize: 12 }}>已選 {selectedIds.size} 個</span>
        )}
      </div>
      {catalogLoading && <p style={{ fontSize: 12, opacity: 0.6 }}>載入產品目錄中…</p>}
      {!catalogLoading && catalog.length === 0 && (
        <p style={{ fontSize: 12, color: "var(--red)" }}>無法載入 Printful 產品目錄</p>
      )}
      {/* 3-col grid of SQUARE cards, image fills each card. Two CSS facts are load-bearing
          (both verified live on production DOM, do NOT change without re-testing):
          • aspectRatio:"1 / 1" on the card → square that scales with the column width.
          • gridAutoRows:"max-content" on the grid → REQUIRED so each row takes the card's
            full aspect-ratio height. With the default auto/1fr rows, the aspect-ratio
            height does NOT feed grid track sizing here, rows collapse, and cards OVERLAP
            (live test: max-content→no overlap; auto/1fr→cards overlap by ~80px). */}
      {catalog.length > 0 && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gridAutoRows: "max-content", gap: 6, maxHeight: 360, overflowY: "auto" }}>
          {catalog.map((p) => {
            const selected = selectedIds.has(p.id);
            const name = p.title.replace(/\s*\|.*$/, "");
            return (
              <div
                key={p.id}
                onClick={() => onToggle(p.id)}
                title={name}
                style={{
                  cursor: "pointer",
                  border: selected ? "2px solid var(--accent)" : "2px solid var(--border)",
                  borderRadius: 6,
                  overflow: "hidden",
                  background: "#1a1a1a",
                  position: "relative",
                  aspectRatio: "1 / 1",
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.image} alt={name} loading="lazy" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
                {selected && (
                  <div style={{ position: "absolute", top: 4, right: 4, background: "var(--accent)", borderRadius: "50%", width: 18, height: 18, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11, color: "var(--btn-primary-text)", fontWeight: 700, zIndex: 2 }}>✓</div>
                )}
                <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, padding: "14px 6px 4px", background: "linear-gradient(transparent, rgba(0,0,0,0.85))", zIndex: 1 }}>
                  <div style={{ fontSize: 10, fontWeight: 600, color: "#fff", overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis" }}>
                    {name}
                  </div>
                  <div style={{ fontSize: 9, color: "rgba(255,255,255,0.7)", overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis" }}>
                    {p.typeName} · #{p.id}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
      {catalog.length > 0 && (
        <div style={{ display: "flex", gap: 6, marginTop: 2 }}>
          <button className="btn-secondary" style={{ fontSize: 11 }} onClick={onSelectAll}>全選</button>
          <button className="btn-secondary" style={{ fontSize: 11 }} onClick={onClearAll}>清除</button>
        </div>
      )}
    </>
  );
}

/** Multi-select chip row for props. */
function PropChips({
  options,
  selected,
  onToggle,
}: {
  options: { value: string; label: string }[];
  selected: Set<string>;
  onToggle: (val: string) => void;
}) {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 4 }}>
      {options.map((o) => {
        const on = selected.has(o.value);
        return (
          <button
            key={o.value}
            onClick={() => onToggle(o.value)}
            style={{
              fontSize: 11,
              padding: "2px 8px",
              borderRadius: 12,
              border: on ? "1.5px solid var(--accent)" : "1.5px solid var(--border)",
              background: on ? "var(--ai-bg)" : "transparent",
              color: on ? "var(--ai-text)" : "var(--text-muted)",
              cursor: "pointer",
            }}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

// The catalog loader is passed in (MockupWithCatalog.tsx), so MockupStudio itself names no /api/tools/printful route.
export default function MockupStudio({ loadCatalog }: { loadCatalog?: () => Promise<CatalogProduct[] | null> }) {
  const money = useViewerMoney();
  // design source
  const [designs, setDesigns] = useState<DesignAsset[]>([]);
  const [designRef, setDesignRef] = useState<string | null>(null);
  const [designName, setDesignName] = useState("");
  const [designThumb, setDesignThumb] = useState<string | null>(null);
  // mode + shared
  const [mode, setMode] = useState<MockupMode | "printful" | "library">("model");
  // Only 平拍 still composites in one AI call; 模特 prints onto saved 模特兒圖 (ModelMockupPanel), 2026-11-02.
  const aiMode = mode === "flat";
  const [color, setColor] = useState<GarmentColor>("white");
  const [model, setModel] = useState<StudioModel>("nano-banana-2");
  const [aspect, setAspect] = useState<AspectRatio>("2:3");
  // printful catalog (shared across all tabs)
  const [catalog, setCatalog] = useState<CatalogProduct[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(false);
  // flat tab product selection
  const [selectedFlatProductIds, setSelectedFlatProductIds] = useState<Set<number>>(new Set());
  // printful tab product selection
  const [selectedProductIds, setSelectedProductIds] = useState<Set<number>>(new Set());
  // printful controls
  const [designSizePct, setDesignSizePct] = useState(80); // 40-100
  const [designOpacity, setDesignOpacity] = useState(90); // 60-100
  // flat controls
  const [flatSurface, setFlatSurface] = useState(FLAT_SURFACES[0].value);
  const [flatArrangement, setFlatArrangement] = useState(FLAT_ARRANGEMENTS[0].value);
  const [flatLighting, setFlatLighting] = useState(FLAT_LIGHTING[0].value);
  const [flatProps, setFlatProps] = useState<Set<string>>(new Set());
  const [flatCornerDecor, setFlatCornerDecor] = useState(false);
  // reference-image kind (design to print vs photo of a finished product) + manual category
  // override — both let the user mock up THEIR OWN products (not just the Printful catalog).
  const [referenceKind, setReferenceKind] = useState<ReferenceKind>("design");
  const [categoryOverride, setCategoryOverride] = useState<"" | ProductCategory>("");
  const [placement, setPlacement] = useState("center-chest");
  // results
  const [productResults, setProductResults] = useState<Map<number, ProductMockupResult>>(new Map());
  const [saveMockupStates, setSaveMockupStates] = useState<SaveMockupState>({});
  const [selectedMockups, setSelectedMockups] = useState<Set<string>>(new Set());
  const [bulkSaving, setBulkSaving] = useState(false);
  const [gen, setGen] = useState<GenState>({ status: "idle" });
  const canvasHref = useDoorHref(CANVAS_STAFF_HREF);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [promptOverride, setPromptOverride] = useState<string | null>(null);
  const inFlight = useRef(false);
  const printfulInFlight = useRef(false);
  const jobIdRef = useRef<string | null>(null);
  // Which composite is on screen: bumped whenever it is replaced, so a PhotoCraft 「傳回」 for an older one is refused
  // (the editor then saves it to My Designs) instead of overwriting a newer result.
  const genNo = useRef(0);
  // The composite on screen now: a late AI edit compares it with the one it was made from.
  const genImage = useRef<string | undefined>(undefined);
  genImage.current = gen.status === "done" ? gen.image : undefined;
  const [editNote, setEditNote] = useState<string | null>(null);
  useCanvasReturn("mockup", (slot, image) => {
    // Refused while 存入 My Designs runs: it saves the image it started with, then marks the edit "saved".
    if (slot !== `gen:${genNo.current}` || gen.status !== "done" || saveState === "saving") return false;
    setGen((g) => ({ status: "done", image, fileMeta: g.status === "done" ? g.fileMeta : undefined }));
    setSaveState("idle");
    return true;
  });
  // A finished composite belongs to the design it was made from: picking another design drops it from the preview.
  useEffect(() => {
    genNo.current++;
    setGen((g) => (g.status === "generating" ? g : { status: "idle" }));
    setSaveState("idle");
  }, [designRef]);
  // The picker lists design art (print: no mockups, no tarot) or, on its 塔羅牌 tab, tarot card art -- the deck's 78 cards
  // stay out of the default list. DB-side filter, lib/studio/designs-list.ts.
  const [designGroup, setDesignGroup] = useState<"print" | "tarot">("print");
  useEffect(() => {
    let live = true;
    setDesigns([]);
    void (async () => {
      try {
        const res = await fetch(`/api/tools/designs?group=${designGroup}`, { cache: "no-store" });
        const json = (await res.json()) as { ok: boolean; assets?: DesignAsset[] };
        if (live && json.ok) setDesigns((json.assets ?? []).filter((a) => a.object_url));
      } catch { /* unavailable */ }
    })();
    return () => { live = false; };
  }, [designGroup]);
  // presets
  const [modelPresets, setModelPresets] = useState<PresetAsset[]>([]);
  const [productPresets, setProductPresets] = useState<PresetAsset[]>([]);
  const [presetsOpen, setPresetsOpen] = useState(false);
  const [productUploadFile, setProductUploadFile] = useState<File | null>(null);

  useEffect(() => {
    if (loadCatalog) void (async () => {
      setCatalogLoading(true);
      try {
        const products = await loadCatalog();
        if (products) setCatalog(products);
      } catch { /* unavailable */ } finally { setCatalogLoading(false); }
    })();
    void (async () => {
      try {
        const res = await fetch("/api/tools/presets", { cache: "no-store" });
        const json = (await res.json()) as { ok: boolean; presets?: PresetAsset[] };
        if (json.ok) {
          const all = (json.presets ?? []).filter((p) => p.object_url);
          setModelPresets(all.filter((p) => p.asset_domain === "mockup_model_preset"));
          setProductPresets(all.filter((p) => p.asset_domain === "mockup_product_preset"));
        }
      } catch { /* unavailable */ }
    })();
  }, [loadCatalog]);

  /** Derive garment phrase from selected catalog products for model/flat tabs. */
  const garmentPhraseFor = useCallback((selectedIds: Set<number>) => {
    if (selectedIds.size === 0) return GARMENTS.tshirt.phrase;
    const first = [...selectedIds][0];
    const prd = catalog.find((c) => c.id === first);
    if (!prd) return GARMENTS.tshirt.phrase;
    // Use clean product title as phrase
    return prd.title.replace(/\s*\|.*$/, "").toLowerCase();
  }, [catalog]);

  /** Same derivation for the flat tab — non-apparel 3-D products shoot upright (立拍). */
  const flatCategory = useMemo<ProductCategory>(() => {
    if (categoryOverride) return categoryOverride;
    const first = [...selectedFlatProductIds][0];
    const prd = first != null ? catalog.find((c) => c.id === first) : undefined;
    return productCategoryFromType(prd?.typeName);
  }, [categoryOverride, selectedFlatProductIds, catalog]);

  const prompt = useMemo(() => {
    if (!aiMode) return "";
    return buildFlatMockupPrompt({
        garmentPhrase: garmentPhraseFor(selectedFlatProductIds),
        color,
        surface: flatSurface,
        arrangement: flatArrangement,
        lighting: flatLighting,
        props: [...flatProps].map((v) => FLAT_PROPS.find((p) => p.value === v)?.label ?? v),
        designSizePct,
        productCategory: flatCategory,
        referenceKind,
        cornerDecor: flatCornerDecor,
        placement,
      });
  }, [aiMode, color, flatSurface, flatArrangement, flatLighting, flatProps, selectedFlatProductIds, garmentPhraseFor,
      designSizePct, flatCategory, referenceKind, flatCornerDecor, placement]);

  const effectivePrompt = promptOverride ?? prompt;

  const onUploadDesign = useCallback(async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    try {
      const dataUrl = await readFileAsDataUrl(files[0]);
      setDesignRef(dataUrl);
      setDesignName(files[0].name.replace(/\.[^.]+$/, ""));
      setDesignThumb(dataUrl);
    } catch { /* unreadable */ }
  }, []);

  const generate = useCallback(async () => {
    if (inFlight.current) return;
    if (!designRef) { setGen({ status: "error", error: "請先選一張設計圖（My Designs 點選或上傳）" }); return; }
    jobIdRef.current = crypto.randomUUID();
    inFlight.current = true;
    genNo.current++;
    setGen({ status: "generating" });
    setSaveState("idle");
    try {
      const processedRef = await applyDesignOpacity(designRef, designOpacity);
      const res = await fetchAwaitingCodex("/api/tools/studio/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model, prompt: effectivePrompt, referenceImages: [processedRef], aspectRatio: aspect, _jobId: jobIdRef.current }),
      });
      const json = await readJson<{ ok: boolean; image?: string; error?: string }>(res);
      if (!json.ok || !json.image) { setGen({ status: "error", error: json.error ?? `HTTP ${res.status}` }); return; }
      setGen({ status: "done", image: json.image, fileMeta: { subject: designName, track: color } });
    } catch (err) {
      setGen({ status: "error", error: err instanceof Error ? err.message : String(err) });
    } finally { inFlight.current = false; }
  }, [designRef, designName, color, model, effectivePrompt, aspect, designOpacity]);

  const generatePrintful = useCallback(async () => {
    if (!designRef) {
      setProductResults(new Map([[0, { productId: 0, productTitle: "", productImage: "", status: "error", error: "請先選一張設計圖（My Designs 點選或上傳）" }]]));
      return;
    }
    if (selectedProductIds.size === 0) {
      setProductResults(new Map([[0, { productId: 0, productTitle: "", productImage: "", status: "error", error: "請先選擇至少一個產品" }]]));
      return;
    }
    if (printfulInFlight.current) return;
    jobIdRef.current = crypto.randomUUID();
    printfulInFlight.current = true;

    const initial = new Map<number, ProductMockupResult>();
    for (const pid of selectedProductIds) {
      const prd = catalog.find((c) => c.id === pid);
      initial.set(pid, { productId: pid, productTitle: prd?.title ?? `Product ${pid}`, productImage: prd?.image ?? "", status: "generating" });
    }
    setProductResults(new Map(initial));
    setSaveMockupStates({});
    setSelectedMockups(new Set());

    // Apply opacity to design (client-side, data URL only)
    const processedDesign = await applyDesignOpacity(designRef, designOpacity);
    const dims = await getImageNaturalDims(processedDesign);
    const isDataUrl = processedDesign.startsWith("data:");
    const sizeFraction = designSizePct / 100;

    const BATCH_SIZE = 2;
    const pids = [...selectedProductIds];

    const generateOne = async (pid: number) => {
      const prd = catalog.find((c) => c.id === pid);
      try {
        const res = await fetch("/api/tools/studio/mockup", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...(isDataUrl ? { image: processedDesign } : { imageUrl: processedDesign }),
            productId: pid,
            designSizePct: sizeFraction,
            color,
            ...(dims ? { imageWidth: dims.width, imageHeight: dims.height } : {}),
          }),
        });
        const json = await readJson<{ ok: boolean; mockups?: MockupView[]; error?: string }>(res);
        setProductResults((prev) => {
          const next = new Map(prev);
          next.set(pid, {
            productId: pid,
            productTitle: prd?.title ?? `Product ${pid}`,
            productImage: prd?.image ?? "",
            status: json.ok && json.mockups ? "done" : "error",
            mockups: json.mockups,
            error: json.ok ? undefined : (json.error ?? "未知錯誤"),
          });
          return next;
        });
      } catch (err) {
        setProductResults((prev) => {
          const next = new Map(prev);
          next.set(pid, { productId: pid, productTitle: prd?.title ?? `Product ${pid}`, productImage: prd?.image ?? "", status: "error", error: err instanceof Error ? err.message : String(err) });
          return next;
        });
      }
    };

    for (let i = 0; i < pids.length; i += BATCH_SIZE) {
      await Promise.all(pids.slice(i, i + BATCH_SIZE).map(generateOne));
    }
    printfulInFlight.current = false;
  }, [designRef, selectedProductIds, catalog, designSizePct, designOpacity, color]);

  const toggleMockup = useCallback((url: string) => {
    setSelectedMockups((prev) => { const next = new Set(prev); if (next.has(url)) next.delete(url); else next.add(url); return next; });
  }, []);

  const saveBulkMockups = useCallback(async () => {
    if (selectedMockups.size === 0 || bulkSaving) return;
    setBulkSaving(true);
    await Promise.all([...selectedMockups].map((url) => saveMockupToDesigns(url)));
    setBulkSaving(false);
    setSelectedMockups(new Set());
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedMockups, bulkSaving]);

  const saveMockupToDesigns = useCallback(async (mockupUrl: string) => {
    setSaveMockupStates((prev) => ({ ...prev, [mockupUrl]: "saving" }));
    const productTitle = [...productResults.values()].find((r) => r.mockups?.some((m) => m.url === mockupUrl))?.productTitle ?? "product";
    try {
      const res = await fetch("/api/tools/designs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sourceUrl: mockupUrl, prompt: `[printful:${productTitle}]`, source: "mockup" }),
      });
      const json = (await res.json()) as { ok: boolean };
      setSaveMockupStates((prev) => ({ ...prev, [mockupUrl]: json.ok ? "saved" : "error" }));
    } catch {
      setSaveMockupStates((prev) => ({ ...prev, [mockupUrl]: "error" }));
    }
  }, [productResults]);

  const saveMockup = useCallback(async () => {
    if (gen.status !== "done" || !gen.image) return;
    setSaveState("saving");
    // The answer belongs to the image it saved: if that image was replaced meanwhile, the new one is not "saved".
    const no = genNo.current;
    const land = (st: "saved" | "error") => { if (genNo.current === no) setSaveState(st); };
    try {
      const json = await saveDesign(await urlToBlob(gen.image), { prompt: `[mockup:${mode}:${color}] ${effectivePrompt}`, modelName: model, source: "mockup" });
      land(json.ok ? "saved" : "error");
    } catch { land("error"); }
  }, [gen, mode, color, effectivePrompt, model]);

  const saveProductPreset = useCallback(async () => {
    if (!productUploadFile) return;
    const name = window.prompt("產品預設名稱：");
    if (!name || !name.trim()) return;
    try {
      const dataUrl = await readFileAsDataUrl(productUploadFile);
      const res = await fetch("/api/tools/presets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image: dataUrl, presetType: "product", presetName: name.trim() }),
      });
      const json = (await res.json()) as { ok: boolean; preset?: PresetAsset };
      if (json.ok && json.preset) { setProductPresets((prev) => [json.preset!, ...prev]); setProductUploadFile(null); }
    } catch { /* silent */ }
  }, [productUploadFile]);

  // Model photos are deleted in 【模特兒印製】; this is the product presets' delete.
  const deleteProductPreset = useCallback(async (id: string) => {
    const res = await fetch(`/api/tools/presets?id=${id}`, { method: "DELETE" }).catch(() => null);
    if (!res?.ok) { window.alert("刪除失敗，請重試"); return; }
    setProductPresets((prev) => prev.filter((p) => p.id !== id));
  }, []);

  const toggleCatalogProduct = useCallback((setter: React.Dispatch<React.SetStateAction<Set<number>>>, id: number) => {
    setter((prev) => { const next = new Set(prev); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  }, []);

  const selectStyle = (selected: boolean) => ({
    border: selected ? "2px solid var(--accent)" : "2px solid transparent",
    borderRadius: 6,
    cursor: "pointer",
  });

  // The first screen of the right column ends at the bottom of the window: its height = window height minus its top
  // (page coordinates) minus the panel's bottom padding and border and the page's bottom padding (14 + 2 + 16).
  const firstScreen = useRef<HTMLDivElement>(null);
  const [firstScreenH, setFirstScreenH] = useState<number | null>(null);
  useEffect(() => {
    const fit = () => {
      const el = firstScreen.current;
      if (el) setFirstScreenH(Math.max(360, window.innerHeight - (el.getBoundingClientRect().top + window.scrollY) - 32));
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);

  return (
    <div style={{ display: "grid", gridTemplateColumns: "1fr 440px", gap: 16, padding: 16, alignItems: "start" }}>
      {/* ── Controls (right column) ──────────────────────────── */}
      <div className="build-panel" style={{ gridColumn: 2, padding: 14, display: "flex", flexDirection: "column", gap: 12 }}>

        {/* Preset library + design picker + mode tabs fill the first screen: the picker takes what is left (at least 132px;
            an open preset library makes the block taller instead of overlapping the controls below). */}
        <div ref={firstScreen} style={{ display: "flex", flexDirection: "column", gap: 12, minHeight: firstScreenH ?? undefined }}>
          {/* ── Preset Library ── */}
          <div style={{ border: "1px solid #333", borderRadius: 6 }}>
            <button
              className="btn-secondary"
              style={{ width: "100%", textAlign: "left", padding: "6px 10px", borderRadius: 6 }}
              onClick={() => setPresetsOpen((v) => !v)}
            >
              {presetsOpen ? "[-]" : "[+]"} 產品預設庫
            </button>
            {presetsOpen && (
              <div style={{ padding: "8px 10px" }}>
                  <div>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
                      {productPresets.length === 0 && <p style={{ fontSize: 12, opacity: 0.5 }}>尚無產品預設</p>}
                      {productPresets.map((p) => (
                        <div key={p.id} style={{ position: "relative", cursor: "pointer" }} onClick={() => { if (p.object_url) { setDesignRef(p.object_url); setDesignThumb(p.object_url); setDesignName(p.metadata?.preset_name ?? ""); } }}>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={p.object_url!} alt={p.metadata?.preset_name ?? p.id} style={{ width: 64, height: 80, objectFit: "cover", borderRadius: 4, background: "#111" }} />
                          <div style={{ fontSize: 10, textAlign: "center", maxWidth: 64, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.metadata?.preset_name ?? "預設"}</div>
                          <button style={{ position: "absolute", top: 0, right: 0, fontSize: 9, background: "var(--red)", color: "var(--btn-primary-text)", border: "none", borderRadius: 2, cursor: "pointer", padding: "1px 3px" }} onClick={(e) => { e.stopPropagation(); void deleteProductPreset(p.id); }}>✕</button>
                        </div>
                      ))}
                    </div>
                    <div style={{ fontSize: 12, opacity: 0.7, marginBottom: 4 }}>上傳產品圖</div>
                    <input type="file" accept="image/png,image/jpeg,image/webp" style={{ fontSize: 11, marginBottom: 4 }} onChange={(e) => setProductUploadFile(e.target.files?.[0] ?? null)} />
                    {productUploadFile && <button className="btn-secondary" style={{ fontSize: 12 }} onClick={() => void saveProductPreset()}>存為產品預設</button>}
                  </div>
              </div>
            )}
          </div>

          {/* ── My Designs ── */}
          <div style={{ fontSize: 13, flex: "1 1 0px", display: "flex", flexDirection: "column" }}>
            設計圖（My Designs 點選，或上傳）
            <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
              {([["print", "設計圖"], ["tarot", "塔羅牌"]] as const).map(([g, label]) => (
                <button key={g} type="button" className={designGroup === g ? "btn-primary" : "btn-secondary"} style={{ fontSize: 11, padding: "2px 10px" }}
                  onClick={() => setDesignGroup(g)}>{label}</button>
              ))}
            </div>
            <div style={{ display: "flex", gap: 6, marginTop: 6, flexWrap: "wrap", alignContent: "flex-start", flex: "1 1 0px", minHeight: 132, overflowY: "auto" }}>
              {designs.map((d) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={d.id} src={d.object_url!} alt={d.metadata?.prompt ?? d.id}
                  style={{ width: 56, height: 56, objectFit: "contain", background: "#111", ...selectStyle(designRef === d.object_url) }}
                  onClick={() => { setDesignRef(d.object_url); setDesignThumb(d.object_url); setDesignName(designLabel(d)); }}
                />
              ))}
            </div>
            <input type="file" accept="image/png,image/jpeg,image/webp" style={{ width: "100%", marginTop: 6 }} onChange={(e) => void onUploadDesign(e.target.files)} />
            {designThumb && (
              <div style={{ marginTop: 6, fontSize: 12, opacity: 0.7 }}>
                已選設計：{/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={designThumb} alt="selected design" style={{ width: 40, height: 40, objectFit: "contain", background: "#111", verticalAlign: "middle", marginLeft: 6, borderRadius: 4 }} />
              </div>
            )}
          </div>

          {/* ── Mode tabs ── */}
          <div style={{ display: "flex", gap: 8, whiteSpace: "nowrap" }}>
            <button className={mode === "model" ? "btn-primary" : "btn-secondary"} onClick={() => setMode("model")}>模特</button>
            <button className={mode === "flat" ? "btn-primary" : "btn-secondary"} onClick={() => setMode("flat")}>平拍</button>
            <button className={mode === "printful" ? "btn-primary" : "btn-secondary"} onClick={() => setMode("printful")}>Printful</button>
            <button className={mode === "library" ? "btn-primary" : "btn-secondary"} onClick={() => setMode("library")}>模特兒印製</button>
          </div>
        </div>

        {/* ── Shared shirt colour (all tabs). On Printful it picks the real White/Grey/Black
              variant from Printful's data; on 平拍 it sets the garment colour in the prompt. 模特兒圖 carry their own
              colour, so 模特 and 【模特兒印製】 have none here. ── */}
        {(mode === "flat" || mode === "printful") && <div style={{ fontSize: 13 }}>
          顏色
          <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
            <button className={color === "white" ? "btn-primary" : "btn-secondary"} onClick={() => setColor("white")}>白</button>
            <button className={color === "grey" ? "btn-primary" : "btn-secondary"} onClick={() => setColor("grey")}>灰</button>
            <button className={color === "black" ? "btn-primary" : "btn-secondary"} onClick={() => setColor("black")}>黑（自動鎖色）</button>
          </div>
          {mode === "printful" && (
            <span style={{ fontSize: 11, opacity: 0.5, display: "block", marginTop: 2 }}>
              對應 Printful 真實 variant（白=White、灰=Athletic Heather、黑=Black）
            </span>
          )}
        </div>}

        {/* ═══════════════════ PRINTFUL TAB ═══════════════════ */}
        {mode === "printful" && (
          <>
            <CatalogGrid
              catalog={catalog} catalogLoading={catalogLoading}
              selectedIds={selectedProductIds}
              onToggle={(id) => toggleCatalogProduct(setSelectedProductIds, id)}
              onSelectAll={() => setSelectedProductIds(new Set(catalog.map((c) => c.id)))}
              onClearAll={() => setSelectedProductIds(new Set())}
            />

            <label style={{ fontSize: 13 }}>
              設計大小（{designSizePct}% 印刷寬度）
              <input type="range" min={40} max={100} step={5} value={designSizePct}
                onChange={(e) => setDesignSizePct(Number(e.target.value))}
                style={{ width: "100%", marginTop: 4 }} />
            </label>

            <label style={{ fontSize: 13 }}>
              圖案透明度 {designOpacity}%
              <span style={{ fontSize: 11, opacity: 0.5, marginLeft: 6 }}>（褪色／復古效果，<b>不是</b>融合；僅對上傳圖有效，圖庫選的不生效）</span>
              <input type="range" min={60} max={100} step={5} value={designOpacity}
                onChange={(e) => setDesignOpacity(Number(e.target.value))}
                style={{ width: "100%", marginTop: 4 }} />
            </label>

            <button
              className="btn-primary"
              disabled={[...productResults.values()].some((r) => r.status === "generating")}
              onClick={() => void generatePrintful()}
            >
              {[...productResults.values()].some((r) => r.status === "generating")
                ? `合成中（${[...productResults.values()].filter((r) => r.status === "generating").length} 產品剩餘）…`
                : `生成 Mockup（${selectedProductIds.size} 產品）`}
            </button>
          </>
        )}

        {/* ═══════════════════ FLAT TAB ════════════════════════ */}
        {mode === "flat" && (
          <>
            <label style={{ fontSize: 13 }}>
              參考圖類型
              <select className="btn-secondary" style={{ width: "100%", marginTop: 4 }} value={referenceKind} onChange={(e) => setReferenceKind(e.target.value as ReferenceKind)}>
                {REFERENCE_KIND_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
              <span style={{ fontSize: 11, opacity: 0.5, display: "block", marginTop: 2 }}>
                {REFERENCE_KIND_OPTIONS.find((o) => o.value === referenceKind)?.hint}
              </span>
            </label>

            <label style={{ fontSize: 13 }}>
              產品類型
              <select className="btn-secondary" style={{ width: "100%", marginTop: 4 }} value={categoryOverride} onChange={(e) => setCategoryOverride(e.target.value as "" | ProductCategory)}>
                {CATEGORY_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
              <span style={{ fontSize: 11, opacity: 0.5, display: "block", marginTop: 2 }}>
                自己的產品（不在 Printful，如珠寶）在這裡指定類型。
              </span>
            </label>

            {flatCategory !== "apparel" && (
              <div style={{ fontSize: 12, padding: "6px 10px", borderRadius: 6, background: "var(--ai-bg)", color: "var(--ai-text)" }}>
                偵測到非服飾產品（{flatCategory}）→ {flatCategory === "jewelry" ? "以俯拍平擺呈現" : "改用「立拍」：產品站立、斜前角度，而非平躺俯拍。"}
              </div>
            )}
            {flatCategory === "apparel" && (
              <label style={{ fontSize: 13 }}>
                圖案位置 Placement
                <select className="btn-secondary" style={{ width: "100%", marginTop: 4 }} value={placement} onChange={(e) => setPlacement(e.target.value)}>
                  {GARMENT_PLACEMENT.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              </label>
            )}
            <label style={{ fontSize: 13 }}>
              設計大小（{designSizePct}% {flatCategory === "apparel" ? "胸前範圍" : "印刷範圍"}）
              <input type="range" min={40} max={100} step={5} value={designSizePct}
                onChange={(e) => setDesignSizePct(Number(e.target.value))}
                style={{ width: "100%", marginTop: 4 }} />
            </label>

            <label style={{ fontSize: 13 }}>
              圖案透明度 {designOpacity}%
              <span style={{ fontSize: 11, opacity: 0.5, marginLeft: 6 }}>（褪色／復古效果，<b>不是</b>融合；僅對上傳圖有效，圖庫選的不生效）</span>
              <input type="range" min={60} max={100} step={5} value={designOpacity}
                onChange={(e) => setDesignOpacity(Number(e.target.value))}
                style={{ width: "100%", marginTop: 4 }} />
            </label>

            <CatalogGrid
              catalog={catalog} catalogLoading={catalogLoading}
              selectedIds={selectedFlatProductIds}
              onToggle={(id) => toggleCatalogProduct(setSelectedFlatProductIds, id)}
              onSelectAll={() => setSelectedFlatProductIds(new Set(catalog.map((c) => c.id)))}
              onClearAll={() => setSelectedFlatProductIds(new Set())}
            />

            <label style={{ fontSize: 13 }}>
              桌面/背景 Surface
              <select className="btn-secondary" style={{ width: "100%", marginTop: 4 }} value={flatSurface} onChange={(e) => setFlatSurface(e.target.value)}>
                {FLAT_SURFACES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
              </select>
            </label>

            {/* Arrangement only drives the apparel flat-lay composition; for non-apparel the
                composition is fixed per product type (upright / leaning / flat-lay), so hide it. */}
            {flatCategory === "apparel" && (
              <label style={{ fontSize: 13 }}>
                擺放 Arrangement
                <select className="btn-secondary" style={{ width: "100%", marginTop: 4 }} value={flatArrangement} onChange={(e) => setFlatArrangement(e.target.value)}>
                  {FLAT_ARRANGEMENTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                </select>
              </label>
            )}

            <label style={{ fontSize: 13 }}>
              光線 Lighting
              <select className="btn-secondary" style={{ width: "100%", marginTop: 4 }} value={flatLighting} onChange={(e) => setFlatLighting(e.target.value)}>
                {FLAT_LIGHTING.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
              </select>
            </label>

            <div style={{ fontSize: 13 }}>
              場景道具（可複選）
              <PropChips
                options={FLAT_PROPS}
                selected={flatProps}
                onToggle={(v) => setFlatProps((prev) => { const next = new Set(prev); if (next.has(v)) next.delete(v); else next.add(v); return next; })}
              />
            </div>

            <label style={{ fontSize: 13, display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
              <input type="checkbox" checked={flatCornerDecor} onChange={(e) => setFlatCornerDecor(e.target.checked)} />
              四角裝飾（道具擺在畫面四個角落，中間留給產品）
            </label>
          </>
        )}

        {/* ── AI model + aspect (平拍) ── */}
        {aiMode && (
          <>
            <label style={{ fontSize: 13 }}>
              模型（只列會讀設計圖的；首選 Nano Banana 2）
              <select className="btn-secondary" style={{ width: "100%", marginTop: 4 }} value={model} onChange={(e) => setModel(e.target.value as StudioModel)}>
                {MOCKUP_MODELS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.group} · {m.label} (~{money.twd(m.costNt)})
                  </option>
                ))}
              </select>
            </label>

            <label style={{ fontSize: 13 }}>
              比例
              <select className="btn-secondary" style={{ width: "100%", marginTop: 4 }} value={aspect} onChange={(e) => setAspect(e.target.value as AspectRatio)}>
                {(["1:1", "3:2", "2:3", "4:3", "3:4", "16:9", "9:16"] as const).map((a) => (
                  <option key={a} value={a}>{a}</option>
                ))}
              </select>
            </label>

            <button className="btn-primary" disabled={gen.status === "generating"} onClick={() => void generate()}>
              {gen.status === "generating" ? "合成中（20–40 秒）…" : "合成 Mockup"}
            </button>
          </>
        )}
      </div>

      {/* ── Preview (left column, large) ─────────────────────── */}
      <div className="build-panel" style={{ gridColumn: 1, gridRow: 1, padding: 14 }}>
        {aiMode && (
          <div style={{ marginBottom: 10 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
              <span style={{ fontSize: 12, opacity: 0.6 }}>Prompt</span>
              {promptOverride !== null && (
                <button className="btn-secondary" style={{ fontSize: 11, padding: "1px 8px" }} onClick={() => setPromptOverride(null)}>↺ 還原自動</button>
              )}
            </div>
            <textarea
              value={effectivePrompt}
              onChange={(e) => setPromptOverride(e.target.value)}
              rows={10}
              style={{ width: "100%", fontSize: 12, resize: "vertical", background: "var(--surface)", color: "var(--text)", border: "1px solid var(--border)", borderRadius: 6, padding: "8px", fontFamily: "inherit", lineHeight: 1.5 }}
            />
          </div>
        )}

        {aiMode && (
          <>
            {/* The composite takes the large slot once it exists; before that the selected design does.
                Until 2026-11-01 the composite was never rendered at all, so a successful run looked broken. */}
            {gen.status === "done" && gen.image ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={gen.image} alt="合成結果" style={{ maxWidth: "100%", maxHeight: 600, borderRadius: 8, background: "#111", display: "block", marginBottom: 10 }} />
            ) : designThumb && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={designThumb} alt="selected design" style={{ maxWidth: "100%", maxHeight: 600, borderRadius: 8, background: "#111", display: "block", marginBottom: 10 }} />
            )}
            {!designThumb && gen.status === "idle" && <p style={{ opacity: 0.6 }}>選設計圖 → 選產品 → 填控制欄 → 合成。</p>}
            {gen.status === "generating" && <p style={{ opacity: 0.7 }}>合成中…</p>}
            {gen.status === "error" && <p style={{ color: "var(--red)" }}>{gen.error}</p>}
            {gen.status === "done" && gen.image && (
              <div style={{ display: "flex", gap: 8, marginTop: 4, alignItems: "center", flexWrap: "wrap" }}>
                <button className="btn-primary" disabled={saveState === "saving" || saveState === "saved"} onClick={() => void saveMockup()}>
                  {saveState === "saved" ? "已存入 My Designs ✓" : saveState === "saving" ? "儲存中…" : "存入 My Designs"}
                </button>
                {canvasHref && (
                  <button className="btn-secondary"
                    onClick={() => void openInCanvas(gen.image!, buildSemanticBase({ product: "商品圖", subject: gen.fileMeta?.subject, style: "平拍", track: gen.fileMeta?.track }), canvasHref,
                      undefined, { tool: "mockup", slot: `gen:${genNo.current}`, label: "商品圖" }, "mockup")}>
                    在畫布編輯
                  </button>
                )}
                <a className="btn-secondary" href={gen.image}
                  onClick={(e) => { e.currentTarget.download = buildUniqueFilename({ product: "商品圖", subject: gen.fileMeta?.subject, style: "平拍", track: gen.fileMeta?.track },extOfDataUrl(gen.image!, "png"), "mockup"); }}
                  download>下載合成圖</a>
                <button className="btn-secondary" onClick={() => void generate()}>再合成一張</button>
                {saveState === "error" && <span style={{ color: "var(--red)", fontSize: 12 }}>儲存失敗</span>}
              </div>
            )}
            {editNote && <p style={{ fontSize: 12, opacity: 0.8 }}>{editNote}</p>}
            {/* Restored 2026-11-01: checkpoint ab72acb06 (2026-06-23) dropped this panel together with the result image. */}
            {gen.status === "done" && gen.image && (
              <div style={{ marginTop: 14 }}>
                <ImageEditPromptPanel
                  sourceImage={gen.image}
                  currentPrompt={effectivePrompt}
                  imageModel={model}
                  target="mockup"
                  aspectRatio={aspect}
                  styleAnchor={{ model, mode: "image", stylePrompt: effectivePrompt, subject: `${mode} ${color}`, refs: designRef ? 1 : 0, target: "mockup" }}
                  onEditedImage={(image, meta) => {
                    // This closure is the render the edit was started from: gen.image here = the image it edited. If the
                    // composite changed since (PhotoCraft 傳回, 再合成, another design), the paid edit is kept in My Designs
                    // instead of overwriting what is on screen now.
                    if (genImage.current !== gen.image) {
                      void urlToBlob(image)
                        .then((blob) => saveDesign(blob, { prompt: `[mockup:ai-edit] ${meta.prompt}`, modelName: meta.model, source: "mockup" }))
                        .then((r) => setEditNote(r.ok ? "AI 修圖完成時合成圖已換過，修改版已存進 My Designs" : `AI 修圖完成時合成圖已換過；存進 My Designs 失敗：${r.ok ? "" : (r as { error: string }).error}`))
                        .catch((e) => setEditNote(`AI 修圖完成時合成圖已換過；存進 My Designs 失敗：${e instanceof Error ? e.message : String(e)}`));
                      return;
                    }
                    setEditNote(null);
                    setModel(meta.model);
                    genNo.current++;
                    setGen((g) => ({ status: "done", image, fileMeta: g.fileMeta }));
                    setSaveState("idle");
                  }}
                />
              </div>
            )}
          </>
        )}

        {/* Hidden, not unmounted: their unsaved results were paid for and survive a tab switch. */}
        <div style={{ display: mode === "model" ? "block" : "none" }}>
          <ModelMockupPanel designRef={designRef} designName={designName} photos={modelPresets} onOpenLibrary={() => setMode("library")} />
        </div>
        <div style={{ display: mode === "library" ? "block" : "none" }}>
          <ModelLibraryStudio photos={modelPresets} setPhotos={setModelPresets} />
        </div>

        {mode === "printful" && (
          <>
            {productResults.size === 0 && <p style={{ opacity: 0.6 }}>選設計圖 → 從左側選擇產品 → 生成 Mockup。</p>}
            {productResults.size > 0 && [...productResults.values()].some((r) => r.status === "done") && (
              <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 10, flexWrap: "wrap" }}>
                <button className="btn-secondary" style={{ fontSize: 11 }} onClick={() => {
                  const allUrls = [...productResults.values()].flatMap((r) => r.mockups?.map((m) => m.url) ?? []);
                  setSelectedMockups(new Set(allUrls));
                }}>全選所有</button>
                <button className="btn-secondary" style={{ fontSize: 11 }} onClick={() => setSelectedMockups(new Set())}>取消選取</button>
                {selectedMockups.size > 0 && (
                  <button className="btn-primary" style={{ fontSize: 11 }} disabled={bulkSaving} onClick={() => void saveBulkMockups()}>
                    {bulkSaving ? "儲存中…" : `存入 My Designs (${selectedMockups.size})`}
                  </button>
                )}
              </div>
            )}
            {[...productResults.values()].map((pr) => (
              <div key={pr.productId} style={{ marginBottom: 20 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                  {pr.productImage && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={pr.productImage} alt={pr.productTitle} style={{ width: 32, height: 32, objectFit: "cover", borderRadius: 4, background: "#222" }} />
                  )}
                  <span style={{ fontSize: 13, fontWeight: 600 }}>{pr.productTitle.replace(/\s*\|.*$/, "")}</span>
                  {pr.status === "generating" && <span style={{ fontSize: 12, opacity: 0.6 }}>合成中…</span>}
                  {pr.status === "done" && pr.mockups && <span style={{ fontSize: 11, opacity: 0.5 }}>{pr.mockups.length} 張</span>}
                  {pr.status === "error" && <span style={{ fontSize: 12, color: "var(--red)" }}>✗ {pr.error}</span>}
                </div>
                {pr.status === "done" && pr.mockups && (
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
                    {pr.mockups.map((mv) => {
                      const st = saveMockupStates[mv.url] ?? "idle";
                      const checked = selectedMockups.has(mv.url);
                      return (
                        <div key={mv.url} style={{ display: "flex", flexDirection: "column", gap: 3, cursor: "pointer", position: "relative" }} onClick={() => toggleMockup(mv.url)}>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={mv.url} alt={mv.label} style={{ width: "100%", borderRadius: 6, background: "#111", outline: checked ? "2px solid var(--accent)" : "none" }} />
                          <input type="checkbox" checked={checked} onChange={() => toggleMockup(mv.url)}
                            style={{ position: "absolute", top: 4, left: 4, width: 16, height: 16, cursor: "pointer" }}
                            onClick={(e) => e.stopPropagation()} />
                          {st === "saved" && <div style={{ position: "absolute", top: 4, right: 4, background: "var(--green)", color: "var(--btn-primary-text)", fontSize: 10, borderRadius: 3, padding: "1px 4px" }}>✓</div>}
                          <div style={{ fontSize: 10, opacity: 0.65, textAlign: "center" }}>{mv.label}</div>
                          {st === "error" && <span style={{ color: "var(--red)", fontSize: 10, textAlign: "center" }}>儲存失敗</span>}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ))}
          </>
        )}
      </div>
    </div>
  );
}

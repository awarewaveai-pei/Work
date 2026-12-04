"use client";

import { useState } from "react";
import type { Buyout } from "@/lib/entitlements/buyouts";
import { Card, NoData } from "./hub-ui";

/** products = key + name from the server page (the registry itself never reaches the browser). */
export function BuyoutsCard({ slug, initial, canEdit, readError, products }: { slug: string; initial: Buyout[] | null; canEdit: boolean; readError: string | null; products: { key: string; name: string }[] }) {
  const [rows, setRows] = useState(initial);
  const [product, setProduct] = useState(products[0]?.key ?? "");
  const [domain, setDomain] = useState("");
  const [installedOn, setInstalledOn] = useState("");
  const [updatesUntil, setUpdatesUntil] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function save(method: "PUT" | "DELETE", key = product) {
    setBusy(true); setError(null);
    try {
      const response = await fetch(`/api/ops/clients/${encodeURIComponent(slug)}/buyouts`, {
        method, headers: { "Content-Type": "application/json" },
        body: JSON.stringify(method === "PUT" ? { product: key, domain, installedOn, updatesUntil: updatesUntil || null } : { product: key }),
      });
      if (!response.ok) throw new Error("儲存失敗，請檢查網域與日期。");
      const refreshed = await fetch(`/api/ops/clients/${encodeURIComponent(slug)}/buyouts`);
      if (!refreshed.ok) throw new Error("已儲存，但讀取紀錄失敗，請重新整理。");
      const result = await refreshed.json() as { buyouts: Buyout[] };
      setRows(result.buyouts);
      if (method === "PUT") { setDomain(""); setInstalledOn(""); setUpdatesUntil(""); }
    } catch (e) { setError(e instanceof Error ? e.message : "儲存失敗。"); }
    finally { setBusy(false); }
  }
  return <Card title="買斷安裝" badge="客戶自己的主機">
    {readError || !rows ? <NoData>讀不到買斷紀錄：{readError ?? "請重試"}</NoData> : <div style={{ display: "grid", gap: 10 }}>
      {rows.length === 0 ? <NoData>尚無買斷安裝紀錄。</NoData> : rows.map((row) => <div key={row.productKey} className="card" style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
        <strong>{products.find((p) => p.key === row.productKey)?.name ?? row.productKey}</strong>
        <span>{row.domain}</span><span>安裝日 {row.installedOn}</span><span>可更新到 {row.updatesUntil ?? "未設定"}</span>
        {canEdit && <button type="button" className="btn-secondary" disabled={busy} onClick={() => void save("DELETE", row.productKey)}>停用</button>}
      </div>)}
      {canEdit && <div style={{ display: "grid", gap: 8 }}>
        <div role="group" aria-label="產品" style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {products.map((p) => <button key={p.key} type="button" className={product === p.key ? "btn-primary" : "btn-secondary"} onClick={() => setProduct(p.key)}>{p.name}</button>)}
        </div>
        <label>網域 <input value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="example.com" /></label>
        <label>安裝日 <input type="date" value={installedOn} onChange={(e) => setInstalledOn(e.target.value)} /></label>
        <label>可更新到 <input type="date" value={updatesUntil} onChange={(e) => setUpdatesUntil(e.target.value)} /></label>
        <button type="button" className="btn-primary" disabled={busy || !domain || !installedOn} onClick={() => void save("PUT")}>登記買斷</button>
      </div>}
      {error && <p role="alert" style={{ color: "var(--badge-red-text)" }}>{error}</p>}
    </div>}
  </Card>;
}

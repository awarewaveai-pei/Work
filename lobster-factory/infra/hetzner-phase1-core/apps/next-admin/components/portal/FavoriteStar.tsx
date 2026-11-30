"use client";
// ★ on a ToolCard (card U20): stars or unstars one registry item for the signed-in person via /portal/api/favorites,
// then refreshes the server page so the 工作台 收藏 block follows. A failed call puts the star back and says so in text.
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

export function FavoriteStar({ itemKey, on, name }: { itemKey: string; on: boolean; name: string }) {
  const router = useRouter();
  const [starred, setStarred] = useState(on);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => { setStarred(on); }, [on]);

  async function toggle() {
    if (busy) return;
    const next = !starred;
    setBusy(true);
    setFailed(false);
    setStarred(next);
    try {
      const res = next
        ? await fetch("/portal/api/favorites", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ item_key: itemKey }) })
        : await fetch(`/portal/api/favorites?item_key=${encodeURIComponent(itemKey)}`, { method: "DELETE" });
      if (!res.ok) throw new Error(String(res.status));
      router.refresh();
    } catch {
      setStarred(!next);
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
      <button type="button" className="btn-ghost" onClick={toggle} disabled={busy} aria-pressed={starred}
        aria-label={starred ? `取消收藏${name}` : `收藏${name}`} title={starred ? "取消收藏" : "收藏"} data-favorite={starred ? "on" : "off"}
        style={{ padding: "2px 6px", fontSize: 16, lineHeight: 1 }}>
        {starred ? "★" : "☆"}
      </button>
      {failed && <span role="status" style={{ fontSize: 11, color: "var(--text-muted)" }}>收藏失敗</span>}
    </span>
  );
}

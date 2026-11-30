"use client";
// Staff-only (/tools/banner): BannerStudio plus the calls a design door does not serve -- AI copy/design through
// script-forge (video) and the staff client list (whose 我的設計 it is saved into); plus whether the operator's 「GPT 訂閱生圖」
// is listed, which the server page decides (lib/tarot/subscription-owner.ts). A door page renders BannerStudio without this
// file, so its import closure names neither route and the model is never listed (step-8 card §2 S1).
import { useEffect, useMemo, useState } from "react";
import BannerStudio from "./BannerStudio";
import type { BannerStaffApi } from "./banner-state";
import { roleHeader } from "@/lib/ops-role";
import { fetchAwaitingCodex } from "@/lib/studio/codex-wait";
import TextChainButtons from "@/components/tools/TextChainButtons";
import type { PickOrg } from "../../ops/clients/nav-orgs";
import { OrgPicker } from "../../ops/clients/OrgPicker";

/** Card R3: whose 我的設計 存到圖庫 writes into -- every client (first page, then search), or 自用 (the default org). A
 *  client given by the link (?org=) that is not on the first page shows as a note until another pick. */
function SaveOrgPicker({ selected, onPick }: { selected: string | null; onPick(orgId: string | null, name?: string): void }) {
  const [first, setFirst] = useState<{ orgs: PickOrg[]; total: number } | null>(null);
  useEffect(() => {
    let cancelled = false;
    fetch("/api/ops/org-search", { headers: { ...roleHeader("operator") } })
      .then(async (r) => {
        const d = (r.ok ? await r.json() : null) as { orgs?: PickOrg[]; total?: number } | null;
        if (!cancelled) setFirst({ orgs: d?.orgs ?? [], total: d?.total ?? d?.orgs?.length ?? 0 });
      })
      .catch(() => { if (!cancelled) setFirst({ orgs: [], total: 0 }); });
    return () => { cancelled = true; };
  }, []);
  if (!first) return null;
  return (
    <>
      <OrgPicker searchPath="/api/ops/org-search" orgs={first.orgs} total={first.total} selected={selected} by="id" none="自用" onPick={(org) => onPick(org?.id ?? null, org?.name)} />
      {selected && !first.orgs.some((o) => o.id === selected) && <p className="form-hint" style={{ marginTop: 6 }}>存到開啟時指定的客戶。</p>}
    </>
  );
}

const staffCalls: Omit<BannerStaffApi, "subscriptionOwner" | "chainControl"> = {
  scriptForge: async (task, fields, model, chain) => {
    const sub = !!chain && chain.chain !== "api";
    const init: RequestInit = {
      method: "POST",
      headers: { "Content-Type": "application/json", ...roleHeader("operator") },
      body: JSON.stringify({ module: "banner", task, fields, model, ...(sub ? { chain: chain.chain, claudeModel: chain.claudeModel, codexModel: chain.codexModel } : {}) }),
    };
    if (!sub) return fetch("/api/tools/script-forge", init);
    // a subscription chain is a laptop job (202 + poll) whose result is {ok, text}: handed back as the text body the API
    // stream would have been, so reading / retrying / errors stay one path
    const res = await fetchAwaitingCodex("/api/tools/script-forge", init, { waitingText: "筆電寫作中…" });
    const j = await res.json().catch(() => null) as { ok?: boolean; text?: string; error?: string } | null;
    return new Response(j?.ok && typeof j.text === "string" ? j.text : `\n[ERROR] ${j?.error ?? `subscription_failed_${res.status}`}`);
  },
  SaveOrgPicker,
};

export default function BannerStudioStaff({ owner }: { owner: boolean }) {
  const staff = useMemo<BannerStaffApi>(() => ({ ...staffCalls, subscriptionOwner: owner,
    chainControl: (value, onChange, disabled) => <TextChainButtons {...value} onChange={onChange} lane="owner" owner={owner} disabled={disabled} /> }), [owner]);
  return <BannerStudio staff={staff} />;
}

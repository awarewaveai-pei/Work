// /ops/clients/[slug] — Unified Client Hub
// Tabbed per-client workspace: Content / Integrations / Provisioning / Maintenance / Settings
// Data: organizations + ops_action_runs + package_install_runs + tenant_integration_bindings + wp_sites

import { notFound } from "next/navigation";
import { getSupabaseServerClient } from "@/lib/supabase-server";
import type { ClientConfig, WpUpdateLatest } from "@/app/api/ops/clients/route";
import type { DepartmentSummaryPayload } from "@/app/api/ops/clients/[slug]/department-summary/route";
import {
  DEPARTMENT_CATALOG,
  SMB_DEFAULT_CLUSTERS,
  GROUP_LABELS,
  type ClusterId,
} from "@/lib/department-catalog";
import { isResearchBridgesEnabled } from "@/lib/research-bridges";
import { ClientHubTabs } from "./ClientHubTabs";
import { HUB_TAB_TOOL } from "./hub-tab-tools";
import { headers } from "next/headers";
import { staffGrantOf, staffMayUseTool, staffUnrestricted } from "@/lib/staff-access";
import { billingAccount } from "@/lib/entitlements/tables";
import { isCustomerKind } from "@/lib/entitlements/subject";
import { staffGrantView } from "@/lib/entitlements/staff-grants";
import { productOperations } from "@/lib/entitlements/operations";
import { liveBuyouts } from "@/lib/entitlements/buyouts";
import { PRODUCTS } from "@/lib/portal/products";
import { canWriteTenantConfig, readOpsRole } from "@/lib/ops-role";
import type { BillingTabData } from "./BillingTab";
import { clientHealth } from "./site-health";

export const dynamic = "force-dynamic";

export default async function ClientDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ tab?: string; r?: string; g?: string; t?: string; s?: string; p?: string }>;
}) {
  const { slug } = await params;
  const { tab, r: savedCode, g: savedGiven, t: savedTaken, s: savedSkipped, p: savedStop } = await searchParams;

  const supabase = getSupabaseServerClient();
  if (!supabase) {
    return (
      <div style={{ background: "var(--badge-red-bg)", border: "1px solid var(--red)", color: "var(--badge-red-text)", padding: "20px 24px", borderRadius: 10, margin: 32, fontSize: 13 }}>
        <strong>錯誤：</strong> Supabase not configured.
      </div>
    );
  }

  // ── Fetch org ───────────────────────────────────────────────────────────────
  const { data: org, error: orgError } = await supabase
    .from("organizations")
    .select("id,slug,name,type,status,metadata,created_at")
    .eq("slug", slug)
    .maybeSingle();

  if (orgError || !org) notFound();

  const cfg = ((org.metadata as Record<string, unknown>)?.client_config as ClientConfig) ?? {};
  const wp = ((org.metadata as Record<string, unknown>)?.wp_update_latest as WpUpdateLatest) ?? null;

  // ── Parallel fetches ────────────────────────────────────────────────────────
  const [health, runsResult, installRunsResult, integrationsResult, wpSitesResult, flowSitesResult] = await Promise.all([
    // Site-flow production environments: the header badge checks these for identity, not a bare 200 (site-health.ts).
    Promise.resolve(
      supabase
        .from("environments")
        .select("base_url")
        .eq("organization_id", org.id)
        .eq("environment_type", "production")
        .neq("status", "archived")
        .order("created_at"),
    ).then(({ data, error }) =>
      clientHealth(cfg.site_url, ((data ?? []) as Array<{ base_url: string | null }>).map((e) => e.base_url ?? "").filter(Boolean), fetch, !!error),
    ),
    supabase
      .from("ops_action_runs")
      .select("id,action_id,status,started_at,ended_at,metadata")
      .eq("organization_id", org.id)
      .order("started_at", { ascending: false })
      .limit(10),
    supabase
      .from("package_install_runs")
      .select("id,status,result_summary,created_at")
      .eq("organization_id", org.id)
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("tenant_integration_bindings")
      .select("provider,status,last_tested_at,last_error")
      .eq("organization_id", org.id),
    // 這個客戶的 WP 站 —— 讀權威欄位，**不用 hostname 猜**（migration 0061 加的
    // organization_id）。原本是 ilike("url", "%<site_url 的 hostname>%")：EU prod 實測
    // 4 個 org 的 site_url hostname 全是 aware-wave.com（只有 path 不同），那個 ilike 會撈到
    // 橫跨 4 個 org 的 4 列，而 ClientHubTabs 的 ContentTab 取 wpSites[0]（恆為最早建立的
    // AwareWave）→ 打開任一 staging 客戶頁看到的是別人的 content_defaults，按儲存還會
    // PATCH 到別人那一列。這是 commit 439499c7 從 content/sites 移除的同一套 hostname 猜測
    // 機制的第二份抄本。注意上面每一條並行查詢都早就用 organization_id 了，只有這條在猜。
    supabase
      .from("wp_sites")
      .select("id,name,url,color,active,content_defaults")
      .eq("organization_id", org.id)
      .order("created_at"),
    // The sites made through the site flow (/ops/sites): the 佈建 tab shows each one's live step state.
    supabase
      .from("sites")
      .select("id,name,primary_domain")
      .eq("organization_id", org.id)
      .order("created_at"),
  ]);

  // ── Resolve action_id → action_key for display/filtering ───────────────────
  // ops_action_runs.action_id is a uuid; the tabs need the human-readable
  // catalog key (e.g. ops.profile-b.create-wp-site, ops.maintenance.wp-plugin-update).
  const runRows = (runsResult.data ?? []) as Array<Record<string, unknown>>;
  const actionIds = [...new Set(runRows.map((r) => r.action_id).filter((v): v is string => typeof v === "string"))];
  let actionKeyById = new Map<string, string>();
  if (actionIds.length > 0) {
    const { data: catalogRows } = await supabase
      .from("ops_action_catalog")
      .select("id,action_key")
      .in("id", actionIds);
    actionKeyById = new Map(
      ((catalogRows ?? []) as Array<{ id: string; action_key: string }>).map((c) => [c.id, c.action_key]),
    );
  }
  const runs = runRows.map((r) => ({
    ...r,
    action_key: typeof r.action_id === "string" ? actionKeyById.get(r.action_id) ?? null : null,
  }));

  // ── M3 department coverage (server-side) ────────────────────────────────────
  const selectedIds: ClusterId[] = Array.isArray(cfg.department_selection)
    ? (cfg.department_selection as ClusterId[])
    : [];
  const activeSet = new Set(selectedIds);

  const deptSummary: DepartmentSummaryPayload = (() => {
    type EnterpriseTier = "not_configured" | "smb" | "growth" | "enterprise";
    const computeTier = (n: number, ids: ClusterId[]): EnterpriseTier => {
      if (n === 0) return "not_configured";
      const cross = ids.some((id) => ["CLU_TAX_TRADE", "CLU_LEGAL", "CLU_REGIONAL"].includes(id));
      if (n >= 14 || cross) return "enterprise";
      if (n >= 8) return "growth";
      return "smb";
    };
    type GroupKey = (typeof DEPARTMENT_CATALOG)[0]["group"];
    const groupMap = new Map<GroupKey, { groupKey: GroupKey; groupLabel: string; total: number; active: number; clusters: unknown[] }>();
    for (const cluster of DEPARTMENT_CATALOG) {
      const g = cluster.group;
      if (!groupMap.has(g)) groupMap.set(g, { groupKey: g, groupLabel: GROUP_LABELS[g], total: 0, active: 0, clusters: [] });
      const ge = groupMap.get(g)!;
      ge.clusters.push({
        clusterId: cluster.clusterId, label: cluster.label, group: g,
        active: activeSet.has(cluster.clusterId),
        matrixRows: cluster.matrixRows,
        requiredTemplateFiles: cluster.templateFiles.filter((f) => f.mandatoryFields?.length).map((f) => f.path),
        recommendedTemplateFiles: cluster.templateFiles.filter((f) => f.recommendedFields?.length).map((f) => f.path),
      });
      ge.total += 1;
      if (activeSet.has(cluster.clusterId)) ge.active += 1;
    }
    const matrixRowsCovered = Array.from(new Set(DEPARTMENT_CATALOG.filter((c) => activeSet.has(c.clusterId)).flatMap((c) => c.matrixRows)));
    const allRequiredTemplateFiles = Array.from(new Set(DEPARTMENT_CATALOG.filter((c) => activeSet.has(c.clusterId)).flatMap((c) => c.templateFiles.filter((f) => f.mandatoryFields?.length).map((f) => f.path))));
    const isDefaultSelection = selectedIds.length === SMB_DEFAULT_CLUSTERS.length && SMB_DEFAULT_CLUSTERS.every((id) => activeSet.has(id));
    return {
      slug: org.slug, name: org.name,
      activeCount: selectedIds.length, totalCount: 20 as const,
      coveragePercent: Math.round((selectedIds.length / 20) * 100),
      enterpriseTier: computeTier(selectedIds.length, selectedIds),
      activeClusterIds: selectedIds,
      inactiveClusterIds: DEPARTMENT_CATALOG.filter((c) => !activeSet.has(c.clusterId)).map((c) => c.clusterId),
      byGroup: Array.from(groupMap.values()) as DepartmentSummaryPayload["byGroup"],
      matrixRowsCovered, allRequiredTemplateFiles, isDefaultSelection,
      lastReviewedAt: cfg.department_selection_reviewed_at ?? null,
    };
  })();

  const grant = staffGrantOf(await headers());
  const hiddenTabs = staffUnrestricted(grant) ? [] : Object.entries(HUB_TAB_TOOL).filter(([, key]) => !staffMayUseTool(grant!, key)).map(([t]) => t);
  const billing: BillingTabData = hiddenTabs.includes("帳務") ? { account: null, error: null }
    : await billingAccount(org.id).then((account) => ({ account, error: null }), (e: unknown) => ({ account: null, error: e instanceof Error ? e.message : String(e) }));
  // 給／收產品 (ADR 017 4b-10): on the billing account, never on the internal one (it has and sells everything).
  if (billing.account && isCustomerKind(billing.account.kind)) {
    const canEdit = canWriteTenantConfig(readOpsRole(new Request("http://localhost", { headers: await headers() })));
    billing.staff = await staffGrantView(billing.account.organization_id).then(
      (products) => ({ products, error: null, canEdit }), (e: unknown) => ({ products: null, error: e instanceof Error ? e.message : String(e), canEdit }));
    billing.operations = await productOperations(billing.account.organization_id).then(
      (products) => ({ products, error: null, canEdit }), (e: unknown) => ({ products: null, error: e instanceof Error ? e.message : String(e), canEdit }));
    const products = PRODUCTS.map((p) => ({ key: p.key, name: p.name }));
    billing.buyouts = await liveBuyouts(billing.account.organization_id).then(
      (rows) => ({ rows, error: null, canEdit, products }), (e: unknown) => ({ rows: null, error: e instanceof Error ? e.message : String(e), canEdit, products }));
    billing.notice = savedCode ? { r: savedCode, g: Number(savedGiven) || 0, t: Number(savedTaken) || 0, s: Number(savedSkipped) || 0, p: savedStop ?? null } : null;
  }

  return (
    <ClientHubTabs
      org={{ id: org.id, slug: org.slug, name: org.name, type: org.type, status: org.status }}
      cfg={cfg}
      health={health}
      wp={wp}
      runs={runs as Parameters<typeof ClientHubTabs>[0]["runs"]}
      installRuns={(installRunsResult.data ?? []) as Parameters<typeof ClientHubTabs>[0]["installRuns"]}
      deptSummary={deptSummary}
      integrations={(integrationsResult.data ?? []) as Parameters<typeof ClientHubTabs>[0]["integrations"]}
      wpSites={(wpSitesResult.data ?? []) as Parameters<typeof ClientHubTabs>[0]["wpSites"]}
      sites={((flowSitesResult.data ?? []) as Array<{ id: string; name: string; primary_domain: string | null }>).map((s) => ({ id: s.id, name: s.name, domain: s.primary_domain }))}
      researchBridgesEnabled={isResearchBridgesEnabled()}
      hiddenTabs={hiddenTabs}
      billing={billing}
      initialTab={tab}
    />
  );
}

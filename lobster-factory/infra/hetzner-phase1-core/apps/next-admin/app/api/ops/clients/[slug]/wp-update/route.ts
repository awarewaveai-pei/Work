// POST /api/ops/clients/:slug/wp-update?wave=wave1|wave2|wave3
// SSE stream: updates the wave's plugins (client_config.waves, DB = the only list, DESIGN D2 of
// agency-os/handoffs/2026-12-05-soulful-content-program) one at a time through the host gate
// `site-wp <host_slug> plugin-update <plugin> [license-gated]` (scripts/aw-hosting-gate.sh). next-admin holds no host
// shell (I3, lib/site-flow/gate-client.ts): the gate takes the DB export, the plugin-dir snapshot, the health check and
// the rollback; this route only orders the calls and records the result in organizations.metadata.wp_update_latest.
//
// Per plugin the gate answers updated | unchanged | refused | rolled_back (exit 0), or fails (exit != 0).
//   refused      -> status skipped_license (licensed plugin: update it in wp-admin); the wave goes on
//   rolled_back  -> status failed; the gate restored the site; the wave STOPS (any wave)
//   gate failure -> status failed; the wave STOPS (any wave): exit 3 may mean the restore itself failed, and a timeout
//                   leaves the host still working under the site's lock -- a human looks before the next plugin.
// Plugins in client_config.license_gated are sent with `license-gated` (refused without being attempted).
// The gate also refuses on its own a new version with no download package.
//
// Target: client_config.host_slug = the site's code on ks-aw-01 (sites.d or sites-adopted.d, render.sh).
// Auth: Clerk role (operator+) OR X-Ops-Sync-Key header.

import { NextRequest } from "next/server";
import { resolveOpsRole, canSyncWpReport } from "../../../../../../lib/ops-role";
import {
  getSupabaseServerClient,
  getSupabaseWriteClient,
} from "../../../../../../lib/supabase-server";
import { timingSafeEqual } from "../../../../../../lib/ops-inbox/verifyIngestToken";
import { beginOpsActionRun, finishOpsActionRun } from "../../../../../../lib/ops-actions/record";
import { checkProductionChangeAllowed } from "../../../../../../lib/system-modes/production-change-gate";
import { blockedChangeResponse } from "../../../../../../lib/system-modes/blocked-change";
import type { ClientConfig, WpUpdateLatest } from "../../../../../../app/api/ops/clients/route";
import {
  createSiteGateClient,
  isGateTimeout,
  PLUGIN_UPDATE_TIMEOUT_MS,
  SITE_SLUG_RE,
  sshGateTransport,
  unconfiguredTransport,
} from "../../../../../../lib/site-flow/gate-client";

export const dynamic = "force-dynamic";

const PLUGIN_SLUG_RE = /^[a-z0-9][a-z0-9-]{0,62}$/; // = aw-hosting-gate.sh PLUGIN_SLUG_RE
// An SSE comment line every 20 s while a gate call runs: a plugin-update can take minutes with no log line, and the
// proxies in front (nginx, Cloudflare ~100 s) close an idle response. WpUpdateButtons reads only `data:` lines.
const HEARTBEAT_MS = 20_000;
export const maxDuration = 3600;

// ── Auth ──────────────────────────────────────────────────────────────────────

const SYNC_KEY = process.env.OPS_PROXY_SHARED_SECRET ?? "";

function isAuthorized(request: NextRequest): boolean {
  const { role } = resolveOpsRole(request);
  if (canSyncWpReport(role)) return true;
  const syncKey = request.headers.get("x-ops-sync-key") ?? "";
  return !!(SYNC_KEY && timingSafeEqual(syncKey, SYNC_KEY));
}

// ── ops_action_runs audit trail (2026-07-03) ─────────────────────────────────
// Every wave run is recorded via the shared recorder (lib/ops-actions/record)
// so /ops/clients/[slug] 維護 tab「最近工作流程執行」shows maintenance history.
// Seed values mirror migrations/0057_seed_wp_maintenance_action.sql.

const WP_UPDATE_ACTION_KEY = "ops.maintenance.wp-plugin-update";

function beginActionRun(opts: {
  organizationId: string;
  clientSlug: string;
  actorRole: "owner" | "admin" | "operator" | "viewer";
  wave: string;
  plugins: string[];
}): Promise<string | null> {
  return beginOpsActionRun({
    actionKey: WP_UPDATE_ACTION_KEY,
    displayName: "WP plugin update (maintenance)",
    riskLevel: "medium",
    organizationId: opts.organizationId,
    actorRole: opts.actorRole,
    inputPayload: { wave: opts.wave, plugins: opts.plugins },
    metadata: { client_slug: opts.clientSlug, source: "web_ui" },
  });
}

type PluginResult = NonNullable<WpUpdateLatest["results"]>[number];

const str = (v: unknown) => (typeof v === "string" && v ? v : "?");

// ── Main route ────────────────────────────────────────────────────────────────

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  if (!isAuthorized(request)) {
    return new Response("Forbidden", { status: 403 });
  }

  const { slug } = await params;

  // WpUpdateButtons.tsx sends the wave as a query param and no body at all --
  // query wins when present, so the JSON-body path (the route's original contract,
  // kept for any other caller) is only read as a fallback, and an empty body there
  // is not an error (just no wave, which fails validation below the same as before).
  let wave: string | undefined = new URL(request.url).searchParams.get("wave") ?? undefined;
  if (!wave) {
    const raw = await request.text();
    if (raw) {
      let body: { wave?: string } | null;
      try {
        body = JSON.parse(raw) as { wave?: string } | null;
      } catch {
        return new Response("Invalid JSON", { status: 400 });
      }
      wave = body !== null && typeof body === "object" ? body.wave : undefined;
    }
  }
  if (wave !== "wave1" && wave !== "wave2" && wave !== "wave3") {
    return new Response("wave must be wave1 | wave2 | wave3", { status: 400 });
  }

  const supabase = getSupabaseServerClient();
  if (!supabase) {
    return new Response("Supabase not configured", { status: 503 });
  }

  const { data: org } = await supabase
    .from("organizations")
    .select("id,slug,name,metadata")
    .eq("slug", slug)
    .maybeSingle();

  if (!org) {
    return new Response("Org not found", { status: 404 });
  }

  // Checked once here, before the wave starts -- not re-checked mid-wave (a mode flip during a
  // running wave does not abort it; the operator's stop button -- the client closing the stream, checked
  // before each plugin -- and the stop-on-failure rule are the in-flight safety net, same as the repair
  // center's tryRemediate does not re-check per step).
  const gate = await checkProductionChangeAllowed(getSupabaseWriteClient(), org.id);
  if (!gate.allowed) {
    return blockedChangeResponse(gate.mode);
  }

  const meta = (org.metadata as Record<string, unknown>) ?? {};
  const cfg = (meta.client_config as ClientConfig) ?? {};

  const hostSlug = cfg.host_slug ?? "";
  if (!SITE_SLUG_RE.test(hostSlug)) {
    return new Response(
      "client_config.host_slug is not set -- the site's code on ks-aw-01 (registered in sites.d or, for a hand-built site, sites-adopted.d via register-existing-site.sh)",
      { status: 400 },
    );
  }
  const plugins: string[] = cfg.waves?.[wave] ?? [];
  const licenseGated = new Set(cfg.license_gated ?? []);
  if (plugins.some((p) => !PLUGIN_SLUG_RE.test(p))) {
    return new Response("Invalid plugin slug in client_config waves", { status: 400 });
  }

  // Audit actor: Clerk role when it authorized the call, otherwise the
  // machine sync-key path acted — record as operator.
  const { role: resolvedRole } = resolveOpsRole(request);
  const actorRole = canSyncWpReport(resolvedRole) ? resolvedRole : "operator";

  const host = createSiteGateClient(
    { provider: "ks-aw-01-docker", slug: hostSlug, domain: null },
    sshGateTransport(PLUGIN_UPDATE_TIMEOUT_MS) ?? unconfiguredTransport,
  );

  // ── SSE stream ───────────────────────────────────────────────────────────

  const encoder = new TextEncoder();

  // The stop button aborts the browser's fetch (WpUpdateButtons). The plugin already at the gate runs to the end (the
  // gate holds the site's lock and rolls back on its own); no further plugin is sent.
  let clientGone = false;
  request.signal?.addEventListener("abort", () => {
    clientGone = true;
  });

  const stream = new ReadableStream({
    cancel() {
      clientGone = true;
    },
    async start(controller) {
      const enqueue = (s: string) => {
        try {
          controller.enqueue(encoder.encode(s));
        } catch {
          /* stream closed */
        }
      };
      const send = (obj: unknown) => enqueue(`data: ${JSON.stringify(obj)}\n\n`);
      const log = (message: string) => send({ type: "log", message });

      let auditRunId: string | null = null;
      try {
        if (plugins.length === 0) {
          log(`⚠️ ${wave} 尚無指派外掛 — 請在 Supabase client_config.waves.${wave} 新增外掛名稱`);
          send({ type: "done", result: { updated_count: 0, failed_count: 0, ok: true, wave } });
          return;
        }

        log(`🚀 開始 ${wave} 更新，共 ${plugins.length} 個外掛（主機閘：先備份，失敗自動還原）`);
        log(`   外掛清單：${plugins.join(", ")}`);
        auditRunId = await beginActionRun({ organizationId: org.id, clientSlug: org.slug, actorRole, wave, plugins });

        const results: PluginResult[] = [];
        let stopped = false;
        let rolledBack = false;
        let aborted = false;
        for (const [i, plugin] of plugins.entries()) {
          if (clientGone) {
            aborted = true;
            stopped = true;
            break;
          }
          const gated = licenseGated.has(plugin);
          log(`\n🔄 [${i + 1}/${plugins.length}] ${plugin}${gated ? "（需授權）" : ""}`);
          const heartbeat = setInterval(() => enqueue(": ping\n\n"), HEARTBEAT_MS);
          let r;
          try {
            r = await host.wp("plugin-update", gated ? [plugin, "license-gated"] : [plugin]);
          } finally {
            clearInterval(heartbeat);
          }
          if (!r.ok) {
            results.push({ plugin, from: "?", to: "?", status: "failed" });
            log(isGateTimeout(r)
              ? `❌ ${plugin}：主機超過 ${PLUGIN_UPDATE_TIMEOUT_MS / 60_000} 分鐘未回覆，主機仍在處理，結果未知`
              : `❌ ${plugin}：主機閘失敗（${r.error}）${r.detail}`);
            stopped = true;
            break;
          }
          const { state, from, to, detail } = r.data;
          if (state === "updated") {
            results.push({ plugin, from: str(from), to: str(to), status: "updated" });
            log(`✅ ${plugin} 已更新 ${str(from)} → ${str(to)}`);
          } else if (state === "unchanged") {
            results.push({ plugin, from: str(from), to: str(to), status: "unchanged" });
            log(`➖ ${plugin} 無需更新（${str(detail)}）`);
          } else if (state === "refused") {
            results.push({ plugin, from: str(from), to: str(from), status: "skipped_license" });
            log(`🔑 ${plugin} 需授權，略過：${str(detail)}`);
          } else {
            // rolled_back, or a state this route does not know: never counted as success.
            results.push({ plugin, from: str(from), to: str(to), status: "failed" });
            rolledBack = state === "rolled_back";
            log(state === "rolled_back"
              ? `❌ ${plugin} 更新後網站異常，主機已還原到 ${str(from)}：${str(detail)}`
              : `❌ ${plugin} 主機回覆未知狀態 ${str(state)}`);
            stopped = true;
            break;
          }
        }
        // A stop pressed while the last plugin was at the gate leaves no next iteration to see it: decide here, once.
        if (clientGone) aborted = true;
        if (aborted) log("⛔ 操作者中止，未送出後續外掛");
        else if (stopped) log("⛔ 遇到失敗，停止此 wave 的後續外掛");

        const count = (s: PluginResult["status"]) => results.filter((x) => x.status === s).length;
        const failedCount = count("failed");
        const allOk = failedCount === 0 && !stopped && !aborted;
        log(`\n📊 完成：已更新 ${count("updated")}，無需更新 ${count("unchanged")}，需授權 ${count("skipped_license")}，失敗 ${failedCount}${stopped ? "（中途停止）" : ""}`);

        const finalResult = {
          wave,
          ran_at: new Date().toISOString(),
          ok: allOk,
          updated_count: count("updated"),
          skipped_license_count: count("skipped_license"),
          failed_count: failedCount,
          stopped,
          aborted,
          rollback: rolledBack,
          client: org.slug,
          plugins_group: wave,
          results,
        };
        await writeFinalResult(org.id, org.slug, finalResult);
        await finishOpsActionRun(auditRunId, allOk, finalResult);
        send({ type: "done", result: finalResult });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        log(`🔴 錯誤：${msg}`);
        await finishOpsActionRun(auditRunId, false, {}, msg);
        send({ type: "error", message: msg });
      } finally {
        try {
          controller.close();
        } catch {
          /* ignore */
        }
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no", // disable nginx buffering for SSE
    },
  });
}

// ── Write final result to Supabase ────────────────────────────────────────────
// A wave can run N x 10 min, and client_config (waves, license_gated, departments) may be edited meanwhile: re-read the
// metadata just before writing and replace only wp_update_latest, never the copy read when the wave started.

async function writeFinalResult(orgId: string, slug: string, result: Record<string, unknown>) {
  const supabaseWrite = getSupabaseWriteClient();
  if (!supabaseWrite) return;

  const { data: current, error: readError } = await supabaseWrite
    .from("organizations")
    .select("metadata")
    .eq("id", orgId)
    .maybeSingle();
  if (readError || !current) {
    console.error(`wp-update writeFinalResult: metadata re-read failed for ${slug}: ${readError?.message ?? "no row"}`);
    return;
  }

  const updatedMeta = {
    ...((current.metadata as Record<string, unknown>) ?? {}),
    wp_update_latest: {
      ...result,
      synced_at: new Date().toISOString(),
      source: "web_ui",
    },
  };

  const { error } = await supabaseWrite
    .from("organizations")
    .update({ metadata: updatedMeta })
    .eq("id", orgId);
  if (error) console.error(`wp-update writeFinalResult failed for ${slug}: ${error.message}`);
}

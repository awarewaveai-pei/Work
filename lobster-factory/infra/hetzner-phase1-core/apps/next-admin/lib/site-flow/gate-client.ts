// Host gate client for site-flow steps (SITE-FLOW-COMPLETION-PLAN.md §1-3, card SF-G). next-admin holds no host
// shell (I3): every host action is one line to the SSH forced command scripts/aw-hosting-gate.sh.
//
// Output contract the gate's site-* verbs follow (aw-hosting-gate.sh header): exit 0 = done, 126 = verb not
// allowed, the host switch AW_SITE_VERBS is off, or (site-create) ingress=product-gateway for a slug the host does not
// list in AW_SITE_GATEWAY_SLUGS; anything else = failed; stdout's last non-empty line is one JSON object. site-create
// answers {"job":"sj-..."}; site-job answers {"state":"running"|"succeeded"|"failed","detail":"..."}.
//
// Provider adapter: ks-aw-01-docker speaks site-* verbs; ks-aw-01-staging-subdir maps the few wp sub-verbs that
// have a staging meaning onto the existing `staging-wp <slug>` (fixed scripts built here; no caller text reaches
// the script). Container steps (preflight/create/vhost/job) do not exist for a staging subdirectory site.
//
// Traps: the gate's grammar is the authority; the checks here only refuse obviously bad input before it costs an
// SSH round trip. Never put a secret on the command line (it lands in the host's auth log).
// - site-* verbs take NO stdin: the gate answers 126 to any byte on stdin (aw-hosting-gate.sh "site verbs take no
//   stdin"). Only the staging adapter sends stdin (its own fixed script, to staging-wp).
// - A gate call that outlives GATE_TIMEOUT_MS is a `transport` error, but the host does NOT stop: the gate ignores the
//   hangup and finishes under the site's slug lock. isLockBusy() reads the gate's "another ... is running" refusal.

import { connectSsh, readSshTargetFromEnv, sshExec, type SshExecResult } from "@/lib/repair-center/ssh";
import type { Client as SshClient } from "ssh2";

export const SITE_SLUG_RE = /^[a-z0-9][a-z0-9-]{0,39}$/; // = aw-hosting-gate.sh SLUG_RE
export const SITE_DOMAIN_RE = /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
export const SITE_JOB_RE = /^sj-[0-9]{14}-[0-9a-f]{8}$/;
const WP_ARG_RE = /^[A-Za-z0-9._:/@+=][A-Za-z0-9._:/@+=-]{0,511}$/; // never starts with "-" (no option smuggling)
const PLUGIN_SLUG_RE = /^[a-z0-9][a-z0-9-]{0,62}$/; // = provision-staging PLUGIN_SLUG_RE
const MAINWP_ID_RE = /^[0-9a-f]{32,128}$/; // = provision-staging prepareMainWpChild
const STAGING_ROOT = "/var/www/html/staging"; // = aw-hosting-gate.sh ROOT
export const STAGING_ADMIN_USER = "admin"; // = provision-staging STAGING_ADMIN_USER
export const BRIDGE_KEY_ID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,190}$/; // = aw-hosting-gate.sh KEYID_RE
export const BRIDGE_PUBKEY_RE = /^[A-Za-z0-9+/]{43}=$/; // = aw-hosting-gate.sh PUBKEY_RE (32-byte Ed25519 public key)
const GATE_TIMEOUT_MS = 90_000; // under Cloudflare's ~100 s; anything longer is a background job
/**
 * `site-wp <slug> plugin-update`: one call = 2 health probes (<= 20 s each) + full DB export + plugin-dir snapshot +
 * `wp plugin update` (download) + 2 probes, and on failure a DB import + probes (aw-hosting-gate.sh plugin-update).
 * A live shop's DB export alone can pass 90 s. The caller (wp-update route) streams SSE with a heartbeat, so the
 * Cloudflare limit does not apply to it. 10 min = the step budget with a slow restore; past it the result is unknown
 * (the gate keeps going under the slug lock) and the caller stops the wave.
 */
export const PLUGIN_UPDATE_TIMEOUT_MS = 600_000;

export const WP_SUBVERBS = ["install", "plugins", "open", "close", "set-mainwp-id", "put-bridge-pubkey", "reset-admin-password", "set-oracle-engine-url", "plugin-update"] as const;
export type WpSubverb = (typeof WP_SUBVERBS)[number];

export interface GateTransport {
  exec(command: string, stdin?: string): Promise<SshExecResult>;
}

export type GateError = "invalid_argument" | "unsupported_on_provider" | "not_allowed" | "failed" | "bad_output" | "transport";
export type GateCall<T> = { ok: true; data: T } | { ok: false; error: GateError; detail: string };

export type HostJobState = "running" | "succeeded" | "failed";
export interface HostJobStatus {
  state: HostJobState;
  detail: string;
}

export const WP_EMAIL_RE = /^[a-z0-9._%+-]{1,64}@([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/; // = gate EMAIL_RE
export const WP_EMAIL_MAX = 60; // = gate: WordPress user_login
export const WP_LOCALE_RE = /^[a-z]{2,3}(_[A-Z]{2})?$/; // = gate LOCALE_RE
/** aware-wave-oracle "Engine URL (server)": = gate ENGINE_URL_RE (lowercase host, optional port, nothing after). */
export const ENGINE_URL_RE = /^https?:\/\/[a-z0-9]([a-z0-9.-]{0,251}[a-z0-9])?(:[0-9]{2,5})?$/;

/** The call reached the host and outlived its sshGateTransport timeout: the host keeps going. Any other
 *  transport failure (connect, auth) means nothing reached the host. */
export function isGateTimeout(call: GateCall<unknown>): boolean {
  return "error" in call && call.error === "transport" && call.detail.startsWith("gate_timeout_");
}

/** The gate's refusal when another create/vhost/wp/teardown of the same site holds its slug lock. */
export function isLockBusy(call: GateCall<unknown>): boolean {
  return "error" in call && call.error === "failed" && /another create\/vhost\/wp\/teardown of \S+ is running/.test(call.detail);
}

export interface SiteGateClient {
  readonly provider: string;
  preflight(): Promise<GateCall<Record<string, unknown>>>;
  /** Starts the background container job with the environment's ingress; returns its id. */
  create(): Promise<GateCall<{ jobId: string }>>;
  vhost(): Promise<GateCall<Record<string, unknown>>>;
  /** Docker sites: fixed sub-verb + white-listed args, never stdin. Staging: a fixed script built here. */
  wp(sub: WpSubverb, args?: string[]): Promise<GateCall<Record<string, unknown>>>;
  job(jobId: string): Promise<GateCall<HostJobStatus>>;
}

export type GateIngress = "host-vhost" | "product-gateway";

export interface GateTarget {
  provider: string;
  slug: string | null;
  domain: string | null;
  /** environments.metadata.ingress; anything else = null (create refuses rather than guess). */
  ingress?: GateIngress | null;
}

type EnvLike = { hosting_provider: string | null; base_url: string | null; wp_root_path: string | null; metadata: Record<string, unknown> };

/** environments.metadata.ingress; absent = host-vhost (records.ts DEFAULT_INGRESS), unknown value = null. */
export function ingressOf(env: Pick<EnvLike, "metadata">): GateIngress | null {
  const v = env.metadata?.ingress;
  if (v === undefined || v === null) return "host-vhost";
  return v === "host-vhost" || v === "product-gateway" ? v : null;
}

/**
 * Host identity of an environment. Docker sites: slug = environments.metadata.host_slug (written by the step that
 * creates the row), domain = base_url's host. Staging subdirectory: slug from wp_root_path, as provision-staging does.
 */
export function gateTargetOf(env: EnvLike): GateTarget {
  const provider = env.hosting_provider ?? "";
  let domain: string | null = null;
  try {
    domain = env.base_url ? new URL(env.base_url).hostname.toLowerCase() : null;
  } catch {
    domain = null;
  }
  if (domain && (domain.length > 253 || !SITE_DOMAIN_RE.test(domain))) domain = null;
  let slug: string | null = null;
  if (provider === "ks-aw-01-staging-subdir") {
    const p = (env.wp_root_path ?? "").replace(/\/+$/, "");
    const s = p.startsWith(`${STAGING_ROOT}/`) ? p.slice(STAGING_ROOT.length + 1) : "";
    slug = SITE_SLUG_RE.test(s) ? s : null;
  } else {
    const s = env.metadata?.host_slug;
    slug = typeof s === "string" && SITE_SLUG_RE.test(s) ? s : null;
  }
  return { provider, slug, domain, ingress: ingressOf(env) };
}

const fail = <T>(error: GateError, detail: string): GateCall<T> => ({ ok: false, error, detail });

function lastJson(stdout: string): Record<string, unknown> | null {
  const line = stdout.split("\n").map((l) => l.trim()).filter(Boolean).pop();
  if (!line) return null;
  try {
    const v = JSON.parse(line);
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

async function run(transport: GateTransport, command: string, stdin?: string): Promise<GateCall<Record<string, unknown>>> {
  let res: SshExecResult;
  try {
    res = await transport.exec(command, stdin);
  } catch (e) {
    return fail("transport", e instanceof Error ? e.message : String(e));
  }
  const tail = (res.stderr || res.stdout).trim().slice(-400);
  if (res.code === 126) return fail("not_allowed", tail || "gate refused the command (verb not allowed or AW_SITE_VERBS off)");
  if (res.code !== 0) return fail("failed", `exit ${res.code}: ${tail}`);
  const data = lastJson(res.stdout);
  return data ? { ok: true, data } : fail("bad_output", "gate printed no JSON object on its last line");
}

/**
 * Fixed staging-wp scripts for the sub-verbs that mean something on a staging subdirectory site. `set -euo pipefail`
 * is required: the gate runs the script with plain `bash` (aw-hosting-gate.sh run_wp), so without it a failed wp
 * command followed by the closing echo would exit 0 and read as success.
 */
function stagingScript(slug: string, sub: WpSubverb, args: string[]): string[] | string {
  const head = ["set -euo pipefail", `wpcli() { php -d memory_limit=256M /usr/local/bin/wp --path='${STAGING_ROOT}/${slug}/' "$@"; }`];
  switch (sub) {
    case "set-mainwp-id":
      if (args.length !== 1 || !MAINWP_ID_RE.test(args[0])) return "set-mainwp-id needs one hex id";
      return [
        ...head,
        `wpcli option update mainwp_child_uniqueId ${args[0]} --quiet >/dev/null`,
        `wpcli user meta update ${STAGING_ADMIN_USER} mainwp_child_user_enable_passwd_auth_connect 0 --quiet >/dev/null`,
        `echo '{"ok":true}'`,
      ];
    case "plugins":
      if (args.length === 0 || !args.every((a) => PLUGIN_SLUG_RE.test(a))) return "plugins needs WordPress.org plugin slugs";
      return [...head, `wpcli plugin install ${args.join(" ")} --activate --quiet >/dev/null`, `echo '{"ok":true}'`];
    case "put-bridge-pubkey": {
      // Same PHP as aw-hosting-gate.sh site_wp put-bridge-pubkey: insert, "reused" when the same active key is there,
      // refuse a key_id held by another key or revoked. Only the PUBLIC key travels; values pass the gate's regexes.
      const scope = args[2] ?? "write";
      if (args.length < 2 || args.length > 3 || !BRIDGE_KEY_ID_RE.test(args[0]) || !BRIDGE_PUBKEY_RE.test(args[1]) || !["read", "write"].includes(scope)) {
        return "put-bridge-pubkey needs a key id, a base64 Ed25519 public key and read|write";
      }
      const php = [
        'global $wpdb; $t = $wpdb->prefix . "awbridge_keys";',
        'if ($wpdb->get_var($wpdb->prepare("SHOW TABLES LIKE %s", $t)) !== $t) { fwrite(STDERR, "awbridge_keys table missing (wp-bridge not active)"); exit(3); }',
        '$k = getenv("AW_KEY_ID"); $p = getenv("AW_PUB"); $s = getenv("AW_SCOPE");',
        '$row = $wpdb->get_row($wpdb->prepare("SELECT public_key, status FROM $t WHERE key_id = %s", $k));',
        'if ($row) { if ($row->public_key === $p && $row->status === "active") { echo "reused"; exit(0); } fwrite(STDERR, "key_id exists with another key or is revoked"); exit(3); }',
        '$ok = $wpdb->insert($t, array("key_id" => $k, "public_key" => $p, "scope" => $s, "status" => "active", "ip_allowlist" => null, "created_at" => time()), array("%s", "%s", "%s", "%s", "%s", "%d"));',
        'echo $ok ? "created" : "failed"; exit($ok ? 0 : 3);',
      ].join(" ");
      return [
        ...head,
        `export AW_KEY_ID='${args[0]}' AW_PUB='${args[1]}' AW_SCOPE='${scope}'`,
        `out="$(wpcli eval '${php}' </dev/null)"`,
        `[ "$out" = created ] || [ "$out" = reused ] || { echo "put-bridge-pubkey: $out" >&2; exit 3; }`,
        `printf '{"state":"%s","key_id":"%s"}\\n' "$out" '${args[0]}'`,
      ];
    }
    default:
      return `wp ${sub} has no staging-subdir mapping`;
  }
}

export function createSiteGateClient(target: GateTarget, transport: GateTransport): SiteGateClient {
  const { provider, slug, domain } = target;
  const ingress = target.ingress === undefined ? "host-vhost" : target.ingress;
  const docker = provider === "ks-aw-01-docker";
  const staging = provider === "ks-aw-01-staging-subdir";
  const needSlug = <T>(): GateCall<T> | null => (slug ? null : fail("invalid_argument", "environment has no valid host slug"));
  const dockerOnly = <T>(verb: string): GateCall<T> | null =>
    docker ? needSlug<T>() : fail("unsupported_on_provider", `${verb} is not available for hosting_provider ${provider || "(none)"}`);

  return {
    provider,
    async preflight() {
      const bad = dockerOnly<Record<string, unknown>>("site-preflight");
      if (bad) return bad;
      if (!domain) return fail("invalid_argument", "environment base_url has no valid domain");
      return run(transport, `site-preflight ${slug} ${domain}`);
    },
    async create() {
      const bad = dockerOnly<{ jobId: string }>("site-create");
      if (bad) return bad;
      if (!domain) return fail("invalid_argument", "environment base_url has no valid domain");
      if (!ingress) return fail("invalid_argument", "environment metadata.ingress is neither host-vhost nor product-gateway");
      const r = await run(transport, `site-create ${slug} ${domain} ${ingress}`);
      if ("error" in r) return fail(r.error, r.detail);
      const job = r.data.job;
      return typeof job === "string" && SITE_JOB_RE.test(job) ? { ok: true, data: { jobId: job } } : fail("bad_output", "site-create returned no job id");
    },
    async vhost() {
      const bad = dockerOnly<Record<string, unknown>>("site-vhost");
      if (bad) return bad;
      return run(transport, `site-vhost ${slug}`);
    },
    async wp(sub, args = []) {
      if (!(WP_SUBVERBS as readonly string[]).includes(sub)) return fail("invalid_argument", `unknown wp sub-verb ${String(sub)}`);
      const noSlug = needSlug<Record<string, unknown>>();
      if (noSlug) return noSlug;
      if (!args.every((a) => WP_ARG_RE.test(a))) return fail("invalid_argument", "wp argument outside the allowed characters");
      if (docker) return run(transport, ["site-wp", slug, sub, ...args].join(" "));
      if (staging) {
        const script = stagingScript(slug as string, sub, args);
        if (typeof script === "string") return fail("unsupported_on_provider", script);
        return run(transport, `staging-wp ${slug}`, script.join("\n") + "\n");
      }
      return fail("unsupported_on_provider", `wp is not available for hosting_provider ${provider || "(none)"}`);
    },
    async job(jobId) {
      const bad = dockerOnly<HostJobStatus>("site-job");
      if (bad) return bad;
      if (!SITE_JOB_RE.test(jobId)) return fail("invalid_argument", "malformed job id");
      const r = await run(transport, `site-job ${jobId}`);
      if ("error" in r) return fail(r.error, r.detail);
      const state = r.data.state;
      if (state !== "running" && state !== "succeeded" && state !== "failed") return fail("bad_output", "site-job returned no known state");
      return { ok: true, data: { state, detail: typeof r.data.detail === "string" ? r.data.detail.slice(0, 400) : "" } };
    },
  };
}

/** The production transport: the HOSTING_BRIDGE_SSH_* key (host key pinned), one connection per call. Null = not configured.
 *  timeoutMs: GATE_TIMEOUT_MS, or PLUGIN_UPDATE_TIMEOUT_MS for a caller that keeps its own response alive. */
export function sshGateTransport(timeoutMs: number = GATE_TIMEOUT_MS): GateTransport | null {
  const target = readSshTargetFromEnv("HOSTING_BRIDGE", { explicit: true });
  if (!target) return null;
  return {
    async exec(command, stdin) {
      let conn: SshClient | null = null;
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        return await Promise.race([
          (async () => {
            conn = await connectSsh(target);
            return sshExec(conn, command, stdin);
          })(),
          new Promise<never>((_, reject) => {
            timer = setTimeout(() => reject(new Error(`gate_timeout_${timeoutMs}ms`)), timeoutMs);
          }),
        ]);
      } finally {
        clearTimeout(timer);
        try {
          (conn as SshClient | null)?.end();
        } catch {
          /* already closed */
        }
      }
    },
  };
}

/** A transport for an unconfigured bridge: every call fails as a transport error (reads show "unknown", never done). */
export const unconfiguredTransport: GateTransport = {
  exec: async () => {
    throw new Error("hosting bridge SSH not configured (HOSTING_BRIDGE_SSH_*)");
  },
};

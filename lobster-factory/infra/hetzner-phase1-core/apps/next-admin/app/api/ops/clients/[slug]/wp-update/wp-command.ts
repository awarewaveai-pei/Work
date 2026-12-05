import type { ClientConfig } from "../../../../../../app/api/ops/clients/route";

// Builds a wp-cli command for the client's runtime. host: bare `wp` on the SSH host. docker: wp inside the
// named container via `sudo -n docker exec` (ubuntu on ks-aw-01 has sudo -n docker). Both use --path = WP root.
// Not in route.ts: Next.js route files may export only handlers and route config (app/__tests__/route-exports.test.ts).
// Superseded by the host gate verb in card U2 (agency-os/handoffs/2026-12-05-soulful-content-program/DESIGN.md D1).
export function wpCommand(cfg: ClientConfig, sub: string): string {
  const prefix = cfg.wp_runtime === "docker" ? `sudo -n docker exec ${cfg.docker_container} ` : "";
  return `${prefix}wp ${sub} --path="${cfg.wp_path}" --allow-root`;
}

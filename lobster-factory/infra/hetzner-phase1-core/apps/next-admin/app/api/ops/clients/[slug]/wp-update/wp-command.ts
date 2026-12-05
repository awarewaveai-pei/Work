import type { ClientConfig } from "../../route";

// Builds a wp-cli command for the client's runtime. host: bare `wp` on the SSH host. docker: wp inside the
// named container via `sudo -n docker exec` (ubuntu on ks-aw-01 has sudo -n docker). Both use --path = WP root.
// Kept out of route.ts: a route file may export only what Next.js accepts (app/__tests__/route-exports.test.ts).
export function wpCommand(cfg: ClientConfig, sub: string): string {
  const prefix = cfg.wp_runtime === "docker" ? `sudo -n docker exec ${cfg.docker_container} ` : "";
  return `${prefix}wp ${sub} --path="${cfg.wp_path}" --allow-root`;
}

import { describe, expect, it } from "vitest";
import { wpCommand } from "./wp-command";

describe("wpCommand", () => {
  it("host runtime runs bare wp with --path", () => {
    expect(wpCommand({ wp_path: "/var/www/html" }, "plugin update akismet")).toBe(
      'wp plugin update akismet --path="/var/www/html" --allow-root',
    );
  });

  it("docker runtime wraps wp in sudo -n docker exec <container>", () => {
    expect(
      wpCommand({ wp_path: "/var/www/html", wp_runtime: "docker", docker_container: "soulful-wp" }, "plugin get akismet --field=version"),
    ).toBe('sudo -n docker exec soulful-wp wp plugin get akismet --field=version --path="/var/www/html" --allow-root');
  });
});

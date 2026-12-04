import { describe, expect, it } from "vitest";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cronCadence } from "../cron-cadence";
import { HOST_JOBS, HOST_UI } from "../host-jobs";
import { planAlerts } from "../alerts";
import { hostScheduleRows, hostScheduleRowsFrom, type HostSchedulesDoc } from "../adapters/host-schedules";

const NOW = Date.parse("2026-10-24T12:00:00Z");
const iso = (msAgo: number) => new Date(NOW - msAgo).toISOString();
const H = 3_600_000;

describe("cronCadence (UTC cron -> Taipei text)", () => {
  it.each([
    ["0 10,22 * * *", "每天 06:00、18:00", 12 * H],
    ["0 19 * * *", "每天 03:00", 24 * H],
    ["30 3 * * 0", "每週日 11:30", 7 * 24 * H],
    ["0 20 * * 0", "每週一 04:00", 7 * 24 * H],
    ["15 4 1 * *", "每月 1 日 12:15", 31 * 24 * H],
    ["15 20 1 * *", "每月 2 日 04:15", 31 * 24 * H],
    ["*/10 * * * *", "每 10 分鐘", 10 * 60_000],
    ["* * * * *", "每分鐘", 60_000],
    ["@every 60s", "每 1 分鐘", 60_000],
    ["@daily", "每天", 24 * H],
  ])("%s", (expr, text, interval) => {
    expect(cronCadence(expr)).toEqual({ text, intervalMs: interval });
  });

  it("an unparsed shape shows raw and claims no interval", () => {
    expect(cronCadence("24 0 1-7 * *")).toEqual({ text: "24 0 1-7 * *（UTC）", intervalMs: null });
  });
});

function doc(entries: HostSchedulesDoc["entries"], extra: Partial<HostSchedulesDoc> = {}): HostSchedulesDoc {
  // Every registered job present and ok, so a test only sees the rows it is about.
  const ok = Object.keys(HOST_JOBS)
    .filter((k) => !entries.some((e) => e.key === k))
    .map((k) => ({ source: "/etc/cron.d/x", schedule: "* * * * *", key: k, records_result: true, log: null,
      last: { started_at: iso(1000), finished_at: iso(1000), exit_code: 0 } }));
  return { generated_at: iso(60_000), entries: [...entries, ...ok], cron_files_drift: [], ...extra };
}
const row = (rows: ReturnType<typeof hostScheduleRowsFrom>, key: string) => rows.find((r) => r.key === key);
const ent = (key: string | null, last: HostSchedulesDoc["entries"][0]["last"], over: object = {}) =>
  ({ source: "/etc/cron.d/awarewave-schedules", schedule: "0 10,22 * * *", key, records_result: true, log: "/var/log/v.log", last, ...over });

describe("hostScheduleRowsFrom", () => {
  it("a run that exited non-zero is failed, with its exit code", () => {
    const r = row(hostScheduleRowsFrom(doc([ent("reconcile_videos", { started_at: iso(H), finished_at: iso(H), exit_code: 1 })]), NOW), "reconcile_videos");
    expect(r).toMatchObject({ state: "failed", label: HOST_JOBS.reconcile_videos.label, cadence: "每天 06:00、18:00" });
    expect(r?.detail).toContain("1");
  });

  it("a run older than its interval allows is stale, a recent one ok", () => {
    const late = row(hostScheduleRowsFrom(doc([ent("reconcile_videos", { started_at: iso(20 * H), finished_at: iso(20 * H), exit_code: 0 })]), NOW), "reconcile_videos");
    const fresh = row(hostScheduleRowsFrom(doc([ent("reconcile_videos", { started_at: iso(2 * H), finished_at: iso(2 * H), exit_code: 0 })]), NOW), "reconcile_videos");
    expect([late?.state, fresh?.state]).toEqual(["stale", "ok"]);
  });

  it("a host line no one registered is shown, never dropped", () => {
    const rows = hostScheduleRowsFrom(doc([ent(null, null, { records_result: false, command: "/root/new-job.sh" })]), NOW);
    const r = rows.find((x) => x.state === "unregistered");
    expect(r?.description).toContain("/root/new-job.sh");
    expect(rows[0]).toBe(r); // problems are listed before the groups
  });

  it("a registered job missing on the host is shown as missing", () => {
    const d = doc([]);
    d.entries = d.entries.filter((e) => e.key !== "lobster_backup");
    expect(row(hostScheduleRowsFrom(d, NOW), "lobster_backup")?.state).toBe("missing");
  });

  it("an old inventory marks every row stale instead of trusting its ok", () => {
    const rows = hostScheduleRowsFrom(doc([], { generated_at: iso(2 * H) }), NOW);
    expect(rows.every((r) => r.state === "stale")).toBe(true);
  });

  it("a success record with an unreadable time is not ok", () => {
    const r = row(hostScheduleRowsFrom(doc([ent("reconcile_videos", { started_at: "x", finished_at: "not-a-time", exit_code: 0 })]), NOW), "reconcile_videos");
    expect(r?.state).toBe("missing");
  });

  it("a partial inventory does not claim a job is gone from the host", () => {
    const d = doc([], { errors: ["systemctl list-timers: failed"] });
    d.entries = d.entries.filter((e) => e.key !== "awarewave_endpoint_alert");
    const rows = hostScheduleRowsFrom(d, NOW);
    expect(row(rows, "host_inventory_errors")?.state).toBe("failed");
    expect(row(rows, "awarewave_endpoint_alert")?.state).toBe("stale");
  });

  it("a stopped systemd timer is never ok, whatever its last result", () => {
    const r = row(hostScheduleRowsFrom(doc([ent("awarewave_endpoint_alert", { started_at: iso(1000), finished_at: iso(1000), exit_code: 0 }, { schedule: "@inactive" })]), NOW), "awarewave_endpoint_alert");
    expect(r?.state).toBe("stale");
  });

  it("an old inventory keeps a known failure red", () => {
    const rows = hostScheduleRowsFrom(doc([ent("reconcile_videos", { started_at: iso(H), finished_at: iso(H), exit_code: 1 })], { generated_at: iso(2 * H) }), NOW);
    expect(row(rows, "reconcile_videos")?.state).toBe("failed");
  });

  it("a job whose exit code cannot fail says so when ok", () => {
    const r = row(hostScheduleRowsFrom(doc([]), NOW), "mainwp_wp_cron");
    expect(r?.state).toBe("ok");
    expect(r?.detail).not.toBe("");
  });

  it("a pg_cron or n8n job is named from its source, not unregistered", () => {
    const rows = hostScheduleRowsFrom(doc([
      ent("pg_cron_archive", { started_at: null, finished_at: iso(H), exit_code: 1 }, { source: "pg_cron:supabase-db", schedule: "0 2 * * *", name: "archive" }),
      ent("n8n_abc", { started_at: null, finished_at: iso(H), exit_code: 0 }, { source: "n8n:abc", schedule: "@timer", name: "ping" }),
      ent("gha_probe", { started_at: null, finished_at: iso(H), exit_code: 0 }, { source: "github:probe.yml", schedule: "*/5 * * * *", name: "Host liveness probe", stale_after_s: 7200 }),
    ]), NOW);
    expect(row(rows, "gha_probe")).toMatchObject({ state: "ok", group: "external", label: "GitHub 定時檢查：Host liveness probe" });
    expect(row(rows, "pg_cron_archive")).toMatchObject({ state: "failed", group: "external", label: "資料庫排程：archive" });
    expect(row(rows, "n8n_abc")).toMatchObject({ state: "ok", group: "external", cadence: "依觸發器設定" });
    expect(rows.some((r) => r.state === "unregistered")).toBe(false);
  });

  it("a host cron line keyed like a family is still unregistered", () => {
    const rows = hostScheduleRowsFrom(doc([ent("n8n_backup", { started_at: iso(H), finished_at: iso(H), exit_code: 0 })]), NOW);
    expect(rows.find((r) => r.key.includes("n8n_backup"))?.state).toBe("unregistered");
  });

  it("isolated late GitHub runs do not repeatedly announce clock recovery", () => {
    const key = "gha_host_liveness_probe";
    const episode = [{ id: "incident", key, title: "GitHub 定時檢查：Host liveness probe" }];
    // Actual 2026-10-27 gaps: 5h55m, 5h35m, 4h04m; all probes succeeded.
    for (const gap of [5.92, 5.58, 4.07]) {
      const rows = hostScheduleRowsFrom(doc([ent(key, { started_at: null, finished_at: iso(60_000), exit_code: 0 }, {
        source: "github:host-liveness-probe.yml", schedule: "*/5 * * * *", stale_after_s: 7200,
        latest_scheduled_at: iso(60_000), previous_scheduled_at: iso(60_000 + gap * H),
      })]), NOW);
      expect(row(rows, key)).toMatchObject({ state: "stale", detail: expect.stringContaining("GitHub") });
      expect(planAlerts(rows, episode)).toEqual({ red: [], recovered: [] });
    }
  });

  it("a manual success does not make a stalled GitHub clock healthy", () => {
    const rows = hostScheduleRowsFrom(doc([ent("gha_probe", { started_at: null, finished_at: iso(1000), exit_code: 0 }, {
      source: "github:probe.yml", schedule: "*/5 * * * *", stale_after_s: 7200,
      latest_scheduled_at: iso(3 * H), previous_scheduled_at: iso(3 * H + 300_000),
    })]), NOW);
    expect(row(rows, "gha_probe")?.state).toBe("stale");
  });

  it("two timely GitHub runs recover the clock, but a failed probe stays failed", () => {
    const key = "gha_probe";
    const entry = (exit_code: number) => ent(key, { started_at: null, finished_at: iso(60_000), exit_code }, {
      source: "github:probe.yml", schedule: "*/5 * * * *", stale_after_s: 7200,
      latest_scheduled_at: iso(60_000), previous_scheduled_at: iso(360_000),
    });
    const rows = hostScheduleRowsFrom(doc([entry(0)]), NOW);
    expect(row(rows, key)?.state).toBe("ok");
    expect(planAlerts(rows, [{ id: "incident", key, title: "probe" }]).recovered).toHaveLength(1);
    expect(row(hostScheduleRowsFrom(doc([entry(1)]), NOW), key)?.state).toBe("failed");
  });

  it("an off-host source that cannot be read is its own failure and does not stale the host's jobs", () => {
    const d = doc([], { external_errors: ["n8n: connection refused", "github host-liveness-probe.yml: HTTP 503"] });
    d.entries = d.entries.filter((e) => e.key !== "lobster_backup");
    const rows = hostScheduleRowsFrom(d, NOW);
    expect(row(rows, "external_inventory_errors:n8n")?.state).toBe("failed");
    expect(row(rows, "external_inventory_errors:github")?.state).toBe("failed");
    expect(row(rows, "lobster_backup")?.state).toBe("missing");
  });

  it("a report may be as old as its own limit, not its cadence's", () => {
    const at = (days: number) => ent("cloud_weekly_review", { started_at: null, finished_at: iso(days * 24 * H), exit_code: 0 }, { schedule: "@weekly", stale_after_s: 9 * 86400 });
    expect(row(hostScheduleRowsFrom(doc([at(8.5)]), NOW), "cloud_weekly_review")?.state).toBe("ok");
    expect(row(hostScheduleRowsFrom(doc([at(9.5)]), NOW), "cloud_weekly_review")?.state).toBe("stale");
  });

  it("laptop Windows tasks: registered ones in the laptop group, an unknown one of ours shown as unregistered", () => {
    const lap = (name: string, key: string, last: HostSchedulesDoc["entries"][0]["last"]) =>
      ({ source: `laptop:${name}`, schedule: "@daily", key, name, records_result: true, log: null, command: "wscript x.vbs y.ps1", stale_after_s: 3 * 86400, last });
    const rows = hostScheduleRowsFrom(doc([
      lap("AgencyOS-SystemGuard-Daily", "laptop_task_agencyos_systemguard_daily", { started_at: null, finished_at: iso(2 * 24 * H), exit_code: 0 }),
      lap("AgencyOS-MonthlySystemReview", "laptop_task_agencyos_monthlysystemreview", { started_at: null, finished_at: iso(H), exit_code: 3221225786 }),
      lap("Someone-New", "laptop_task_someone_new", { started_at: null, finished_at: iso(H), exit_code: 0 }),
    ]), NOW);
    expect(row(rows, "laptop_task_agencyos_systemguard_daily")).toMatchObject({ state: "ok", group: "laptop", cadence: "每天" });
    expect(row(rows, "laptop_task_agencyos_monthlysystemreview")).toMatchObject({ state: "failed", group: "laptop" });
    const unreg = rows.find((r) => r.key.startsWith("unregistered:laptop:Someone-New"));
    expect(unreg).toMatchObject({ state: "unregistered" });
    expect(unreg?.description).toContain("「Someone-New」");
    expect(cronCadence("@logon")).toEqual({ text: "筆電登入時", intervalMs: null });
  });

  it("a registered laptop task missing from the laptop's list says so, not 'not on the host'", () => {
    const rows = hostScheduleRowsFrom({ generated_at: iso(60_000), entries: [], cron_files_drift: [] }, NOW);
    expect(row(rows, "laptop_task_docker_desktop_runtime_preflight")).toMatchObject({ state: "missing", detail: HOST_UI.detail_not_on_laptop });
  });

  it("cron file drift is its own failed row", () => {
    const rows = hostScheduleRowsFrom(doc([], { cron_files_drift: ["lobster-backup"] }), NOW);
    expect(row(rows, "host_cron_drift")).toMatchObject({ state: "failed" });
  });
});

describe("fx_fetch_cbc registration", () => {
  it("is registered here and rung from cron.d at 17:00 Taipei through the internal fx route", () => {
    expect(HOST_JOBS.fx_fetch_cbc?.label).toBeTruthy();
    const cron = readFileSync(join(__dirname, "../../../../../scripts/cron.d/awarewave-schedules"), "utf8");
    expect(cron).toMatch(/^0 9 \* \* \* root \S+cron-run\.sh fx_fetch_cbc '\S+poke\.sh fx_fetch_cbc \/api\/internal\/fx\/fetch SCHEDULE_INGEST_TOKEN'$/m);
  });
});

describe("hostScheduleRows file read", () => {
  it("no file = one missing row, not an empty section", async () => {
    const rows = await hostScheduleRows(join(tmpdir(), "does-not-exist-host-schedules.json"), NOW);
    expect(rows).toHaveLength(1);
    expect(rows[0].state).toBe("missing");
  });

  it("reads the file the reporter writes", async () => {
    const p = join(mkdtempSync(join(tmpdir(), "hs-")), "host-schedules.json");
    writeFileSync(p, JSON.stringify(doc([])));
    const rows = await hostScheduleRows(p, NOW);
    expect(rows.length).toBe(Object.keys(HOST_JOBS).length);
    expect(rows.every((r) => r.state === "ok")).toBe(true);
  });
});

describe("cron.d/awarewave-schedules vs HOST_JOBS", () => {
  it("every cron-run.sh key in the repo cron file is registered (social_channel_health included)", () => {
    const text = readFileSync(join(__dirname, "../../../../../scripts/cron.d/awarewave-schedules"), "utf8");
    const keys = [...text.matchAll(/^[^#].*cron-run\.sh ([a-z0-9_]+) /gm)].map((m) => m[1]);
    expect(keys).toContain("social_channel_health");
    expect(keys.filter((k) => !HOST_JOBS[k])).toEqual([]);
  });
});

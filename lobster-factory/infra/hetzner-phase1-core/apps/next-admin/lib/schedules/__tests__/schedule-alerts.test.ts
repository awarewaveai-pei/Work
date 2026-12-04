import { describe, expect, it, vi } from "vitest";
import { formatDigest, planAlerts, runScheduleAlerts, runScheduleDigest, type AlertDeps, type OpenEpisode } from "../alerts";
import type { SystemRow } from "../types";
import { acceptanceFor } from "../red-age";

const row = (key: string, state: SystemRow["state"], detail = ""): SystemRow => ({
  key, label: `L-${key}`, description: "", cadence: "", lastAt: null, state, detail,
  details: { what: "", when: "", where: "", look: "", lookHref: "", fail: "" },
});
const ep = (key: string): OpenEpisode => ({ id: `id-${key}`, key, title: `L-${key}` });

function deps(rows: SystemRow[], open: OpenEpisode[], delivered = true, known: string[] = []) {
  const calls: string[] = [];
  const d: AlertDeps = {
    rows: async () => rows,
    openEpisodes: async () => open,
    knownKeys: async () => new Set(known),
    send: vi.fn(async () => {
      calls.push("send");
      return { delivered, complete: delivered, channels: { telegram: delivered ? "sent" : "uncertain:x" } };
    }),
    openEpisode: vi.fn(async (r: SystemRow, reopen: boolean) => (calls.push(`open:${r.key}:${reopen}`), null)),
    resolveEpisode: vi.fn(async (id: string) => (calls.push(`resolve:${id}`), null)),
    pageUrl: "https://x/ops/schedules",
  };
  return { d, calls };
}

describe("planAlerts", () => {
  it("alerts a row that turned red, once", () => {
    const rows = [row("a", "failed"), row("b", "stale"), row("c", "ok")];
    expect(planAlerts(rows, []).red.map((r) => r.key)).toEqual(["a", "b"]);
    expect(planAlerts(rows, [ep("a"), ep("b")]).red).toEqual([]); // still red: no repeat
  });

  it("a stale laptop row is shown but never pushed", () => {
    const laptop: SystemRow = { ...row("laptop_status_reports", "stale"), group: "laptop" };
    expect(planAlerts([laptop, row("a", "failed")], []).red.map((r) => r.key)).toEqual(["a"]);
  });

  it("the daily line does not count a stale laptop row as needing attention", () => {
    const laptop: SystemRow = { ...row("laptop_status_reports", "stale"), group: "laptop" };
    const text = formatDigest([laptop, row("a", "ok")], "u");
    expect(text).toContain("全部正常");
    expect(text).toContain("筆電與雲端有 1 項過時");
  });

  it("recovers only a listed, settled row; missing, unregistered or gone keeps its episode", () => {
    const p = planAlerts([row("a", "ok"), row("t", "untracked"), row("m", "missing"), row("u", "unregistered")], [ep("a"), ep("t"), ep("m"), ep("u"), ep("gone")]);
    expect(p.recovered.map((o) => o.key)).toEqual(["a", "t"]);
    expect(p.red).toEqual([]); // missing / unregistered jobs are not alerted
  });

  it("the reporter down: alert it alone, keep every other episode as it is", () => {
    const rows = [row("host_schedules_report", "stale"), row("a", "stale"), row("b", "stale")];
    expect(planAlerts(rows, [ep("c")])).toEqual({ red: [rows[0]], recovered: [] });
    expect(planAlerts(rows, [ep("host_schedules_report")])).toEqual({ red: [], recovered: [] });
    const unreadable = [row("host_schedules", "missing"), row("backup_coverage", "ok")];
    expect(planAlerts(unreadable, [ep("x")])).toEqual({ red: [unreadable[0]], recovered: [] });
  });
});

describe("runScheduleAlerts", () => {
  it("nothing changed: nothing sent", async () => {
    const { d, calls } = deps([row("a", "ok")], []);
    expect(await runScheduleAlerts(d)).toMatchObject({ ok: true, red: 0, recovered: 0 });
    expect(calls).toEqual([]);
  });

  it("a partial delivery is still ok for this job (the digest reports channels), and is recorded", async () => {
    const { d, calls } = deps([row("a", "failed")], []);
    d.send = vi.fn(async () => (calls.push("send"), { delivered: true, complete: false, channels: { telegram: "sent", slack: "failed:x" } }));
    expect(await runScheduleAlerts(d)).toMatchObject({ ok: true, red: 1 });
    expect(calls).toEqual(["send", "open:a:false"]);
  });

  it("sends before recording; a failed send records nothing, so the next run retries", async () => {
    const { d, calls } = deps([row("a", "failed")], [], false);
    expect(await runScheduleAlerts(d)).toMatchObject({ ok: false, red: 1 });
    expect(calls).toEqual(["send"]);
  });

  it("records red as open (reopen when the key had an episode before) and resolves recovered", async () => {
    const { d, calls } = deps([row("a", "failed"), row("b", "ok")], [ep("b")], true, ["a", "b"]);
    expect(await runScheduleAlerts(d)).toMatchObject({ ok: true, red: 1, recovered: 1 });
    expect(calls).toEqual(["send", "open:a:true", "resolve:id-b"]);
  });

  it("one message lists every change", async () => {
    const { d } = deps([row("a", "failed", "執行結束但失敗，結束代碼為 1。"), row("b", "stale"), row("c", "ok")], [ep("c")]);
    await runScheduleAlerts(d);
    const text = (d.send as ReturnType<typeof vi.fn>).mock.calls[0][0] as string;
    expect(text).toContain("排程異常（2）");
    expect(text).toContain("L-a：執行失敗");
    expect(text).toContain("排程恢復（1）");
    expect(text).toContain("https://x/ops/schedules");
  });
});

describe("formatDigest", () => {
  it("all fine vs needs attention (untracked is by design, not a fault)", () => {
    expect(formatDigest([row("a", "ok"), row("u", "untracked")], "u")).toContain("2 個排程全部正常");
    const t = formatDigest([row("a", "ok"), row("b", "missing")], "u");
    expect(t).toContain("1 個需要注意");
    expect(t).toContain("L-b：尚無資料"); // same words as the page
  });
});

describe("daily report content line", () => {
  const now = new Date("2026-11-19T00:00:00Z");
  const t = (status: string, daysAgo: number, scheduled_for: string | null = null) => ({ status, scheduled_for, updated_at: new Date(now.getTime() - daysAgo * 86_400_000).toISOString() });
  const send = () => vi.fn(async (_x: string) => ({ delivered: true, complete: true, channels: { telegram: "sent" } }));

  it("counts waiting-for-approval and waiting-for-publish and marks the oldest red from three days", async () => {
    const s = send();
    await runScheduleDigest({ rows: async () => [row("a", "ok")], send: s, pageUrl: "u", now: () => now,
      topics: async () => [t("proposed", 1), t("proposed", 4, "2026-11-10T00:00:00Z"), t("reviewed", 2), t("published", 9)] });
    expect(s.mock.calls[0][0]).toContain("🔴 內容：等核准 2 題（其中 1 題已過排定日）、等發布 1 題，最舊等了 4 天");
    const s2 = send();
    await runScheduleDigest({ rows: async () => [row("a", "ok")], send: s2, pageUrl: "u", now: () => now, topics: async () => [t("reviewed", 2)] });
    expect(s2.mock.calls[0][0]).toContain("內容：等核准 0 題、等發布 1 題，最舊等了 2 天");
    expect(s2.mock.calls[0][0]).not.toContain("🔴");
  });

  it("a failed topic read leaves the report as it was", async () => {
    const s = send();
    await runScheduleDigest({ rows: async () => [row("a", "ok")], send: s, pageUrl: "u", topics: async () => { throw new Error("db"); } });
    expect(s.mock.calls[0][0]).not.toContain("內容：");
  });
});

describe("red age in the daily report (B1)", () => {
  const now = new Date("2026-12-04T01:00:00Z"); // 09:00 Taipei
  const sent = () => vi.fn(async (_t: string) => ({ delivered: true, complete: true, channels: { telegram: "sent" } }));
  const backup = { ...row("lobster_backup", "failed", "exit 1") };
  const laptop = { ...row("laptop_status_reports", "stale"), group: "laptop" as const, lastAt: "2026-10-29T17:12:17Z" };
  const fresh = row("fresh", "failed");
  const starts = async () => new Map([["lobster_backup", "2026-11-20T02:00:00Z"], ["fresh", "2026-12-02T02:00:00Z"]]);

  it("a row red 7+ days is listed every day; younger reds and quiet rows under 7 days are not", async () => {
    const s = sent();
    await runScheduleDigest({ rows: async () => [backup, laptop, fresh], send: s, pageUrl: "u", now: () => now, episodeStarts: starts });
    const t = s.mock.calls[0][0];
    expect(t).toContain("🔴 紅超過 7 天（2");
    expect(t.indexOf("🔴")).toBeLessThan(t.indexOf("執行失敗")); // above the plain list: a clipped copy keeps it
    expect(t).toContain("L-lobster_backup：紅 13 天");
    expect(t).toContain("L-laptop_status_reports：上次正常是 35 天前"); // quiet laptop row is not exempt from age
    expect(t).not.toContain("L-fresh：紅");
  });

  it("an acceptance mutes the reminder until its day, then expires; over 30 days or no reason does not count", async () => {
    const run = async (acceptances: unknown) => {
      const s = sent();
      await runScheduleDigest({ rows: async () => [backup], send: s, pageUrl: "u", now: () => now, episodeStarts: starts, acceptances });
      return s.mock.calls[0][0];
    };
    const k = "host-schedule:lobster_backup";
    expect(await run([{ key: k, until: "2026-12-04", reason: "換備份目標中" }])).toContain("已接受到 2026-12-04（換備份目標中）");
    expect(await run([{ key: k, until: "2026-12-03", reason: "x" }])).toContain("接受已在 2026-12-03 過期");
    expect(await run([{ key: k, until: "2027-03-01", reason: "x" }])).toContain("接受寫法不算（over_max_days）");
    expect(await run([{ key: k, until: "2026-12-10", reason: " " }])).toContain("接受寫法不算（no_reason）");
  });

  it("no start to count from: a host row is named every day as unknown age; a quiet laptop row is not (in-memory lastAt)", async () => {
    const s = sent();
    const neverLaptop = { ...row("laptop_workers", "stale"), group: "laptop" as const };
    await runScheduleDigest({ rows: async () => [row("new_job", "missing"), neverLaptop], send: s, pageUrl: "u", now: () => now, episodeStarts: starts });
    const t = s.mock.calls[0][0];
    expect(t).toContain("❔ 紅了但算不出天數（沒有事件也沒有上次正常時間）：L-new_job");
    expect(t).not.toContain("L-laptop_workers：");
    expect(t).not.toContain("🔴");
  });

  it("acceptance rules: Taipei day, real dates only, one entry per key, a list", async () => {
    const k = "host-schedule:lobster_backup";
    const tpeNextDay = new Date("2026-12-03T17:30:00Z"); // 2026-12-04 01:30 in Taipei
    expect(acceptanceFor(k, [{ key: k, until: "2026-12-03", reason: "x" }], tpeNextDay).kind).toBe("expired");
    expect(acceptanceFor(k, [{ key: k, until: "2026-12-04", reason: "x" }], tpeNextDay).kind).toBe("accepted");
    expect(acceptanceFor(k, [{ key: k, until: "2026-12-32", reason: "x" }], now)).toEqual({ kind: "invalid", why: "until_not_a_date" });
    expect(acceptanceFor(k, [{ key: k, until: "2027-02-30", reason: "x" }], new Date("2027-02-10T00:00:00Z"))).toEqual({ kind: "invalid", why: "until_not_a_date" });
    expect(acceptanceFor(k, [{ key: k, until: "2026-12-01", reason: "x" }, { key: k, until: "2026-12-20", reason: "y" }], now)).toEqual({ kind: "invalid", why: "duplicate_key" });
    expect(acceptanceFor(k, { key: k, until: "2026-12-20", reason: "y" }, now)).toEqual({ kind: "invalid", why: "file_not_a_list" });
  });

  it("an unreadable episode list is said in the report, not dropped", async () => {
    const s = sent();
    await runScheduleDigest({ rows: async () => [backup], send: s, pageUrl: "u", now: () => now, episodeStarts: async () => { throw new Error("db"); } });
    expect(s.mock.calls[0][0]).toContain("紅燈天數算不出來");
  });
});

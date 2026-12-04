// The laptop workers' row on /ops/schedules. They are kept running by a Windows logon task on the operator's laptop
// (scripts/codex-image-worker-install.ps1: starts at logon, re-checks every 10 minutes); the host cannot see that
// task, so the row shows what next-admin sees: when the image worker last asked for work (lib/tarot/codex-bridge.ts).
import { subWorkerStatus } from "@/lib/tarot/codex-bridge";
import type { SystemRow } from "../types";

export function laptopWorkerRow(now = Date.now()): SystemRow {
  const { online, lastPollAt } = subWorkerStatus(now).owner;
  const lastAt = lastPollAt > 0 ? new Date(lastPollAt).toISOString() : null;
  return {
    key: "laptop_workers",
    label: "筆電工人",
    description: "筆電上的兩個小程式：筆電生圖、筆電影片。筆電登入時自動啟動，之後每 10 分鐘確認還在，不在就重開；沒工作時也不會自己關。",
    cadence: "登入時啟動，每 10 分鐘確認",
    group: "laptop",
    lastAt,
    state: online ? "ok" : "stale",
    detail: online ? "在線" : lastAt ? "離線：筆電關機、睡眠或沒網路" : "伺服器重啟後還沒連線",
    details: {
      what: "替網站做「筆電（免費）」的生圖與影片片段，用筆電的顯示卡，不花 API 的錢。",
      when: "筆電登入時啟動；Windows 每 10 分鐘看一次，工人不在就重開，在就不動。",
      where: "筆電的 Windows 工作排程器，兩個工作：AwareWave 筆電生圖工人、AwareWave 筆電影片工人；記錄在 %LOCALAPPDATA%\\awarewave\\。",
      look: "本列看的是生圖工人有沒有來領工作；影片工人看影片工作台的筆電狀態。",
      lookHref: "/ops/schedules",
      fail: "筆電關機或睡眠時本列顯示離線，只在本頁標示，不推播通知；這段時間選筆電模型的工作會等到逾時。",
    },
  };
}

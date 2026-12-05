import type { WpUpdateLatest } from "../app/api/ops/clients/route";

// One label for the last wave's outcome (client page + Telegram /client). Rows written before U2 (2026-12-05) carry
// health_final from the old SSH route and no stopped/aborted flags.
export function wpUpdateOutcome(wp: WpUpdateLatest): string {
  if (wp.aborted) return "操作者中止";
  if (wp.rollback) return "已還原";
  if (wp.stopped) return "中途停止";
  if (wp.health_final) return wp.health_final;
  return wp.ok ? "完成" : "失敗";
}

export const WP_UPDATE_STATUS_ICON: Record<string, string> = {
  updated: "✅",
  unchanged: "➖",
  skipped_license: "🔑",
  failed: "❌",
};

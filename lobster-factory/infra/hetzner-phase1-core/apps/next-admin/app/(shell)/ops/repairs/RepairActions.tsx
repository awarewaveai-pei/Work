"use client";

import { useState } from "react";
import { TERMINAL_STATES, isTerminalState, visibleRunButtons } from "@/lib/repair-center/run-state";

interface Props {
  canAct: boolean;
  mode: "start" | "run";
  incidentId?: string;
  runId?: string;
  runState?: string;
  canEscalate?: boolean;
  archivedAt?: string | null;
  /** policy from the incident's source — shows "已知悉" instead of "核准修復" for human_only */
  policy?: string;
}

export function RepairActions({ canAct, mode, incidentId, runId, runState, canEscalate, archivedAt, policy }: Props) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [ok, setOk] = useState<boolean | null>(null);

  async function acknowledge() {
    if (!incidentId) return;
    if (!confirm("確認已知悉此事件？事件將標記為已解決並從佇列移除，不會建立修復流程。")) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(`/api/ops/inbox/${incidentId}/acknowledge`, { method: "POST" });
      const json = await res.json();
      setOk(json.ok === true);
      setMsg(json.ok ? "已知悉。事件已從佇列移除。" : `失敗：${json.error ?? "未知錯誤"}`);
    } catch (e) {
      setOk(false);
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function start() {
    if (!incidentId) return;
    if (!confirm("要啟動修復流程嗎？系統會先執行備份閘門，通過後才建立 GitHub Issue。")) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/ops/repairs", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ incident_id: incidentId }),
      });
      const json = await res.json();
      setOk(json.ok === true);
      setMsg(json.ok ? "修復流程已啟動。重新整理即可查看最新狀態。" : `已阻擋：${json.error ?? "未知錯誤"}`);
    } catch (e) {
      setOk(false);
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function humanOnly() {
    if (!runId) return;
    const reason = prompt("改為人工處理的原因：", "需要人工審查") ?? "";
    if (!confirm("要將這筆修復標記為人工處理嗎？")) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(`/api/ops/repairs/${runId}/human-only`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ reason }),
      });
      const json = await res.json();
      setOk(json.ok === true);
      setMsg(json.ok ? "已標記為人工處理。重新整理即可查看最新狀態。" : `失敗：${json.error ?? "未知錯誤"}`);
    } catch (e) {
      setOk(false);
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function addPr() {
    if (!runId) return;
    const url = prompt("GitHub PR URL:");
    if (url === null) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(`/api/ops/repairs/${runId}/links`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ github_pr_url: url }),
      });
      const json = await res.json();
      setOk(json.ok === true);
      setMsg(json.ok ? "PR 連結已儲存。重新整理即可查看最新狀態。" : `失敗：${json.error ?? "未知錯誤"}`);
    } catch (e) {
      setOk(false);
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function markDeployPending() {
    if (!runId) return;
    if (!confirm("要將這筆修復標記為待部署嗎？正式環境部署仍需手動執行。")) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(`/api/ops/repairs/${runId}/links`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ state: "deploy_pending", deploy_status: "pending_manual" }),
      });
      const json = await res.json();
      setOk(json.ok === true);
      setMsg(json.ok ? "已標記為待部署。確認後請手動執行 sg-deploy。" : `失敗：${json.error ?? "未知錯誤"}`);
    } catch (e) {
      setOk(false);
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function closeRun() {
    if (!runId) return;
    if (!confirm("要將這筆修復標記為已解決（結案）嗎？")) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(`/api/ops/repairs/${runId}/links`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ state: "resolved" }),
      });
      const json = await res.json();
      setOk(json.ok === true);
      setMsg(json.ok ? "已結案。重新整理即可查看最新狀態。" : `失敗：${json.error ?? "未知錯誤"}`);
    } catch (e) {
      setOk(false);
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function confirmDeployed() {
    if (!runId) return;
    if (!confirm("要確認部署已完成並結案嗎？")) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(`/api/ops/repairs/${runId}/links`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ state: "resolved", deploy_status: "passed" }),
      });
      const json = await res.json();
      setOk(json.ok === true);
      setMsg(json.ok ? "部署已確認，修復結案。重新整理即可查看最新狀態。" : `失敗：${json.error ?? "未知錯誤"}`);
    } catch (e) {
      setOk(false);
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function archive() {
    if (!runId) return;
    if (!confirm("要封存這筆修復記錄嗎？封存後不會出現在主清單，但審計資料完整保留。")) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(`/api/ops/repairs/${runId}/archive`, { method: "POST" });
      const json = await res.json();
      setOk(json.ok === true);
      setMsg(json.ok ? "已封存。重新整理即可確認。" : `失敗：${json.error ?? "未知錯誤"}`);
    } catch (e) {
      setOk(false);
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  // Errors from escalateAnalysisOnlyRun the operator can act on; others show the raw code.
  const ESCALATE_ERROR_TEXT: Record<string, string> = {
    escalation_comment_failed: "GitHub 留言沒送出，已退回「僅分析」。可再按一次升級。",
    escalation_comment_failed_revert_failed: "GitHub 留言沒送出，且退回「僅分析」失敗；此筆不會自動修復，請到該 Issue 留言「@claude /auto-repair-escalate」手動觸發。",
    no_github_issue: "這筆還沒有 GitHub Issue，請先重新核准修復建立 Issue 再升級。",
  };

  async function escalate() {
    if (!runId) return;
    if (!confirm("確認已分析根因為 code regression，要升級為自動修復 PR 嗎？")) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(`/api/ops/repairs/${runId}/escalate`, {
        method: "POST",
        headers: { "content-type": "application/json" },
      });
      const json = await res.json();
      setOk(json.ok === true);
      setMsg(json.ok ? "已升級為 auto_repair。GitHub Issue 將收到升級通知。重新整理即可查看最新狀態。" : `失敗：${ESCALATE_ERROR_TEXT[json.error] ?? json.error ?? "未知錯誤"}`);
    } catch (e) {
      setOk(false);
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!canAct) return <span style={{ fontSize: 12, color: "var(--text-muted)", whiteSpace: "nowrap" }}>唯讀</span>;

  const btns = mode === "run" ? visibleRunButtons(runState, canEscalate ?? false, archivedAt) : null;

  return (
    <div style={{ display: "grid", gap: 8, justifyItems: "end", minWidth: 144 }}>
      {mode === "start" ? (
        policy === "human_only" ? (
          <button type="button" className="btn-secondary" disabled={busy} onClick={acknowledge}>
            {busy ? "處理中..." : "已知悉"}
          </button>
        ) : (
          <button type="button" className="btn-primary" disabled={busy} onClick={start}>
            {busy ? "啟動中..." : "核准修復"}
          </button>
        )
      ) : (
        <>
          {btns!.addPr && (
            <button type="button" className="btn-secondary" disabled={busy} onClick={addPr}>
              加入 PR
            </button>
          )}
          {btns!.markDeployPending && (
            <button type="button" className="btn-secondary" disabled={busy} onClick={markDeployPending}>
              待部署
            </button>
          )}
          {btns!.humanOnly && (
            <button type="button" className="btn-secondary" disabled={busy} onClick={humanOnly}>
              人工處理
            </button>
          )}
          {btns!.closeRun && (
            <button type="button" className="btn-secondary" disabled={busy} onClick={closeRun}>
              結案
            </button>
          )}
          {btns!.confirmDeployed && (
            <button type="button" className="btn-secondary" disabled={busy} onClick={confirmDeployed}>
              確認部署完成
            </button>
          )}
          {btns!.escalate && (
            <button type="button" className="btn-secondary" disabled={busy} onClick={escalate}>
              升級修復
            </button>
          )}
          {btns!.archive && (
            <button type="button" className="btn-secondary" disabled={busy} onClick={archive}
              style={{ color: "var(--build-risk-medium-text)", borderColor: "var(--yellow)" }}>
              封存
            </button>
          )}
        </>
      )}
      {msg && (
        <div
          style={{
            maxWidth: 220,
            fontSize: 11,
            lineHeight: 1.45,
            color: ok ? "var(--badge-green-text)" : "var(--badge-red-text)",
            textAlign: "right",
          }}
        >
          {msg}
        </div>
      )}
    </div>
  );
}

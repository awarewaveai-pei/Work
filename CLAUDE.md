@agency-os/AGENTS.md

<!-- Codex / 任何不認得 @import 的 agent：請額外讀 agency-os/AGENTS.md（規則本體）；細節與精簡前全文在 agency-os/docs/operations/AGENTS_APPENDIX.md -->

# Claude Code Project Instructions

## MCP 治理

SSOT `mcp/registry.template.json`，改後跑 `scripts/sync-mcp-config.ps1`。`~/.claude/mcp.json` 強制 `{}`；shared MCP 走 repo `.mcp.json`。禁止 commit secrets。

## 多機與換機（休眠）

單機運作；同步／junction／換機步驟在 `agency-os/docs/operations/AGENTS_APPENDIX.md` §多機與換機，機制勿刪。**禁止**在 `~/.claude/` 建不在 repo 的副本；memory 不進 git。

## 遠端 session 機械閘自裝（Claude Code web）

- session 開始若無 `.claude/settings.local.json` → 立刻 `bash scripts/wire-remote-hooks.sh`（本 session 不生效，同 container 後續 session 生效；宜設為環境 setup script）。
- container 無 `pwsh`（AO-CLOSE／verify 腳本需要）：`curl -sSO https://packages.microsoft.com/config/ubuntu/24.04/packages-microsoft-prod.deb && dpkg -i packages-microsoft-prod.deb && apt-get update -qq && apt-get install -y -qq powershell`（約 1 分鐘；同樣宜進 setup script）。

## VPS drop-in 並行

改 `/etc/default/*.local` 後 > 5 分鐘再用：`stat -c "mtime=%y" <file>` 確認未被另一 session 覆蓋。

## 目錄分工

| 路徑 | 內容 |
|---|---|
| `agency-os/` | AO 治理（TASKS／WORKLOG／memory／docs／runbooks） |
| `lobster-factory/` | clients／infra／packages／workflows |
| `scripts/` | 全域腳本 |
| `mcp/` | MCP registry + user-level SSOT |
| `agency-os/tenants/<slug>/core/ENVIRONMENT_REGISTRY.md` | 手建客戶的 Staging URL SSOT；頁面建的站以 DB `environments` 為準（`lobster-factory/docs/hosting/CLIENT_SITE_FLOW.md`） |

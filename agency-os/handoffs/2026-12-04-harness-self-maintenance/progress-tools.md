# E1 盤點：同一件事有兩三套工具（只盤點＋提案，未改設定）

日期 2026-12-04。實際使用量的來源：`~/.claude/projects/*/*.jsonl` 共 572 份主 session 逐字稿（2026-08-17 起），只計 `"type":"tool_use"` 的呼叫；subagent 逐字稿沒算在內。
「計費」指每次呼叫是否另外收錢。以下工具都沒有按次收費，成本只有工具清單佔用的 context；這些工具目前都是延遲載入，平常只佔一行名字。

## 0. 工具來源（關掉前先知道它從哪裡來）

| 來源 | 進來的工具 | 受 repo 管轄嗎 |
|---|---|---|
| repo `.mcp.json`（由 `mcp/registry.template.json` 經 `scripts/sync-mcp-config.ps1` 產生） | github、awarewave-ops、server-ssh、trigger、n8n、posthog、cloudflare、replicate、airtable、supabase-awarewave-postgres、resend | 是 |
| `%APPDATA%\Claude\claude_desktop_config.json` | **work-global**、github、airtable、replicate、wordpress | **否**：`mcp/README.md:91` 寫明「ungoverned」且含明文 key |
| Claude 桌面 app 擴充（`%APPDATA%\Claude\Claude Extensions\`） | **Desktop Commander**（`ant.dir.gh.wonderwhy-er.desktopcommandermcp`）、apify | 否，在 app 介面裡開關 |
| claude.ai 組織 plugin | `engineering:github` 等（本 session 顯示需要 OAuth、尚未授權） | 否 |
| app 內建 | 內建瀏覽器 `Claude_Browser`、computer-use、Claude in Chrome（需要擴充） | 否 |

`registry.template.json` 的 `work-global` 與 `copilot` 已在 2026-10-22 從 Claude 的 `.mcp.json` 排除（note 欄）。work-global 仍出現在 Claude session，是因為 `claude_desktop_config.json` 又把它帶進來。

## 1. 檔案操作

| 工具 | 誰在用（file:line） | 實際呼叫數 |
|---|---|---|
| 內建 Read/Edit/Write/Glob/Grep | 所有 agent 與 skill 的預設工具；hooks 只認這幾種：`hooks/rules/git-log-injector.js:2`（首次 Write/Edit 前先 git log）、`hooks/rules/session-edit-tracker.js:1`（Write/Edit/MultiEdit 追蹤） | 主力 |
| `work-global` MCP（server-filesystem） | Claude 端無任何 agent 或 skill 引用；Codex 端在 `~/.codex/config.toml:201`，`scripts/patch-codex-user-mcp-config.ps1:50` 負責它的路徑根；`scripts/check-governance-docs-drift.ps1:154` 只做名單比對 | 1 個 session 共 1 次（2026-12-03） |
| Desktop Commander（桌面擴充） | repo 內 0 引用 | 2 個 session 共 201 次（2026-09-20、2026-12-03） |

**建議**：Claude 端只留內建工具，因為 hooks 只看得到內建工具。用 work-global 或 Desktop Commander 改檔時，git-log 閘、verify tracker 與 commit 閘都看不到這次改動；D3 時以 Bash 改檔，tracker 也是空的，屬於同一類漏洞。Codex 端保留 work-global，維持 registry 的決定。

**要改的檔或設定**：
- `%APPDATA%\Claude\claude_desktop_config.json`：刪除 `work-global`。這不是 repo 檔，需要操作者手動處理，或交給 TASKS 裡既有的「claude_desktop_config.json 無人治理」條目一併處理。
- Claude app → 設定 → Extensions：停用 Desktop Commander，需要操作者在介面操作。
- repo 不用改：Routing 三件套的 `MCP_TOOL_ROUTING_SPEC.md:65` 把 work-global 列為無 task_type 的輔助鍵；Codex 仍在用它，所以這一列照留。

## 2. GitHub

| 工具 | 誰在用（file:line） | 實際呼叫數 |
|---|---|---|
| `gh` CLI | `scripts/check-ci-health.ps1:27`（`gh workflow list`）、`scripts/lib/smoke-status-digest.ps1:191`、`scripts/release-wp-bridge.sh`（10 處）、`scripts/rollout-wp-bridge.ps1`、`scripts/mirror-plugin-release.sh`、`.claude/commands/wp-bridge-release.md:50`；hook `verify-gate-commit.js:20` 攔 `gh pr merge` | 33 個 session |
| `github` MCP（repo `.mcp.json`，同時重複出現在 desktop config） | `.claude/agents/site-builder.md:5,38`（`create_repository`、`create_branch`、`push_files`）、`.claude/agents/tool-expert.md:111`（說明表）、`AGENT_INDEX.md:63`；Routing 三件套的 `ci_validate`、`release_tagging` 寫 `github`（`MCP_TOOL_ROUTING_SPEC.md:45-46,59`、`ROUTING_MATRIX.md:43-44`、`workflow-risk-matrix.json:71`） | 1 個 session 共 1 次（`merge_pull_request`，2026-11-24，worktree session） |
| `copilot` MCP | Claude 端已排除；Codex 與 Copilot 端仍在（`~/.codex/config.toml:159`、`sync-mcp-config.ps1:624`） | 0 |
| plugin `engineering:github` | repo 內 0 引用；未授權 | 0 |

**建議**：日常一律用 `gh` CLI，因為所有腳本都用它，而且 hook 只能攔 Bash 指令。github MCP 的 `merge_pull_request` 可以繞過 `verify-gate-commit.js` 的 `gh pr merge` 攔截，以及 settings 的 deny `Bash(gh pr merge *)`。過去唯一一次 MCP 呼叫正好就是 merge。

github MCP 先保留，但要收窄：
- 只留給 `site-builder` agent 建租戶 repo 用，因為它的 tools 已寫死三個 MCP 工具。
- 另在 settings 的 deny 加上 `mcp__github__merge_pull_request`，與現有的 `gh pr merge` 規則對齊。

plugin `engineering:github` 不要授權。copilot 照 registry 現狀處理。

**要改的檔（操作者同意後）**：
1. `mcp/claude-userlevel/settings.template.json`：permissions.deny 加 `mcp__github__merge_pull_request`，之後跑 `scripts/sync-claude-userlevel.ps1 -Mode merge`。
2. `%APPDATA%\Claude\claude_desktop_config.json`：刪除重複的 `github`、`airtable`、`replicate`、`wordpress`。repo 的 `.mcp.json` 已有前三個；wordpress 在 registry 是 disabled。
3. Routing 三件套不用改：`github` 在三件套指的是 CI／release 系統，不是指定某個工具。若要改成「gh CLI」，三檔必須在同一 PR 一起改（AGENTS §0）。我不建議改。

## 3. 瀏覽器

| 工具 | 誰在用（file:line） | 實際呼叫數 |
|---|---|---|
| 內建瀏覽器 `Claude_Browser`（app 內建） | 系統提示規定它用於本機預覽；`.claude/launch.json` 的 dev server（preview_start） | 95 個 session 共 4810 次 |
| Claude in Chrome（使用者的 Chrome） | `.claude/skills/browser-test/SKILL.md:8-150`、`.claude/commands/browser-test.md:24`（兩份重複）、`.claude/agents/tool-expert.md:137`；路由 `TOOL_TRIGGER_MAP.md:138,217,270` | 24 個 session 共 1797 次 |
| Playwright（`scripts/playwright-runner.ps1`，無頭腳本） | `.claude/commands/playwright.md:31-122`；路由 `TOOL_TRIGGER_MAP.md:80-81,138,140,188`（sg-deploy 之後跑 smoke、wp-maintenance 之後跑 client）；`scripts/system-health-check.ps1`、`scripts/photocraft-pro/smoke.mjs` | 50 個 session |
| computer-use | repo 內 0 引用（只出現在 synced skill 與 `.trash`） | 0 |

**建議**：三套各有分工，不是重複，全部保留。
- Playwright：可重跑、可截圖存檔的部署後檢查，不需要登入態。
- Chrome：需要操作者登入態的真實 e2e。
- 內建瀏覽器：本機 dev server 預覽與一般讀網頁。

真正的缺口有兩個：
1. `TOOL_TRIGGER_MAP.md:138` 與 `browser-test` 都沒提到內建瀏覽器。實際上它的用量最大，路由文件卻沒有這一列。
2. `browser-test` 同時有 command 和 skill 兩份。

computer-use 只用於原生桌面 app，與瀏覽器無關，可不列入。

**要改的檔（操作者同意後，只動文件）**：
1. `agency-os/docs/operations/TOOL_TRIGGER_MAP.md:138`：加一句「本機 dev server 預覽與讀網頁 → 內建瀏覽器（preview_start）；需要登入態 → browser-test（Chrome）；可重跑的 smoke → /playwright」。之後跑 `node scripts/gen-trigger-index.mjs --write`。
2. `.claude/commands/browser-test.md` 與 `.claude/skills/browser-test/SKILL.md` 只留一份，建議留 skill；刪掉的那份要先 grep 確認是否被引用。
3. Routing 三件套不用改，裡面沒有瀏覽器類的 task_type。

## 4. 其他重疊（只列出，不提案）

- SSH：`ssh` CLI 與 `server-ssh` MCP（`.mcp.json`）並存。部署閘 `high-risk-bash-warn.js` 只攔 Bash，server-ssh 的 `ssh_exec` 不經過它，性質與 GitHub merge 相同。是否收窄要另外評估。
- Shell：Bash 與 Desktop Commander `start_process`、terminal MCP。關掉 Desktop Commander 後就只剩 Bash。

## 5. 共同不變量（給操作者決定）

只要是改檔、merge 或部署這類有副作用的動作，都必須走 hooks 看得到的那一條路（內建 Edit/Write 或 Bash）。MCP 若能做同樣的事，就 deny 掉或不載入。目前有三個實例沒守住：Desktop Commander／work-global 改檔、github MCP merge、server-ssh exec。

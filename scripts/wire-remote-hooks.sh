#!/usr/bin/env bash
# Wire the governance hook runner into a REMOTE Claude Code session container.
#
# Why this exists: on the two Windows workstations, hooks are wired through
# ~/.claude/settings.json (generated from mcp/claude-userlevel/settings.template.json
# by sync-claude-userlevel.ps1). Remote containers (Claude Code on the web /
# GitHub Actions) have no user-level settings, so without this file every
# remote session runs with ZERO mechanical gates (finding: 2026-07-02 audit).
#
# This script writes .claude/settings.local.json (gitignored — it must NEVER
# be tracked: on the workstations repo/.claude is a junction to ~/.claude, so
# a tracked settings file would collide with the user-level one).
#
# Usage:
#   bash scripts/wire-remote-hooks.sh          # refuses to overwrite an existing file
#   bash scripts/wire-remote-hooks.sh --force  # overwrite
#
# Register it as the environment's setup script (Claude Code web → environment
# settings) so it runs before each session starts; hooks are snapshotted at
# session startup, so wiring mid-session does not arm them.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TARGET="$REPO_ROOT/.claude/settings.local.json"
RUNNER="\$CLAUDE_PROJECT_DIR/mcp/claude-userlevel/hooks/runner.js"

if [[ -f "$TARGET" && "${1:-}" != "--force" ]]; then
  if grep -q 'hooks/runner.js' "$TARGET"; then
    echo "wire-remote-hooks: runner already wired in $TARGET — nothing to do."
    exit 0
  fi
  echo "wire-remote-hooks: $TARGET exists without runner wiring. Re-run with --force to overwrite." >&2
  exit 1
fi

mkdir -p "$REPO_ROOT/.claude"
# GENERATED file -- do not edit by hand, do not commit (gitignored); wires the governance runner
# (mcp/claude-userlevel/hooks/runner.js + rules.manifest.json) into remote sessions.
# deny mirrors the Workflow entry of settings.template.json: Workflow fan-out is invisible to PreToolUse hooks
# (2026-09-03: 99 agents, quota gone). tests/hooks/settings-deny-parity.test.mjs enforces the mirror.
# mcp__github__merge_pull_request: merging through the github MCP bypasses Bash(gh pr merge *) and verify-gate-commit.
# server-ssh sftp writes: rewrite prod files past safe-infra-patch.sh; ssh_exec stays, gated by high-risk-bash-warn.
# No comment keys inside the JSON: the CLI rejects unknown keys and then skips the WHOLE file (2026-10-24).
cat > "$TARGET" <<JSON
{
  "permissions": {
    "deny": [ "Workflow", "mcp__github__merge_pull_request", "mcp__server-ssh__sftp_write", "mcp__server-ssh__sftp_rm", "mcp__server-ssh__sftp_mv", "mcp__server-ssh__sftp_mkdir" ]
  },
  "hooks": {
    "UserPromptSubmit": [
      { "matcher": ".*", "hooks": [ { "type": "command", "command": "node \"$RUNNER\" UserPromptSubmit", "timeout": 15 } ] }
    ],
    "PreToolUse": [
      { "matcher": ".*", "hooks": [ { "type": "command", "command": "node \"$RUNNER\" PreToolUse", "timeout": 60 } ] }
    ],
    "PostToolUse": [
      { "matcher": ".*", "hooks": [ { "type": "command", "command": "node \"$RUNNER\" PostToolUse", "timeout": 90 } ] }
    ],
    "PostToolUseFailure": [
      { "matcher": ".*", "hooks": [ { "type": "command", "command": "node \"$RUNNER\" PostToolUseFailure", "timeout": 30 } ] }
    ],
    "Stop": [
      { "matcher": "*", "hooks": [ { "type": "command", "command": "node \"$RUNNER\" Stop", "timeout": 300 } ] }
    ],
    "SessionStart": [
      { "matcher": "startup|resume", "hooks": [ { "type": "command", "command": "node \"$RUNNER\" SessionStart", "timeout": 15 } ] }
    ],
    "SubagentStart": [
      { "matcher": ".*", "hooks": [ { "type": "command", "command": "node \"$RUNNER\" SubagentStart", "timeout": 15 } ] }
    ]
  }
}
JSON

node -e "JSON.parse(require('fs').readFileSync(process.argv[1],'utf8'))" "$TARGET" \
  && echo "wire-remote-hooks: wrote $TARGET (valid JSON). Hooks arm at next session start."

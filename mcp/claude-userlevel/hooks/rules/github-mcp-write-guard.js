// Block github MCP writes to the governed monorepo. A push through the github
// MCP skips every gate a `git commit`/`git push` passes (verify-gate-commit,
// ORACLE, shared-file guard, tsc) and lands on main, which the host deploys at
// 03:00. merge_pull_request is denied outright in settings.template.json; these
// four stay usable because site-builder writes freshly created CLIENT repos with
// push_files/create_branch (.claude/agents/site-builder.md:5).
// Protected = this repo (origin github.com/awarewaveai-pei/Work); repo names are
// case-insensitive on GitHub. A missing repo argument is treated as protected.
const WRITE_TOOL_RE = /^mcp__github__(?:push_files|create_or_update_file|create_branch|update_pull_request_branch)$/;
const PROTECTED_REPOS = ['work'];

module.exports = {
  check(ctx) {
    if (!WRITE_TOOL_RE.test(ctx.toolName || '')) return null;
    const repo = String((ctx.toolInput || {}).repo || '').trim().toLowerCase();
    if (repo && !PROTECTED_REPOS.includes(repo)) return null;
    return {
      block: [
        `[Hook] BLOCKED: ${ctx.toolName} on repo "${repo || '(none)'}" -- writes to the governed monorepo go through git commit/push so the commit gates run.`,
        '[Hook] Use git in the worktree instead (see AGENTS.md section 8 Git).',
      ],
    };
  },
};

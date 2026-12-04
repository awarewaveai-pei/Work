import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AUTO_REPAIR_ESCALATION_MARKER,
  AUTO_REPAIR_TRIGGER_MENTION,
  AUTO_REPAIR_WRITE_LABEL,
  createRepairIssue,
  postEscalationComment,
} from "../github";

// Contract between what next-admin posts to GitHub and what .github/workflows/auto-repair-claude.yml reacts to.
// 2026-11-28: the escalation comment lacked "@claude", so the workflow's issue_comment branch never ran and an
// escalated analysis_only run silently never produced a PR. Values are read from the workflow, never re-typed here.
// The host runs npm test inside the full /root/Work clone (sg-deploy.sh REPO_DIR), so the repo-root file exists there too.

const WORKFLOW = path.resolve(__dirname, "../../../../../../../../.github/workflows/auto-repair-claude.yml");
const yml = readFileSync(WORKFLOW, "utf8");

function captured(re: RegExp, what: string): string {
  const m = yml.match(re);
  if (!m) throw new Error(`auto-repair-claude.yml no longer has the ${what} condition this contract reads`);
  return m[1];
}

const REQUIRED_LABEL = captured(/contains\(github\.event\.issue\.labels\.\*\.name,\s*'([^']+)'\)/, "issue label");
const COMMENT_MENTION = captured(/contains\(github\.event\.comment\.body,\s*'([^']+)'\)/, "comment mention");
// claude-code-action acts only on text containing its trigger phrase; "@claude" is the action's default.
const ACTION_PHRASE = yml.match(/trigger_phrase:\s*["']?([^"'\n]+)["']?/)?.[1]?.trim() ?? "@claude";
// The action's own match (claude-code-action src/github/validation/trigger.ts): whole word, case-insensitive.
// Stricter than GitHub's contains(): "**@claude**" passes contains() but not this, and the action then does nothing.
function actionTriggers(text: string): boolean {
  const escaped = ACTION_PHRASE.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|\\s)${escaped}([\\s.,!?;:]|$)`, "i").test(text);
}

// Mode gate (2026-12-04): `route` decides analyze|repair once; the job's own token is what stops an analysis-only
// issue from producing a PR. --allowedTools never was a gate (claude-code-action tag mode allows edits anyway).
function job(name: string): string {
  const block = yml.replace(/\r\n/g, "\n").split(/\n(?=  [\w-]+:\n)/).find((b) => b.startsWith(`  ${name}:\n`));
  if (!block) throw new Error(`auto-repair-claude.yml no longer has the ${name} job this contract reads`);
  return block;
}
const ROUTE = job("route");
const ANALYZE = job("claude-analyze");
const REPAIR = job("claude-repair");

const run = {
  id: "run-1",
  incident_id: "inc-1",
  source: "uptime_kuma",
  policy: "analysis_only",
  backup_ref: "bk-1",
  incident: { title: "site down", severity: "high", tags: {}, message: "timeout" },
} as any;

let posts: Array<{ url: string; body: any }>;

beforeEach(() => {
  posts = [];
  vi.stubEnv("AUTO_REPAIR_GITHUB_TOKEN", "test-token");
  vi.stubGlobal("fetch", async (url: string, init: { body: string }) => {
    posts.push({ url, body: JSON.parse(init.body) });
    return { ok: true, status: 201, json: async () => ({ number: 7, html_url: "https://example.test/7" }) };
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("auto-repair workflow trigger contract", () => {
  it("workflow's comment condition and the action's trigger phrase agree", () => {
    expect(COMMENT_MENTION).toBe(ACTION_PHRASE);
  });

  it("a repair issue carries the label the workflow filters on and the phrase the action needs", async () => {
    const res = await createRepairIssue(run);
    expect(res.ok).toBe(true);
    expect(posts[0].body.labels).toContain(REQUIRED_LABEL);
    expect(actionTriggers(posts[0].body.body)).toBe(true);
  });

  it("an escalation comment satisfies the workflow's issue_comment condition", async () => {
    const res = await postEscalationComment({ owner: "o", repo: "r", issueNumber: 7, actor: "admin" });
    expect(res.ok).toBe(true);
    expect(posts[0].url).toMatch(/\/issues\/7\/comments$/);
    expect(posts[0].body.body).toContain(COMMENT_MENTION);
    expect(actionTriggers(posts[0].body.body)).toBe(true);
  });
});

describe("auto-repair workflow: analysis-only issues cannot produce a PR", () => {
  it("no token is granted outside the mode jobs", () => {
    expect(yml).toMatch(/^permissions: \{\}\r?$/m);
  });

  it("route gives repair only to the write policy label or an escalation comment from a repo writer", () => {
    // Whole expression, whitespace removed: a loosened operator (&& -> ||) or a dropped clause must fail here.
    const mode = ROUTE.match(/mode: >-\n\s*\$\{\{([\s\S]*?)\}\}/)?.[1].replace(/\s+/g, "");
    expect(mode).toBe(
      [
        "((github.event_name=='issues'&&",
        `contains(github.event.issue.labels.*.name,'${AUTO_REPAIR_WRITE_LABEL}'))||`,
        "(github.event_name=='issue_comment'&&",
        `contains(github.event.comment.body,'${AUTO_REPAIR_ESCALATION_MARKER}')&&`,
        `contains(fromJSON('["OWNER","MEMBER","COLLABORATOR"]'),github.event.comment.author_association)))`,
        "&&'repair'||'analyze'",
      ].join(""),
    );
  });

  it("the analysis job's token cannot push or open a PR", () => {
    expect(ANALYZE).toMatch(/^ {4}if: needs.route.outputs.mode == 'analyze'$/m);
    expect(ANALYZE).toMatch(/^ {6}contents: read$/m);
    expect(ANALYZE).not.toMatch(/contents: write|pull-requests:/);
  });

  it("the write token exists only in the repair job", () => {
    expect(REPAIR).toMatch(/^ {4}if: needs.route.outputs.mode == 'repair'$/m);
    expect(yml.match(/^\s+(contents|pull-requests): write\r?$/gm)).toHaveLength(2);
    expect(REPAIR).toMatch(/^ {6}contents: write$/m);
  });

  it("an analysis_only issue carries neither the write label nor the marker, and is told not to open a PR", async () => {
    await createRepairIssue(run);
    expect(posts[0].body.labels).not.toContain(AUTO_REPAIR_WRITE_LABEL);
    expect(posts[0].body.body).not.toContain(AUTO_REPAIR_ESCALATION_MARKER);
    expect(posts[0].body.body).toContain("Do not change files or open a PR");
  });

  it("an auto_repair issue is opened with the write label", async () => {
    await createRepairIssue({ ...run, policy: "auto_repair" });
    expect(posts[0].body.labels).toContain(AUTO_REPAIR_WRITE_LABEL);
  });

  it("escalation is one GitHub write: a single comment carrying the marker", async () => {
    await postEscalationComment({ owner: "o", repo: "r", issueNumber: 7, actor: "admin" });
    expect(posts).toHaveLength(1);
    expect(posts[0].body.body).toContain(AUTO_REPAIR_ESCALATION_MARKER);
  });

  it("the manual fallback shown to the operator is the same trigger text", () => {
    const ui = readFileSync(path.resolve(__dirname, "../../../app/(shell)/ops/repairs/RepairActions.tsx"), "utf8");
    expect(ui).toContain(`${AUTO_REPAIR_TRIGGER_MENTION} ${AUTO_REPAIR_ESCALATION_MARKER}`);
  });
});

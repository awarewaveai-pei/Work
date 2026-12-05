import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// 只測入口:訂閱工作換成假的,記錄排了什麼工作
const runSubJob = vi.fn();
vi.mock("@/lib/tarot/codex-bridge", () => ({ runSubJob: (...a: unknown[]) => runSubJob(...a) }));

const { POST } = await import("./route");

const req = (body: unknown, token = "tok-oracle") =>
  new Request("http://admin/api/internal/oracle-text", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });

beforeEach(() => {
  process.env.ORACLE_SUB_TEXT_TOKEN = "tok-oracle";
  runSubJob.mockReset();
});
afterEach(() => {
  delete process.env.ORACLE_SUB_TEXT_TOKEN;
});

describe("/api/internal/oracle-text 算命引擎的訂閱寫字入口", () => {
  it("錯的 token、沒設定 token → 401,不排工作", async () => {
    expect((await POST(req({ model: "sub-codex-sol", system: "s", prompt: "p" }, "wrong"))).status).toBe(401);
    delete process.env.ORACLE_SUB_TEXT_TOKEN;
    expect((await POST(req({ model: "sub-codex-sol", system: "s", prompt: "p" }))).status).toBe(401);
    expect(runSubJob).not.toHaveBeenCalled();
  });

  it("只收 Codex 訂閱模型:Claude 訂閱與不認得的型號 → 400", async () => {
    expect((await POST(req({ model: "sub-claude-opus", system: "s", prompt: "p" }))).status).toBe(400);
    expect((await POST(req({ model: "gpt-6.2-sol", system: "s", prompt: "p" }))).status).toBe(400);
    expect(runSubJob).not.toHaveBeenCalled();
  });

  it("排進主機線(schedule)的 Codex 工作,答案原樣回給引擎;訂閱失敗回錯誤碼", async () => {
    runSubJob.mockResolvedValueOnce({ ok: true, text: "寫好了", usage: { codex_output_tokens: 3 } });
    const r = await POST(req({ model: "sub-codex-sol", system: "系統", prompt: "題目" }));
    expect(await r.json()).toEqual({ ok: true, text: "寫好了", usage: { codex_output_tokens: 3 }, answeredModel: null });
    expect(runSubJob.mock.calls[0][0]).toEqual({ tool: "codex", lane: "schedule", cliModel: "gpt-6.1-sol", system: "系統", prompt: "題目" });
    runSubJob.mockResolvedValueOnce({ ok: false, error: "sub_quota_exhausted" });
    expect(await (await POST(req({ model: "sub-codex-sol", system: "s", prompt: "p" }))).json()).toEqual({ ok: false, error: "sub_quota_exhausted" });
  });
});

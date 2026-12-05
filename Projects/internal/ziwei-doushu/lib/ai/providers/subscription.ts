import type { Llm, LlmRequest, LlmResult } from '../twoStage/types';

/**
 * GPT 訂閱管道的模型呼叫(操作者 2026-12-05「做成 2 個都可以」)。
 * 引擎自己沒有訂閱工人:把一段文字送到 next-admin 的 /api/internal/oracle-text,由它排進訂閱通道的主機線,
 * 主機上登入 ChatGPT 的 Codex 寫完再回來。成本 0(用的是訂閱額度);不成功就拋 SubscriptionError,
 * 由 chainLlm(twoStage/channel.ts)決定要不要退回 OpenAI API。
 *
 * env:ORACLE_SUB_TEXT_URL(next-admin 入口的完整網址)、ORACLE_SUB_TEXT_TOKEN(與 next-admin 同一把)。
 */
export class SubscriptionError extends Error {
  constructor(readonly code: string) {
    super(`subscription: ${code}`);
    this.name = 'SubscriptionError';
  }
}

/** 引擎的 API 型號 → 訂閱上的對應型號(ChatGPT 方案沒有 gpt-6.2-*,深度報告在訂閱上用 6.1 sol)。 */
export const SUB_MODEL_FOR: Record<string, string> = {
  'gpt-6-luna': 'sub-codex-luna',
  'gpt-6.1-terra': 'sub-codex-terra',
  'gpt-6.2-sol': 'sub-codex-sol',
  'gpt-6.1-sol': 'sub-codex-sol',
  'gpt-6.2-astra': 'sub-codex-astra',
};

/** 等訂閱回覆的上限:主機要排隊、深度報告一章可能寫好幾分鐘。 */
const TIMEOUT_MS = 600_000;

export function subscriptionConfigured(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean(env.ORACLE_SUB_TEXT_URL && env.ORACLE_SUB_TEXT_TOKEN);
}

export function makeSubscriptionLlm(
  fetchFn: typeof fetch = fetch,
  env: Record<string, string | undefined> = process.env,
): Llm {
  return async (req: LlmRequest): Promise<LlmResult> => {
    if (!subscriptionConfigured(env)) throw new SubscriptionError('sub_not_configured');
    const model = SUB_MODEL_FOR[req.model] ?? 'sub-codex-sol';
    let res: Response;
    try {
      res = await fetchFn(env.ORACLE_SUB_TEXT_URL!, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env.ORACLE_SUB_TEXT_TOKEN}` },
        body: JSON.stringify({ model, system: req.system, prompt: req.user }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw new SubscriptionError('sub_unreachable');
    }
    const data = (await res.json().catch(() => null)) as
      | { ok?: boolean; text?: unknown; error?: unknown; usage?: Record<string, unknown> }
      | null;
    if (!res.ok || !data?.ok || typeof data.text !== 'string' || !data.text.trim()) {
      throw new SubscriptionError(typeof data?.error === 'string' ? data.error : `http_${res.status}`);
    }
    const n = (k: string) => (typeof data.usage?.[k] === 'number' ? (data.usage[k] as number) : 0);
    return {
      text: data.text.trim(),
      usage: {
        model,
        input: n('codex_input_tokens') || n('input_tokens'),
        cachedInput: n('codex_cached_input_tokens'),
        output: n('codex_output_tokens') || n('output_tokens'),
      },
    };
  };
}

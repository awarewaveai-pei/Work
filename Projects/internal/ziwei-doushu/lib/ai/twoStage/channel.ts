import type { Llm } from './types';

/**
 * 兩段式解讀用哪條管道寫字(操作者 2026-12-05「做成 2 個都可以」):
 * - api:只用 OpenAI API(預設,與先前行為相同);
 * - codex+api:先用 GPT 訂閱,訂閱不成功(離線、額度用完、沒登入、逾時)再用 API;
 * - codex:只用訂閱,不成功就回錯,不花 API 的錢。
 * 由 env ORACLE_TEXT_CHANNEL 決定;寫錯的值當 api。退回只看「呼叫失敗」:內容沒過核對器的重寫仍走同一條鏈。
 */
export type TextChannel = 'api' | 'codex+api' | 'codex';

export function textChannel(env: Record<string, string | undefined> = process.env): TextChannel {
  const v = env.ORACLE_TEXT_CHANNEL;
  return v === 'codex+api' || v === 'codex' ? v : 'api';
}

export function chainLlm(channel: TextChannel, sub: Llm, api: Llm): Llm {
  if (channel === 'api') return api;
  if (channel === 'codex') return sub;
  return async (req) => {
    try {
      return await sub(req);
    } catch (err) {
      // 使用者按停止(AbortError)不轉付費 API
      if (err instanceof DOMException && err.name === 'AbortError') throw err;
      return api(req);
    }
  };
}

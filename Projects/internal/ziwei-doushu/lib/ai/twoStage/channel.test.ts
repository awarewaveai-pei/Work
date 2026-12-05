import { describe, it, expect, vi } from 'vitest';
import { chainLlm, textChannel } from './channel';
import { makeSubscriptionLlm, SubscriptionError } from '../providers/subscription';
import type { Llm } from './types';

const req = { model: 'gpt-6.2-sol', system: 's', user: 'u', maxTokens: 10, effort: 'low' as const };
const ok = (model: string): Llm => vi.fn(async () => ({ text: model, usage: { model, input: 1, cachedInput: 0, output: 1 } }));
const fail: Llm = vi.fn(async () => { throw new SubscriptionError('sub_quota_exhausted'); });

describe('寫字管道:訂閱或 API 兩個都可以', () => {
  it('ORACLE_TEXT_CHANNEL 只認 api / codex+api / codex,其他值當 api', () => {
    expect(textChannel({})).toBe('api');
    expect(textChannel({ ORACLE_TEXT_CHANNEL: 'codex+api' })).toBe('codex+api');
    expect(textChannel({ ORACLE_TEXT_CHANNEL: 'codex' })).toBe('codex');
    expect(textChannel({ ORACLE_TEXT_CHANNEL: 'claude' })).toBe('api');
  });

  it('codex+api:訂閱成功就不碰 API;訂閱失敗才退回 API;codex 只用訂閱;api 不碰訂閱', async () => {
    const api = ok('api');
    expect((await chainLlm('codex+api', ok('sub'), api)(req)).text).toBe('sub');
    expect(api).not.toHaveBeenCalled();
    expect((await chainLlm('codex+api', fail, api)(req)).text).toBe('api');
    await expect(chainLlm('codex', fail, api)(req)).rejects.toThrow(SubscriptionError);
    const sub = ok('sub');
    expect((await chainLlm('api', sub, ok('api2'))(req)).text).toBe('api2');
    expect(sub).not.toHaveBeenCalled();
  });

  it('訂閱呼叫:帶 bearer、型號換成訂閱型號(6.2 sol → sub-codex-sol);錯誤碼原樣拋出;沒設定就不連', async () => {
    const env = { ORACLE_SUB_TEXT_URL: 'http://admin/api/internal/oracle-text', ORACLE_SUB_TEXT_TOKEN: 't0ken' };
    const fetchFn = vi.fn(async () => new Response(JSON.stringify({ ok: true, text: ' 寫好了 ', usage: { codex_input_tokens: 5, codex_output_tokens: 7 } })));
    const r = await makeSubscriptionLlm(fetchFn as unknown as typeof fetch, env)(req);
    expect(r).toEqual({ text: '寫好了', usage: { model: 'sub-codex-sol', input: 5, cachedInput: 0, output: 7 } });
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(env.ORACLE_SUB_TEXT_URL);
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer t0ken');
    expect(JSON.parse(String(init.body))).toEqual({ model: 'sub-codex-sol', system: 's', prompt: 'u' });
    const quota = vi.fn(async () => new Response(JSON.stringify({ ok: false, error: 'sub_quota_exhausted' })));
    await expect(makeSubscriptionLlm(quota as unknown as typeof fetch, env)(req)).rejects.toMatchObject({ code: 'sub_quota_exhausted' });
    await expect(makeSubscriptionLlm(fetchFn as unknown as typeof fetch, {})(req)).rejects.toMatchObject({ code: 'sub_not_configured' });
  });
});

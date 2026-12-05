import type { LlmRequest, LlmResult } from './types';

/**
 * 測試用的假模型(深度報告固定格子):讀提示詞裡要寫的格(〔格:key〕(標題;格式;…)),每格寫一段過得了檢查的最短內容。
 * 只用「化祿」當依據(主星位置因盤而異,化祿不必對宮);必修的功課配〔優勢:命宮天府〕(測試盤 A 的命宮是天府)。
 * edit(key, text) 可改掉某一格的輸出(回 null = 不寫這一格),用來測擋下與單格重產。
 */
export function fakeSlotLlm(edit: (key: string, text: string, req: LlmRequest) => string | null = (_k, t) => t) {
  return async (req: LlmRequest): Promise<LlmResult> => {
    const out: string[] = [];
    for (const m of req.system.matchAll(/^〔格:([a-z0-9_.]+)〕\(([^;]+);([^;]+);/gm)) {
      const [, key, , format] = m;
      const n = Number(/(\d+)/.exec(format)?.[1] ?? 1);
      let text = '化祿讓這件事比較順。';
      if (format === '一行') text = '承諾重整期';
      else if (format.endsWith('張卡片')) text = Array.from({ length: n }, (_, i) => `${i + 1}. **命宮｜第${i + 1}件**\n   化祿讓這件事比較順。`).join('\n\n');
      else if (format.startsWith('卡片')) text = '盤面不支持:這張盤沒有煞忌密集區,化祿讓整體比較平穩。';
      else if (format.startsWith('條列') && /–/.test(format)) {
        text = key === 'lists.must' ? '- 先做一件。〔優勢:命宮天府〕' : key === 'lists.leverage' ? '- 〔低階:化忌〕容易卡住。〔高階:化忌〕把在意變成專注,化祿幫你。' : '- 化祿讓這件事比較順。';
      } else if (format.startsWith('條列')) text = Array.from({ length: n }, () => '- 化祿讓這十年比較順。').join('\n');
      else if (format.includes('接條列')) text = '化祿讓這件事比較順。\n- 先做一件。';
      const final = edit(key, text, req);
      if (final !== null) out.push(`〔格:${key}〕\n${final}`);
    }
    return { text: out.join('\n\n'), usage: { model: 'gpt-6.2-sol', input: 1, cachedInput: 0, output: 1 } };
  };
}

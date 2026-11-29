import { AiNotConfiguredError } from '../errors';
import { checkFacts, type Vocabulary } from './factCheck';
import { buildBriefPrompt, buildChapterPrompt, CLOSING_HEADING } from './prompts';
import type { Llm, ReadingChapter, ReadingPlan, Usage } from './types';

/**
 * 兩段式解讀的生成與把關(卡 Z2)。模型輸出先過結構驗證、再過事實核對;任一不過就整份不給(不退回舊版長文,不給半份)。
 * 模型(SPEC §8,價格 2026-11-29 對 developers.openai.com/api/docs/pricing 查實):簡批 gpt-6-luna、深度 gpt-6.2-sol;env 可覆寫。
 * 其他工具的 light/deep/premium 分級(lib/ai/models.ts)不受影響。
 */
export const TWO_STAGE_MODELS = {
  brief: () => process.env.OPENAI_MODEL_BRIEF || 'gpt-6-luna',
  report: () => process.env.OPENAI_MODEL_REPORT || 'gpt-6.2-sol',
};

/** USD／百萬 token(輸入、快取輸入、輸出),短上下文標準價;來源同上。 */
export const PRICES_USD_PER_M: Record<string, [number, number, number]> = {
  'gpt-6-luna': [0.1, 0.01, 0.5],
  'gpt-6.1-terra': [1, 0.05, 5],
  'gpt-6.2-sol': [2, 0.1, 10],
  'gpt-6.2-astra': [8, 0.4, 40],
};
export const USD_TO_NTD = 32;

/** 一次呼叫的成本(NT$);價目表沒有的型號回 null。output 已含推理 token(OpenAI 計費口徑)。 */
export function costNtd(u: Usage): number | null {
  const p = PRICES_USD_PER_M[u.model];
  if (!p) return null;
  const usd = ((u.input - u.cachedInput) * p[0] + u.cachedInput * p[1] + u.output * p[2]) / 1_000_000;
  return usd * USD_TO_NTD;
}

export type GenerateResult =
  | { ok: true; text: string; usage: Usage[] }
  | { ok: false; error: 'bad_structure' | 'unsupported_claims' | 'call_failed'; detail: string[]; usage: Usage[] };

const HEADING = /^##\s+(.+?)\s*$/;
const MARKER = /〔(H\d)〕/g;

/** 依「## 」切段:回 [標題, 內文] 陣列(標題前的文字丟棄)。 */
function splitSections(text: string): [string, string][] {
  const out: [string, string][] = [];
  for (const line of text.split('\n')) {
    const h = HEADING.exec(line.trim());
    if (h) out.push([h[1], '']);
    else if (out.length) out[out.length - 1][1] += `${line}\n`;
  }
  return out;
}

/** 簡批結構:六段標題與順序、免費段、結尾鉤子(恰為程式挑的那幾項,各一次);六段各至少點名一顆詞表內的星。 */
export function validateBrief(text: string, plan: ReadingPlan, vocab: Vocabulary): string[] {
  const errors: string[] = [];
  const secs = splitSections(text);
  const expected = [
    ...plan.sections,
    ...(plan.bonus ? [plan.bonus.heading] : []),
    ...(plan.hooks.length ? [CLOSING_HEADING] : []),
  ];
  const got = secs.map(([h]) => h);
  if (JSON.stringify(got) !== JSON.stringify(expected)) {
    errors.push(`headings: expected ${expected.join('|')} got ${got.join('|')}`);
    return errors;
  }
  plan.sections.forEach((name, i) => {
    const body = secs[i][1];
    if (!vocab.terms.some((t) => body.includes(t))) errors.push(`section ${name}: no star cited`);
  });
  if (plan.hooks.length) {
    const closing = secs[secs.length - 1][1];
    const lines = closing.split('\n').filter((l) => l.trim() !== '');
    const items = lines.filter((l) => /^\s*([-*]|\d+\.)\s+/.test(l));
    // 結尾段只准條列鉤子:散文行(例如「欲知詳情請購買」)不放行
    if (items.length !== lines.length) errors.push('hooks: closing has non-list lines');
    const keys = items.map((l) => [...l.matchAll(MARKER)].map((m) => m[1]));
    const flat = keys.flat();
    const want = plan.hooks.map((h) => h.key);
    if (keys.some((k) => k.length !== 1) || flat.length !== want.length || want.some((k) => !flat.includes(k))) {
      errors.push(`hooks: expected ${want.join(',')} got ${keys.map((k) => k.join('+') || '?').join(',')}`);
    }
  }
  return errors;
}

/** 生成簡批:結構驗證 → 事實核對(對簡批 facts,用本盤詞表)→ 去掉鉤子標記。 */
export async function generateBrief(plan: ReadingPlan, llm: Llm): Promise<GenerateResult> {
  const { system, user } = buildBriefPrompt(plan);
  const r = await llm({ model: TWO_STAGE_MODELS.brief(), system, user, maxTokens: 16000, effort: 'low' });
  const usage = [r.usage];
  const structure = validateBrief(r.text, plan, plan.vocab);
  if (structure.length) return { ok: false, error: 'bad_structure', detail: structure, usage };
  const check = checkFacts(r.text, plan.briefFacts, plan.vocab);
  if (!check.ok) return { ok: false, error: 'unsupported_claims', detail: check.unsupported, usage };
  return { ok: true, text: r.text.replace(MARKER, '').replace(/\n{3,}/g, '\n\n').trim(), usage };
}

/**
 * 依報告文字挑出用到的術語,組成「## 附：名詞小辭典」(依辭典順序,只列出現過的;程式產生,不經模型)。
 * 單字術語(陷、廟、旺)在一般用字裡太常見(缺陷、旺盛),只在括號或引號包住時(「天府（廟）」)才算用到。
 */
export function glossarySection(text: string, glossary: Record<string, string>): string {
  const used = Object.entries(glossary).filter(([term]) =>
    term.length === 1 ? new RegExp(`[（(「『]${term}[）)」』]`).test(text) : text.includes(term),
  );
  if (!used.length) return '';
  return ['## 附：名詞小辭典', '', ...used.map(([term, def]) => `- **${term}**：${def}`)].join('\n');
}

/** 一章只准一個「## 」(章標題,在最前);模型把小節也寫成「## 」時降成「### 」,目錄才只列章(Z2b 實跑見過)。 */
export function demoteSubheadings(text: string): string {
  let seen = false;
  return text
    .split('\n')
    .map((line) => {
      if (!/^##\s/.test(line)) return line;
      if (!seen) {
        seen = true;
        return line;
      }
      return `#${line}`;
    })
    .join('\n');
}

interface ChapterOutcome {
  ch: ReadingChapter;
  text: string;
  usage: Usage[];
  errors: string[];
}

/** 一章的模型呼叫失敗:帶著這章已計費的用量往上拋,成本紀錄才不會漏。 */
class ChapterCallError extends Error {
  constructor(
    readonly chapterId: string,
    readonly usage: Usage[],
    readonly cause: unknown,
  ) {
    super(`chapter ${chapterId} call failed`);
    this.name = cause instanceof Error ? cause.name : 'Error';
  }
}

/** 重試時附給模型的白話說明(錯誤代號本身看不懂)。 */
const RETRY_LEGEND =
  '說明:「X宮Y」或「Y→X宮」表示 Y 這顆星不在 X 宮,請改寫位置或刪掉這句;年份、歲數或年份區間表示事實裡沒有這個數字;星名或格局名表示本章事實沒有它;heading 表示第一行必須是規定的章標題。';

/** 一章:產生 → 驗標題與事實;不過就把錯誤附回去重寫一次(只一次)。核對的事實 = 本章 facts。 */
async function writeChapter(
  plan: ReadingPlan,
  ch: ReadingChapter,
  llm: Llm,
  model: string,
  others: readonly { title: string; text: string }[] = [],
): Promise<ChapterOutcome> {
  const usage: Usage[] = [];
  let note = '';
  let errors: string[] = [];
  let text = '';
  for (let attempt = 0; attempt < 2; attempt++) {
    const { system, user } = buildChapterPrompt(plan, ch, others, note);
    let r;
    try {
      r = await llm({ model, system, user, maxTokens: 32000, effort: 'medium' });
    } catch (err) {
      if (err instanceof AiNotConfiguredError) throw err;
      throw new ChapterCallError(ch.id, usage, err);
    }
    usage.push(r.usage);
    text = demoteSubheadings(r.text.trim());
    errors = [];
    if (splitSections(text)[0]?.[0] !== ch.title) errors.push(`${ch.id}:heading`);
    // 行動清單另可引用前面各章的成品,但核對仍只認 facts(成品本身也是從 facts 寫出來、已核過)
    const corpus = others.length ? [...ch.facts, ...plan.chapters.flatMap((c) => c.facts)] : ch.facts;
    errors.push(...checkFacts(text, corpus, plan.vocab).unsupported.map((u) => `${ch.id}:${u}`));
    if (!errors.length) break;
    note = `上一版有以下問題,請整章重寫並修正(只能用本章事實裡的內容):${errors.join('、')}。${RETRY_LEGEND}`;
  }
  return { ch, text, usage, errors };
}

/** 章的錯誤分兩類回報:標題壞了=bad_structure;對不到事實=unsupported_claims(營運從回應分得出來)。 */
function verdict(errors: string[], usage: Usage[]): GenerateResult | null {
  if (!errors.length) return null;
  const structural = errors.filter((e) => e.endsWith(':heading'));
  return structural.length
    ? { ok: false, error: 'bad_structure', detail: errors, usage }
    : { ok: false, error: 'unsupported_claims', detail: errors, usage };
}

/** 收 allSettled 的結果:成功的章、失敗章已計費的用量、失敗清單(未設定金鑰照舊往上拋,route 回 503)。 */
function collect(settled: PromiseSettledResult<ChapterOutcome>[], ids: string[]) {
  const done = settled.flatMap((x) => (x.status === 'fulfilled' ? [x.value] : []));
  const usage = done.flatMap((x) => x.usage);
  const failedCalls: string[] = [];
  settled.forEach((x, i) => {
    if (x.status === 'fulfilled') return;
    if (x.reason instanceof AiNotConfiguredError) throw x.reason;
    if (x.reason instanceof ChapterCallError) usage.push(...x.reason.usage);
    failedCalls.push(`${ids[i]}:${x.reason instanceof Error ? x.reason.name : 'error'}`);
  });
  return { done, usage, failedCalls };
}

/**
 * 生成深度報告:一般章平行產生(每章只拿、也只對自己的 facts);行動清單最後產生,讀前面各章的成品收成行動;
 * 最後由程式附上名詞小辭典(只列報告裡出現過的術語)。任何一章兩次都不過 → 整份不給。
 * 每一次已計費的呼叫(含失敗章的前幾次)都進回傳的 usage。呼叫端必須先驗過購買票(lib/sites/purchase.ts)。
 */
export async function generateDeepReport(
  plan: ReadingPlan,
  llm: Llm,
  model: string = TWO_STAGE_MODELS.report(),
): Promise<GenerateResult> {
  const normal = plan.chapters.filter((c) => c.kind === 'normal');
  const summary = plan.chapters.filter((c) => c.kind === 'summary');
  const first = collect(
    await Promise.allSettled(normal.map((ch) => writeChapter(plan, ch, llm, model))),
    normal.map((c) => c.id),
  );
  const usage = first.usage;
  if (first.failedCalls.length) return { ok: false, error: 'call_failed', detail: first.failedCalls, usage };
  const bad = verdict(first.done.flatMap((x) => x.errors), usage);
  if (bad) return bad;

  const others = first.done.map((x) => ({ title: x.ch.title, text: x.text }));
  const second = collect(
    await Promise.allSettled(summary.map((ch) => writeChapter(plan, ch, llm, model, others))),
    summary.map((c) => c.id),
  );
  usage.push(...second.usage);
  if (second.failedCalls.length) return { ok: false, error: 'call_failed', detail: second.failedCalls, usage };
  const badTail = verdict(second.done.flatMap((x) => x.errors), usage);
  if (badTail) return badTail;

  const body = [...first.done, ...second.done].map((x) => x.text).join('\n\n');
  const appendix = glossarySection(body, plan.glossary);
  return { ok: true, text: appendix ? `${body}\n\n${appendix}` : body, usage };
}

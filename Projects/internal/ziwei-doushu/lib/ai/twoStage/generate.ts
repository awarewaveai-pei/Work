import { AiNotConfiguredError } from '../errors';
import { checkFacts, type Vocabulary } from './factCheck';
import { buildBriefPrompt, buildChapterPrompt, CLOSING_HEADING } from './prompts';
import { BASIS_HEADING, type Llm, type ReadingChapter, type ReadingPlan, type Usage } from './types';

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
  const usage: Usage[] = [];
  let note = '';
  let last: GenerateResult = { ok: false, error: 'bad_structure', detail: [], usage };
  // 不過就附錯誤重寫一次(同深度報告的各章);兩次都不過才回錯
  for (let attempt = 0; attempt < 2; attempt++) {
    const r = await llm({ model: TWO_STAGE_MODELS.brief(), system, user: note ? `${user}\n\n${note}` : user, maxTokens: 16000, effort: 'low' });
    usage.push(r.usage);
    const structure = [
      ...validateBrief(r.text, plan, plan.vocab),
      ...pairMisses(r.text, plan, 'high').map((n) => `缺高階運用:${n}`),
      ...weaknessMisses(r.text, plan).map((w) => `劣勢缺應對或優勢:${w}`),
    ];
    const check = checkFacts(r.text, plan.briefFacts, plan.vocab);
    if (!structure.length && check.ok) {
      return { ok: true, text: weaknessLabels(pairedLabels(r.text.replace(MARKER, ''))).replace(/\n{3,}/g, '\n\n').trim(), usage };
    }
    last = structure.length
      ? { ok: false, error: 'bad_structure', detail: structure, usage }
      : { ok: false, error: 'unsupported_claims', detail: check.unsupported, usage };
    note = `上一版有以下問題,請整份重寫並修正:${[...structure, ...check.unsupported].join('、')}。${RETRY_LEGEND}`;
  }
  return last;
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
  '說明:「劣勢缺應對或優勢」表示某個〔劣勢〕後面沒有〔應對〕段,或〔應對〕段沒有點名可用的優勢(星或宮);「缺小節:X」表示必須有「### X」這個小節;「第N項缺優勢標記」表示那一項(含底下的段落)要放〔優勢:宮名星名〕;「優勢不在盤上」表示標記裡的星不在那一宮;「標籤:注定」這類表示用了宿命化或恐嚇的字,請改寫;「缺低階或高階:X」表示提到 X 卻沒有同時寫出〔低階:X〕與〔高階:X〕兩段;「借力方向缺煞忌的高階運用」表示「可以借力的方向」要有一件以〔高階:星名〕開頭;「X宮Y」或「Y→X宮」表示 Y 這顆星不在 X 宮,請改寫位置或刪掉這句;年份、歲數或年份區間表示事實裡沒有這個數字;星名或格局名表示本章事實沒有它;「標籤:」表示用了吉凶標籤式字眼,請改寫成結構描述;「主戰場:」「衝突來源:」表示和主軸章的判定不一致;「小節無主星或四化」表示那個小節只靠雜曜或沒有依據,請補上主星或四化;heading 表示第一行必須是規定的章標題。';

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
    const corpus = ch.kind === 'summary' ? plan.chapters.flatMap((c) => c.facts) : ch.facts;
    errors.push(...checkFacts(text, corpus, plan.vocab).unsupported.map((u) => `${ch.id}:${u}`));
    if (ch.kind !== 'summary') errors.push(...unanchoredSections(text, plan).map((t) => `${ch.id}:小節無主星或四化:${t}`));
    errors.push(...pairMisses(text, plan, 'both').map((n) => `${ch.id}:缺低階或高階:${n}`));
    errors.push(...weaknessMisses(text, plan).map((w) => `${ch.id}:劣勢缺應對或優勢:${w}`));
    errors.push(...sectionMisses(text, ch, plan).map((w) => `${ch.id}:${w}`));
    if (ch.kind === 'summary' && plan.vocab.paired && plan.chapters.some((c) => c.facts.some((f) => f.id.startsWith('shadow:')))) {
      const borrow = text.split(/\n(?=###\s)/).find((p) => /^###\s*可以借力的方向/.test(p)) ?? '';
      if (!/〔高階:[^〕]+〕/.test(borrow)) errors.push(`${ch.id}:借力方向缺煞忌的高階運用`);
    }
    if (!errors.length) break;
    note = `上一版有以下問題,請整章重寫並修正(只能用本章事實裡的內容):${errors.join('、')}。${RETRY_LEGEND}`;
  }
  return { ch, text: errors.length ? text : withBasis(mergeLabels(strengthLabels(weaknessLabels(pairedLabels(text)))), ch), usage, errors };
}

/** 「### 」小節裡沒有任何主結論依據(主星或四化)的標題;只靠雜曜下結論的小節不放行。 */
export function unanchoredSections(text: string, plan: ReadingPlan): string[] {
  const anchor = plan.vocab.anchor;
  if (!anchor) return [];
  const out: string[] = [];
  const parts = text.split(/\n(?=###\s)/).slice(1);
  for (const part of parts) {
    const [head, ...body] = part.split('\n');
    const b = body.join('\n');
    // 「盤面不支持」的小節本來就沒有可點名的星(例如沒有煞忌密集區),不算缺依據
    if (!anchor.test(b) && !b.includes('盤面不支持')) out.push(head.replace(/^###\s*/, '').slice(0, 20));
  }
  return out;
}

const PAIR_MARK = /〔(低階|高階):([^〕]{1,8})〕/g;

/**
 * 成對寫法檢查:文中(去掉標記後)出現的煞星/化忌名稱,both=必須有低階與高階兩個標記;high=至少有高階標記(簡批)。
 */
export function pairMisses(text: string, plan: ReadingPlan, need: 'both' | 'high'): string[] {
  const names = plan.vocab.paired?.names ?? [];
  const plain = text.replace(PAIR_MARK, '');
  const marks = [...text.matchAll(PAIR_MARK)].map((m) => `${m[1]}:${m[2]}`);
  return names.filter(
    (n) => plain.includes(n) && (!marks.includes(`高階:${n}`) || (need === 'both' && !marks.includes(`低階:${n}`))),
  );
}

/** 驗完後把〔低階:擎羊〕換成「**擎羊的低階表現**：」,讀者看得懂、也不留原始標記。 */
export function pairedLabels(text: string): string {
  return text.replace(PAIR_MARK, (_m, kind: string, name: string) => `**${name}的${kind === '低階' ? '低階表現' : '高階運用'}**：`);
}

const WEAK = /〔劣勢〕/g;
const REPLY = '〔應對〕';

/**
 * 劣勢與出路成對(產品宗旨 2026-11-29):每個〔劣勢〕之後、下一個〔劣勢〕或小節結束之前,必須有〔應對〕,
 * 而且〔應對〕那段要點名一個優勢(主星或宮名)。回傳不合格的劣勢句開頭(≤16 字)。
 */
export function weaknessMisses(text: string, plan: ReadingPlan): string[] {
  const anchor = plan.vocab.anchor;
  const out: string[] = [];
  const starts = [...text.matchAll(WEAK)].map((m) => m.index!);
  starts.forEach((at, k) => {
    const sectionEnd = text.indexOf('\n#', at);
    const end = Math.min(starts[k + 1] ?? text.length, sectionEnd < 0 ? text.length : sectionEnd);
    const seg = text.slice(at, end);
    const r = seg.indexOf(REPLY);
    const reply = r < 0 ? '' : seg.slice(r);
    const namesStrength =
      !!reply &&
      ((anchor?.test(reply) ?? false) ||
        plan.vocab.terms.some((t) => reply.includes(t)) ||
        /(命|兄弟|夫妻|子女|財帛|疾厄|遷移|僕役|官祿|田宅|福德|父母)宮/.test(reply));
    if (!namesStrength) out.push(seg.replace(WEAK, '').slice(0, 16));
  });
  return out;
}

/** 驗完後把〔劣勢〕〔應對〕換成看得懂的標籤。 */
export function weaknessLabels(text: string): string {
  return text.replace(WEAK, '**吃力的地方**：').split(REPLY).join('**怎麼應對、用哪個優勢補**：');
}

const STRENGTH = /〔優勢:([^〕]{2,16})〕/g;

/** 〔優勢:官祿宮天機〕的內容是否點名本盤某一宮與真的在那一宮的星(layout 驗)。 */
function strengthValid(content: string, plan: ReadingPlan | null): boolean {
  const layout = plan?.vocab.layout;
  if (!layout) return content.trim().length > 0;
  return Object.entries(layout).some(([palace, stars]) => content.includes(palace) && stars.some((s) => content.includes(s)));
}

/** 兩個標籤緊接著出現(「**化忌的低階表現**：**吃力的地方**：」)時併成一個「**化忌的低階表現／吃力的地方**：」。 */
export function mergeLabels(text: string): string {
  let prev = '';
  let out = text;
  while (prev !== out) {
    prev = out;
    out = out.replace(/\*\*([^*\n]{1,20})\*\*：\s*\*\*([^*\n]{1,20})\*\*：/g, '**$1／$2**：');
  }
  return out;
}

/** 驗完後把〔優勢:官祿宮天機〕換成「**可用的優勢**：官祿宮天機」。 */
export function strengthLabels(text: string): string {
  return text.replace(STRENGTH, (_m, c: string) => `**可用的優勢**：${c}`);
}

/**
 * 章的必備小節(標題比對忽略標點)與「某些小節每個條列項都要帶有效的〔優勢:宮名星名〕標記」。
 * 條列項的範圍 = 該行加上底下縮排或空行隔開的續行,直到下一個條列項或小節;不比對固定字串(模型換說法不會誤擋)。
 */
export function sectionMisses(text: string, ch: ReadingChapter, plan: ReadingPlan | null = null): string[] {
  const out: string[] = [];
  const sections = text.split(/\n(?=###\s)/).slice(1).map((p) => {
    const [head, ...body] = p.split('\n');
    return { title: head.replace(/^###\s*/, '').trim(), body: body.join('\n') };
  });
  // 標題比對忽略標點與空白(模型常把半形逗號寫成全形)
  const key = (s: string) => s.replace(/[\s,，、:：。.!！?？「」]/g, '');
  for (const t of ch.requiredSections ?? []) if (!sections.some((s) => key(s.title) === key(t))) out.push(`缺小節:${t}`);
  const titled = (t: string) => sections.find((s) => key(s.title) === key(t));
  for (const section of ch.itemsNeedStrength ?? []) {
    const sec = titled(section);
    if (!sec) continue;
    // 條列項起點:行首(不縮排)的「- 」「* 」「1. 」;其後到下一個起點為止都算這一項
    const items: string[] = [];
    for (const line of sec.body.split('\n')) {
      if (/^([-*]|\d+\.)\s+/.test(line)) items.push(line);
      else if (items.length) items[items.length - 1] += `\n${line}`;
    }
    if (!items.length) out.push(`${section}沒有條列項`);
    items.forEach((item, i) => {
      const marks = [...item.matchAll(STRENGTH)].map((m) => m[1]);
      if (!marks.length) out.push(`${section}第${i + 1}項缺優勢標記`);
      else if (!marks.some((c) => strengthValid(c, plan))) out.push(`${section}第${i + 1}項的優勢不在盤上:${marks[0]}`);
    });
  }
  return out;
}

/** 本章「盤面依據」:程式列出本章用到的主軸、三方四正、四化與運限事實(逐宮斷語另在各章內文,不重列);畫面上預設收合。 */
export { BASIS_HEADING };
function withBasis(text: string, ch: ReadingChapter): string {
  const keep = ch.facts.filter((f) => !f.id.startsWith('reading:'));
  if (!keep.length) return text;
  return `${text}\n\n### ${BASIS_HEADING}\n\n${keep.map((f) => `- ${f.value}`).join('\n')}`;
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
  const lead = plan.chapters.filter((c) => c.kind === 'lead');
  const normal = plan.chapters.filter((c) => c.kind === 'normal');
  const summary = plan.chapters.filter((c) => c.kind === 'summary');
  // 主軸章先寫;它的成品當作其餘各章的輸入(各章結論要與主軸一致,核對器另查主戰場與衝突來源的說法)
  const zero = collect(await Promise.allSettled(lead.map((ch) => writeChapter(plan, ch, llm, model))), lead.map((c) => c.id));
  const usage = zero.usage;
  if (zero.failedCalls.length) return { ok: false, error: 'call_failed', detail: zero.failedCalls, usage };
  const badLead = verdict(zero.done.flatMap((x) => x.errors), usage);
  if (badLead) return badLead;
  // 傳給其餘各章的主軸成品去掉「盤面依據」:依據列的事實不在別章 facts 裡,照抄會被判不支持
  const leadContext = zero.done.map((x) => ({ title: x.ch.title, text: x.text.split(`\n\n### ${BASIS_HEADING}`)[0] }));

  const first = collect(
    await Promise.allSettled(normal.map((ch) => writeChapter(plan, ch, llm, model, leadContext))),
    normal.map((c) => c.id),
  );
  usage.push(...first.usage);
  if (first.failedCalls.length) return { ok: false, error: 'call_failed', detail: first.failedCalls, usage };
  const bad = verdict(first.done.flatMap((x) => x.errors), usage);
  if (bad) return bad;

  const others = [...zero.done, ...first.done].map((x) => ({ title: x.ch.title, text: x.text.split(`\n\n### ${BASIS_HEADING}`)[0] }));
  const second = collect(
    await Promise.allSettled(summary.map((ch) => writeChapter(plan, ch, llm, model, others))),
    summary.map((c) => c.id),
  );
  usage.push(...second.usage);
  if (second.failedCalls.length) return { ok: false, error: 'call_failed', detail: second.failedCalls, usage };
  const badTail = verdict(second.done.flatMap((x) => x.errors), usage);
  if (badTail) return badTail;

  const body = [...zero.done, ...first.done, ...second.done].map((x) => x.text).join('\n\n');
  const tail = [plan.appendix, glossarySection(`${body}\n${plan.appendix}`, plan.glossary)].filter(Boolean);
  return { ok: true, text: [body, ...tail].join('\n\n'), usage };
}

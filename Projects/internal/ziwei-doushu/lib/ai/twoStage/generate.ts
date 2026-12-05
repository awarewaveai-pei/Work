import { AiNotConfiguredError } from '../errors';
import { checkFacts, type Vocabulary } from './factCheck';
import { buildBriefPrompt, buildUnitPrompt, CLOSING_HEADING, slotsAsText } from './prompts';
import type { DeepReport, Llm, ReadingPlan, ReportUnit, UnitSlot, Usage } from './types';

/**
 * 兩段式解讀的生成與把關(卡 Z2;深度報告=固定格子,卡 Z4)。模型輸出先過結構驗證、再過事實核對;任一不過就整份不給(不給半份)。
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
 * 格 glossary「名詞小辭典」:依報告文字挑出用到的術語(依辭典順序,只列出現過的;程式產生,不經模型;標題在格子清單)。
 * 單字術語(陷、廟、旺)在一般用字裡太常見(缺陷、旺盛),只在括號或引號包住時(「天府（廟）」)才算用到。
 */
export function glossarySection(text: string, glossary: Record<string, string>): string {
  const used = Object.entries(glossary).filter(([term]) =>
    term.length === 1 ? new RegExp(`[（(「『]${term}[）)」』]`).test(text) : text.includes(term),
  );
  return used.map(([term, def]) => `- **${term}**：${def}`).join('\n');
}

/** 一組格子的模型呼叫失敗:帶著這組已計費的用量往上拋,成本紀錄才不會漏。 */
class UnitCallError extends Error {
  constructor(
    readonly unitId: string,
    readonly usage: Usage[],
    readonly cause: unknown,
  ) {
    super(`unit ${unitId} call failed`);
    this.name = cause instanceof Error ? cause.name : 'Error';
  }
}

/** 重試時附給模型的白話說明(錯誤代號本身看不懂)。 */
const RETRY_LEGEND =
  '說明:「格式:」開頭表示這一格的格式不對(卡片張數、條列項數、不可有標題、要一行);「沒有寫」表示漏了這一格;「劣勢缺應對或優勢」表示某個〔劣勢〕後面沒有〔應對〕段,或〔應對〕段沒有點名可用的優勢(星或宮);「第N項缺優勢標記」表示那一項(含底下的段落)要放〔優勢:宮名星名〕;「優勢不在盤上」表示標記裡的星不在那一宮;「標籤:注定」這類表示用了宿命化或恐嚇的字,請改寫;「缺低階或高階:X」表示提到 X 卻沒有同時寫出〔低階:X〕與〔高階:X〕兩段;「缺煞忌的高階運用」表示要有一項以〔高階:星名〕開頭;「X宮Y」或「Y→X宮」表示 Y 這顆星不在 X 宮,請改寫位置或刪掉這句;年份、歲數或年份區間表示事實裡沒有這個數字;星名或格局名表示本次事實沒有它;「標籤:」表示用了吉凶標籤式字眼,請改寫成結構描述;「主戰場:」「衝突來源:」表示和總論的判定不一致;「無主星或四化」表示這一格只靠雜曜或沒有依據,請補上主星或四化。';

/** 標記行:前後容許模型加的粗體、標題符號與空白(「**〔格:x〕**」「### 〔格:x〕」)。 */
const SLOT_MARK = /^[\s*#>]*〔格:([a-z0-9_.]+)〕[\s*]*(.*)$/;
/** 成品裡只准留下這些寫作標記(驗完由程式換成標籤);其餘〔…〕都是殘留(例如沒切開的格標記)。 */
const STRAY_MARK = /〔(?!低階:|高階:|劣勢〕|應對〕|優勢:)[^〕\n]{0,24}〕/;

/**
 * 依「〔格:key〕」標記把模型輸出切成各格(標記之前的文字丟棄)。
 * 標記同一行的文字:照抄提示的規格(「(標題;格式;…」)丟掉;以格名開頭時去掉格名與緊接的標點,其餘當內容。
 * 同一格出現多次:取第一個有內容的(模型先照抄規格清單、再逐格寫正文時,正文才算)。
 */
export function parseSlots(text: string, slots: readonly UnitSlot[]): Map<string, string> {
  const parts: [string, string][] = [];
  let cur: [string, string] | null = null;
  for (const line of text.split('\n')) {
    const m = SLOT_MARK.exec(line);
    if (m) {
      const spec = slots.find((s) => s.key === m[1]);
      cur = spec ? [spec.key, ''] : null;
      if (!spec || !cur) continue;
      parts.push(cur);
      const rest = m[2].trim();
      if (/^[(（][^;；\n]*[;；]/.test(rest)) continue;
      const body = rest.startsWith(spec.title) ? rest.slice(spec.title.length).replace(/^[\s:：,，、。)）*]+/, '') : rest;
      if (body) cur[1] += `${body}\n`;
    } else if (cur) cur[1] += `${line}\n`;
  }
  const out = new Map<string, string>();
  for (const [k, v] of parts) if (!out.get(k)) out.set(k, v.trim());
  return out;
}

const CARD_HEAD = /^\d+\.\s+\*\*([^*\n]+)\*\*\s*$/gm;
const TOP_ITEM = /^[-*]\s+\S/gm;

/** 一格的格式(格子清單的 format):卡片張數與「宮名｜標題」、條列項數、一行、不可有標題。 */
export function formatMisses(text: string, s: UnitSlot): string[] {
  const out: string[] = [];
  if (/^#/m.test(text)) out.push('格式:不可有標題');
  if (STRAY_MARK.test(text)) out.push('格式:不可留下格標記或其他〔〕標記');
  if (s.format === 'line' && (text.includes('\n') || text.length > 12 || /[*#]/.test(text))) out.push('格式:要一行');
  if (s.format === 'cards') {
    const heads = [...text.matchAll(CARD_HEAD)].map((m) => m[1]);
    if (heads.some((h) => !/[｜|]/.test(h))) out.push('格式:卡片標題要寫成「宮名｜標題」');
    if (s.count !== undefined && heads.length !== s.count) out.push(`格式:要 ${s.count} 張卡片,寫了 ${heads.length} 張`);
    if (s.count === undefined && heads.length < (s.min ?? 0)) out.push(`格式:至少 ${s.min} 張卡片`);
    if (!heads.length && s.count === undefined && !text.includes('盤面不支持')) out.push('格式:沒有卡片時要寫「盤面不支持」的說明');
  }
  const items = (text.match(TOP_ITEM) ?? []).length;
  if (s.format === 'list' && (items < (s.min ?? 1) || items > (s.max ?? 3))) out.push(`格式:要 ${s.min ?? 1}–${s.max ?? 3} 項條列,寫了 ${items} 項`);
  if (s.format === 'timeline' && items !== s.items) out.push(`格式:要 ${s.items} 項(每段大限一項),寫了 ${items} 項`);
  if (s.format === 'paragraph_list' && !items) out.push('格式:段落後面要接條列');
  return out;
}

/** 這一格沒有任何主結論依據(主星或四化);只靠雜曜下結論的格不放行。「盤面不支持」的說明、一行小標不算。 */
export function unanchored(text: string, plan: ReadingPlan, s: UnitSlot): boolean {
  const anchor = plan.vocab.anchor;
  if (!anchor || s.format === 'line') return false;
  return !anchor.test(text) && !text.includes('盤面不支持');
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
 * 每個條列項都要帶有效的〔優勢:宮名星名〕標記(那顆星真的在那一宮)。
 * 條列項的範圍 = 該行加上底下縮排或空行隔開的續行,直到下一個條列項;不比對固定字串(模型換說法不會誤擋)。
 */
export function itemStrengthMisses(text: string, plan: ReadingPlan | null = null): string[] {
  const out: string[] = [];
  const items: string[] = [];
  for (const line of text.split('\n')) {
    if (/^([-*]|\d+\.)\s+/.test(line)) items.push(line);
    else if (items.length) items[items.length - 1] += `\n${line}`;
  }
  items.forEach((item, i) => {
    const marks = [...item.matchAll(STRENGTH)].map((m) => m[1]);
    if (!marks.length) out.push(`第${i + 1}項缺優勢標記`);
    else if (!marks.some((c) => strengthValid(c, plan))) out.push(`第${i + 1}項的優勢不在盤上:${marks[0]}`);
  });
  return out;
}

/** 驗完的格換成讀者看得懂的標籤(不留原始標記)。 */
const finish = (text: string) => mergeLabels(strengthLabels(weaknessLabels(pairedLabels(text))));

/**
 * 一組格子的檢查(固定格子契約 §3,沿用 Z2 全部規則,改成逐格):回傳 key → 錯誤。
 * 低階／高階成對以「組」為範圍(同一顆星在同一組寫一對即可,通常在談吃力地方的那一格);
 * 缺的那一對算在組內最後一個提到它的格(那一格就是要補的地方,重產那一格)。
 */
export function checkUnit(texts: Map<string, string>, slots: readonly UnitSlot[], plan: ReadingPlan, corpus: ReadingPlan['briefFacts']): Map<string, string[]> {
  const errors = new Map<string, string[]>();
  const add = (k: string, e: string) => errors.set(k, [...(errors.get(k) ?? []), e]);
  for (const s of slots) {
    const text = texts.get(s.key) ?? '';
    if (!text) {
      add(s.key, '沒有寫');
      continue;
    }
    formatMisses(text, s).forEach((e) => add(s.key, e));
    checkFacts(text, corpus, plan.vocab).unsupported.forEach((e) => add(s.key, e));
    if (unanchored(text, plan, s)) add(s.key, '無主星或四化');
    weaknessMisses(text, plan).forEach((w) => add(s.key, `劣勢缺應對或優勢:${w}`));
    if (s.itemsNeedStrength) itemStrengthMisses(text, plan).forEach((e) => add(s.key, e));
    // 只認煞星與化忌的高階標記(〔高階:天府〕不算)
    const shadowNames = plan.vocab.paired?.names ?? [];
    if (s.needsHigh && ![...text.matchAll(PAIR_MARK)].some((m) => m[1] === '高階' && shadowNames.includes(m[2]))) add(s.key, '缺煞忌的高階運用');
  }
  const written = slots.filter((s) => texts.get(s.key));
  for (const name of pairMisses(written.map((s) => texts.get(s.key)).join('\n\n'), plan, 'both')) {
    const last = [...written].reverse().find((s) => texts.get(s.key)!.replace(PAIR_MARK, '').includes(name));
    if (last) add(last.key, `缺低階或高階:${name}`);
  }
  return errors;
}

interface UnitOutcome {
  unit: ReportUnit;
  /** 驗過、換好標籤的各格 */
  texts: Map<string, string>;
  usage: Usage[];
  /** 「key:錯誤」;空 = 這組全過 */
  failed: string[];
}

/**
 * 一組格子:一次呼叫寫全部的格 → 逐格檢查 → 不過的格各自單獨重產一次(附錯誤與同組其他格)→ 再檢查;仍不過就記下原因。
 * 核對的事實 = 這組的 facts(清單與信另可對全部 facts:它收的是前面各組已核過的成品)。
 */
async function writeUnit(
  plan: ReadingPlan,
  unit: ReportUnit,
  llm: Llm,
  model: string,
  context: { label: string; text: string } | null,
  retryLimit: Limiter,
): Promise<UnitOutcome> {
  const usage: Usage[] = [];
  const call = async (slots: readonly UnitSlot[], ctx: typeof context, note = '') => {
    const { system, user } = buildUnitPrompt(plan, unit, slots, ctx, note);
    try {
      const r = await llm({ model, system, user, maxTokens: 32000, effort: 'medium' });
      usage.push(r.usage);
      return parseSlots(r.text, slots);
    } catch (err) {
      if (err instanceof AiNotConfiguredError) throw err;
      throw new UnitCallError(unit.id, usage, err);
    }
  };
  const corpus = unit.kind === 'summary' ? plan.report.units.flatMap((u) => u.facts) : unit.facts;
  const texts = await call(unit.slots, context);
  const first = checkUnit(texts, unit.slots, plan, corpus);
  // 不過的格各自重產(整份報告共用並行上限;上下文 = 同組已過的格)。全部結束才往上拋,已計費的用量不漏記
  const redo = await Promise.allSettled(
    [...first].map(([key, errs]) =>
      retryLimit(async () => {
        const s = unit.slots.find((x) => x.key === key)!;
        const siblings = unit.slots.filter((x) => !first.has(x.key) && texts.get(x.key)).map((x) => ({ key: x.key, title: x.title, text: texts.get(x.key)! }));
        const ctx = {
          label: `${context ? `${context.label}\n\n${context.text}\n\n` : ''}同一部分其他已寫好的格(這一格要和它們一致,不要重複):`,
          text: slotsAsText(siblings),
        };
        // 這一格原本扛著的低階／高階成對,重寫時不能掉(同組其他格提到的煞忌靠它)
        const kept = [...new Set([...(texts.get(key) ?? '').matchAll(PAIR_MARK)].map((m) => m[2]))];
        const keep = kept.length ? `這一格原本寫了 ${kept.join('、')} 的〔低階〕〔高階〕成對,重寫時要保留。` : '';
        const again = await call([s], ctx, `這一格上一版有以下問題,請整格重寫並修正(只能用本次事實裡的內容):${errs.join('、')}。${keep}${RETRY_LEGEND}`);
        return [key, again.get(key) ?? ''] as const;
      }),
    ),
  );
  const thrown = redo.find((x): x is PromiseRejectedResult => x.status === 'rejected');
  if (thrown) throw thrown.reason;
  for (const x of redo) if (x.status === 'fulfilled') texts.set(x.value[0], x.value[1]);
  const failed = first.size ? [...checkUnit(texts, unit.slots, plan, corpus)].flatMap(([k, es]) => es.map((e) => `${k}:${e}`)) : [];
  return { unit, texts: new Map([...texts].map(([k, v]) => [k, finish(v)])), usage, failed };
}

/** 並行上限:同一份報告的單格重產最多同時幾個(大量格不過時,不一口氣打出幾十個呼叫被限流)。 */
type Limiter = <T>(fn: () => Promise<T>) => Promise<T>;
function limiter(max: number): Limiter {
  let active = 0;
  const queue: (() => void)[] = [];
  return async (fn) => {
    // 名額直接交給排隊中的下一個(不先釋放),新來的呼叫插不了隊
    if (active >= max) await new Promise<void>((r) => queue.push(r));
    else active++;
    try {
      return await fn();
    } finally {
      const next = queue.shift();
      if (next) next();
      else active--;
    }
  };
}
const RETRY_CONCURRENCY = 4;

export type DeepResult =
  | { ok: true; report: DeepReport; usage: Usage[] }
  | { ok: false; error: 'bad_structure' | 'unsupported_claims' | 'call_failed'; detail: string[]; usage: Usage[] };

/** 格式不對、漏格=bad_structure;對不到事實或寫法規則不過=unsupported_claims(營運從回應分得出來)。 */
function verdict(errors: string[], usage: Usage[]): DeepResult | null {
  if (!errors.length) return null;
  const structural = errors.some((e) => /:(格式:|沒有寫|missing)/.test(e));
  return { ok: false, error: structural ? 'bad_structure' : 'unsupported_claims', detail: errors, usage };
}

/** 收 allSettled 的結果:成功的組、失敗組已計費的用量、失敗清單(未設定金鑰照舊往上拋,route 回 503)。 */
function collect(settled: PromiseSettledResult<UnitOutcome>[], ids: string[]) {
  const done = settled.flatMap((x) => (x.status === 'fulfilled' ? [x.value] : []));
  const usage = done.flatMap((x) => x.usage);
  const failedCalls: string[] = [];
  settled.forEach((x, i) => {
    if (x.status === 'fulfilled') return;
    if (x.reason instanceof AiNotConfiguredError) throw x.reason;
    if (x.reason instanceof UnitCallError) usage.push(...x.reason.usage);
    failedCalls.push(`${ids[i]}:${x.reason instanceof Error ? x.reason.name : 'error'}`);
  });
  return { done, usage, failedCalls };
}

const asText = (done: UnitOutcome[]) =>
  slotsAsText(done.flatMap((o) => o.unit.slots.filter((s) => o.texts.get(s.key)).map((s) => ({ key: s.key, title: s.title, text: o.texts.get(s.key)! }))));

/**
 * 生成深度報告(固定格子契約):總論先寫;十二宮、大運、今年、逐月平行寫(都讀總論的成品);清單與信最後寫(讀前面全部成品);
 * 程式補上雜曜神煞一覽與名詞小辭典。每組一次呼叫,一格不過只重產那一格一次;仍不過、或清單上任一必填格是空的 → 整份不給。
 * 每一次已計費的呼叫都進回傳的 usage。呼叫端必須先驗過購買票(lib/sites/purchase.ts)。
 */
export async function generateDeepReport(
  plan: ReadingPlan,
  llm: Llm,
  model: string = TWO_STAGE_MODELS.report(),
  now: Date = new Date(),
): Promise<DeepResult> {
  const units = plan.report.units;
  const usage: Usage[] = [];
  const done: UnitOutcome[] = [];
  const retryLimit = limiter(RETRY_CONCURRENCY);
  const stage = async (kind: ReportUnit['kind'], context: { label: string; text: string } | null) => {
    const list = units.filter((u) => u.kind === kind);
    const r = collect(await Promise.allSettled(list.map((u) => writeUnit(plan, u, llm, model, context, retryLimit))), list.map((u) => u.id));
    usage.push(...r.usage);
    done.push(...r.done);
    if (r.failedCalls.length) return { ok: false as const, error: 'call_failed' as const, detail: r.failedCalls, usage };
    return verdict(r.done.flatMap((x) => x.failed), usage);
  };
  const lead = await stage('lead', null);
  if (lead) return lead;
  const normal = await stage('normal', { label: '總論的成品(這一部分的結論要與它一致;可以引用,但不要整段重複):', text: asText(done) });
  if (normal) return normal;
  const summary = await stage('summary', { label: '前面各部分的成品(只能從這裡挑已寫過的內容收成清單與信,不新增論斷):', text: asText(done) });
  if (summary) return summary;

  const slots: Record<string, string> = {};
  for (const o of done) for (const [k, v] of o.texts) slots[k] = v;
  Object.assign(slots, plan.report.codeSlots);
  slots.glossary = glossarySection(Object.values(slots).join('\n'), plan.glossary);
  // 契約 §2:清單上每一個必填格、以及這次計畫要寫的每一格,都要有字,少一格就不出貨(不論是哪一步漏的)。
  // optional 只表示「舊報告或某些盤可以沒有」(閏月、夾宮、0.5.9 前的報告沒有「這一宮怎麼讀」),不表示這次可以漏寫。
  const planned = new Set(plan.report.units.flatMap((u) => u.slots.map((x) => x.key)));
  const missing = plan.report.slots.filter((s) => (!s.optional || planned.has(s.key)) && !slots[s.key]?.trim()).map((s) => `${s.key}:missing`);
  const bad = verdict(missing, usage);
  if (bad) return bad;
  const ordered: Record<string, string> = {};
  for (const s of plan.report.slots) if (slots[s.key]?.trim()) ordered[s.key] = slots[s.key];
  return {
    ok: true,
    report: {
      schema: plan.report.schema,
      engine: process.env.ORACLE_ENGINE_SHA || 'unknown',
      model: [...new Set(usage.map((u) => u.model))].join(','),
      generated_at: now.toISOString(),
      ...plan.report.meta,
      slots: ordered,
      checks: { passed: true, failed: [] },
    },
    usage,
  };
}

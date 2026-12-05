import type { Fact } from './types';

/**
 * 事實核對器(卡 Z2):解讀文字裡提到的「可核對詞」必須出現在這次給模型的 facts 文字裡,否則判定捏造、整份不顯示。
 * 可核對詞由各系統的詞表給(紫微:主星、六吉六煞、祿存天馬、格局名、「星化X」)。共用部分:四位數年份、「N–M歲」年齡區間。
 * 核不到的(宮與星的對應、流月月份、雜曜與流耀、詞表外的自創術語)見 Z2 RISKS。
 */
export interface Vocabulary {
  /** 文字中出現就必須也出現在 facts 裡的詞(星名、格局名…) */
  terms: readonly string[];
  /** 每個命中字串都必須原樣出現在 facts 裡(例:「太陽化祿」) */
  patterns: readonly RegExp[];
  /** patterns 比對前先套在 facts 文字上(紫微:去掉「武曲（平）化權」中間的亮度,才比得到「武曲化權」) */
  normalizeCorpus?: (s: string) => string;
  /** 比對前先從解讀文字遮掉的固定說法(紫微:「紫微斗數」不是提到紫微星;「天馬行空」不是天馬) */
  mask?: readonly string[];
  /**
   * 位置 → 可說成「在這個位置」的項目(紫微:宮名 → 該宮的星,空宮含借星)。給了就核對
   * 「X宮(的)Y」與「Y(化祿…)坐／在／入X宮」兩種寫法;位置前面接流年／大限／流月時是運限宮名,不核。
   */
  layout?: Record<string, readonly string[]>;
  /** 標籤式字眼(吉凶、好運壞運、有利不利…):命中就擋,要改寫成結構描述;用 regex 排除「具有利他」「不利用」這類一般用字 */
  banned?: readonly { re: RegExp; label: string }[];
  /** 與主軸一致:re 的第一個擷取群組必須是 allowed 之一(例如「主戰場在○○」只能是程式算出的宮組) */
  claims?: readonly { re: RegExp; allowed: readonly string[]; label: string }[];
  /** 深度報告每一格至少要有一個主結論依據(紫微:主星或「化X」),只靠雜曜的格不放行 */
  anchor?: RegExp;
  /**
   * 成對寫法:文中出現 names 裡的詞時,同一組格子裡必須同時有〔低階:詞〕與〔高階:詞〕兩個標記(簡批只要求高階)。
   * 標記由程式驗完後換成看得懂的標籤(pairedLabel),畫面上不出現原始標記。
   */
  paired?: { names: readonly string[] };
}

export interface FactCheckResult {
  ok: boolean;
  /** 對不到 facts 的詞(去重、依出現順序) */
  unsupported: string[];
}

/** 連字號統一成 '-',全形數字轉半形,讓「26–35歲」與「26-35 歲」比得到。 */
function norm(s: string): string {
  return s
    .replace(/[０-９]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 0xfee0))
    .replace(/[‐-―−－~～至到]/g, '-')
    .replace(/\s*-\s*/g, '-')
    .replace(/(\d)\s+歲/g, '$1歲')
    .replace(/(\d)歲-(?=\d)/g, '$1-'); // 「26歲到35歲」→「26-35歲」
}

/** facts 裡以完整數字出現(前後不接數字),避免「6-25」借「16-25」過關。 */
const hasNumber = (corpus: string, token: string) =>
  new RegExp(`(?<!\\d)${token}(?!\\d)`).test(corpus);

const YEAR = /(?<!\d)(1[89]\d{2}|2[0-2]\d{2})(?!\d)/g;
const YEAR_RANGE = /(?<!\d)(1[89]\d{2}|2[0-2]\d{2})-(1[89]\d{2}|2[0-2]\d{2})(?!\d)/g;
/** 宮名前面接這些詞時講的是運限宮(大限命宮、流年官祿宮、這十年的命宮…),不拿本命盤比。 */
const SCOPE_PREFIX = '(?<!流年|大限|流月|運限|小限|即|流年的|大限的|流月的|這十年的|今年的|這個月的|本月的|當月的|排在|排到|排進|落到)';
/** 星名前面接這些詞時是運限的流耀或運限四化(流年擎羊、大限的天同),不拿本命位置比。 */
const STAR_SCOPE_PREFIX = '(?<!流年|大限|流月|流|運|流年的|大限的|流月的|排出的|另外的|另外排出的)';
/** 宮名後面接這些詞時是在說它的對宮、三方或兩鄰,星不必在這一宮本身。 */
const PLACE_RELATION_AHEAD = '(?!的對宮|對宮|的三方|三方|的兩側|兩側|兩旁|旁邊|的旁|的鄰|的左右|左右|對面|的對面|正對|的正對)';
const BRIGHT = '(?:[（(][廟旺得利平不陷][）)])?';
const MUT = '(?:化[祿權科忌])?';

/** 宮星對應:文字說某星在某宮,但盤上該宮沒有這顆星(也不是空宮借來的)。頓號連列的星逐顆核對。 */
function layoutMisses(text: string, layout: Record<string, readonly string[]>, terms: readonly string[]): string[] {
  const places = Object.keys(layout).sort((a, b) => b.length - a.length);
  const items = [...new Set(Object.values(layout).flat())].filter((x) => terms.includes(x)).sort((a, b) => b.length - a.length);
  if (!places.length || !items.length) return [];
  const P = places.join('|');
  const S = items.join('|');
  const one = `(?:${S})${BRIGHT}${MUT}`;
  const before = new RegExp(`${SCOPE_PREFIX}(${P})${PLACE_RELATION_AHEAD}(?:裡的|中的|內的|的|裡|中|內|有|坐著|坐)?(${one}(?:[、與和](?:${one}))*)`, 'g');
  const after = new RegExp(
    `${STAR_SCOPE_PREFIX}(${S})${BRIGHT}${MUT}(?:坐落在|坐落|坐守|坐在|落在|落入|位於|坐|落|在|入|進入|飛入)(?:本命)?(?!流年|大限|流月)(${P})${PLACE_RELATION_AHEAD}`,
    'g',
  );
  const starIn = new RegExp(`(${S})`, 'g');
  const out: string[] = [];
  for (const m of text.matchAll(before)) {
    for (const st of m[2].matchAll(starIn)) if (!layout[m[1]].includes(st[1])) out.push(`${m[1]}${st[1]}`);
  }
  for (const m of text.matchAll(after)) if (!layout[m[2]].includes(m[1])) out.push(`${m[1]}→${m[2]}`);
  return out;
}

/** 年份區間:原樣出現在 facts,或落在 facts 某個年份區間之內(例如大限 2015–2024 裡的「前五年 2016-2020」)。 */
function yearRangeSupported(nCorpus: string, a: number, b: number): boolean {
  if (hasNumber(nCorpus, a === b ? `${a}` : `${a}-${b}`)) return true;
  for (const m of nCorpus.matchAll(YEAR_RANGE)) {
    if (Number(m[1]) <= a && b <= Number(m[2])) return true;
  }
  return false;
}
const AGE_RANGE = /(?<!\d)(\d{1,3})-(\d{1,3})歲/g;

export function checkFacts(text: string, facts: readonly Fact[], vocab: Vocabulary): FactCheckResult {
  const corpus = facts.map((f) => f.value).join('\n');
  const nCorpus = norm(corpus);
  let masked = text;
  for (const m of vocab.mask ?? []) masked = masked.split(m).join('　');
  const nText = norm(masked);
  const bad: string[] = [];
  const miss = (token: string) => {
    if (!bad.includes(token)) bad.push(token);
  };

  // 只看最長的命中:「君臣慶會格」命中時,其中的「君臣慶會」不再另算一次
  const present = vocab.terms.filter((t) => masked.includes(t));
  for (const t of present) {
    if (present.some((o) => o !== t && o.includes(t))) continue;
    if (!corpus.includes(t)) miss(t);
  }
  const pCorpus = vocab.normalizeCorpus ? vocab.normalizeCorpus(corpus) : corpus;
  for (const re of vocab.patterns) {
    for (const m of masked.matchAll(new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`))) {
      if (!pCorpus.includes(m[0])) miss(m[0]);
    }
  }
  // 單一年份:原樣在 facts,或落在 facts 的某個年份區間內(大限 2025–2034 裡的 2030 年)
  for (const m of nText.matchAll(YEAR)) if (!yearRangeSupported(nCorpus, Number(m[1]), Number(m[1]))) miss(m[1]);
  for (const m of nText.matchAll(AGE_RANGE)) if (!hasNumber(nCorpus, `${m[1]}-${m[2]}`)) miss(`${m[1]}-${m[2]}歲`);
  for (const m of nText.matchAll(YEAR_RANGE)) if (!yearRangeSupported(nCorpus, Number(m[1]), Number(m[2]))) miss(`${m[1]}-${m[2]}`);
  if (vocab.layout) for (const x of layoutMisses(masked, vocab.layout, vocab.terms)) miss(x);
  for (const b of vocab.banned ?? []) if (b.re.test(masked)) miss(`標籤:${b.label}`);
  for (const c of vocab.claims ?? []) {
    for (const m of masked.matchAll(new RegExp(c.re.source, c.re.flags.includes('g') ? c.re.flags : `${c.re.flags}g`))) {
      if (!c.allowed.includes(m[1])) miss(`${c.label}:${m[1]}`);
    }
  }
  return { ok: bad.length === 0, unsupported: bad };
}

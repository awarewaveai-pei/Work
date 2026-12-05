import type { IFunctionalAstrolabe } from 'iztro/lib/astro/FunctionalAstrolabe';
import { computeChart, computeHoroscope, type ChartRequest } from '@/lib/ziwei';
import { analyzeZiwei } from './analyze';
import { computeZiweiDeepFacts, type ZiweiDeepFacts, type ZiweiFact } from './deep';
import { minorStarsAppendix, paidListFromUnits, palaceLayout, REPORT_SCHEMA, REPORT_SLOTS, reportUnits, ZIWEI_GLOSSARY } from './deepUnits';
import { toContext } from '@/lib/divination/systems/ziwei';
import type { Fact, HookItem, ReadingPlan, ReportUnit } from '@/lib/ai/twoStage/types';
import type { Vocabulary } from '@/lib/ai/twoStage/factCheck';
import { STAR_PROFILES } from './stars';
import { SIX_LUCKY, SIX_UNLUCKY } from './brightness';
import { PATTERN_NAMES } from './patterns';
import { SHADOW_NAMES } from './shadowStars';
import { reportChart } from './reportChart';

/**
 * 紫微兩段式解讀的確定性部分(卡 Z2;SPEC §8):簡批要給模型的 facts、免費附贈段、
 * 結尾鉤子、「付費可得知的內容」清單、深度報告各組格子的 facts。全部由程式從
 * Z1 facts(computeZiweiDeepFacts)與既有簡批 facts(toContext)挑出,AI 不參與。
 * 決定論:同 (出生資料, today) 輸出相同。只支援 zh-TW(Z1 facts 是中文)。
 */

/** 既有簡批 facts(toContext)英文標籤 → 給模型看的中文名(避免誤讀,值不變)。 */
const BRIEF_LABELS: Record<string, string> = {
  soul: '命主星',
  body: '身主星',
  fiveElements: '五行局',
  zodiac: '生肖',
  sign: '星座',
  fourPillars: '四柱',
  solarDate: '國曆生日',
  lunarDate: '農曆生日',
  birthMutagen: '生年四化',
  decadal: '目前大限四化',
  yearly: '今年流年四化',
};

const SECTIONS = ['命格特質', '感情婚姻', '事業財富', '健康', '人際貴人', '今年運勢'] as const;

/** 鉤子分組:同組只取權重最高的一條,讓 3–4 個鉤子落在不同面向。 */
function hookGroup(f: ZiweiFact): string {
  if (f.category === 'surround') return '化忌落點';
  return f.category;
}

const toFact = (f: ZiweiFact): Fact => ({ id: f.id, value: f.text });

/** 目標日所在的流月 fact(以流月命宮所在宮＋流月天干對應 iztro horoscope 的流月)。 */
export function currentMonthFact(astro: IFunctionalAstrolabe, deep: ZiweiDeepFacts): ZiweiFact | null {
  const m = astro.horoscope(deep.targetDate).monthly;
  const palace = String(astro.palaces[m.index]?.name ?? '');
  return (
    deep.facts.find(
      (f) => f.category === 'monthly' && f.palaces[0] === palace && f.detail.stem === String(m.heavenlyStem),
    ) ?? null
  );
}

/** 免費附贈的完整段:本月流月有標記就寫本月;否則寫最強的格局(吉格優先);都沒有就寫本月。 */
export function pickBonus(deep: ZiweiDeepFacts, month: ZiweiFact | null): { heading: string; facts: ZiweiFact[] } | null {
  const patterns = deep.facts
    .filter((f) => f.category === 'pattern')
    .sort((a, b) => b.weight - a.weight);
  if (month && month.tone !== 'neutral') return { heading: `本月流月（農曆${month.detail.month}月）`, facts: [month] };
  if (patterns.length) return { heading: `格局精讀：${patterns[0].id.slice('pattern:'.length)}`, facts: [patterns[0]] };
  if (month) return { heading: `本月流月（農曆${month.detail.month}月）`, facts: [month] };
  return null;
}

/**
 * 結尾鉤子:候選 = hook 標記的 facts(成格的格局、大限／流年四化引動、有標記的流月、化忌落點、祿忌疊宮),
 * 排除已在免費段寫完的;依權重高→低、同權重依原順序,每組一條,最多 4 條。
 */
export function selectHooks(
  deep: ZiweiDeepFacts,
  exclude: readonly string[] = [],
  units: readonly ReportUnit[] = [],
): HookItem[] {
  const ranked = deep.facts
    .map((f, i) => ({ f, i }))
    .filter(({ f }) => f.hook && !exclude.includes(f.id))
    .sort((a, b) => b.f.weight - a.f.weight || a.i - b.i);
  const seen = new Set<string>();
  const out: HookItem[] = [];
  for (const { f } of ranked) {
    const g = hookGroup(f);
    if (seen.has(g)) continue;
    seen.add(g);
    // 取最後一個含此 fact 的一般組:運限四化會同時出現在宮位組與運限組,懸念屬於運限組
    const part = [...units].reverse().find((c) => c.kind === 'normal' && c.facts.some((x) => x.id === f.id))?.title ?? null;
    out.push({ key: `H${out.length + 1}`, factId: f.id, fact: f.text, part });
    if (out.length === 4) break;
  }
  return out;
}

/**
 * 紫微兩段式解讀計畫。birth 不含 locale;盤一律 zh-TW 排(Z1 與 analyze 的前提)。
 * today = 目標國曆日期 'YYYY-M-D'(訪客當地今天,由呼叫端給,本函式不讀時鐘)。
 */
export function planZiweiReading(birth: Omit<ChartRequest, 'locale'>, today: string): ReadingPlan {
  const result = computeChart({ ...birth, locale: 'zh-TW' });
  const astro = result.astrolabe;
  const analysis = analyzeZiwei(astro);
  const horoscope = computeHoroscope(astro, today);
  const base = toContext(result, 'zh-TW', horoscope, analysis);
  const deep = computeZiweiDeepFacts(astro, today);

  const month = currentMonthFact(astro, deep);
  const bonus = pickBonus(deep, month);
  const units = reportUnits(deep);
  const hooks = selectHooks(deep, bonus?.facts.map((f) => f.id) ?? [], units);
  const yearly = deep.facts.filter((f) => f.id === 'yearly:命宮' || f.category === 'yearly_mutagen');
  const hookFacts = hooks.map((h) => deep.facts.find((f) => f.id === h.factId)!);
  // 簡批 facts:既有簡批 facts + 今年流年(第六段「今年運勢」的依據)+ 免費段 + 鉤子對應的 fact;id 去重保序
  const briefFacts: Fact[] = [];
  const seen = new Set<string>();
  const add = (f: Fact) => {
    if (seen.has(f.id)) return;
    seen.add(f.id);
    briefFacts.push(f);
  };
  // 既有 facts 的英文標籤 soul/body 是「命主/身主星」,模型曾誤讀成「身宮」(Z2 實跑);給模型看中文名
  base.facts.forEach((f) => add({ id: BRIEF_LABELS[f.label] ?? f.label, value: f.value }));
  // 簡批六段對應的宮裡的煞星、化忌(知識表的低階/高階),讓「至少一句高階運用」有素材
  const briefPalaces = ['命宮', '夫妻', '官祿', '財帛', '疾厄', '僕役'];
  const shadows = deep.facts.filter(
    (f) => f.category === 'shadow' && !f.id.startsWith('shadow:陷:') && (briefPalaces.includes(f.palaces[0]) || f.id === 'shadow:化忌:流年' || f.id === 'shadow:化忌:生年'),
  );
  [...yearly, ...(bonus?.facts ?? []), ...hookFacts, ...shadows].forEach((f) => add(toFact(f)));

  return {
    systemId: 'ziwei',
    locale: 'zh-TW',
    headline: base.headline,
    sections: [...SECTIONS],
    briefFacts,
    bonus: bonus ? { heading: bonus.heading, factIds: bonus.facts.map((f) => f.id) } : null,
    hooks,
    paidList: paidListFromUnits(units, deep),
    report: {
      schema: REPORT_SCHEMA,
      slots: REPORT_SLOTS,
      units,
      codeSlots: { 'appendix.minor': minorStarsAppendix(astro) },
      // chart:付費頁的命盤資料(程式算),外掛畫命盤、雷達、星曜列、大運軸用
      meta: { lunar_year: deep.lunarYear, chart: reportChart(astro, deep) },
    },
    vocab: { ...ZIWEI_VOCAB, layout: palaceLayout(astro), claims: axisClaims(deep) },
    glossary: ZIWEI_GLOSSARY,
  };
}

const MAJORS = Object.keys(STAR_PROFILES);
const MUTAGEN_STARS = [...MAJORS, '文昌', '文曲', '左輔', '右弼'];

/**
 * 紫微的事實核對詞表:十四主星、六吉六煞、祿存天馬、格局名;「星化X」整串必須出現在 facts。
 * 刻意不收雜曜與流耀(天才、天空、天德…會撞到一般用語,誤判太多;見 Z2 RISKS)。
 */
export const ZIWEI_VOCAB: Vocabulary = {
  // 格局名連同去掉「格」字的寫法(模型常寫「殺破狼」「火貪」)
  terms: [...MAJORS, ...SIX_LUCKY, ...SIX_UNLUCKY, '祿存', '天馬', ...PATTERN_NAMES, ...PATTERN_NAMES.filter((n) => n.endsWith('格')).map((n) => n.slice(0, -1))],
  mask: ['紫微斗數', '天機不可洩漏', '天機不可泄漏', '天馬行空'],
  patterns: [new RegExp(`(?:${MUTAGEN_STARS.join('|')})化[祿權科忌]`, 'g')],
  normalizeCorpus: (s) => s.replace(/[（(][廟旺得利平不陷][）)]/g, ''),
  // 吉凶標籤式字眼一律改寫成結構描述(監工 2026-11-29 補充:用結構分析,不做吉凶標籤)
  banned: [
    ...['好運', '壞運', '大吉', '小吉', '凶險', '凶兆', '吉利', '背運', '倒楣', '劫數'].map((w) => ({ re: new RegExp(w), label: w })),
    // 把人定死的宿命化、恐嚇性用詞(產品宗旨 2026-11-29)
    // 把十二宮連動寫成事件先後流程(Z2c:結構關係不是時間順序)
    { re: /先啟動|再啟動|依序啟動|接著啟動|依序帶動/, label: '流程化' },
    ...['宿命', '注定', '註定', '破敗', '命中帶', '逃不過', '躲不掉', '剋夫', '剋妻', '克夫', '克妻', '血光', '厄運', '衰運', '大難', '災劫', '一敗塗地', '在劫難逃'].map(
      (w) => ({ re: new RegExp(w), label: w }),
    ),
    { re: /(?<![具沒所享])有利(?![益害息潤率])/, label: '有利' },
    { re: /不利(?![用益息])/, label: '不利' },
    { re: /吉凶(?!並見)/, label: '吉凶' },
    { re: /(?<![時氣])走運(?!動)/, label: '走運' },
  ],
  // 主結論依據:每一格至少點名一顆主星或一個四化
  anchor: new RegExp(`(?:${MAJORS.join('|')})|化[祿權科忌]`),
  // 煞星與化忌一律成對寫低階與高階(操作者 2026-11-29);落陷主星只在提示詞要求,核對器不查(見 RISKS)
  paired: { names: SHADOW_NAMES },
};

const PALACES_RE = '(命宮|兄弟宮|夫妻宮|子女宮|財帛宮|疾厄宮|遷移宮|僕役宮|官祿宮|田宅宮|福德宮|父母宮)';

/** 主軸一致性:後文說「主戰場在…」只能是程式算出的那組宮;說「衝突主要來自…」只能是程式判定的那一邊。 */
function axisClaims(deep: ZiweiDeepFacts): NonNullable<Vocabulary['claims']> {
  const battle = deep.facts.find((f) => f.id === 'axis:主戰場');
  const conflict = deep.facts.find((f) => f.id === 'axis:衝突來源');
  const out: NonNullable<Vocabulary['claims']>[number][] = [];
  if (battle) {
    const center = String(battle.detail.center);
    out.push({
      re: new RegExp(`主戰場(?:就)?(?:在|是|落在|集中在|位於|[：:])\\s*(?:以)?${PALACES_RE}`),
      allowed: [center.endsWith('宮') ? center : `${center}宮`],
      label: '主戰場',
    });
  }
  if (conflict) {
    const d = String(conflict.detail.dominant);
    // 內外並重時三種說法都放行(「衝突來自內在與外在」也是對的)
    out.push({ re: /衝突(?:主要|多半|大多|主要是)?來自(內在|外在|內外)/, allowed: d === '內外並重' ? ['內在', '外在', '內外'] : [d], label: '衝突來源' });
  }
  return out;
}

import type { IFunctionalAstrolabe } from 'iztro/lib/astro/FunctionalAstrolabe';
import { Lunar } from 'lunar-javascript';
import { PALACE_ORDER, type PalaceKey } from './stars';
import { SIX_LUCKY, SIX_UNLUCKY } from './brightness';
import { detectPatterns, hidden, mod12, opp, surround } from './patterns';
import { analyzePalaceReadings } from './palaceReading';
import { FALLEN_MAJOR, SHADOW_COMBOS, SHADOW_STARS, shadowText } from './shadowStars';

/**
 * 紫微深度計算(卡 Z1;ORACLE-WP-SPEC §8)— 純計算、不呼叫 AI,輸出是深度報告(Z2)唯一的事實來源。
 *
 * 不變量:
 *   - 每條 fact 只由本命盤 + 目標日期推導;沒有隨機、沒有 Date.now、沒有 locale 以外的外部狀態。
 *   - 同一 (astrolabe, targetDate) 輸出逐位元組相同(陣列順序固定:宮依 iztro 索引 0=寅,四化依祿權科忌)。
 *   - 呼叫端必須傳 zh-TW 排好的盤(星名、地支是 locale 相依;見 palaceReading.ts 同一警告),否則拋錯。
 * 安星、四化表、大限、流年、流月(斗君)全用 iztro 既有結果,本檔不重排盤,只做宮位關係與標記。
 */

export type ZiweiFactCategory =
  | 'surround' // 十二宮各自的三方四正會照
  | 'sanhe' // 地支三合局
  | 'liuhe' // 地支六合(暗合宮)
  | 'jia' // 相夾
  | 'decadal' // 目前大限命宮
  | 'decadal_mutagen' // 大限四化落點
  | 'decadal_timeline' // 一生各大限
  | 'yearly' // 流年命宮
  | 'yearly_overlay' // 流年十二宮疊本命
  | 'yearly_mutagen' // 流年四化引動
  | 'mutagen_stack' // 本命／大限／流年同一化疊在同宮
  | 'monthly' // 流月
  | 'pattern' // 本命成格的格局(patterns.ts detectPatterns)
  | 'flying' // 十二宮各自的宮干四化飛出(化入哪一宮)
  | 'body' // 身宮與身主星
  | 'reading' // 逐宮星曜斷語與輔星要點(palaceReading.ts 知識庫)
  | 'axis' // 主軸判定:主戰場宮組、衝突來源(內在/外在)、化忌流向(程式算候選,AI 只解讀)
  | 'line' // 六條對宮軸線(命遷、兄友、夫官、子田、財福、父疾)
  | 'taiji' // 立太極轉宮:以某宮為太極時另一宮的相對宮職
  | 'flying_adv' // 宮干四化進階:忌沖、祿忌同宮、祿忌交會同軸、轉忌一跳
  | 'shadow' // 煞星、化忌、落陷主星、負面組合在本盤的位置 + 知識表的低階/高階(shadowStars.ts)
  | 'sha_cluster'; // 煞忌密集區:固定存在 vs 運限引動、內耗型 vs 事件型、原生 vs 運限引動

export type ZiweiFactScope = 'natal' | 'decadal' | 'yearly' | 'monthly';
/** favorable=有利、caution=留意、mixed=吉凶並見、neutral=只陳述 */
export type ZiweiFactTone = 'favorable' | 'caution' | 'mixed' | 'neutral';

export type ZiweiRuleId = keyof typeof ZIWEI_RULES;

export interface ZiweiFact {
  /** 穩定 id:同盤同日必同;由類別+宮名/四化/月份組成,不含流水號 */
  id: string;
  category: ZiweiFactCategory;
  scope: ZiweiFactScope;
  /** 涉及的本命宮(zh-TW 宮名) */
  palaces: PalaceKey[];
  /** 涉及的星(主星、輔星、四化星) */
  stars: string[];
  /** 依據規則(見 ZIWEI_RULES 的名稱與出處) */
  rule: ZiweiRuleId;
  tone: ZiweiFactTone;
  /** 鉤子挑選用權重 0–100(依類別分級,見 weightOf) */
  weight: number;
  /** 可作簡批結尾鉤子的素材(SPEC §8:四化引動、有標記的流月、化忌落點、祿忌疊) */
  hook: boolean;
  /** 一句可核對的陳述(只含 detail 與盤面已有的內容) */
  text: string;
  /** 結構化明細,值只有字串、數字、布林、null 與字串陣列 */
  detail: Record<string, string | number | boolean | null | string[]>;
  /** 推論所屬流派(三合派／全書、飛星派);不同流派的推演不可串成同一條因果鏈(Z2c) */
  school?: ZiweiSchool;
}

export type ZiweiSchool = '三合派（全書）' | '飛星派' | '兩派並用';

export interface ZiweiDeepFacts {
  /** 目標國曆日期(流年、流月、大限依此日取) */
  targetDate: string;
  /** 目標日所在的農曆年(正月初一為界,同 iztro horoscopeDivide 預設 normal) */
  lunarYear: number;
  facts: ZiweiFact[];
}

/** 規則表:名稱 + 出處一行。四化表、大限、斗君都是 iztro 的實作(派別見 Z1 RISKS:iztro 預設表)。 */
export const ZIWEI_RULES = {
  SAN_FANG_SI_ZHENG: { name: '三方四正', source: '《紫微斗數全書》三方四正論法:本宮、對宮、三合二宮(三合派通行)' },
  SANHE: { name: '地支三合', source: '地支三合:申子辰、寅午戌、巳酉丑、亥卯未(通行地支關係)' },
  LIUHE: { name: '地支六合(暗合)', source: '地支六合:子丑、寅亥、卯戌、辰酉、巳申、午未;斗數稱暗合宮' },
  JIA_ZUO_YOU: { name: '左右夾', source: '《紫微斗數全書》左右夾命' },
  JIA_CHANG_QU: { name: '昌曲夾', source: '《紫微斗數全書》昌曲夾命' },
  JIA_KUI_YUE: { name: '魁鉞夾', source: '《紫微斗數全書》魁鉞夾命' },
  JIA_RI_YUE: { name: '日月夾', source: '《紫微斗數全書》日月夾命' },
  JIA_ZI_FU: { name: '紫府夾', source: '《紫微斗數全書》紫府夾命' },
  JIA_QUAN_LU: { name: '權祿夾', source: '《紫微斗數全書》權祿夾(生年化權、化祿分居兩鄰)' },
  JIA_YANG_TUO: { name: '羊陀夾', source: '《紫微斗數全書》羊陀夾;夾宮有化忌即羊陀夾忌' },
  JIA_HUO_LING: { name: '火鈴夾', source: '《紫微斗數全書》火鈴夾' },
  JIA_KONG_JIE: { name: '空劫夾', source: '《紫微斗數全書》空劫夾' },
  DECADAL: { name: '大限', source: '起大限訣:依五行局起,陽男陰女順行、陰男陽女逆行(iztro 實作)' },
  DECADAL_MUTAGEN: { name: '大限四化', source: '大限宮干依十干四化表(iztro 預設表)' },
  YEARLY: { name: '流年命宮', source: '流年命宮=流年地支所在宮,十二宮由此逆排(iztro 實作)' },
  YEARLY_MUTAGEN: { name: '流年四化', source: '流年天干依十干四化表(iztro 預設表)' },
  MUTAGEN_STACK: { name: '祿忌疊宮', source: '三合派疊宮論法:本命、大限、流年同一化落同宮(雙祿、雙忌、三忌)' },
  FLYING: { name: '宮干四化(飛化)', source: '飛星派(欽天四化):以各宮宮干依十干四化表飛出祿權科忌,看化入何宮;宮干由五虎遁(iztro)' },
  BODY: { name: '身宮', source: '安身宮訣:子午時身命同宮、丑未福德、寅申官祿、卯酉遷移、辰戌財帛、巳亥夫妻(iztro 實作)' },
  AXIS_BATTLEFIELD: { name: '主戰場宮組', source: '本站約定:以某宮的三方四正(本宮、對宮、三合二宮)為一組,主星每顆 1 分、生年四化每個 2 分、大限與流年四化落入每個 1 分,取總分最高的一組' },
  AXIS_CONFLICT: { name: '衝突來源', source: '本站約定:內在=命宮、福德宮、身宮;外在=官祿、遷移、財帛;生年化忌 2 分、大限／流年化忌落入 1 分、六煞每顆 1 分,兩邊比較,並列出兩邊之間的宮干化忌飛向' },
  AXIS_JI_FLOW: { name: '化忌流向', source: '生年化忌落點、命宮宮干化忌(飛星派)、大限與流年化忌落點;同宮為「疊」、落在對宮為「沖」(三合派疊沖論法)' },
  SHA_CLUSTER: { name: '煞忌密集區', source: '本站約定:一宮內六煞加生年化忌合計 ≥2 為固定存在;合計 ≥1 且被大限／流年化忌落入為引動(運限羊陀隨附列出);內在宮(命、福德、身宮)為內耗型,其餘為事件型' },
  SHADOW: { name: '煞忌的低階與高階', source: 'shadowStars.ts 知識表(六煞與化忌性質取《紫微斗數全書》通行描述;低階／高階分法為現代心理化紫微通行說法)' },
  LINE: { name: '對宮軸線', source: '《紫微斗數全書》跨宮論法(命遷、兄友、夫官、子田、財福、父疾六線,對宮一體兩面)' },
  TAIJI: { name: '立太極(轉宮)', source: '飛星派／欽天四化一系:以某宮為太極(當作命宮),其餘宮依序重排為其兄弟、夫妻…父母' },
  JI_CHONG: { name: '忌沖', source: '飛星派:宮干化忌入某宮,沖其對宮' },
  LU_JI: { name: '祿忌同宮／同軸', source: '飛星派:宮干化祿與化忌落在同一宮,或分落同一條對宮軸線兩端' },
  ZHUAN_JI: { name: '轉忌(一跳)', source: '飛星派轉忌:A 宮化忌入 B 宮,再看 B 宮宮干化忌入何宮;本站只做一跳,不無限串接(各家規則不一)' },
  READING: { name: '逐宮星曜斷語', source: '本站知識庫 stars.ts(主星坐十二宮斷語、輔星雜曜要點);無主星借對宮主星論' },
  PATTERN: { name: '格局', source: '格局成立條件見 patterns.ts(x-iztro 規則、iztro-docs《格局》、《紫微斗數全書》)' },
  MONTHLY_MARK: { name: '流月與有利／留意標記', source: '流年斗君定正月、逐月順行(iztro);標記=流月化祿／化忌入流月命宮三方四正,門檻為本站約定(monthTone)' },
} as const;

type Mutagen = '祿' | '權' | '科' | '忌';
const MUTAGENS: readonly Mutagen[] = ['祿', '權', '科', '忌'];
const LUCKY = [...SIX_LUCKY, '祿存'] as const;
const DARK = ['陷', '不'];

type Astro = IFunctionalAstrolabe;
type Palace = Astro['palaces'][number];
type Detail = ZiweiFact['detail'];

/** 三合局:以 iztro 索引(0=寅)的起點分組 i、i+4、i+8。 */
const SANHE_GROUPS: { start: number; key: string; label: string }[] = [
  { start: 0, key: '寅午戌', label: '寅午戌火局' },
  { start: 1, key: '亥卯未', label: '亥卯未木局' },
  { start: 2, key: '申子辰', label: '申子辰水局' },
  { start: 3, key: '巳酉丑', label: '巳酉丑金局' },
];
/** 六合配對的起點(與 hidden(i)=9-i 成對),依子丑、寅亥、卯戌、辰酉、巳申、午未。 */
const LIUHE_STARTS = [10, 0, 1, 2, 3, 4];

const JIA_PAIRS: { rule: ZiweiRuleId; a: string; b: string; tone: ZiweiFactTone; key: string }[] = [
  { rule: 'JIA_ZUO_YOU', a: '左輔', b: '右弼', tone: 'favorable', key: '左右' },
  { rule: 'JIA_CHANG_QU', a: '文昌', b: '文曲', tone: 'favorable', key: '昌曲' },
  { rule: 'JIA_KUI_YUE', a: '天魁', b: '天鉞', tone: 'favorable', key: '魁鉞' },
  { rule: 'JIA_RI_YUE', a: '太陽', b: '太陰', tone: 'favorable', key: '日月' },
  { rule: 'JIA_ZI_FU', a: '紫微', b: '天府', tone: 'favorable', key: '紫府' },
  { rule: 'JIA_YANG_TUO', a: '擎羊', b: '陀羅', tone: 'caution', key: '羊陀' },
  { rule: 'JIA_HUO_LING', a: '火星', b: '鈴星', tone: 'caution', key: '火鈴' },
  { rule: 'JIA_KONG_JIE', a: '地空', b: '地劫', tone: 'caution', key: '空劫' },
];

// ---------- 盤面讀取 ----------

const pal = (a: Astro, i: number): Palace => a.palaces[mod12(i)];
const pname = (a: Astro, i: number) => String(pal(a, i).name) as PalaceKey;
const pbranch = (a: Astro, i: number) => String(pal(a, i).earthlyBranch);
/** 宮名加「宮」(命宮本身已帶)。 */
const pn = (name: string) => (name.endsWith('宮') ? name : `${name}宮`);
const starsOf = (a: Astro, i: number) => [...pal(a, i).majorStars, ...pal(a, i).minorStars];
const majorNames = (a: Astro, i: number) => pal(a, i).majorStars.map((s) => String(s.name));
const hasStar = (a: Astro, i: number, name: string) => starsOf(a, i).some((s) => s.name === name);
/** 主星「名(亮度)化X」;無主星回「無主星」。 */
const majorsText = (a: Astro, i: number) => {
  const m = pal(a, i).majorStars.map(
    (s) => `${s.name}${s.brightness ? `（${s.brightness}）` : ''}${s.mutagen ? `化${s.mutagen}` : ''}`,
  );
  return m.length ? m.join('、') : '無主星';
};
/** 本宮的生年四化:「星化X」 */
const natalMutagensAt = (a: Astro, i: number) =>
  starsOf(a, i)
    .filter((s) => s.mutagen)
    .map((s) => `${s.name}化${s.mutagen}`);

/** 某星所在宮索引;四化星(十四主星+昌曲輔弼)必在盤上,找不到是排盤或語系錯,直接拋錯。 */
function locate(a: Astro, star: string): number {
  const i = a.palaces.findIndex((p) => [...p.majorStars, ...p.minorStars].some((s) => s.name === star));
  if (i < 0) throw new Error(`deep: 盤上找不到星 ${star}(盤須為 zh-TW)`);
  return i;
}

/** 本命某化所在宮索引;無則 -1。 */
function natalMutagenIndex(a: Astro, m: Mutagen): number {
  return a.palaces.findIndex((p) => [...p.majorStars, ...p.minorStars].some((s) => s.mutagen === m));
}

// ---------- 權重(鉤子挑選用;只依類別與語氣分級,不看文字) ----------

const BASE_WEIGHT: Record<ZiweiFactCategory, number> = {
  mutagen_stack: 80,
  yearly: 60,
  decadal: 60,
  yearly_mutagen: 60,
  decadal_mutagen: 55,
  jia: 45,
  surround: 35,
  monthly: 30,
  yearly_overlay: 20,
  sanhe: 15,
  liuhe: 15,
  decadal_timeline: 10,
  pattern: 50,
  flying: 25,
  body: 30,
  reading: 20,
  axis: 70,
  sha_cluster: 65,
  shadow: 40,
  line: 30,
  taiji: 25,
  flying_adv: 30,
};

function weightOf(category: ZiweiFactCategory, tone: ZiweiFactTone, extra = 0): number {
  const toneBonus = tone === 'caution' || tone === 'favorable' ? 15 : tone === 'mixed' ? 8 : 0;
  return Math.min(100, BASE_WEIGHT[category] + toneBonus + extra);
}

// ---------- 本命:三方四正、三合、六合、相夾 ----------

/** 十二宮三方四正:本宮、對宮、三合二宮的主星、吉星、煞星、生年四化。 */
function surroundFacts(a: Astro): ZiweiFact[] {
  const out: ZiweiFact[] = [];
  const jiIdx = natalMutagenIndex(a, '忌');
  for (let i = 0; i < 12; i++) {
    const [self, o, t1, t2] = surround(i);
    const positions: [string, number][] = [
      ['本宮', self],
      ['對宮', o],
      ['三合', t1],
      ['三合', t2],
    ];
    const lucky: string[] = [];
    const sha: string[] = [];
    const muts: string[] = [];
    // 指數用的去重集合:同一顆吉／煞星、同一種化只算一次
    const luckySet = new Set<string>();
    const shaSet = new Set<string>();
    for (const [pos, idx] of positions) {
      for (const s of LUCKY) if (hasStar(a, idx, s)) (lucky.push(`${s}（${pos}${pname(a, idx)}）`), luckySet.add(s));
      for (const s of SIX_UNLUCKY) if (hasStar(a, idx, s)) (sha.push(`${s}（${pos}${pname(a, idx)}）`), shaSet.add(s));
      for (const st of starsOf(a, idx)) {
        if (!st.mutagen) continue;
        muts.push(`${st.name}化${st.mutagen}（${pos}${pname(a, idx)}）`);
        (st.mutagen === '忌' ? shaSet : luckySet).add(`化${st.mutagen}`);
      }
    }
    const name = pname(a, i);
    // 同 brightness.ts「三方四正吉凶指數」:吉/(吉+凶)×100 四捨五入;命宮兩處數字必相同(deep.test 對照)。
    //   不呼叫 iztro 的 surroundedPalaces().have():每宮約 26ms,十二宮會拖慢整份報告。
    const total = luckySet.size + shaSet.size;
    const fortuneIndex = total > 0 ? Math.round((luckySet.size / total) * 100) : null;
    // 門檻為本站約定(Z1 RISKS):≥60 有利、≤40 留意、其間吉凶並見;無吉無煞=只陳述
    const tone: ZiweiFactTone =
      fortuneIndex === null ? 'neutral' : fortuneIndex >= 60 ? 'favorable' : fortuneIndex <= 40 ? 'caution' : 'mixed';
    const hasJi = jiIdx === i;
    const involved = [self, o, t1, t2];
    out.push({
      id: `surround:${name}`,
      category: 'surround',
      scope: 'natal',
      palaces: involved.map((x) => pname(a, x)),
      stars: [...new Set(involved.flatMap((x) => majorNames(a, x)))],
      rule: 'SAN_FANG_SI_ZHENG',
      tone,
      weight: weightOf('surround', tone, (name === '命宮' ? 15 : 0) + (hasJi ? 10 : 0)),
      // 生年化忌落點是 SPEC §8 點名的鉤子素材
      hook: hasJi,
      text:
        `${pn(name)}（${pbranch(a, i)}）三方四正：本宮${majorsText(a, i)}；對宮${pn(pname(a, o))}${majorsText(a, o)}；` +
        `三合${pn(pname(a, t1))}${majorsText(a, t1)}、${pn(pname(a, t2))}${majorsText(a, t2)}。` +
        `吉星${lucky.length ? lucky.join('、') : '無'}；煞星${sha.length ? sha.join('、') : '無'}；` +
        `生年四化${muts.length ? muts.join('、') : '無'}。`,
      detail: {
        branch: pbranch(a, i),
        opposite: pname(a, o),
        trines: [pname(a, t1), pname(a, t2)],
        lucky,
        sha,
        mutagens: muts,
        fortuneIndex,
        natalJiHere: hasJi,
      },
    });
  }
  return out;
}

/** 三合局四組:每組三宮的主星與生年四化。 */
function sanheFacts(a: Astro): ZiweiFact[] {
  return SANHE_GROUPS.map(({ start, key, label }): ZiweiFact => {
    const idx = [start, start + 4, start + 8].map(mod12);
    const muts = idx.flatMap((i) => natalMutagensAt(a, i).map((m) => `${m}（${pname(a, i)}）`));
    const parts = idx.map((i) => `${pn(pname(a, i))}（${pbranch(a, i)}）${majorsText(a, i)}`);
    return {
      id: `sanhe:${key}`,
      category: 'sanhe',
      scope: 'natal',
      palaces: idx.map((i) => pname(a, i)),
      stars: idx.flatMap((i) => majorNames(a, i)),
      rule: 'SANHE',
      tone: 'neutral',
      weight: weightOf('sanhe', 'neutral'),
      hook: false,
      text: `${label}三宮相會：${parts.join('；')}。生年四化${muts.length ? muts.join('、') : '無'}。`,
      detail: { branches: idx.map((i) => pbranch(a, i)), mutagens: muts },
    };
  });
}

/** 六合(暗合)六對:兩宮主星與生年四化。 */
function liuheFacts(a: Astro): ZiweiFact[] {
  return LIUHE_STARTS.map((i): ZiweiFact => {
    const pair = [i, hidden(i)];
    const key = pair.map((x) => pbranch(a, x)).join('');
    const muts = pair.flatMap((x) => natalMutagensAt(a, x).map((m) => `${m}（${pname(a, x)}）`));
    return {
      id: `liuhe:${key}`,
      category: 'liuhe',
      scope: 'natal',
      palaces: pair.map((x) => pname(a, x)),
      stars: pair.flatMap((x) => majorNames(a, x)),
      rule: 'LIUHE',
      tone: 'neutral',
      weight: weightOf('liuhe', 'neutral'),
      hook: false,
      text:
        `${key}六合（暗合）：${pn(pname(a, pair[0]))}${majorsText(a, pair[0])}與${pn(pname(a, pair[1]))}${majorsText(a, pair[1])}。` +
        `生年四化${muts.length ? muts.join('、') : '無'}。`,
      detail: { branches: pair.map((x) => pbranch(a, x)), mutagens: muts },
    };
  });
}

/** 相夾:十二宮逐一看左右兩鄰是否分坐成對的星(兩側不限),外加生年權祿夾。 */
function jiaFacts(a: Astro): ZiweiFact[] {
  const out: ZiweiFact[] = [];
  for (let i = 0; i < 12; i++) {
    const [p, n] = [i - 1, i + 1];
    const name = pname(a, i);
    const neighbours = [pname(a, p), pname(a, n)];
    const flank = (x: string, y: string) =>
      (hasStar(a, p, x) && hasStar(a, n, y)) || (hasStar(a, p, y) && hasStar(a, n, x));
    const jiHere = natalMutagensAt(a, i).find((m) => m.endsWith('化忌'));
    for (const { rule, a: x, b: y, tone: baseTone, key } of JIA_PAIRS) {
      if (!flank(x, y)) continue;
      let tone = baseTone;
      const extra: Detail = {};
      let note = '';
      if (rule === 'JIA_RI_YUE') {
        // 日月任一落陷(陷/不)時不論吉夾,標吉凶並見
        const bright = [x, y].map((s) => String(starsOf(a, locate(a, s)).find((t) => t.name === s)?.brightness ?? ''));
        extra.brightness = `太陽${bright[0]}、太陰${bright[1]}`;
        note = `；${extra.brightness}`;
        if (bright.some((b) => DARK.includes(b))) tone = 'mixed';
      }
      if (rule === 'JIA_YANG_TUO' && jiHere) {
        extra.yangTuoJiaJi = true;
        note = `，本宮${jiHere}，成羊陀夾忌`;
      }
      out.push({
        id: `jia:${name}:${key}`,
        category: 'jia',
        scope: 'natal',
        palaces: [name, ...neighbours],
        stars: [x, y],
        rule,
        tone,
        weight: weightOf('jia', tone, extra.yangTuoJiaJi ? 15 : 0),
        hook: false,
        text: `${pn(name)}（${pbranch(a, i)}）被${x}、${y}相夾（鄰宮${neighbours.map(pn).join('、')}）${note}。`,
        detail: { branch: pbranch(a, i), neighbours, ...extra },
      });
    }
    // 權祿夾:兩鄰分別有生年化權、化祿(星不限)
    const find = (idx: number, m: Mutagen) => natalMutagensAt(a, idx).find((s) => s.endsWith(`化${m}`));
    const ql =
      find(p, '權') && find(n, '祿')
        ? [find(p, '權')!, find(n, '祿')!]
        : find(p, '祿') && find(n, '權')
          ? [find(p, '祿')!, find(n, '權')!]
          : null;
    if (ql) {
      out.push({
        id: `jia:${name}:權祿`,
        category: 'jia',
        scope: 'natal',
        palaces: [name, ...neighbours],
        stars: ql.map((s) => s.slice(0, -2)),
        rule: 'JIA_QUAN_LU',
        tone: 'favorable',
        weight: weightOf('jia', 'favorable'),
        hook: false,
        text: `${pn(name)}（${pbranch(a, i)}）被${ql.join('、')}相夾（鄰宮${neighbours.map(pn).join('、')}），成權祿夾。`,
        detail: { branch: pbranch(a, i), neighbours },
      });
    }
  }
  return out;
}

// ---------- 運限:大限、流年、疊宮、流月 ----------

interface ScopeItem {
  /** 運限名:大限／童限／流年(iztro horoscope name) */
  label: string;
  heavenlyStem: string;
  palaceNames: string[];
  mutagen: string[];
}

/** 某運限四化各落在哪個本命宮、是該運限的哪一宮,並附該星的生年四化。 */
function scopeMutagenFacts(a: Astro, scope: 'decadal' | 'yearly', item: ScopeItem): ZiweiFact[] {
  const label = item.label;
  const category: ZiweiFactCategory = scope === 'decadal' ? 'decadal_mutagen' : 'yearly_mutagen';
  return MUTAGENS.map((m, k): ZiweiFact => {
    const star = String(item.mutagen[k]);
    const i = locate(a, star);
    const natal = starsOf(a, i).find((s) => s.name === star)?.mutagen;
    const scopePalace = String(item.palaceNames[i]);
    const tone: ZiweiFactTone = m === '忌' ? 'caution' : 'favorable';
    return {
      id: `${scope}:化${m}`,
      category,
      scope,
      palaces: [pname(a, i)],
      stars: [star],
      rule: scope === 'decadal' ? 'DECADAL_MUTAGEN' : 'YEARLY_MUTAGEN',
      tone,
      weight: weightOf(category, tone, m === '忌' ? 10 : m === '祿' ? 5 : 0),
      hook: m === '忌' || m === '祿',
      text:
        `${label}${item.heavenlyStem}干${star}化${m}，入本命${pn(pname(a, i))}（${pbranch(a, i)}），` +
        `即${label}${pn(scopePalace)}${natal ? `；此星生年化${natal}` : ''}。`,
      detail: {
        stem: item.heavenlyStem,
        mutagen: m,
        branch: pbranch(a, i),
        scopePalace,
        natalMutagen: natal ? String(natal) : null,
      },
    };
  });
}

/** 本命、大限、流年同一化(祿或忌)落在同一本命宮。 */
function stackFacts(a: Astro, decadal: ScopeItem, yearly: ScopeItem, monthly?: ScopeItem): ZiweiFact[] {
  const out: ZiweiFact[] = [];
  for (const m of ['祿', '忌'] as const) {
    const k = MUTAGENS.indexOf(m);
    const layers: [string, number, string][] = [];
    const n = natalMutagenIndex(a, m);
    if (n >= 0) layers.push(['本命', n, String(starsOf(a, n).find((x) => x.mutagen === m)!.name)]);
    layers.push([decadal.label, locate(a, String(decadal.mutagen[k])), String(decadal.mutagen[k])]);
    layers.push(['流年', locate(a, String(yearly.mutagen[k])), String(yearly.mutagen[k])]);
    // 本月(目標日所在流月)也算一層:大限×流年×流月三層疊加(Z2c)
    if (monthly) layers.push(['本月流月', locate(a, String(monthly.mutagen[k])), String(monthly.mutagen[k])]);
    for (let i = 0; i < 12; i++) {
      const here = layers.filter(([, idx]) => idx === i);
      if (here.length < 2) continue;
      const name = pname(a, i);
      const kind = `${['', '', '雙', '三', '四'][here.length]}${m}`;
      const tone: ZiweiFactTone = m === '忌' ? 'caution' : 'favorable';
      out.push({
        id: `stack:${m}:${name}`,
        category: 'mutagen_stack',
        scope: 'yearly',
        palaces: [name],
        stars: here.map(([, , s]) => s),
        rule: 'MUTAGEN_STACK',
        tone,
        weight: weightOf('mutagen_stack', tone, here.length === 3 ? 5 : 0),
        hook: true,
        text: `${pn(name)}（${pbranch(a, i)}）${here.map(([l, , s]) => `${l}${s}化${m}`).join('、')}同落，成${kind}。`,
        detail: { mutagen: m, kind, layers: here.map(([l]) => l), branch: pbranch(a, i) },
      });
    }
  }
  return out;
}

/**
 * 流月標記(本站約定,Z1 RISKS):流月化祿／化忌落入流月命宮三方四正即算「引動」(三合派以祿忌為主,權科只陳述);
 * 只見祿=有利、只見忌=留意、兩者皆有=吉凶並見、都沒有=只陳述。
 */
function monthTone(luckyHits: number, jiHits: number): ZiweiFactTone {
  if (luckyHits && jiHits) return 'mixed';
  if (luckyHits) return 'favorable';
  if (jiHits) return 'caution';
  return 'neutral';
}

function monthlyFacts(a: Astro, lunarYear: number, yearly: ScopeItem): ZiweiFact[] {
  return a.monthlyList(lunarYear).map((m): ZiweiFact => {
    const ming = m.index;
    const sur = surround(ming);
    const hits = MUTAGENS.map((mu, k) => {
      const star = String(m.mutagen[k]);
      const i = locate(a, star);
      return { mu, star, i, inSur: sur.includes(i) };
    });
    const lucky = hits.filter((h) => h.mu === '祿' && h.inSur);
    const ji = hits.filter((h) => h.mu === '忌' && h.inSur);
    const tone = monthTone(lucky.length, ji.length);
    const half = m.part === 'first' ? '上' : m.part === 'second' ? '下' : '';
    const idKey = m.isLeapMonth ? `閏${m.month}${half}` : `${m.month}`;
    const monthLabel = m.isLeapMonth ? `閏${m.month}月${half ? `${half}半` : ''}` : `${m.month}月`;
    const name = pname(a, ming);
    const landing = hits.map((h) => `${h.star}化${h.mu}入${pn(pname(a, h.i))}`);
    return {
      id: `monthly:${lunarYear}-${idKey}`,
      category: 'monthly',
      scope: 'monthly',
      palaces: [...new Set([name, ...hits.map((h) => pname(a, h.i))])],
      stars: hits.map((h) => h.star),
      rule: 'MONTHLY_MARK',
      tone,
      weight: weightOf('monthly', tone, ji.length ? 5 : 0),
      hook: tone !== 'neutral',
      text:
        `農曆${lunarYear}年${monthLabel}（${m.heavenlyStem}${m.earthlyBranch}）流月命宮在本命${pn(name)}（${pbranch(a, ming)}，即流年${pn(String(yearly.palaceNames[ming]))}），` +
        `本月重心在${pn(name)}；流月四化：${landing.join('、')}。` +
        (lucky.length ? '化祿入流月命宮三方四正。' : '') +
        (ji.length ? '化忌入流月命宮三方四正。' : ''),
      detail: {
        lunarYear,
        month: m.month,
        isLeapMonth: m.isLeapMonth,
        part: m.part,
        stem: String(m.heavenlyStem),
        branch: String(m.earthlyBranch),
        monthPalace: name,
        mutagenLanding: landing,
        luHit: lucky.length > 0,
        jiHit: ji.length > 0,
      },
    };
  });
}

/** 解析 'YYYY-M-D'(國曆),回目標日所在農曆年。 */
function lunarYearOf(targetDate: string): number {
  const mt = /^(\d{1,4})-(\d{1,2})-(\d{1,2})$/.exec(targetDate);
  if (!mt) throw new Error(`deep: 目標日期格式須為 YYYY-M-D,收到 ${targetDate}`);
  const [y, m, d] = [Number(mt[1]), Number(mt[2]), Number(mt[3])];
  const t = new Date(Date.UTC(y, m - 1, d));
  if (t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) throw new Error(`deep: 無此國曆日期 ${targetDate}`);
  // 該國曆年的正月初一;目標日早於它 = 仍在上一個農曆年
  const ny = Lunar.fromYmdHms(y, 1, 1, 0, 0, 0).getSolar();
  const before = m < ny.getMonth() || (m === ny.getMonth() && d < ny.getDay());
  return before ? y - 1 : y;
}

/**
 * Z2 進入點:zh-TW 本命盤 + 目標國曆日期('YYYY-M-D')→ 全部深度 facts。
 * 流年、流月取目標日所在農曆年;大限取目標日虛歲所在的大限(未起大限為童限,iztro 口徑)。
 */
export function computeZiweiDeepFacts(astro: IFunctionalAstrolabe, targetDate: string): ZiweiDeepFacts {
  if (astro.palaces.some((p) => !(PALACE_ORDER as readonly string[]).includes(String(p.name)))) {
    throw new Error('deep: 需要 zh-TW 排的盤(computeChart locale=zh-TW)');
  }
  const lunarYear = lunarYearOf(targetDate);
  const h = astro.horoscope(targetDate);
  // 目標日早於出生或超出最後一個大限時 iztro 回 index=-1、天干未翻譯;不讓 mod12 把 -1 吞成丑宮
  if (h.age.nominalAge < 1 || h.decadal.index < 0) {
    throw new Error(`deep: 目標日 ${targetDate} 不在命主大限範圍內(虛歲 ${h.age.nominalAge})`);
  }
  const decadal: ScopeItem = { label: String(h.decadal.name), heavenlyStem: String(h.decadal.heavenlyStem), palaceNames: h.decadal.palaceNames.map(String), mutagen: h.decadal.mutagen.map(String) };
  const yearly: ScopeItem = { label: '流年', heavenlyStem: String(h.yearly.heavenlyStem), palaceNames: h.yearly.palaceNames.map(String), mutagen: h.yearly.mutagen.map(String) };
  const facts: ZiweiFact[] = [
    ...surroundFacts(astro),
    ...sanheFacts(astro),
    ...liuheFacts(astro),
    ...jiaFacts(astro),
  ];

  // 大限命宮
  const dIdx = h.decadal.index;
  const dName = pname(astro, dIdx);
  const childhood = decadal.label !== '大限';
  const range = pal(astro, dIdx).decadal.range;
  facts.push({
    id: 'decadal:命宮',
    category: 'decadal',
    scope: 'decadal',
    palaces: [dName],
    stars: majorNames(astro, dIdx),
    rule: 'DECADAL',
    tone: 'neutral',
    weight: weightOf('decadal', 'neutral'),
    hook: false,
    text: childhood
      ? `以報告日期算，虛歲${h.age.nominalAge}（虛歲＝出生就算一歲、每過農曆年加一歲），尚未起大限（${h.decadal.name}），運限命宮在本命${pn(dName)}（${pbranch(astro, dIdx)}）。`
      : `以報告日期算，虛歲${h.age.nominalAge}（虛歲＝出生就算一歲、每過農曆年加一歲），行${decadal.heavenlyStem}${h.decadal.earthlyBranch}大限（${range[0]}–${range[1]}歲），` +
        `大限命宮在本命${pn(dName)}（${pbranch(astro, dIdx)}），本宮${majorsText(astro, dIdx)}。`,
    detail: {
      childhood,
      nominalAge: h.age.nominalAge,
      stem: decadal.heavenlyStem,
      branch: String(h.decadal.earthlyBranch),
      ageRange: childhood ? null : `${range[0]}-${range[1]}`,
    },
  });
  facts.push(...scopeMutagenFacts(astro, 'decadal', decadal));

  // 一生各大限(時間點)
  for (const d of astro.decadalList()) {
    const nm = pname(astro, d.index);
    facts.push({
      id: `decadal_timeline:${d.ageRange[0]}`,
      category: 'decadal_timeline',
      scope: 'decadal',
      palaces: [nm],
      stars: d.mutagen.map(String),
      rule: 'DECADAL',
      tone: 'neutral',
      weight: weightOf('decadal_timeline', 'neutral'),
      hook: false,
      text:
        `${d.ageRange[0]}–${d.ageRange[1]}歲（${d.yearRange[0]}–${d.yearRange[1]}）行${d.heavenlyStem}${d.earthlyBranch}大限，` +
        `大限命宮在本命${pn(nm)}；大限四化${MUTAGENS.map((m, k) => `${d.mutagen[k]}化${m}`).join('、')}。`,
      detail: {
        ageRange: `${d.ageRange[0]}-${d.ageRange[1]}`,
        yearRange: `${d.yearRange[0]}-${d.yearRange[1]}`,
        stem: String(d.heavenlyStem),
        branch: String(d.earthlyBranch),
      },
    });
  }

  // 流年命宮
  const yIdx = h.yearly.index;
  const yName = pname(astro, yIdx);
  facts.push({
    id: 'yearly:命宮',
    category: 'yearly',
    scope: 'yearly',
    palaces: [yName],
    stars: majorNames(astro, yIdx),
    rule: 'YEARLY',
    tone: 'neutral',
    weight: weightOf('yearly', 'neutral'),
    hook: false,
    text:
      `農曆${lunarYear}年（${yearly.heavenlyStem}${h.yearly.earthlyBranch}）流年命宮在本命${pn(yName)}（${pbranch(astro, yIdx)}），` +
      `本宮${majorsText(astro, yIdx)}。`,
    detail: { lunarYear, stem: yearly.heavenlyStem, branch: String(h.yearly.earthlyBranch) },
  });

  // 流年十二宮疊本命(附大限宮名與流年流耀)
  for (let i = 0; i < 12; i++) {
    const nm = pname(astro, i);
    const yp = yearly.palaceNames[i];
    const dp = decadal.palaceNames[i];
    const flowStars = (h.yearly.stars?.[i] ?? []).map((s) => String(s.name));
    facts.push({
      id: `yearly_overlay:${nm}`,
      category: 'yearly_overlay',
      scope: 'yearly',
      palaces: [nm],
      stars: majorNames(astro, i),
      rule: 'YEARLY',
      tone: 'neutral',
      weight: weightOf('yearly_overlay', 'neutral'),
      hook: false,
      text:
        `本命${pn(nm)}（${pbranch(astro, i)}）＝大限${pn(dp)}＝流年${pn(yp)}；本宮${majorsText(astro, i)}` +
        `${flowStars.length ? `；流年星${flowStars.join('、')}` : ''}。`,
      detail: { branch: pbranch(astro, i), decadalPalace: dp, yearlyPalace: yp, yearlyStars: flowStars },
    });
  }
  facts.push(...scopeMutagenFacts(astro, 'yearly', yearly));
  const monthlyScope: ScopeItem = { label: '流月', heavenlyStem: String(h.monthly.heavenlyStem), palaceNames: h.monthly.palaceNames.map(String), mutagen: h.monthly.mutagen.map(String) };
  facts.push(...stackFacts(astro, childhood ? { ...decadal, mutagen: [] } : decadal, yearly, monthlyScope));
  facts.push(...monthlyFacts(astro, lunarYear, yearly));

  // 成格的格局:成立條件在 patterns.ts;此處只轉成 fact(涉及的宮星 patterns.ts 未回傳,palaces／stars 留空)
  for (const p of detectPatterns(astro)) {
    const tone: ZiweiFactTone = p.kind === 'auspicious' ? 'favorable' : p.kind === 'inauspicious' ? 'caution' : 'neutral';
    facts.push({
      id: `pattern:${p.name}`,
      category: 'pattern',
      scope: 'natal',
      palaces: [],
      stars: [],
      rule: 'PATTERN',
      tone,
      weight: weightOf('pattern', tone),
      hook: true,
      text: `本命成${p.name}：${p.desc}`,
      detail: { kind: p.kind },
    });
  }

  facts.push(...flyingFacts(astro), bodyFact(astro), ...readingFacts(astro));
  facts.push(...shadowFacts(astro, decadal, yearly, facts));
  facts.push(...axisFacts(astro, decadal, yearly, h.decadal.stars ?? [], h.yearly.stars ?? [], {
    decadalAge: childhood ? null : `${range[0]}-${range[1]}`,
    lunarYear,
  }));

  facts.push(...lineFacts(astro), ...taijiFacts(astro), ...flyingAdvFacts(astro));

  return { targetDate, lunarYear, facts: facts.map((f) => ({ ...f, school: SCHOOL_OF[f.rule] ?? '三合派（全書）' })) };
}

/** 各規則的流派;沒列的都是三合派(全書)。 */
const SCHOOL_OF: Partial<Record<ZiweiRuleId, ZiweiSchool>> = {
  FLYING: '飛星派', TAIJI: '飛星派', JI_CHONG: '飛星派', LU_JI: '飛星派', ZHUAN_JI: '飛星派',
  AXIS_CONFLICT: '兩派並用',
};

/** 六條對宮軸線(依命宮起算順序取前六宮為一端)。 */
export const PALACE_LINES: [PalaceKey, PalaceKey, string][] = [
  ['命宮', '遷移', '命遷'], ['兄弟', '僕役', '兄友'], ['夫妻', '官祿', '夫官'],
  ['子女', '田宅', '子田'], ['財帛', '福德', '財福'], ['父母', '疾厄', '父疾'],
];

function lineFacts(a: Astro): ZiweiFact[] {
  const idx = (n: string) => a.palaces.findIndex((p) => String(p.name) === n);
  return PALACE_LINES.map(([x, y, key]): ZiweiFact => {
    const end = (n: string) => {
      const i = idx(n);
      const sha = SIX_UNLUCKY.filter((s) => hasStar(a, i, s));
      const muts = natalMutagensAt(a, i);
      return `${pn(n)}${majorsText(a, i)}${muts.length ? `，生年${muts.join('、')}` : ''}${sha.length ? `，煞星${sha.join('、')}` : ''}`;
    };
    return {
      id: `line:${key}`,
      category: 'line',
      scope: 'natal',
      palaces: [x, y],
      stars: [...majorNames(a, idx(x)), ...majorNames(a, idx(y))],
      rule: 'LINE',
      tone: 'neutral',
      weight: weightOf('line', 'neutral'),
      hook: false,
      text: `對宮軸線（一體兩面）：${end(x)}；對面是${end(y)}。`,
      detail: { ends: [x, y] },
    };
  });
}

/**
 * 立太極:以 center 宮為太極(當作命宮)時,target 宮扮演的宮職。
 * iztro 宮位索引沿命宮→兄弟→夫妻…遞減,故相對宮職 = PALACE_ORDER[(idx(center) − idx(target)) mod 12]。
 * 例:以夫妻宮立太極,本命遷移宮=配偶的財帛、福德宮=配偶的官祿。
 */
export function taijiRole(a: IFunctionalAstrolabe, center: PalaceKey, target: PalaceKey): PalaceKey {
  const idx = (n: string) => a.palaces.findIndex((p) => String(p.name) === n);
  return PALACE_ORDER[mod12(idx(center) - idx(target))];
}

/** 章節要用的立太極組合(感情章:配偶;家人章:父母、子女、手足)。 */
export const TAIJI_GROUPS: { center: PalaceKey; who: string; roles: PalaceKey[] }[] = [
  { center: '夫妻', who: '配偶', roles: ['命宮', '財帛', '官祿', '福德'] },
  { center: '父母', who: '父母', roles: ['命宮', '疾厄', '財帛'] },
  { center: '子女', who: '子女', roles: ['命宮', '官祿'] },
  { center: '兄弟', who: '手足', roles: ['命宮', '財帛'] },
];

function taijiFacts(a: Astro): ZiweiFact[] {
  const out: ZiweiFact[] = [];
  for (const g of TAIJI_GROUPS) {
    for (const role of g.roles) {
      // 反查:以 center 為太極時,哪一宮扮演 role
      const target = PALACE_ORDER.find((t) => taijiRole(a, g.center, t) === role)!;
      const i = a.palaces.findIndex((p) => String(p.name) === target);
      out.push({
        id: `taiji:${g.center}:${role}`,
        category: 'taiji',
        scope: 'natal',
        palaces: [g.center, target],
        stars: majorNames(a, i),
        rule: 'TAIJI',
        tone: 'neutral',
        weight: weightOf('taiji', 'neutral'),
        hook: false,
        text: `以${pn(g.center)}立太極：${g.who}的${role === '命宮' ? '本人' : pn(role)}＝本命${pn(target)}，本宮${majorsText(a, i)}${natalMutagensAt(a, i).length ? `，生年${natalMutagensAt(a, i).join('、')}` : ''}。`,
        detail: { center: g.center, role, target, who: g.who },
      });
    }
  }
  return out;
}

/** 宮干四化進階:忌沖(12)、祿忌同宮、祿忌交會同一軸線、轉忌一跳(12)。 */
function flyingAdvFacts(a: Astro): ZiweiFact[] {
  const out: ZiweiFact[] = [];
  const target = (i: number, k: number) => locate(a, STEM_MUTAGENS[String(pal(a, i).heavenlyStem)][k]);
  const push = (id: string, rule: ZiweiRuleId, palaces: PalaceKey[], stars: string[], text: string, detail: ZiweiFact['detail']) =>
    out.push({ id, category: 'flying_adv', scope: 'natal', palaces, stars, rule, tone: 'neutral', weight: weightOf('flying_adv', 'neutral'), hook: false, text, detail });
  const luInto = new Map<number, string[]>();
  const jiInto = new Map<number, string[]>();
  for (let i = 0; i < 12; i++) {
    const src = pname(a, i);
    const stem = String(pal(a, i).heavenlyStem);
    const [lu, , , ji] = STEM_MUTAGENS[stem];
    const lt = target(i, 0);
    const jt = target(i, 3);
    luInto.set(lt, [...(luInto.get(lt) ?? []), src]);
    jiInto.set(jt, [...(jiInto.get(jt) ?? []), src]);
    // 忌沖:化忌入 jt,沖 jt 的對宮;自化忌時是沖自己的對宮
    push(`ji_chong:${src}`, 'JI_CHONG', [src, pname(a, jt), pname(a, opp(jt))], [ji],
      jt === i
        ? `${pn(src)}送出的${ji}化忌留在本宮（自化忌），沖其對宮${pn(pname(a, opp(jt)))}。`
        : opp(jt) === i
          ? `${pn(src)}送出的${ji}化忌落入對宮${pn(pname(a, jt))}，回頭沖本宮。`
          : `${pn(src)}送出的${ji}化忌落入${pn(pname(a, jt))}，沖其對宮${pn(pname(a, opp(jt)))}。`,
      { into: pname(a, jt), chong: pname(a, opp(jt)), self: jt === i });
    // 轉忌一跳:A 化忌入 B,再看 B 宮宮干化忌入何宮
    if (jt !== i) {
      const ji2 = STEM_MUTAGENS[String(pal(a, jt).heavenlyStem)][3];
      const t2 = locate(a, ji2);
      push(`zhuanji:${src}`, 'ZHUAN_JI', [src, pname(a, jt), pname(a, t2)], [ji, ji2],
        `轉忌（一跳）：${pn(src)}送出的${ji}化忌落入${pn(pname(a, jt))}；${pn(pname(a, jt))}再送出的${ji2}化忌落入${pn(pname(a, t2))}。`,
        { first: pname(a, jt), second: pname(a, t2) });
    }
    void lu;
  }
  // 祿忌同宮:同一宮同時收到某宮的化祿與某宮的化忌
  for (let i = 0; i < 12; i++) {
    const l = luInto.get(i) ?? [];
    const j = jiInto.get(i) ?? [];
    if (l.length && j.length) {
      push(`luji_same:${pname(a, i)}`, 'LU_JI', [pname(a, i)], [],
        `祿忌同宮：${pn(pname(a, i))}同時收到${l.map(pn).join('、')}送出的化祿與${j.map(pn).join('、')}送出的化忌。`,
        { lu: l, ji: j });
    }
  }
  // 祿忌交會同一軸線:一端收到化祿、另一端收到化忌
  for (const [x, y] of PALACE_LINES) {
    const ix = a.palaces.findIndex((p) => String(p.name) === x);
    const iy = a.palaces.findIndex((p) => String(p.name) === y);
    for (const [lp, jp] of [[ix, iy], [iy, ix]]) {
      if ((luInto.get(lp) ?? []).length && (jiInto.get(jp) ?? []).length) {
        push(`luji_line:${pname(a, lp)}-${pname(a, jp)}`, 'LU_JI', [pname(a, lp), pname(a, jp)], [],
          `祿忌交會同一軸線：${pn(pname(a, lp))}收到化祿（來自${(luInto.get(lp) ?? []).map(pn).join('、')}），對面的${pn(pname(a, jp))}收到化忌（來自${(jiInto.get(jp) ?? []).map(pn).join('、')}）。`,
          { lu: pname(a, lp), ji: pname(a, jp) });
      }
    }
  }
  return out;
}

/**
 * 十干四化表(祿權科忌),與 iztro 預設表相同(heavenlyStems.ts);宮干四化用它找出四化星名。
 * 與 iztro 的 mutagedPlaces() 逐宮比對落點,表與 iztro 不一致時拋錯(見 flyingFacts)。
 */
export const STEM_MUTAGENS: Record<string, [string, string, string, string]> = {
  甲: ['廉貞', '破軍', '武曲', '太陽'],
  乙: ['天機', '天梁', '紫微', '太陰'],
  丙: ['天同', '天機', '文昌', '廉貞'],
  丁: ['太陰', '天同', '天機', '巨門'],
  戊: ['貪狼', '太陰', '右弼', '天機'],
  己: ['武曲', '貪狼', '天梁', '文曲'],
  庚: ['太陽', '武曲', '太陰', '天同'],
  辛: ['巨門', '太陽', '文曲', '文昌'],
  壬: ['天梁', '紫微', '左輔', '武曲'],
  癸: ['破軍', '巨門', '太陰', '貪狼'],
};

/** 十二宮各自的宮干四化:化祿/權/科/忌各入哪一宮;落回本宮即自化。 */
function flyingFacts(a: Astro): ZiweiFact[] {
  return a.palaces.map((p, i): ZiweiFact => {
    const name = pname(a, i);
    const stem = String(p.heavenlyStem);
    const stars = STEM_MUTAGENS[stem];
    if (!stars) throw new Error(`deep: 未知宮干 ${stem}`);
    const viaIztro = p.mutagedPlaces();
    const targets = stars.map((star, k) => {
      const t = locate(a, star);
      // 表與 iztro 的飛化落點必須一致(防兩邊四化表各自漂移)
      if (viaIztro[k] && String(viaIztro[k]!.name) !== pname(a, t)) throw new Error(`deep: 四化表與 iztro 不一致 ${stem}${star}`);
      return t;
    });
    const flows = targets.map((t, k) =>
      t === i ? `${stars[k]}化${MUTAGENS[k]}留在本宮（自化）` : `${stars[k]}化${MUTAGENS[k]}入${pn(pname(a, t))}`,
    );
    const selfJi = targets[3] === i;
    return {
      id: `flying:${name}`,
      category: 'flying',
      scope: 'natal',
      palaces: [...new Set([name, ...targets.map((t) => pname(a, t))])],
      stars: [...stars],
      rule: 'FLYING',
      tone: 'neutral',
      weight: weightOf('flying', 'neutral', selfJi ? 10 : 0),
      hook: false,
      text: `${pn(name)}（${stem}干）四化飛出：${flows.join('、')}。`,
      detail: {
        stem,
        targets: targets.map((t) => pname(a, t)),
        selfMutagens: targets.flatMap((t, k) => (t === i ? [`化${MUTAGENS[k]}`] : [])),
      },
    };
  });
}

/** 身宮落在哪一宮(與命宮同宮時亦標出)與身主星。 */
function bodyFact(a: Astro): ZiweiFact {
  const i = a.palaces.findIndex((p) => p.isBodyPalace);
  if (i < 0) throw new Error('deep: 盤上找不到身宮');
  const name = pname(a, i);
  const bodyStar = String(a.body);
  return {
    id: 'body:身宮',
    category: 'body',
    scope: 'natal',
    palaces: [name],
    stars: [...majorNames(a, i), bodyStar],
    rule: 'BODY',
    tone: 'neutral',
    weight: weightOf('body', 'neutral'),
    hook: false,
    text:
      `身宮在本命${pn(name)}（${pbranch(a, i)}）${name === '命宮' ? '，身命同宮' : ''}，本宮${majorsText(a, i)}；` +
      `身主星為${bodyStar}（身主是命盤上代表後天作為的一顆星，不是身宮裡的星）。`,
    detail: { branch: pbranch(a, i), bodyStar, sameAsSoul: name === '命宮' },
  };
}

/** 逐宮的主星斷語(含廟旺、生年四化修飾、空宮借星)與輔星雜曜要點,一宮一條。 */
function readingFacts(a: Astro): ZiweiFact[] {
  return analyzePalaceReadings(a).map((pr): ZiweiFact => {
    const parts = [
      pr.borrowed ? `${pn(pr.palace)}無主星，借對宮${pr.borrowedFrom.join('、') || '主星'}論` : '',
      ...pr.readings,
      ...pr.starNotes,
    ].filter(Boolean);
    return {
      id: `reading:${pr.palace}`,
      category: 'reading',
      scope: 'natal',
      palaces: [pr.palace],
      stars: [...pr.stars.map((x) => x.name), ...pr.borrowedFrom],
      rule: 'READING',
      tone: 'neutral',
      weight: weightOf('reading', 'neutral'),
      hook: false,
      text: `${pn(pr.palace)}（${pr.branch}）：${parts.join('；') || '本宮無主星、亦無可論之星'}。`,
      detail: { branch: pr.branch, borrowed: pr.borrowed },
    };
  });
}

const INNER: PalaceKey[] = ['命宮', '福德'];
const OUTER: PalaceKey[] = ['官祿', '遷移', '財帛'];

type FlowStars = { name: unknown }[][];

/**
 * 主軸判定(卡 Z2b 補充,操作者的分析方法):程式先算候選,AI 只負責白話解讀,不讓 AI 自己挑宮。
 * 1. 主戰場宮組;2. 衝突來源(內在/外在)與兩邊的化忌飛向;3. 化忌流向與引動條件;4. 煞忌密集區(每區一條)。
 * 打分規則是本站約定(見 ZIWEI_RULES 的 AXIS_*、SHA_CLUSTER),寫在 RISKS。
 */
function axisFacts(
  a: Astro,
  decadal: ScopeItem,
  yearly: ScopeItem,
  decadalStars: FlowStars,
  yearlyStars: FlowStars,
  when: { decadalAge: string | null; lunarYear: number },
): ZiweiFact[] {
  const out: ZiweiFact[] = [];
  // 童限(尚未起大限)時不算大限:分數、文字、宮與星都只看本命與流年
  const scopes = when.decadalAge === null ? [yearly] : [decadal, yearly];
  const scopeHits = (i: number) =>
    scopes.reduce((n, s) => n + s.mutagen.filter((star) => locate(a, String(star)) === i).length, 0);
  const natalMut = (i: number) => starsOf(a, i).filter((s) => s.mutagen).length;

  // 1. 主戰場:總分最高的三方四正宮組;同分取命宮起算較前的宮
  const order = PALACE_ORDER.map((n) => a.palaces.findIndex((p) => String(p.name) === n));
  const scored = order.map((c) => {
    const group = surround(c);
    const score = group.reduce((sum, i) => sum + pal(a, i).majorStars.length + 2 * natalMut(i) + scopeHits(i), 0);
    return { c, group, score };
  });
  const best = scored.reduce((x, y) => (y.score > x.score ? y : x));
  const name = pname(a, best.c);
  const ranked = [...scored].sort((x, y) => y.score - x.score);
  const tied = ranked.filter((x) => x.c !== best.c && x.score === best.score);
  out.push({
    id: 'axis:主戰場',
    category: 'axis',
    scope: 'natal',
    palaces: best.group.map((i) => pname(a, i)),
    stars: [...new Set(best.group.flatMap((i) => majorNames(a, i)))],
    rule: 'AXIS_BATTLEFIELD',
    tone: 'neutral',
    weight: weightOf('axis', 'neutral'),
    hook: false,
    text:
      `人生推動力的主戰場在以${pn(name)}為中心的三方四正（${best.group.map((i) => pn(pname(a, i))).join('、')}）：` +
      best.group.map((i) => `${pn(pname(a, i))}${majorsText(a, i)}`).join('；') +
      (tied.length
        ? `。這一組的主星與四化最集中，與以${tied.map((x) => pn(pname(a, x.c))).join('、')}為中心的一組並列（依命宮起算順序取這一組）。`
        : `。這一組的主星與四化最集中，其次是以${pn(pname(a, ranked[1].c))}為中心的一組。`),
    detail: { center: name, score: best.score, tied: tied.map((x) => pname(a, x.c)), ranking: ranked.slice(0, 3).map((x) => `${pname(a, x.c)}:${x.score}`) },
  });

  // 2. 衝突來源
  const bodyIdx = a.palaces.findIndex((p) => p.isBodyPalace);
  const inner = [...new Set([...INNER, pname(a, bodyIdx)])];
  // 身宮落在官祿、遷移、財帛時只算內在一邊(同一宮不兩邊計分、不自己飛給自己)
  const outer = OUTER.filter((n) => !inner.includes(n));
  const items = (names: PalaceKey[]) =>
    names.flatMap((n) => {
      const i = a.palaces.findIndex((p) => String(p.name) === n);
      const ji = starsOf(a, i).find((s) => s.mutagen === '忌');
      return [
        ...(ji ? [{ w: 2, t: `${pn(n)}生年${ji.name}化忌` }] : []),
        ...scopes
          .filter((sc) => locate(a, String(sc.mutagen[3])) === i)
          .map((sc) => ({ w: 1, t: `${pn(n)}有${sc.label}化忌落入` })),
        ...SIX_UNLUCKY.filter((x) => hasStar(a, i, x)).map((x) => ({ w: 1, t: `${pn(n)}${x}` })),
      ];
    });
  const innerItems = items(inner);
  const outerItems = items(outer);
  const innerScore = innerItems.reduce((n, x) => n + x.w, 0);
  const outerScore = outerItems.reduce((n, x) => n + x.w, 0);
  const dominant = innerScore > outerScore ? '內在' : outerScore > innerScore ? '外在' : '內外並重';
  const lead = dominant === '內外並重' ? '衝突內外並重' : `衝突主要來自${dominant}`;
  // 兩邊之間的宮干化忌飛向(內→外、外→內)
  const crossings: string[] = [];
  for (const [from, to, label] of [[inner, outer, '內→外'], [outer, inner, '外→內']] as const) {
    for (const n of from) {
      const i = a.palaces.findIndex((p) => String(p.name) === n);
      const ji = STEM_MUTAGENS[String(pal(a, i).heavenlyStem)]?.[3];
      if (!ji) continue;
      const t = pname(a, locate(a, ji));
      if ((to as readonly string[]).includes(t)) crossings.push(`${label}:${pn(n)}化忌入${pn(t)}`);
    }
  }
  out.push({
    id: 'axis:衝突來源',
    category: 'axis',
    scope: 'natal',
    palaces: [...inner, ...outer],
    stars: [],
    rule: 'AXIS_CONFLICT',
    tone: 'neutral',
    weight: weightOf('axis', 'neutral'),
    hook: false,
    text:
      `${lead}：內在（${inner.map(pn).join('、')}）${innerItems.length ? `有${innerItems.map((x) => x.t).join('、')}` : '沒有化忌也沒有煞星'}；` +
      `外在（${outer.map(pn).join('、')}）${outerItems.length ? `有${outerItems.map((x) => x.t).join('、')}` : '沒有化忌也沒有煞星'}。` +
      (crossings.length ? `兩邊之間的化忌飛向：${crossings.join('；')}。` : '兩邊之間沒有宮干化忌互相飛入。'),
    detail: { dominant, innerScore, outerScore, crossings },
  });

  // 3. 化忌流向
  const natalJi = natalMutagenIndex(a, '忌');
  const soul = a.palaces.findIndex((p) => String(p.name) === '命宮');
  const soulJiStar = STEM_MUTAGENS[String(pal(a, soul).heavenlyStem)]?.[3];
  const dJi = locate(a, String(decadal.mutagen[3]));
  const yJi = locate(a, String(yearly.mutagen[3]));
  const rel = (i: number) =>
    natalJi < 0 ? '' : i === natalJi ? '（與生年化忌同宮，疊）' : i === opp(natalJi) ? '（落在生年化忌的對宮，沖）' : '';
  const chain = [
    natalJi >= 0 ? `生年化忌：${starsOf(a, natalJi).find((s) => s.mutagen === '忌')?.name}化忌在${pn(pname(a, natalJi))}` : '生年無化忌',
    soulJiStar ? `命宮宮干化忌：${soulJiStar}化忌入${pn(pname(a, locate(a, soulJiStar)))}` : '',
    when.decadalAge ? `大限（${when.decadalAge}歲）化忌：${decadal.mutagen[3]}化忌入${pn(pname(a, dJi))}${rel(dJi)}` : '',
    `流年（農曆${when.lunarYear}年）化忌：${yearly.mutagen[3]}化忌入${pn(pname(a, yJi))}${rel(yJi)}`,
  ].filter(Boolean);
  out.push({
    id: 'axis:化忌流向',
    category: 'axis',
    scope: 'yearly',
    palaces: [...new Set([natalJi, when.decadalAge === null ? -1 : dJi, yJi].filter((i) => i >= 0).map((i) => pname(a, i)))],
    stars: [
      natalJi >= 0 ? String(starsOf(a, natalJi).find((s) => s.mutagen === '忌')?.name) : '',
      when.decadalAge === null ? '' : String(decadal.mutagen[3]),
      String(yearly.mutagen[3]),
    ].filter(Boolean),
    rule: 'AXIS_JI_FLOW',
    tone: 'neutral',
    weight: weightOf('axis', 'neutral'),
    hook: false,
    text: `化忌流向：${chain.join('；')}。`,
    detail: { chain },
  });

  // 4. 煞忌密集區
  const flowSha = (stars: FlowStars, i: number) =>
    (stars[i] ?? []).map((s) => String(s.name)).filter((n) => /羊|陀/.test(n));
  let clusters = 0;
  for (const n of PALACE_ORDER) {
    const i = a.palaces.findIndex((p) => String(p.name) === n);
    const sha = SIX_UNLUCKY.filter((x) => hasStar(a, i, x));
    const ji = starsOf(a, i).some((s) => s.mutagen === '忌') ? 1 : 0;
    const fixed = sha.length + ji;
    const triggers = [
      ...(dJi === i && when.decadalAge ? [`大限（${when.decadalAge}歲）化忌`] : []),
      ...(yJi === i ? [`流年（農曆${when.lunarYear}年）化忌`] : []),
    ];
    // 運限羊陀只當同宮的附加說明,不算「引動」(引動以運限化忌為準)
    const companions = [
      ...(when.decadalAge === null ? [] : flowSha(decadalStars, i).map((x) => `這十年另外排出的${x.endsWith('羊') ? '擎羊' : '陀羅'}（${x}）`)),
      ...flowSha(yearlyStars, i).map((x) => `今年另外排出的${x.endsWith('羊') ? '擎羊' : '陀羅'}（${x}）`),
    ];
    const isFixed = fixed >= 2;
    // 引動以運限化忌為準;運限羊陀只在已被化忌引動或本身固定密集時一併列出(單有流羊不算一區)
    const jiTriggered = (dJi === i && when.decadalAge !== null) || yJi === i;
    const isTriggered = fixed >= 1 && jiTriggered;
    if (!isFixed && !isTriggered) continue;
    clusters++;
    const kind = (inner as string[]).includes(n) ? '內耗型' : '事件型';
    const origin = isTriggered ? '運限引動' : '原生命題';
    out.push({
      id: `sha_cluster:${n}`,
      category: 'sha_cluster',
      scope: isTriggered ? 'yearly' : 'natal',
      palaces: [n],
      stars: [...sha, ...(ji ? [String(starsOf(a, i).find((s) => s.mutagen === '忌')?.name)] : [])],
      rule: 'SHA_CLUSTER',
      tone: 'neutral',
      weight: weightOf('sha_cluster', 'neutral', isTriggered ? 10 : 0),
      hook: isTriggered,
      text:
        `煞忌密集區：${pn(n)}（${pbranch(a, i)}）本身有${[...sha, ...(ji ? ['生年化忌'] : [])].join('、') || '無'}` +
        `（${isFixed ? '固定存在' : '平時不密集'}）` +
        (triggers.length ? `，並被${triggers.join('、')}引動` : '') +
        (companions.length ? `，同宮另有${companions.join('、')}` : '') +
        `；屬${kind}、${origin}。`,
      detail: { fixed: isFixed, triggered: isTriggered, kind, origin, triggers, companions },
    });
  }
  if (!clusters) {
    out.push({
      id: 'sha_cluster:無',
      category: 'sha_cluster',
      scope: 'natal',
      palaces: [],
      stars: [],
      rule: 'SHA_CLUSTER',
      tone: 'neutral',
      weight: weightOf('sha_cluster', 'neutral'),
      hook: false,
      text: '盤面沒有煞忌密集區：沒有任何一宮同時聚集兩個以上的煞星或化忌，也沒有被運限化忌引動的煞忌宮。',
      detail: {},
    });
  }
  return out;
}

/**
 * 盤上每一顆煞星、每一個化忌(生年、大限、流年)、每一顆落陷主星、每一組負面夾宮與疊忌,各一條:
 * 位置(宮與同宮主星)+ 知識表的性質、低階表現、高階運用。AI 以此為素材寫「低階／高階」,不憑空定義。
 */
function shadowFacts(a: Astro, decadal: ScopeItem, yearly: ScopeItem, prior: readonly ZiweiFact[]): ZiweiFact[] {
  const out: ZiweiFact[] = [];
  const push = (id: string, scope: ZiweiFactScope, i: number, stars: string[], text: string) =>
    out.push({
      id, category: 'shadow', scope, palaces: [pname(a, i)], stars, rule: 'SHADOW', tone: 'neutral',
      weight: weightOf('shadow', 'neutral'), hook: false, text, detail: { branch: pbranch(a, i) },
    });
  const where = (i: number) => `${pn(pname(a, i))}（同宮主星：${majorNames(a, i).join('、') || '無主星'}）`;
  for (let i = 0; i < 12; i++) {
    for (const sha of SIX_UNLUCKY) {
      if (hasStar(a, i, sha)) push(`shadow:${sha}`, 'natal', i, [sha], `${sha}在${where(i)}。${shadowText(sha, SHADOW_STARS[sha])}`);
    }
    for (const s of pal(a, i).majorStars) {
      if (DARK.includes(String(s.brightness))) {
        push(`shadow:陷:${s.name}`, 'natal', i, [String(s.name)], `${s.name}在${pn(pname(a, i))}落陷（${s.brightness}）。${shadowText(`${s.name}落陷`, FALLEN_MAJOR)}`);
      }
    }
  }
  const natalJi = natalMutagenIndex(a, '忌');
  if (natalJi >= 0) {
    const st = String(starsOf(a, natalJi).find((s) => s.mutagen === '忌')!.name);
    push('shadow:化忌:生年', 'natal', natalJi, [st], `生年${st}化忌在${where(natalJi)}。${shadowText('化忌', SHADOW_STARS['化忌'])}`);
  }
  for (const [key, sc, scope] of [['大限', decadal, 'decadal'], ['流年', yearly, 'yearly']] as const) {
    const st = String(sc.mutagen[3]);
    const i = locate(a, st);
    push(`shadow:化忌:${key}`, scope, i, [st], `${sc.label === '大限' || key === '流年' ? key : sc.label}${st}化忌落入${where(i)}。${shadowText('化忌', SHADOW_STARS['化忌'])}`);
  }
  for (const f of prior) {
    if (f.category === 'jia' && ['JIA_YANG_TUO', 'JIA_HUO_LING', 'JIA_KONG_JIE'].includes(f.rule)) {
      const key = f.rule === 'JIA_YANG_TUO' ? '羊陀夾' : f.rule === 'JIA_HUO_LING' ? '火鈴夾' : '空劫夾';
      const i = a.palaces.findIndex((p) => String(p.name) === f.palaces[0]);
      push(`shadow:${key}:${f.palaces[0]}`, 'natal', i, f.stars, `${pn(f.palaces[0])}被${key.slice(0, 2)}相夾。${shadowText(key, SHADOW_COMBOS[key])}`);
    }
    if (f.category === 'mutagen_stack' && f.detail.mutagen === '忌') {
      const i = a.palaces.findIndex((p) => String(p.name) === f.palaces[0]);
      push(`shadow:疊忌:${f.palaces[0]}`, 'yearly', i, f.stars, `${pn(f.palaces[0])}${f.detail.kind}。${shadowText('疊忌', SHADOW_COMBOS['疊忌'])}`);
    }
  }
  return out;
}


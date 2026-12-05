import type { IFunctionalAstrolabe } from 'iztro/lib/astro/FunctionalAstrolabe';
import type { ZiweiDeepFacts, ZiweiFact } from './deep';
import { MAX_TIMELINE_START_AGE } from './deepUnits';

/**
 * 付費報告頁的命盤資料(報告 JSON 的 chart;程式算,不經模型)。WordPress 外掛用它畫命盤、雷達、
 * 星曜列、大運軸與 hero,讓客人看到的整頁都是自己的盤(操作者 2026-12-05「換積木」)。
 * 只從 iztro 盤與 Z1 facts 取,不另算一套:三方四正、六合、夾宮、宮干四化、大限/流年角色都照 facts。
 */
export interface ChartHua {
  star: string;
  /** 祿｜權｜科｜忌 */
  hua: string;
  /** 落入的本命宮(含「宮」字) */
  to: string;
}
export interface ChartStar {
  name: string;
  /** 廟旺得利平不陷;沒有亮度為空字串 */
  bright: string;
  /** 化祿｜化權｜化科｜化忌|'' */
  hua: string;
}
export interface ChartPalace {
  name: string;
  branch: string;
  stem: string;
  main: ChartStar[];
  /** 輔星、雜曜(主星以外,依 iztro 順序) */
  aux: string[];
  surround: { self: string; opp: string; trine: string; good: string[]; bad: string[]; lqk: number; ji: number };
  opp: string;
  tri: string[];
  /** 六合宮 */
  lh: string;
  /** 夾宮事實原文(多條以「；」相接),沒有為空 */
  jia: string;
  jiaPals: string[];
  fly: ChartHua[];
  /** 這一宮在目前大限、今年流年扮演哪一宮 */
  dec: string;
  yr: string;
  /** 走到這一宮的大限歲數(例 6–15) */
  age: string;
}
export interface ReportChart {
  schema: 'ziwei-chart/1';
  ming: { stars: string[]; branch: string };
  body: { palace: string; star: string };
  now: { decade: string; age: string; year: string };
  palaces: ChartPalace[];
  hua: { natal: ChartHua[]; decade: ChartHua[]; year: ChartHua[] };
  patterns: Array<{ name: string; text: string }>;
  decades: Array<{ age: string; years: string; palace: string }>;
}

const pn = (n: string) => (n.endsWith('宮') ? n : `${n}宮`);
const dash = (r: string) => r.replace('-', '–');
const HUA_RE = /([一-龥]{2})化([祿權科忌])[，,]?(?:入(?:本命)?([一-龥]{1,2}宮))?/g;

/** 三方四正事實文字的一段(本宮/對宮/三合),同頁面產生器的切法。 */
const seg = (text: string, k: string) => (text.match(new RegExp(`${k}([^；。]*)`)) ?? [])[1] ?? '';

export function reportChart(astro: IFunctionalAstrolabe, deep: ZiweiDeepFacts): ReportChart {
  const facts = deep.facts;
  const byId = (id: string) => facts.find((f) => f.id === id);
  const of = (cat: string, palace: string) => facts.filter((f) => f.category === cat && pn(f.palaces[0] ?? '') === palace);
  const branchPalace = new Map(astro.palaces.map((p) => [String(p.earthlyBranch), pn(String(p.name))]));

  const palaces: ChartPalace[] = astro.palaces.map((p) => {
    const name = pn(String(p.name));
    const majors = p.majorStars.map((s) => s.name as string);
    const sur = of('surround', name)[0];
    const st = sur?.text ?? '';
    const d = (sur?.detail ?? {}) as { opposite?: string; trines?: string[]; lucky?: string[]; sha?: string[]; mutagens?: string[] };
    const muts = (d.mutagens ?? []).join('');
    const lh = facts.find((f) => f.category === 'liuhe' && f.palaces.map(pn).includes(name));
    const jias = of('jia', name);
    const fly = of('flying', name)[0];
    const ov = of('yearly_overlay', name)[0]?.detail as { decadalPalace?: string; yearlyPalace?: string } | undefined;
    const range = (p as unknown as { decadal?: { range?: [number, number] } }).decadal?.range;
    return {
      name,
      branch: String(p.earthlyBranch),
      stem: String(p.heavenlyStem),
      main: p.majorStars.map((s) => ({ name: s.name as string, bright: String(s.brightness ?? ''), hua: s.mutagen ? `化${s.mutagen}` : '' })),
      aux: auxOf(of('reading', name)[0]?.text ?? '', majors),
      surround: {
        self: seg(st, '本宮'),
        opp: seg(st, '對宮'),
        trine: seg(st, '三合'),
        good: d.lucky ?? [],
        bad: d.sha ?? [],
        lqk: (muts.match(/化[祿權科]/g) ?? []).length,
        ji: (muts.match(/化忌/g) ?? []).length,
      },
      opp: d.opposite ? pn(d.opposite) : '',
      tri: (d.trines ?? []).map(pn),
      lh: lh ? pn(lh.palaces.map(pn).find((x) => x !== name) ?? '') : '',
      jia: jias.map((f) => f.text.replace(/。$/, '')).join('；'),
      jiaPals: [...new Set(jias.flatMap((f) => ((f.detail as { neighbours?: string[] }).neighbours ?? []).map(pn)))],
      fly: fly ? flying(fly, name) : [],
      dec: ov?.decadalPalace ? pn(ov.decadalPalace) : '',
      yr: ov?.yearlyPalace ? pn(ov.yearlyPalace) : '',
      age: range ? `${range[0]}–${range[1]}` : '',
    };
  });

  const layer = (prefix: 'decadal' | 'yearly'): ChartHua[] =>
    ['祿', '權', '科', '忌'].flatMap((h) => {
      const f = byId(`${prefix}:化${h}`);
      if (!f) return [];
      const m = f.text.match(/干([一-龥]{2})化[祿權科忌]/);
      const branch = String((f.detail as { branch?: string }).branch ?? '');
      return m ? [{ star: m[1], hua: h, to: branchPalace.get(branch) ?? pn(f.palaces[0] ?? '') }] : [];
    });

  const natal: ChartHua[] = astro.palaces.flatMap((p) =>
    [...p.majorStars, ...p.minorStars].filter((s) => s.mutagen).map((s) => ({ star: s.name as string, hua: String(s.mutagen), to: pn(String(p.name)) })),
  );

  const decadal = facts.find((f) => f.category === 'decadal');
  const yearly = facts.find((f) => f.category === 'yearly');
  const body = facts.find((f) => f.category === 'body');
  const ming = palaces.find((p) => p.name === '命宮')!;
  return {
    schema: 'ziwei-chart/1',
    ming: { stars: ming.main.map((s) => s.name), branch: ming.branch },
    body: { palace: body ? pn(body.palaces[0]) : '', star: String((body?.detail as { bodyStar?: string } | undefined)?.bodyStar ?? '') },
    now: {
      decade: decadal ? pn(decadal.palaces[0]) : '',
      age: dash(String((decadal?.detail as { ageRange?: string } | undefined)?.ageRange ?? '')),
      year: yearly ? pn(yearly.palaces[0]) : '',
    },
    palaces,
    hua: { natal, decade: layer('decadal'), year: layer('yearly') },
    patterns: facts.filter((f) => f.category === 'pattern').map((f) => ({ name: f.id.replace(/^pattern:/, ''), text: patternText(f) })),
    decades: facts
      .filter((f) => f.category === 'decadal_timeline' && Number(String(f.detail.ageRange).split('-')[0]) <= MAX_TIMELINE_START_AGE)
      .map((f) => ({ age: dash(String(f.detail.ageRange)), years: dash(String(f.detail.yearRange)), palace: timelinePalace(f, branchPalace) })),
  };
}

/** 宮干四化飛出:同頁面產生器 parseHua;沒寫「入…宮」的是自化(留本宮)。 */
function flying(f: ZiweiFact, self: string): ChartHua[] {
  return [...f.text.matchAll(HUA_RE)].map((m) => ({ star: m[1], hua: m[2], to: m[3] ? pn(m[3]) : self }));
}

/** 格局說明:去掉「本命成X格：」前綴。 */
const patternText = (f: ZiweiFact) => f.text.replace(/^[^：]*：/, '');

function timelinePalace(f: ZiweiFact, byBranch: Map<string, string>): string {
  return byBranch.get(String(f.detail.branch)) ?? pn((f.text.match(/大限命宮在本命([一-龥]{1,2}宮)/) ?? [])[1] ?? '');
}

/** 盤上每宮列的輔星 = 這一宮斷語(reading fact)裡有講到的星,依斷語順序;與付費頁樣本盤同一規則。 */
function auxOf(text: string, majors: readonly string[]): string[] {
  const rest = text.replace(/^[^：]*?宮（.）：/, '');
  const out: string[] = [];
  for (const seg of rest.split('；')) {
    const m = seg.match(/^([一-龥]{2,3})(?:（(.)）)?(化[祿權科忌])?：/);
    if (!m || m[1].startsWith('借') || m[2] || majors.includes(m[1]) || MAJORS.test(m[1]) || out.includes(m[1])) continue;
    out.push(m[1]);
  }
  return out;
}
const MAJORS = /^(紫微|天機|太陽|武曲|天同|廉貞|天府|太陰|貪狼|巨門|天相|天梁|七殺|破軍)$/;

import { describe, it, expect } from 'vitest';
import { computeChart, type ChartRequest } from '@/lib/ziwei';
import { computeZiweiDeepFacts, type ZiweiDeepFacts } from './deep';
import { analyzeBrightness } from './brightness';

// 三張已知命盤(卡 Z1 驗收):一般盤、農曆閏月盤、晚子時跨日盤
const A: ChartRequest = {
  year: 2000, month: 8, day: 16, hour: 14, minute: 30, gender: '女', calendar: 'solar',
  place: { label: '台北', lat: 25.03, lon: 121.5, zone: 'Etc/GMT-8' }, trueSolar: true, locale: 'zh-TW',
};
const LEAP: ChartRequest = {
  year: 2023, month: 2, day: 15, hour: 10, minute: 0, gender: '男', calendar: 'lunar', isLeapMonth: true, locale: 'zh-TW',
};
const LATE_ZI: ChartRequest = {
  year: 1990, month: 3, day: 21, hour: 23, minute: 30, gender: '男', calendar: 'solar', locale: 'zh-TW',
};

const deep = (req: ChartRequest, date: string): ZiweiDeepFacts =>
  computeZiweiDeepFacts(computeChart(req).astrolabe, date);
const byId = (d: ZiweiDeepFacts, id: string) => {
  const f = d.facts.find((x) => x.id === id);
  if (!f) throw new Error(`no fact ${id}`);
  return f;
};

describe('紫微深度計算 Z1:快照與決定論', () => {
  const cases: [string, ChartRequest, string][] = [
    ['一般盤 2000-08-16 未時 女 @2026-11-29', A, '2026-11-29'],
    ['閏月盤 農曆2023閏二月十五 巳時 男 @2025-8-1', LEAP, '2025-8-1'],
    ['晚子時盤 1990-03-21 23:30 男 @2027-1-15', LATE_ZI, '2027-1-15'],
  ];
  for (const [name, req, date] of cases) {
    it(`${name}:facts 快照;同輸入兩次逐位元組相同;id 不重複`, () => {
      const first = deep(req, date);
      const second = deep(req, date);
      expect(JSON.stringify(second)).toBe(JSON.stringify(first));
      expect(new Set(first.facts.map((f) => f.id)).size).toBe(first.facts.length);
      expect(first).toMatchSnapshot();
    });
  }
});

describe('紫微深度計算 Z1:手算對照(盤 A:命宮丑、庚辰年陽女、火六局;目標 2026 丙午)', () => {
  const d = deep(A, '2026-11-29');

  it('三方四正:命宮在丑 → 對宮未(遷移)、三合巳(官祿)酉(財帛)', () => {
    // 手算:丑+6=未;丑的三合局為巳酉丑
    const f = byId(d, 'surround:命宮');
    expect(f.palaces).toEqual(['命宮', '遷移', '官祿', '財帛']);
    // 吉:天魁(本宮)、天鉞(對宮) 2 顆;煞:陀羅(對宮)、鈴星(官祿)、擎羊火星(財帛) 4 顆 → 2/6=33% → 留意
    expect(f.detail.fortuneIndex).toBe(33);
    expect(analyzeBrightness(computeChart(A).astrolabe).fortuneIndex).toBe(33); // 與既有命宮指標同一算法
    expect(f.tone).toBe('caution');
    // 生年化忌天同在子女(戌),子女宮的三方四正 fact 是化忌落點鉤子
    expect(byId(d, 'surround:子女').hook).toBe(true);
  });

  it('三合:巳酉丑金局 = 官祿、財帛、命宮', () => {
    expect(byId(d, 'sanhe:巳酉丑').palaces).toEqual(['官祿', '財帛', '命宮']);
  });

  it('六合:子丑合 = 兄弟(子)、命宮(丑)', () => {
    expect(byId(d, 'liuhe:子丑').palaces).toEqual(['兄弟', '命宮']);
  });

  it('相夾:祿存在申 → 擎羊在酉、陀羅在未,疾厄被羊陀夾;太陽子、太陰寅夾命宮丑', () => {
    // 手算:祿存前一位擎羊、後一位陀羅(安祿存羊陀訣)
    expect(byId(d, 'jia:疾厄:羊陀').tone).toBe('caution');
    // 太陽在子落陷 → 日月夾不論吉,標吉凶並見
    const ry = byId(d, 'jia:命宮:日月');
    expect(ry.detail.brightness).toBe('太陽陷、太陰旺');
    expect(ry.tone).toBe('mixed');
  });

  it('大限:陽女逆行,丑6–15、子16–25、亥26–35;2026 虛歲27 → 亥(夫妻),宮干丁', () => {
    // 手算:虛歲 2026-2000+1=27;庚年五虎遁寅起戊 → 亥=丁
    const f = byId(d, 'decadal:命宮');
    expect(f.palaces).toEqual(['夫妻']);
    expect(f.detail.ageRange).toBe('26-35');
    expect(f.detail.stem).toBe('丁');
    // 丁干四化:太陰祿、天同權、天機科、巨門忌;巨門在辰(田宅),即大限僕役宮
    const ji = byId(d, 'decadal:化忌');
    expect(ji.stars).toEqual(['巨門']);
    expect(ji.palaces).toEqual(['田宅']);
    expect(ji.detail.scopePalace).toBe('僕役');
    expect(byId(d, 'decadal_timeline:6').palaces).toEqual(['命宮']);
  });

  it('流年:丙午年流年命宮在午(僕役);十二宮由午逆排,辰=流年夫妻;丙干廉貞忌入未(遷移)', () => {
    expect(byId(d, 'yearly:命宮').palaces).toEqual(['僕役']);
    // 手算:午命、巳兄弟、辰夫妻
    expect(byId(d, 'yearly_overlay:田宅').detail.yearlyPalace).toBe('夫妻');
    const ji = byId(d, 'yearly:化忌');
    expect(ji.stars).toEqual(['廉貞']);
    expect(ji.palaces).toEqual(['遷移']);
    expect(ji.hook).toBe(true);
  });

  it('疊宮:2030 庚戌年天同化忌回到本命化忌的子女宮 → 雙忌;太陽化祿回兄弟 → 雙祿', () => {
    // 手算:庚干(iztro 表)太陽祿、武曲權、太陰科、天同忌;本命庚辰年同一表
    const d30 = deep(A, '2030-6-1');
    expect(byId(d30, 'stack:忌:子女').detail.kind).toBe('雙忌');
    expect(byId(d30, 'stack:祿:兄弟').detail.layers).toEqual(['本命', '流年']);
    expect(d.facts.some((f) => f.category === 'mutagen_stack')).toBe(false);
  });

  it('流月:斗君 — 午年從午逆數到生月七月得子,再順數到未時得未 → 正月在未(遷移)', () => {
    const m1 = byId(d, 'monthly:2026-1');
    expect(m1.palaces[0]).toBe('遷移');
    expect(m1.detail.stem).toBe('庚'); // 丙辛年正月起庚寅
    // 七月丙申:流月命宮在丑(命宮);廉貞化忌在未 = 對宮,天同化祿在戌不在三方四正 → 留意
    const m7 = byId(d, 'monthly:2026-7');
    expect(m7.palaces[0]).toBe('命宮');
    expect(m7.tone).toBe('caution');
    expect(d.facts.filter((f) => f.category === 'monthly')).toHaveLength(12);
  });
});

describe('紫微深度計算 Z1:閏月與跨日', () => {
  it('閏月盤:農曆2023閏二月十五 = 國曆2023-4-5;2025 有閏六月 → 流月 14 段(閏六上、下半)', () => {
    const a = computeChart(LEAP).astrolabe;
    expect(a.solarDate).toBe('2023-4-5');
    const d = computeZiweiDeepFacts(a, '2025-8-1');
    const ids = d.facts.filter((f) => f.category === 'monthly').map((f) => f.id);
    expect(ids).toHaveLength(14);
    expect(ids).toContain('monthly:2025-閏6上');
    expect(ids).toContain('monthly:2025-閏6下');
  });

  it('晚子時盤:23:30 仍算當天(本站 dayDivide=current)→ 農曆二月廿五;2027-1-15 早於正月初一(2-6)仍屬 2026 年', () => {
    // 手算:1990 二月初一 = 國曆 2-25,3-21 為廿五;庚午陽男順行,土五局 卯5–14 辰15–24 巳25–34 午35–44
    const a = computeChart(LATE_ZI).astrolabe;
    expect(a.lunarDate).toBe('一九九〇年二月廿五');
    expect(a.time).toBe('晚子時');
    const d = computeZiweiDeepFacts(a, '2027-1-15');
    expect(d.lunarYear).toBe(2026);
    expect(byId(d, 'yearly:命宮').detail.stem).toBe('丙'); // lunar-javascript 年界與 iztro 流年一致
    expect(byId(d, 'decadal:命宮').detail.ageRange).toBe('35-44');
    // 壬干天梁化祿入卯(命宮),本命庚干太陽化祿也在卯 → 雙祿
    expect(byId(d, 'stack:祿:命宮').detail.layers).toEqual(['本命', '大限']);
  });
});

describe('紫微深度計算 Z2b:宮干四化、身宮、逐宮斷語(盤 A)', () => {
  const d = deep(A, '2026-11-29');

  it('宮干四化:命宮丑,庚年五虎遁寅起戊 → 丑為己;己干武曲祿、貪狼權、天梁科、文曲忌', () => {
    // 手算落點:武曲、文曲在亥(夫妻),貪狼在卯(福德),天梁在午(僕役)
    const f = byId(d, 'flying:命宮');
    expect(f.detail.stem).toBe('己');
    expect(f.detail.targets).toEqual(['夫妻', '福德', '僕役', '夫妻']);
    expect(d.facts.filter((x) => x.category === 'flying')).toHaveLength(12);
  });

  it('身宮:未時出生 → 安身宮訣「丑未身在福德」→ 福德宮(卯);身主星文昌', () => {
    const f = byId(d, 'body:身宮');
    expect(f.palaces).toEqual(['福德']);
    expect(f.detail.bodyStar).toBe('文昌');
  });

  it('逐宮斷語:財帛宮(酉)無主星 → 借對宮(卯)紫微、貪狼論', () => {
    expect(byId(d, 'reading:財帛').stars).toEqual(['紫微', '貪狼']);
    expect(d.facts.filter((x) => x.category === 'reading')).toHaveLength(12);
  });
});

describe('紫微深度計算 Z2b 補充:主軸判定(盤 A,目標 2026-11-29)', () => {
  const d = deep(A, '2026-11-29');

  it('主戰場:以僕役(午)為中心的三方四正得分最高', () => {
    // 手算:僕役 天梁 1;兄弟 太陽 1+生年化祿 2;子女 天同 1+生年化忌 2;父母 天機、太陰 2+生年化科 2 → 11
    //   大限丁:太陰祿(父母)、天同權(子女)、天機科(父母) +3;流年丙:天同祿(子女)、天機權(父母) +2 → 16
    const f = byId(d, 'axis:主戰場');
    expect(f.detail.center).toBe('僕役');
    expect(f.detail.score).toBe(16);
    expect(f.palaces).toEqual(['僕役', '兄弟', '子女', '父母']);
  });

  it('衝突來源:內在(命、福德;身宮在福德)0 分,外在 5 分 → 外在', () => {
    // 手算外在:官祿 鈴星 1;遷移 陀羅 1+流年廉貞化忌 1;財帛 擎羊、火星 2 → 5
    const f = byId(d, 'axis:衝突來源');
    expect(f.detail).toMatchObject({ dominant: '外在', innerScore: 0, outerScore: 5 });
  });

  it('化忌流向:大限巨門化忌入田宅(辰),落在生年化忌(子女,戌)的對宮 → 沖', () => {
    expect(String(byId(d, 'axis:化忌流向').text)).toContain('巨門化忌入田宅宮（落在生年化忌的對宮，沖）');
  });

  it('煞忌密集區:財帛(擎羊、火星)固定存在;遷移(陀羅)與田宅(地空)被運限化忌引動', () => {
    expect(byId(d, 'sha_cluster:財帛').detail).toMatchObject({ fixed: true, triggered: false, kind: '事件型', origin: '原生命題' });
    expect(byId(d, 'sha_cluster:遷移').detail).toMatchObject({ fixed: false, triggered: true, origin: '運限引動' });
    expect(byId(d, 'sha_cluster:田宅').detail).toMatchObject({ triggered: true });
    expect(d.facts.filter((f) => f.category === 'sha_cluster')).toHaveLength(3);
  });
});

describe('紫微深度計算 Z2b 補充:煞星與化忌的低階／高階素材(盤 A)', () => {
  const d = deep(A, '2026-11-29');
  it('盤上每顆煞星、每個化忌、每顆落陷主星各一條,帶知識表的低階與高階', () => {
    // 手算:財帛 擎羊、火星;遷移 陀羅;僕役 地劫;官祿 鈴星;田宅 地空;生年化忌天同(子女)、大限化忌巨門(田宅)、流年化忌廉貞(遷移)
    const ids = d.facts.filter((f) => f.category === 'shadow').map((f) => f.id);
    for (const id of ['shadow:擎羊', 'shadow:火星', 'shadow:陀羅', 'shadow:地劫', 'shadow:鈴星', 'shadow:地空', 'shadow:化忌:生年', 'shadow:化忌:大限', 'shadow:化忌:流年']) {
      expect(ids).toContain(id);
    }
    expect(byId(d, 'shadow:擎羊').palaces).toEqual(['財帛']);
    expect(byId(d, 'shadow:擎羊').text).toMatch(/低階表現：.+高階運用：/);
    // 落陷:太陽在兄弟(子)陷、巨門在田宅(辰)陷
    expect(ids).toContain('shadow:陷:太陽');
    expect(ids).toContain('shadow:陷:巨門');
  });
});

describe('紫微深度計算 Z2c:十二宮連動(盤 A)', () => {
  const d = deep(A, '2026-11-29');

  it('六條對宮軸線各一條,每條兩端', () => {
    expect(d.facts.filter((f) => f.category === 'line').map((f) => f.id)).toEqual([
      'line:命遷', 'line:兄友', 'line:夫官', 'line:子田', 'line:財福', 'line:父疾',
    ]);
    expect(byId(d, 'line:夫官').palaces).toEqual(['夫妻', '官祿']);
  });

  it('立太極:以夫妻宮(亥)為命宮順排 → 遷移(未)是配偶的財帛、福德(卯)是配偶的官祿、命宮(丑)是配偶的福德', () => {
    // 手算:亥=配偶命、戌兄、酉夫、申子、未財、午疾、巳遷、辰友、卯官、寅田、丑福、子父
    expect(byId(d, 'taiji:夫妻:財帛').detail.target).toBe('遷移');
    expect(byId(d, 'taiji:夫妻:官祿').detail.target).toBe('福德');
    expect(byId(d, 'taiji:夫妻:福德').detail.target).toBe('命宮');
    expect(byId(d, 'taiji:夫妻:財帛').school).toBe('飛星派');
  });

  it('忌沖與轉忌一跳:命宮(己干)文曲化忌入夫妻,沖官祿;夫妻(丁干)巨門化忌再入田宅', () => {
    expect(byId(d, 'ji_chong:命宮').detail).toMatchObject({ into: '夫妻', chong: '官祿' });
    expect(byId(d, 'zhuanji:命宮').detail).toMatchObject({ first: '夫妻', second: '田宅' });
    // 田宅(壬→天同?依宮干)化忌入子女=田宅的對宮,寫成回頭沖本宮
    expect(byId(d, 'ji_chong:田宅').text).toContain('回頭沖本宮');
  });

  it('祿忌同宮:夫妻宮同時收到福德、遷移、命宮送出的化祿與福德、僕役、命宮送出的化忌', () => {
    expect(byId(d, 'luji_same:夫妻').detail).toMatchObject({ lu: ['福德', '遷移', '命宮'], ji: ['福德', '僕役', '命宮'] });
  });

  it('流月命宮附上它在流年的宮職;三合派事實的流派欄位是三合派(全書)', () => {
    expect(byId(d, 'monthly:2026-1').text).toContain('遷移宮（未，即流年父母宮）');
    expect(byId(d, 'surround:命宮').school).toBe('三合派（全書）');
  });
});

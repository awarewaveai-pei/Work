import { describe, it, expect } from 'vitest';
import { computeChart } from '@/lib/ziwei';
import { computeZiweiDeepFacts } from './deep';
import { planZiweiReading } from './twoStage';
import SLOT_FILE from './report-slots.json';

// 卡 Z1 測試的盤 A:2000-08-16 14:30 台北真太陽時,女;目標日 2026-11-29(農曆十月,本月流月無標記)
const A = {
  year: 2000, month: 8, day: 16, hour: 14, minute: 30, gender: '女' as const, calendar: 'solar' as const,
  place: { label: '台北', lat: 25.03, lon: 121.5, zone: 'Etc/GMT-8' }, trueSolar: true,
};

describe('紫微兩段式解讀:鉤子挑選(純程式)', () => {
  const plan = planZiweiReading(A, '2026-11-29');

  it('固定命盤 → 固定的免費段與鉤子清單,鉤子各指向展開它的那一部分', () => {
    // 本月(農曆十月)流月無標記 → 免費段改寫最強格局;格局權重相同時取 detectPatterns 的第一個
    expect(plan.bonus).toEqual({ heading: '格局精讀：金輿扶駕格', factIds: ['pattern:金輿扶駕格'] });
    // 權重高→低、每組一條、排除免費段已寫的格局:流年化忌 85 > 大限化忌 80 > 格局 65 > 化忌落點(子女)53
    // 權重:流年化忌 85 > 大限化忌 80 > 被流年化忌引動的煞忌密集區(遷移)75 > 格局 65;每組一條
    expect(plan.hooks.map((h) => [h.factId, h.part])).toEqual([
      ['yearly:化忌', '農曆 2026 年'], // 同時在遷移宮組,取運限組
      ['decadal:化忌', '你的一生大運'], // 同時在田宅宮組,取運限組
      ['sha_cluster:遷移', '【遷移宮】你在外面是什麼樣子？'],
      ['pattern:日月夾命格', '【命宮】你是怎樣的人？'],
    ]);
  });

  it('付費清單與鉤子的每一項都對得到這張盤的 fact', () => {
    const ids = new Set(computeZiweiDeepFacts(computeChart({ ...A, locale: 'zh-TW' }).astrolabe, '2026-11-29').facts.map((f) => f.id));
    for (const item of plan.paidList) {
      expect(item.factIds.length).toBeGreaterThan(0);
      for (const id of item.factIds) expect(ids.has(id)).toBe(true);
    }
    for (const h of plan.hooks) expect(ids.has(h.factId)).toBe(true);
    // 鉤子對應的 fact 一定在簡批 facts 裡(模型寫懸念時看得到、核對器也核得到)
    const brief = new Set(plan.briefFacts.map((f) => f.id));
    for (const h of plan.hooks) expect(brief.has(h.factId)).toBe(true);
  });
});

describe('紫微深度報告 Z4:固定格子的分組與 facts 交叉挑選', () => {
  const plan = planZiweiReading(A, '2026-11-29');
  const ids = (id: string) => plan.report.units.find((u) => u.id === id)!.facts.map((f) => f.id);

  it('分組依呼叫順序:總論、十二宮(清單順序)、大運、今年、逐月、清單與信', () => {
    expect(plan.report.units.map((u) => u.id)).toEqual([
      'overview', ...SLOT_FILE.palaces.map((p) => `palace.${p.key}`), 'decade', 'year', 'months', 'summary',
    ]);
    expect(plan.report.units.map((u) => u.kind)).toEqual(['lead', ...Array(15).fill('normal'), 'summary']);
  });

  it('格子清單上每一格都有一組負責寫、或由程式產生(沒有閏月的年份不寫 month.leap;沒有夾宮事實的宮不寫 read.jia)', () => {
    const written = [...plan.report.units.flatMap((u) => u.slots.map((s) => s.key)), ...Object.keys(plan.report.codeSlots), 'glossary'];
    const deep = computeZiweiDeepFacts(computeChart({ ...A, locale: 'zh-TW' }).astrolabe, '2026-11-29');
    const jiaPalaces = new Set(deep.facts.filter((f) => f.category === 'jia').map((f) => f.palaces[0]));
    const jiaKeys = SLOT_FILE.palaces.filter((p) => jiaPalaces.has(p.name as never)).map((p) => `palace.${p.key}.read.jia`);
    expect(jiaKeys.length).toBeGreaterThan(0);
    expect(jiaKeys.length).toBeLessThan(12);
    expect(written.sort()).toEqual(
      SLOT_FILE.slots.map((s) => s.key).filter((k) => k !== 'month.leap' && (!k.endsWith('.read.jia') || jiaKeys.includes(k))).sort(),
    );
    expect(plan.report.slots.map((s) => s.key)).toEqual(SLOT_FILE.slots.map((s) => s.key));
  });

  it('夫妻宮組 = 夫妻宮的本命 fact + 六合(寅亥,夫妻在第二位也要收) + 主軸 + 連動(夫官、以夫妻宮立太極、忌沖、轉忌、祿忌同宮)(固定集合)', () => {
    expect(ids('palace.fuqi')).toEqual([
      'surround:夫妻', 'liuhe:寅亥', 'flying:夫妻', 'reading:夫妻',
      'axis:主戰場', 'axis:衝突來源', 'axis:化忌流向',
      'line:夫官', 'taiji:夫妻:命宮', 'taiji:夫妻:財帛', 'taiji:夫妻:官祿', 'taiji:夫妻:福德', 'ji_chong:夫妻', 'zhuanji:夫妻', 'luji_same:夫妻',
    ]);
  });

  it('命宮組含身宮與全部格局;今年組附上流年四化落到的宮的星曜斷語;總論含主軸、煞忌密集區與六條軸線', () => {
    expect(ids('palace.ming')).toContain('body:身宮');
    expect(ids('palace.ming').filter((x) => x.startsWith('pattern:'))).toHaveLength(5);
    // 流年命宮在僕役;化祿入子女、化權入父母、化科入福德、化忌入遷移
    expect(ids('year').filter((x) => x.startsWith('reading:')).sort()).toEqual(
      ['reading:僕役', 'reading:子女', 'reading:父母', 'reading:福德', 'reading:遷移'].sort(),
    );
    const overview = ids('overview');
    for (const id of ['axis:主戰場', 'sha_cluster:財帛', 'sha_cluster:遷移', 'sha_cluster:田宅', 'line:命遷', 'line:父疾', 'ji_chong:命宮', 'zhuanji:福德', 'shadow:擎羊']) {
      expect(overview).toContain(id);
    }
  });

  it('付費清單依讀者關心的面向,寫讀者會得到什麼,不含技法名與筆數', () => {
    expect(plan.paidList).toHaveLength(11);
    for (const item of plan.paidList) {
      expect(item.text).not.toMatch(/三方四正|三合|暗合|相夾|飛化|宮干|\d+\s*(宮|組|段|個格局)/);
    }
    expect(plan.paidList[7].text).toContain('26-35 歲');
    // 不寫吉凶標籤式字眼
    for (const item of plan.paidList) expect(item.text).not.toMatch(/有利|不利|留意|好運|壞運|吉|凶/);
  });

  it('雜曜神煞一覽由程式列出全部雜曜與神煞,每個附一句白話與加權方向(標題在格子清單,文字裡不帶)', () => {
    const appendix = plan.report.codeSlots['appendix.minor'];
    expect(appendix).not.toMatch(/^## /m);
    expect(appendix).toContain('寡宿（話少內斂'); // 命宮的寡宿
    expect(appendix).toContain('減分');
    expect((appendix.match(/^### /gm) ?? []).length).toBe(13); // 六煞一節 + 十二宮
    // 六煞列帶低階與高階兩欄
    expect(appendix).toMatch(/\*\*擎羊\*\*（財帛宮）：.+低階表現：.+高階運用：/);
  });
});

describe('紫微深度報告 Z2b 補充:身宮落在外在宮', () => {
  it('身宮在官祿(寅時)時只算內在一邊,外在少了官祿,不重複計分', () => {
    // 安身宮訣:寅申時身在官祿
    const plan = planZiweiReading({ ...A, hour: 4, minute: 0, trueSolar: false }, '2026-11-29');
    const axis = plan.report.units[0].facts.find((f) => f.id === 'axis:衝突來源')!.value;
    expect(axis).toMatch(/內在（命宮、福德宮、官祿宮）/);
    expect(axis).toMatch(/外在（遷移宮、財帛宮）/);
  }, 20_000);
});

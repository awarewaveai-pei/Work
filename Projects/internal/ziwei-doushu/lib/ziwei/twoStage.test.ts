import { describe, it, expect } from 'vitest';
import { computeChart } from '@/lib/ziwei';
import { computeZiweiDeepFacts } from './deep';
import { planZiweiReading } from './twoStage';

// 卡 Z1 測試的盤 A:2000-08-16 14:30 台北真太陽時,女;目標日 2026-11-29(農曆十月,本月流月無標記)
const A = {
  year: 2000, month: 8, day: 16, hour: 14, minute: 30, gender: '女' as const, calendar: 'solar' as const,
  place: { label: '台北', lat: 25.03, lon: 121.5, zone: 'Etc/GMT-8' }, trueSolar: true,
};

describe('紫微兩段式解讀:鉤子挑選(純程式)', () => {
  const plan = planZiweiReading(A, '2026-11-29');

  it('固定命盤 → 固定的免費段與鉤子清單,鉤子各指向展開它的那一章', () => {
    // 本月(農曆十月)流月無標記 → 免費段改寫最強格局;格局權重相同時取 detectPatterns 的第一個
    expect(plan.bonus).toEqual({ heading: '格局精讀：金輿扶駕格', factIds: ['pattern:金輿扶駕格'] });
    // 權重高→低、每組一條、排除免費段已寫的格局:流年化忌 85 > 大限化忌 80 > 格局 65 > 化忌落點(子女)53
    // 權重:流年化忌 85 > 大限化忌 80 > 被流年化忌引動的煞忌密集區(遷移)75 > 格局 65;每組一條
    expect(plan.hooks.map((h) => [h.factId, h.chapter])).toEqual([
      ['yearly:化忌', '八、農曆 2026 年'], // 同時在感情章(落遷移宮),取運限章
      ['decadal:化忌', '七、人生的十年節奏'], // 同時在錢章(落田宅宮),取運限章
      ['sha_cluster:遷移', '三、事業與適合的工作型態'], // 遷移宮同屬感情、事業兩章,取後者
      ['pattern:日月夾命格', '一、你是怎樣的人'],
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

describe('紫微深度報告 Z2b:十章人生問題的 facts 交叉挑選', () => {
  const plan = planZiweiReading(A, '2026-11-29');
  const ids = (id: string) => plan.chapters.find((c) => c.id === id)!.facts.map((f) => f.id);

  it('十章依人生問題排列', () => {
    expect(plan.chapters.map((c) => c.id)).toEqual([
      'axis', 'self', 'love', 'career', 'money', 'wellbeing', 'people', 'decades', 'year', 'months', 'actions',
    ]);
  });

  it('感情章 = 夫妻、福德、子女、遷移四宮的本命 fact + 落在這四宮的大限／流年四化(固定集合)', () => {
    expect(ids('love')).toEqual([
      'surround:福德', 'surround:遷移', 'surround:子女', 'surround:夫妻',
      'decadal:化權', 'yearly:化祿', 'yearly:化科', 'yearly:化忌',
      'flying:福德', 'flying:遷移', 'flying:子女', 'flying:夫妻',
      'reading:夫妻', 'reading:子女', 'reading:遷移', 'reading:福德',
      'shadow:陀羅', 'shadow:化忌:生年', 'shadow:化忌:流年', // 這四宮裡的煞星與化忌(知識表的低階/高階)
      'axis:主戰場', 'axis:衝突來源', 'axis:化忌流向', // 主軸判定每章都附
      'sha_cluster:遷移', // 遷移宮被流年化忌引動的煞忌密集區
      // Z2c 連動:夫官一體兩面、以夫妻宮立太極看配偶、夫妻宮的忌沖與祿忌同宮
      'line:夫官', 'taiji:夫妻:命宮', 'taiji:夫妻:財帛', 'taiji:夫妻:官祿', 'taiji:夫妻:福德', 'ji_chong:夫妻', 'luji_same:夫妻',
    ]);
  });

  it('性格章含身宮(身宮在福德,與命宮、福德合看)與全部格局;今年章附上流年四化落到的宮的星曜斷語', () => {
    expect(ids('self')).toContain('body:身宮');
    expect(ids('self').filter((x) => x.startsWith('pattern:'))).toHaveLength(5);
    // 流年命宮在僕役;化祿入子女、化權入父母、化科入福德、化忌入遷移
    expect(ids('year').filter((x) => x.startsWith('reading:')).sort()).toEqual(
      ['reading:僕役', 'reading:子女', 'reading:父母', 'reading:福德', 'reading:遷移'].sort(),
    );
  });

  it('付費清單一章一項,寫讀者會得到什麼,不含技法名與筆數', () => {
    expect(plan.paidList).toHaveLength(plan.chapters.length);
    for (const item of plan.paidList) {
      expect(item.text).not.toMatch(/三方四正|三合|暗合|相夾|飛化|宮干|\d+\s*(宮|組|段|個格局)/);
    }
    expect(plan.paidList[7].text).toContain('26-35 歲');
    // 不寫吉凶標籤式字眼
    for (const item of plan.paidList) expect(item.text).not.toMatch(/有利|不利|留意|好運|壞運|吉|凶/);
  });
});

describe('紫微深度報告 Z2b 補充:主軸章與附錄', () => {
  const plan = planZiweiReading(A, '2026-11-29');

  it('主軸章最先寫,只拿主軸判定、煞忌密集區與主戰場宮組的逐宮斷語', () => {
    const axis = plan.chapters[0];
    expect(axis.kind).toBe('lead');
    expect(axis.facts.map((f) => f.id)).toEqual([
      'reading:兄弟', 'reading:子女', 'reading:僕役', 'reading:父母',
      // 三個煞忌密集區(財帛、遷移、田宅)裡的煞星、落陷主星與運限化忌
      'shadow:地空', 'shadow:陷:巨門', 'shadow:陀羅', 'shadow:擎羊', 'shadow:火星', 'shadow:化忌:大限', 'shadow:化忌:流年',
      'axis:主戰場', 'axis:衝突來源', 'axis:化忌流向',
      'sha_cluster:財帛', 'sha_cluster:遷移', 'sha_cluster:田宅',
      // Z2c 連動:六條軸線 + 命宮、福德的忌沖與轉忌
      'line:命遷', 'line:兄友', 'line:夫官', 'line:子田', 'line:財福', 'line:父疾',
      'ji_chong:福德', 'zhuanji:福德', 'ji_chong:命宮', 'zhuanji:命宮',
    ]);
  });

  it('附錄由程式列出全部雜曜與神煞,每個附一句白話與加權方向', () => {
    expect(plan.appendix).toMatch(/^## 附：這張盤的雜曜與神煞一覽/);
    expect(plan.appendix).toContain('寡宿（話少內斂'); // 命宮的寡宿
    expect(plan.appendix).toContain('減分');
    expect((plan.appendix.match(/^### /gm) ?? []).length).toBe(13); // 六煞一節 + 十二宮
    // 六煞列帶低階與高階兩欄
    expect(plan.appendix).toMatch(/\*\*擎羊\*\*（財帛宮）：.+低階表現：.+高階運用：/);
  });
});

describe('紫微深度報告 Z2b 補充:身宮落在外在宮', () => {
  it('身宮在官祿(寅時)時只算內在一邊,外在少了官祿,不重複計分', () => {
    // 安身宮訣:寅申時身在官祿
    const plan = planZiweiReading({ ...A, hour: 4, minute: 0, trueSolar: false }, '2026-11-29');
    const axis = plan.chapters[0].facts.find((f) => f.id === 'axis:衝突來源')!.value;
    expect(axis).toMatch(/內在（命宮、福德宮、官祿宮）/);
    expect(axis).toMatch(/外在（遷移宮、財帛宮）/);
  }, 20_000);
});

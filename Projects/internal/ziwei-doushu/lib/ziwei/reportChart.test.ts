import { describe, it, expect } from 'vitest';
import { computeChart } from '@/lib/ziwei';
import { computeZiweiDeepFacts } from './deep';
import { reportChart } from './reportChart';
import { planZiweiReading } from './twoStage';

// 盤 A = 正式站樣本頁 110 的盤(2000-08-16 未時 女,目標日 2026-11-29):頁上寫「天府坐命」「身宮 福德宮」「26–35歲・夫妻宮」
const A = {
  year: 2000, month: 8, day: 16, hour: 14, minute: 30, gender: '女' as const, calendar: 'solar' as const,
  place: { label: '台北', lat: 25.03, lon: 121.5, zone: 'Etc/GMT-8' }, trueSolar: true,
};

describe('付費報告頁的命盤資料(報告 JSON chart,程式算)', () => {
  const astro = computeChart({ ...A, locale: 'zh-TW' }).astrolabe;
  const c = reportChart(astro, computeZiweiDeepFacts(astro, '2026-11-29'));
  const P = (n: string) => c.palaces.find((p) => p.name === n)!;

  it('hero 與現在:天府坐命於丑、身宮福德宮、這十年 26–35 在夫妻宮、今年流年命宮在僕役宮', () => {
    expect(c.ming).toEqual({ stars: ['天府'], branch: '丑' });
    expect(c.body).toEqual({ palace: '福德宮', star: '文昌' });
    expect(c.now).toEqual({ decade: '夫妻宮', age: '26–35', year: '僕役宮' });
  });

  it('十二宮齊全;命宮三方四正、六合、宮干四化飛出照 facts', () => {
    expect(c.palaces).toHaveLength(12);
    const m = P('命宮');
    expect(m.main).toEqual([{ name: '天府', bright: '廟', hua: '' }]);
    expect(m.opp).toBe('遷移宮');
    expect(m.tri).toEqual(['官祿宮', '財帛宮']);
    expect(m.lh).toBe('兄弟宮');
    expect(m.surround.self).toBe('天府（廟）');
    expect(m.fly).toEqual([
      { star: '武曲', hua: '祿', to: '夫妻宮' },
      { star: '貪狼', hua: '權', to: '福德宮' },
      { star: '天梁', hua: '科', to: '僕役宮' },
      { star: '文曲', hua: '忌', to: '夫妻宮' },
    ]);
    expect(m.dec).toBe('福德宮');
    expect(m.yr).toBe('疾厄宮');
    expect(P('父母宮').jiaPals).toEqual(['命宮', '福德宮']);
    expect(m.aux).not.toContain('天府');
  });

  it('四化三層、格局、大運軸', () => {
    expect(c.hua.natal).toContainEqual({ star: '太陽', hua: '祿', to: '兄弟宮' });
    expect(c.hua.decade).toContainEqual({ star: '太陰', hua: '祿', to: '父母宮' });
    expect(c.hua.year).toContainEqual({ star: '天同', hua: '祿', to: '子女宮' });
    expect(c.patterns.map((p) => p.name)).toContain('金輿扶駕格');
    expect(c.patterns.every((p) => !p.text.startsWith('本命成'))).toBe(true);
    expect(c.decades[0]).toEqual({ age: '6–15', years: '2005–2014', palace: '命宮' });
    expect(c.decades.find((d) => d.age === '26–35')?.palace).toBe('夫妻宮');
  });

  it('報告計畫把 chart 放進報告 JSON 的欄位(meta),同輸入兩次逐位元組相同', () => {
    const a = planZiweiReading(A, '2026-11-29').report.meta;
    const b = planZiweiReading(A, '2026-11-29').report.meta;
    expect(JSON.stringify(a.chart)).toBe(JSON.stringify(c));
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  }, 60_000);
});

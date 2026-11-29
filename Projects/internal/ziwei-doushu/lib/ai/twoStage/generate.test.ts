import { describe, it, expect } from 'vitest';
import { checkFacts } from './factCheck';
import { generateBrief, mergeLabels, pairMisses, pairedLabels, sectionMisses, strengthLabels, unanchoredSections, validateBrief, weaknessLabels, weaknessMisses } from './generate';
import { CLOSING_HEADING } from './prompts';
import type { Llm, ReadingPlan } from './types';
import { ZIWEI_VOCAB } from '@/lib/ziwei/twoStage';

const plan: ReadingPlan = {
  systemId: 'ziwei',
  locale: 'zh-TW',
  headline: '天府 · 火六局',
  sections: ['命格特質', '感情婚姻', '事業財富', '健康', '人際貴人', '今年運勢'],
  briefFacts: [
    { id: '宮:命宮', value: '天府（廟）：穩重保守，善於守成。' },
    { id: '宮:夫妻', value: '武曲（平）化權、破軍（平）：感情需磨合。' },
    { id: 'yearly:化忌', value: '流年丙干廉貞化忌，入本命遷移宮（未），即流年父母宮。農曆2026年。' },
    { id: 'pattern:金輿扶駕格', value: '本命成金輿扶駕格：紫微得左右輔佐。' },
  ],
  bonus: { heading: '格局精讀：金輿扶駕格', factIds: ['pattern:金輿扶駕格'] },
  hooks: [
    { key: 'H1', factId: 'yearly:化忌', fact: '…', chapter: null },
    { key: 'H2', factId: 'pattern:金輿扶駕格', fact: '…', chapter: null },
  ],
  paidList: [],
  chapters: [],
  // 宮星對照:命宮天府;夫妻宮武曲、破軍;遷移宮廉貞;疾厄宮空宮借天機、太陰
  vocab: {
    ...ZIWEI_VOCAB,
    layout: { 命宮: ['天府', '天魁'], 夫妻宮: ['武曲', '破軍'], 遷移宮: ['廉貞', '七殺'], 疾厄宮: ['祿存', '天機', '太陰'] },
  },
  glossary: {},
  appendix: '',
};

/** 合格的簡批:六段各點名一顆 facts 裡的星,免費段與兩個鉤子齊全。 */
function brief(over: Partial<Record<string, string>> = {}): string {
  const body: Record<string, string> = {
    // 「紫微斗數」是學問名,不是提到紫微星(facts 沒有紫微也要過)
    命格特質: '從紫微斗數看,命宮天府坐廟,穩重。',
    感情婚姻: '夫妻宮武曲化權、破軍,需磨合。',
    事業財富: '天府守成,宜穩健。',
    健康: '天府之人作息宜規律。',
    人際貴人: '破軍帶來變動的人脈。',
    今年運勢: '2026年廉貞化忌入遷移宮,外出宜謹慎。〔高階:化忌〕把這份在意變成出門前的準備清單。',
    ...over,
  };
  return [
    ...plan.sections.map((s) => `## ${s}\n${body[s]}`),
    `## ${plan.bonus!.heading}\n金輿扶駕格,紫微得輔。`,
    `## ${CLOSING_HEADING}\n- 〔H1〕遷移宮那顆廉貞化忌。\n- 〔H2〕金輿扶駕格要等到哪一年?`,
  ].join('\n\n');
}

describe('事實核對器', () => {
  it('合格簡批全部對得到 facts', () => {
    expect(checkFacts(brief(), plan.briefFacts, ZIWEI_VOCAB)).toEqual({ ok: true, unsupported: [] });
  });

  it('擋下捏造:facts 沒有的星、四化組合、格局、年份', () => {
    const r = checkFacts(
      brief({ 健康: '天府坐命,但七殺會照,太陽化忌入疾厄,成君臣慶會格,2031年要小心。' }),
      plan.briefFacts,
      ZIWEI_VOCAB,
    );
    expect(r.ok).toBe(false);
    expect([...r.unsupported].sort()).toEqual(['七殺', '太陽', '君臣慶會格', '太陽化忌', '2031'].sort());
  });

  it('擋下宮星錯配與捏造的年份區間;空宮借對宮主星、流年宮名不算錯配', () => {
    const corpus = [
      ...plan.briefFacts,
      { id: 'x', value: '七殺在遷移宮;疾厄宮無主星,借天機。大限 2025–2034 年。' },
    ];
    const r = checkFacts(
      '命宮天府穩重,夫妻宮的天府?廉貞坐在夫妻宮。疾厄宮的天機宜留意。流年夫妻宮廉貞化忌。2025-2034年是重點,2026-2035年也是。',
      corpus,
      plan.vocab,
    );
    expect(r.unsupported).toEqual(['2035', '2026-2035', '夫妻宮天府', '廉貞→夫妻宮']);
  });

  it('宮星對照不誤擋正確句型(對宮／三方、運限宮與運限星、大限內的子區間),頓號連列的星逐顆核對', () => {
    const corpus = [...plan.briefFacts, { id: 'x', value: '七殺在遷移宮。大限 2025–2034 年。流年擎羊、流年陀羅。' }];
    const ok = checkFacts(
      '七殺在命宮的對宮,七殺落在命宮三方四正。大限的命宮有破軍,這十年的命宮武曲。流年擎羊落在命宮。今年另外排在命宮的陀羅,另外排出的擎羊在夫妻宮。2026-2030 年先打基礎。',
      corpus,
      plan.vocab,
    );
    expect(ok.unsupported).toEqual([]);
    const listed = checkFacts('夫妻宮的武曲、七殺', corpus, plan.vocab);
    expect(listed.unsupported).toEqual(['夫妻宮七殺']);
  });
});

describe('簡批結構', () => {
  it('六段、免費段、鉤子齊全 → 無錯', () => {
    expect(validateBrief(brief(), plan, ZIWEI_VOCAB)).toEqual([]);
  });

  it('少一段、段落沒有星曜依據、鉤子多寫或漏寫 → 各自報錯', () => {
    expect(validateBrief(brief().replace('## 健康\n', ''), plan, ZIWEI_VOCAB)[0]).toMatch(/^headings/);
    expect(validateBrief(brief({ 健康: '作息規律最重要。' }), plan, ZIWEI_VOCAB)).toEqual(['section 健康: no star cited']);
    expect(validateBrief(brief().replace('- 〔H2〕', '- '), plan, ZIWEI_VOCAB)[0]).toMatch(/^hooks/);
    expect(validateBrief(`${brief()}\n- 〔H3〕多寫的一項`, plan, ZIWEI_VOCAB)[0]).toMatch(/^hooks/);
  });

  it('generateBrief:合格 → 去掉鉤子標記回傳;捏造 → unsupported_claims,不回文字', async () => {
    const usage = { model: 'gpt-6-luna', input: 1, cachedInput: 0, output: 1 };
    const good: Llm = async () => ({ text: brief(), usage });
    const r = await generateBrief(plan, good);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.text).not.toMatch(/〔H\d〕/);
    const lying: Llm = async () => ({ text: brief({ 健康: '天府坐命,七殺會照。' }), usage });
    const bad = await generateBrief(plan, lying);
    expect(bad).toMatchObject({ ok: false, error: 'unsupported_claims', detail: ['七殺'] });
    expect('text' in bad).toBe(false);
  });
});

describe('事實核對器 Z2b 補充:吉凶標籤、主軸一致、小節依據', () => {
  const vocab = {
    ...plan.vocab,
    claims: [
      { re: /主戰場(?:在|是)(?:以)?(命宮|僕役宮|遷移宮)/, allowed: ['僕役宮', '兄弟宮'], label: '主戰場' },
      { re: /衝突主要來自(內在|外在|內外)/, allowed: ['外在'], label: '衝突來源' },
    ],
  };

  it('擋下吉凶標籤字眼與和主軸相反的說法', () => {
    const r = checkFacts('今年是好運的一年,對事業有利。主戰場在命宮。衝突主要來自內在。', plan.briefFacts, vocab);
    expect(r.unsupported).toEqual(['標籤:好運', '標籤:有利', '主戰場:命宮', '衝突來源:內在']);
    // 一般用字不誤擋
    expect(checkFacts('他具有利他精神,沒有利益衝突,也不利用別人。', plan.briefFacts, vocab).unsupported).toEqual([]);
    expect(checkFacts('主戰場在僕役宮,衝突主要來自外在。', plan.briefFacts, vocab).unsupported).toEqual([]);
  });

  it('只靠雜曜、沒有主星或四化的小節不放行', () => {
    const text = '## 一章\n### 有依據\n命宮天府穩重。\n### 只有雜曜\n寡宿讓你話少。\n### 有四化\n化忌提醒你多溝通。';
    expect(unanchoredSections(text, plan)).toEqual(['只有雜曜']);
  });
});

describe('煞星與化忌的低階／高階成對寫法', () => {
  it('提到煞星或化忌的章必須同時有低階與高階標記;簡批至少要高階;標記換成看得懂的標籤', () => {
    expect(pairMisses('擎羊讓你說話快。〔高階:擎羊〕把刀對準問題。', plan, 'both')).toEqual(['擎羊']);
    expect(pairMisses('〔低階:擎羊〕說話快。〔高階:擎羊〕把刀對準問題。', plan, 'both')).toEqual([]);
    expect(pairMisses('流年廉貞化忌入遷移宮。', plan, 'high')).toEqual(['化忌']);
    expect(pairedLabels('〔高階:化忌〕把在意變成專注。')).toBe('**化忌的高階運用**：把在意變成專注。');
  });
});

describe('產品宗旨:劣勢必配應對與優勢、必備小節、宿命化用詞', () => {
  it('〔劣勢〕後面沒有〔應對〕、或〔應對〕沒點名優勢 → 不合格;配好 → 合格並換成標籤', () => {
    expect(weaknessMisses('〔劣勢〕財帛宮擎羊讓你花錢急。', plan)).toEqual(['財帛宮擎羊讓你花錢急。']);
    expect(weaknessMisses('〔劣勢〕花錢急。〔應對〕先等一晚再買。', plan)).toEqual(['花錢急。〔應對〕先等一晚再買。']);
    expect(weaknessMisses('〔劣勢〕花錢急。〔應對〕大額支出前用命宮天府的盤點習慣先列清單。', plan)).toEqual([]);
    expect(weaknessLabels('〔劣勢〕花錢急。〔應對〕先列清單。')).toBe('**吃力的地方**：花錢急。**怎麼應對、用哪個優勢補**：先列清單。');
  });

  it('必備小節缺了、必修的課題某項沒有有效的〔優勢:宮名星名〕 → 不合格;標記可在條列底下的續行', () => {
    const ch = {
      id: 'actions', title: '十', question: '', guide: '', kind: 'summary' as const, length: [0, 0] as [number, number], facts: [],
      requiredSections: ['必修的課題', '可以借力的方向'],
      itemsNeedStrength: ['必修的課題'],
    };
    const text = [
      '## 十',
      '### 必修的課題',
      '- 一,說明在續行。',
      '',
      '  〔應對〕先列清單。〔優勢:命宮天府〕',
      '- 二(沒有標記,只寫了「可運用的長處」)',
      '- 三 〔優勢:命宮破軍〕',
    ].join('\n');
    expect(sectionMisses(text, ch, plan)).toEqual([
      '缺小節:可以借力的方向',
      '必修的課題第2項缺優勢標記',
      '必修的課題第3項的優勢不在盤上:命宮破軍',
    ]);
    expect(strengthLabels('〔優勢:命宮天府〕')).toBe('**可用的優勢**：命宮天府');
  });

  it('宿命化、恐嚇性用詞直接擋', () => {
    expect(checkFacts('這是注定的,逃不過。', plan.briefFacts, plan.vocab).unsupported).toEqual(['標籤:注定', '標籤:逃不過']);
  });
});

describe('標籤與流程化用詞(Z2b 核對回饋、Z2c)', () => {
  it('兩個標籤緊接著時併成一個;把連動寫成事件流程的說法擋下', () => {
    expect(mergeLabels('**化忌的低階表現**：**吃力的地方**：想太多。')).toBe('**化忌的低階表現／吃力的地方**：想太多。');
    expect(checkFacts('命宮先啟動財帛宮,再啟動官祿宮。', plan.briefFacts, plan.vocab).unsupported).toEqual(['標籤:流程化']);
  });
});

import type { IFunctionalAstrolabe } from 'iztro/lib/astro/FunctionalAstrolabe';
import type { Fact, PaidItem, ReadingChapter } from '@/lib/ai/twoStage/types';
import { GOD12_NOTES, GOD12_SETS, PALACE_ORDER, STAR_NOTES, type PalaceKey } from './stars';
import { SHADOW_STARS } from './shadowStars';
import type { ZiweiDeepFacts, ZiweiFact, ZiweiFactCategory } from './deep';

/**
 * 紫微深度報告的章節(卡 Z2b):以讀者會問的人生問題為軸,不以技法為軸。
 * 每章的 facts = 「這個問題相關的宮位 × 本命各類 fact」再加上運限類 fact 的交叉集合,全由程式挑(可測、同盤同結果)。
 * 行動清單(summary)在其他章寫完後才產生;名詞小辭典由程式依報告實際用到的術語附上,不經模型。
 */

/** 以宮位為主角的本命 fact 類別(fact.palaces[0] = 主角宮)。 */
const NATAL_BY_PALACE: ZiweiFactCategory[] = ['reading', 'surround', 'flying', 'jia', 'sha_cluster', 'shadow'];
/** 主軸判定(〇章算好)在每一章都附上,各章與主軸一致、可以引用。 */
const AXIS: ZiweiFactCategory[] = ['axis'];
/** 運限四化:落點(palaces[0])在本章宮位時一併給。 */
const SCOPE_MUTAGENS: ZiweiFactCategory[] = ['decadal_mutagen', 'yearly_mutagen'];

interface ChapterSpec {
  id: string;
  title: string;
  question: string;
  guide: string;
  length: [number, number];
  /** 本章主角宮位(本命各類 fact 依此挑) */
  palaces: PalaceKey[];
  /** 不論宮位、整類都給的 fact 類別 */
  whole: ZiweiFactCategory[];
  /** 是否附上落在本章宮位的大限／流年四化 */
  scopeMutagens: boolean;
  /** 另外附上哪些宮的逐宮斷語(運限章用:讓模型知道運限落到的那一格本身是什麼星) */
  readingOf?: (deep: ZiweiDeepFacts) => string[];
  /** 另外附上的 fact(運限章的運限化忌低階/高階、主軸章的煞忌密集區低階/高階) */
  extra?: (deep: ZiweiDeepFacts) => ZiweiFact[];
  kind?: 'lead' | 'normal' | 'summary';
  requiredSections?: string[];
  itemsNeedStrength?: string[];
  /** 十二宮連動 facts(Z2c):id 以這些字串開頭的一併給(六線 line:、立太極 taiji:、忌沖 ji_chong:…) */
  links?: string[];
}

/** 主軸章最後一段的固定標題(產品宗旨 2026-11-29)。 */
export const AXIS_CLOSING = '最大的優勢與最吃力的地方';

/** 落在某些宮的 shadow(煞星、化忌、落陷、負面組合)。 */
const shadowsIn = (deep: ZiweiDeepFacts, palaces: string[]) =>
  deep.facts.filter((f) => f.category === 'shadow' && palaces.includes(f.palaces[0]));

/** 十年節奏章列到哪一段大限為止(起始虛歲上限):76 起的那段到 85 歲;更晚的大限對讀者沒有意義(Z2b 核對回饋)。 */
export const MAX_TIMELINE_START_AGE = 76;

/** 運限 fact 落到的本命宮(依 fact 順序、去重)。 */
const palacesOf = (deep: ZiweiDeepFacts, pred: (f: ZiweiFact) => boolean) => [
  ...new Set(deep.facts.filter(pred).map((f) => f.palaces[0]).filter(Boolean)),
];

const GUIDE_LIFE = '把相關的星、宮、四化合起來回答本章的問題,不要一條事實寫一段;結論要和「〇、這張盤的主軸」一致,可以直接引用它。';

function specs(bodyPalace: PalaceKey, lunarYear: number): ChapterSpec[] {
  const self: PalaceKey[] = bodyPalace === '命宮' || bodyPalace === '福德' ? ['命宮', '福德'] : ['命宮', '福德', bodyPalace];
  return [
    {
      id: 'axis', title: '〇、這張盤的主軸', question: '這張盤的人生結構是什麼?推動力在哪、衝突從哪來、卡點怎麼流動?',
      guide:
        `先給整體結構,再談細節,不可反過來。依序寫四小段:① 人生推動力的主戰場(照事實的主戰場宮組寫,不得自己另挑宮);② 衝突主要來自內在還是外在,兩邊怎麼互動(照事實的衝突來源與化忌飛向);③ 化忌真正的作用是阻礙、逼迫還是修正,它怎麼流動、在什麼條件下被引動(照化忌流向);④ 煞忌密集區:逐一寫是固定存在還是運限引動、內耗型還是事件型、原生命題還是運限引動,沒有就說「盤面不支持」。接著用一句話總結這個人的人生結構。最後一個小節標題固定為「### ${AXIS_CLOSING}」:寫這張盤最大的優勢(指名星與宮)、最吃力的地方(指名星與宮),以及兩者怎麼搭配著用。主結論只能由主星落宮、四化(生年、大限、流年、流月)與三方四正得出;雜曜只能加減分,不得推翻主結論。`,
      length: [1500, 2500], palaces: [], whole: ['axis', 'sha_cluster'], scopeMutagens: false, kind: 'lead',
      requiredSections: [AXIS_CLOSING],
      // 主軸用六條軸線與命宮、福德的忌沖／轉忌判斷主戰場與衝突軸
      links: ['line:', 'ji_chong:命宮', 'ji_chong:福德', 'zhuanji:命宮', 'zhuanji:福德'],
      readingOf: (d) => d.facts.find((f) => f.id === 'axis:主戰場')?.palaces ?? [],
      // 煞忌密集區裡的煞星與化忌,帶上知識表的低階/高階
      extra: (d) => shadowsIn(d, d.facts.filter((f) => f.category === 'sha_cluster').flatMap((f) => f.palaces)),
    },
    {
      id: 'self', title: '一、你是怎樣的人', question: '我是怎樣的人?我的天賦、盲點與內在矛盾是什麼?',
      guide: `${GUIDE_LIFE}本章同時是後面各章的基礎:寫清楚核心性格、天賦、盲點,以及兩股相反力量如何在同一個人身上拉扯。格局只寫事實列出的。`,
      length: [1800, 3000], palaces: self, whole: ['body', 'pattern'], scopeMutagens: false,
    },
    {
      id: 'love', title: '二、感情與婚姻', question: '我需要什麼樣的關係?容易卡在哪裡?怎麼相處比較好?',
      guide: `${GUIDE_LIFE}分三小段:你需要的關係型態、容易卡住的地方、適合的相處方式。`,
      length: [1500, 2500], palaces: ['夫妻', '福德', '子女', '遷移'], whole: [], scopeMutagens: true,
      // 夫官一體兩面 + 以夫妻宮立太極看配偶 + 夫妻宮的忌沖與祿忌
      links: ['line:夫官', 'taiji:夫妻:', 'ji_chong:夫妻', 'luji_same:夫妻'],
    },
    {
      id: 'career', title: '三、事業與適合的工作型態', question: '我適合怎麼工作、適合什麼角色、不適合什麼環境?',
      guide: `${GUIDE_LIFE}寫:適合的工作方式、適合的角色、不適合的環境;可以引用第一章的盲點。不點名具體公司或保證收入。`,
      length: [1500, 2500], palaces: ['官祿', '命宮', '財帛', '遷移'], whole: [], scopeMutagens: true,
      links: ['line:夫官', 'line:命遷', 'ji_chong:官祿'],
    },
    {
      id: 'money', title: '四、錢:怎麼賺、怎麼守、怎麼漏', question: '我的錢從哪裡來、怎麼守得住、容易從哪裡漏掉?',
      guide: `${GUIDE_LIFE}只談金錢習慣與型態,不給投資標的、報酬或買賣建議。`,
      length: [1500, 2500], palaces: ['財帛', '田宅', '福德'], whole: [], scopeMutagens: true,
      links: ['line:財福', 'line:子田', 'ji_chong:財帛', 'ji_chong:田宅', 'luji_same:田宅'],
    },
    {
      id: 'wellbeing', title: '五、身心照顧', question: '我的身心容易在哪裡累積壓力?生活節奏要注意什麼?',
      guide: `${GUIDE_LIFE}只談作息、壓力型態與生活節奏;不寫任何具體身體部位或病名(事實裡有也不寫);有不適請就醫。`,
      length: [1200, 2000], palaces: ['疾厄', '福德', '命宮'], whole: [], scopeMutagens: false,
      links: ['line:父疾', 'ji_chong:疾厄'],
    },
    {
      id: 'people', title: '六、家人與人際', question: '我和父母、手足、朋友、貴人各是怎樣的互動?',
      guide: `${GUIDE_LIFE}依父母、手足、朋友與合作夥伴分小段;貴人從事實裡的吉星與四化看。`,
      length: [1500, 2500], palaces: ['父母', '兄弟', '僕役'], whole: [], scopeMutagens: true,
      // 以父母、子女、兄弟宮立太極看家人本身
      links: ['line:兄友', 'line:父疾', 'taiji:父母:', 'taiji:子女:', 'taiji:兄弟:'],
    },
    {
      id: 'decades', title: '七、人生的十年節奏', question: '我人生每十年的主題是什麼?現在這十年要怎麼走?',
      guide: '已經走過的大限寫成「回頭對照」:幾歲到幾歲、西元哪幾年、那十年的主題,讓讀者對照自己的經歷(用「多半」「常見」的語氣,不斷言發生過什麼事)。現在這個大限寫得最深;下一個大限寫準備方向;更遠的大限各一兩句即可。每一段大限的四化都要寫到,化忌不可省略(用〔劣勢〕〔應對〕的寫法),不要只報祿權科。年份與歲數只能照抄事實。',
      length: [2000, 3000], palaces: [], whole: ['decadal', 'decadal_mutagen', 'decadal_timeline', 'mutagen_stack'], scopeMutagens: false,
      // 目前大限命宮與大限四化落到的宮,附上它們本身的星曜斷語
      readingOf: (d) => palacesOf(d, (f) => f.category === 'decadal' || f.category === 'decadal_mutagen'),
      extra: (d) => d.facts.filter((f) => f.category === 'shadow' && f.scope === 'decadal'),
    },
    {
      id: 'year', title: `八、農曆 ${lunarYear} 年`, question: '今年的主題是什麼?最該做與最該避開的事是什麼?',
      guide: '先寫今年的主題,再寫四化牽動了哪些生活領域,最後各列三件「最該做」與「最該避開」,每件都寫出依據。',
      length: [1500, 2500], palaces: [], whole: ['yearly', 'yearly_mutagen', 'yearly_overlay', 'mutagen_stack'], scopeMutagens: false,
      readingOf: (d) => palacesOf(d, (f) => f.category === 'yearly' || f.category === 'yearly_mutagen'),
      extra: (d) => d.facts.filter((f) => f.category === 'shadow' && f.scope === 'yearly'),
    },
    {
      id: 'months', title: '九、逐月行事曆', question: '今年每個月適合做什麼、要留意什麼?',
      guide: '每個流月一小節,小節標題用「### 農曆N月」(閏月寫「### 閏N月上半」或「### 閏N月下半」),依事實的順序;每小節 200–300 字,用同一套標準逐月比較:這個月的焦點落在哪一格、四化牽動哪些生活領域、可以怎麼安排;化祿或化忌進入當月焦點的三方四正時,寫清楚它在結構上牽動什麼,不要寫成好月、壞月。事實缺的月份直接說明。',
      length: [2400, 4000], palaces: [], whole: ['monthly'], scopeMutagens: false,
    },
    {
      id: 'actions', title: '十、給你的行動清單', question: '讀完之後,我具體可以做哪幾件事?',
      guide: '分四個小節,標題一字不改:「### 必修的課題」「### 可以調整的做法」「### 不值得硬拚的事」「### 可以借力的方向」;每小節 1–3 件,用條列(- 開頭),每件寫成一個具體動作或判斷,後面括號標明依據哪一章與哪個星或宮。「必修的課題」每一項(可以在該項底下的縮排段落)都要放一個標記〔優勢:宮名星名〕,寫用哪個優勢來修這門課,例如〔優勢:官祿宮天機〕;那顆星必須真的在那一宮。「可以借力的方向」至少一件來自某顆煞星或化忌的高階運用(盤上有的話)。只能收前面各章已寫過的內容,不新增論斷。',
      length: [800, 1500], palaces: [], whole: [], scopeMutagens: false, kind: 'summary',
      requiredSections: ['必修的課題', '可以調整的做法', '不值得硬拚的事', '可以借力的方向'],
      itemsNeedStrength: ['必修的課題'],
    },
  ];
}

/** 飛星派的推論在值前標【飛星派】,讓模型分開陳述、不和三合派的推演串成同一條因果鏈(Z2c)。 */
const toFact = (f: ZiweiFact): Fact => ({ id: f.id, value: f.school === '飛星派' ? `【飛星派】${f.text}` : f.text });

/** 一章的 facts:主角宮的本命各類 fact(依 deep.facts 原順序)+ 整類 fact + 落在主角宮的運限四化。 */
export function selectChapterFacts(
  deep: ZiweiDeepFacts,
  spec: Pick<ChapterSpec, 'palaces' | 'whole' | 'scopeMutagens' | 'readingOf' | 'extra' | 'links'>,
): ZiweiFact[] {
  const set = new Set<string>(spec.palaces);
  const readings = new Set<string>(spec.readingOf?.(deep) ?? []);
  const extra = new Set((spec.extra?.(deep) ?? []).map((f) => f.id));
  const links = spec.links ?? [];
  return deep.facts.filter(
    (f) =>
      extra.has(f.id) ||
      links.some((l) => f.id.startsWith(l)) ||
      AXIS.includes(f.category) ||
      (spec.whole.includes(f.category) &&
        !(f.category === 'decadal_timeline' && Number(String(f.detail.ageRange).split('-')[0]) > MAX_TIMELINE_START_AGE)) ||
      (NATAL_BY_PALACE.includes(f.category) && set.has(f.palaces[0])) ||
      (f.category === 'reading' && readings.has(f.palaces[0])) ||
      (spec.scopeMutagens && SCOPE_MUTAGENS.includes(f.category) && set.has(f.palaces[0])),
  );
}

/** 深度報告十章。行動清單的 facts = 鉤子類 fact + 身宮(其餘依據是前九章的成品)。 */
export function deepChapters(deep: ZiweiDeepFacts): ReadingChapter[] {
  const body = deep.facts.find((f) => f.id === 'body:身宮');
  const bodyPalace = (body?.palaces[0] ?? '命宮') as PalaceKey;
  return specs(bodyPalace, deep.lunarYear)
    .map((s): ReadingChapter => {
      const facts =
        s.kind === 'summary'
          ? deep.facts.filter((f) => f.hook || f.id === 'body:身宮' || f.category === 'axis' || f.category === 'shadow')
          : selectChapterFacts(deep, s);
      return {
        id: s.id,
        title: s.title,
        question: s.question,
        guide: s.guide,
        kind: s.kind ?? 'normal',
        length: s.length,
        requiredSections: s.requiredSections,
        itemsNeedStrength: s.itemsNeedStrength,
        facts: facts.map(toFact),
      };
    })
    .filter((c) => c.facts.length > 0);
}

const pn = (n: string) => (n.endsWith('宮') ? n : `${n}宮`);

/**
 * 簡批下方「深度報告還會寫到」:一章一項,寫讀者會得到什麼,附這張盤自己的依據(星名、年齡);
 * 不寫技法名與筆數(三方四正、暗合、幾宮吉多…對讀者沒有意義)。每項的 factIds = 該章 facts。
 */
export function paidListFromChapters(chapters: ReadingChapter[], deep: ZiweiDeepFacts): PaidItem[] {
  const fact = (id: string) => deep.facts.find((f) => f.id === id);
  const starsOf = (palace: string) => fact(`reading:${palace}`)?.stars.slice(0, 2).join('、') ?? '';
  const firstPattern = deep.facts.find((f) => f.category === 'pattern' && f.tone === 'favorable');
  const dec = fact('decadal:命宮');
  const decEnd = dec && !dec.detail.childhood ? Number(String(dec.detail.ageRange).split('-')[1]) : NaN;
  const next = deep.facts.find(
    (f) => f.category === 'decadal_timeline' && Number(String(f.detail.ageRange).split('-')[0]) === decEnd + 1,
  );
  const lines: Record<string, string> = {
    axis: '這張盤的主軸：你人生的推動力集中在哪裡、衝突從內在還是外在來、卡住的地方怎麼流動',
    self: `你是怎樣的人：核心性格、天賦、盲點與內在矛盾${firstPattern ? `，以及「${firstPattern.id.slice('pattern:'.length)}」這股助力該怎麼用` : ''}`,
    love: `感情與婚姻：你需要的關係型態、容易卡住的地方，和適合你的相處方式${starsOf('夫妻') ? `（從你感情位置的${starsOf('夫妻')}看）` : ''}`,
    career: `事業：適合你的工作方式與角色、要避開的環境${starsOf('官祿') ? `（從你事業位置的${starsOf('官祿')}看）` : ''}`,
    money: `錢：你怎麼賺、怎麼守、容易從哪裡漏${starsOf('財帛') ? `（從你財務位置的${starsOf('財帛')}看）` : ''}`,
    wellbeing: '身心照顧：壓力容易累積在哪裡、生活節奏要怎麼調',
    people: '家人與人際：和父母、手足、朋友、貴人各自的相處方式',
    decades:
      dec && !dec.detail.childhood
        ? `人生的十年節奏：每十年的主題，現在 ${dec.detail.ageRange} 歲這十年怎麼走${next ? `，以及 ${next.detail.ageRange} 歲那十年要先準備什麼` : ''}`
        : '人生的十年節奏：每十年的主題與現在這段要怎麼走',
    year: `農曆 ${deep.lunarYear} 年：今年的主題、牽動的生活領域，以及最該做與最該避開的事`,
    months: `逐月行事曆：農曆 ${deep.lunarYear} 年每個月的焦點與可以怎麼安排`,
    actions: '給你的行動清單：必修的課題、可以調整的做法、不值得硬拚的事、可以借力的方向',
  };
  return chapters.map((c) => ({ text: lines[c.id] ?? c.title, factIds: c.facts.map((f) => f.id) }));
}

/** 宮名(帶「宮」)→ 可說成「在這一宮」的星:主星、輔星;空宮另加借自對宮的主星。事實核對的宮星對照用。 */
export function palaceLayout(astro: IFunctionalAstrolabe): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  astro.palaces.forEach((p, i) => {
    const own = [...p.majorStars, ...p.minorStars].map((s) => String(s.name));
    const borrowed = p.majorStars.length === 0 ? astro.palaces[(i + 6) % 12].majorStars.map((s) => String(s.name)) : [];
    out[pn(String(p.name))] = [...own, ...borrowed];
  });
  return out;
}

/** 名詞小辭典(白話,一兩句,全形標點)。報告裡出現哪個詞才附哪個;同一份定義也寫進每章提示詞,讓各章說法一致。 */
export const ZIWEI_GLOSSARY: Record<string, string> = {
  命盤: '依出生年月日時排出的一張圖，分成十二格，每格代表人生的一個領域。',
  宮位: '命盤上的十二格，各代表一個人生領域，例如感情、工作、錢。',
  命宮: '代表你自己：個性、慣用的做事方式，以及別人先認識的那一面。',
  身宮: '代表你實際投入心力、越活越看重的領域；落在哪一格，那件事就是你後天的重心。',
  身主: '命盤上代表後天行動力的一顆星；它是一顆星，不是一個宮位。',
  兄弟宮: '代表兄弟姊妹與同輩之間的往來。',
  夫妻宮: '代表感情、伴侶與親密關係的相處方式。',
  子女宮: '代表子女、晚輩，以及你照顧別人、投入心血養成一件事的方式。',
  財帛宮: '代表賺錢與用錢的方式。',
  疾厄宮: '代表身體與壓力的傾向；只看生活上要留意的方向，不是醫療判斷。',
  遷移宮: '代表外出、在外面的表現，以及和外界打交道的方式。',
  僕役宮: '代表朋友、同事、合作夥伴等人際網絡。',
  官祿宮: '代表工作、事業與做事的方式。',
  田宅宮: '代表家、居住環境與家庭氣氛。',
  福德宮: '代表內心、精神生活、興趣，以及什麼能讓你真正滿足。',
  父母宮: '代表父母、長輩、上司，以及你和規矩、權威的關係。',
  主星: '紫微斗數裡最重要的十四顆星，決定一格的基本個性。',
  無主星: '這一格沒有主星，通常借正對面那一格的主星來看。',
  對宮: '命盤上正對面的那一格，和本格互相影響最深。',
  三方四正: '看一格時，連同正對面的一格，以及和它相隔四格的兩格一起看，合起來才是完整的樣子。',
  三合: '命盤上彼此相隔四格的三格，像三角形一樣互相支援。',
  暗合: '命盤上兩格之間不明顯的連結，影響比較隱微。',
  相夾: '一格的左右兩邊各有一顆成對的星，像被兩側夾住，會受這兩顆星的氣氛影響。',
  四化: '化祿、化權、化科、化忌四種變化，是讓星「動起來」的關鍵。',
  生年四化: '出生那一年就帶著的四化，影響一輩子。',
  化祿: '四化之一，代表順利、資源與好處容易進來。',
  化權: '四化之一，代表想主導、想做主，也容易被推去扛責任。',
  化科: '四化之一，代表條理、名聲，以及事情比較容易說清楚、被理解。',
  化忌: '四化之一，代表在意、執著、容易卡住的地方；是需要多花心思經營的課題，不是壞事一定會發生。',
  自化: '一格飛出的四化又落回自己這一格，代表這件事的起伏多半發生在這個領域本身。',
  宮干四化: '每一格都有自己的天干，依天干飛出四化到別格，看這個領域的影響會帶到哪裡。',
  飛化: '同「宮干四化」：一格代表的那件事，把影響帶到另一格代表的領域。',
  廟: '星的狀態等級中最好的一級，優點最能發揮。',
  旺: '星的狀態很好的一級，優點容易發揮。',
  陷: '星的狀態最弱的一級，優點較難發揮，短處要多留意。',
  吉星: '帶來助力、貴人與順利的輔助星。',
  煞星: '帶來衝勁、也帶來摩擦的輔助星，代表要留意的課題。',
  格局: '幾顆星照特定位置排列時，古書給的名稱與含意。',
  干支: '古代記年月的方法（例如丁亥、丙午）；本報告盡量改用歲數與西元年份。',
  大限: '人生以十年為一段的運勢，每段由不同的一格當主角。',
  大限命宮: '這十年被當成主角的那一格，代表這十年主要在學的課題。',
  流年: '某一年的運勢，這一年由某一格當主角。',
  流年命宮: '這一年被當成主角的那一格，代表這一年的焦點。',
  流月: '某一個農曆月的運勢。',
  流月命宮: '這個農曆月被當成焦點的那一格。',
  五行局: '依出生資料算出的五行類別，決定大限從幾歲開始。',
  主戰場: '人生推動力最集中的一組宮位：一格加上它的三方四正，主星與四化在這裡最密集。',
  煞忌密集區: '煞星與化忌聚在同一格的地方，代表這個領域比較容易耗神或出狀況，需要特別經營。',
  內耗型: '煞忌落在代表自己內心的格子（命宮、福德宮、身宮），多半表現為心裡反覆拉扯。',
  事件型: '煞忌落在代表外在事務的格子，多半表現為具體的事情或人際狀況。',
  原生命題: '出生就帶著的課題，不靠運限觸發，一輩子都在。',
  運限引動: '平時不明顯，到了某個大限或某一年被運限的化忌碰到才浮上來。',
  疊: '兩層的同一種四化落在同一格，力量疊加。',
  沖: '四化落在某一格的正對面，從對面牽動那一格。',
  雜曜: '主星與六吉六煞以外的小星，只能替主結論加減分，不能推翻主結論。',
  神煞: '依年份或宮位排出的一組組小神（例如長生十二神），用來看氣質與時機，不單獨下結論。',
  運限宮位: '命盤上的同一格，在某個大限或某一年會被當成另一個角色來看；例如本命夫妻宮在某十年被當成大限命宮。',
  低階表現: '沒意識到、被一股力量帶著走時的樣子。',
  高階運用: '看清楚這股力量之後，刻意把它用在對的地方。',
  虛歲: '傳統算法的年齡：出生就算一歲，之後每過一個農曆新年加一歲，通常比實際年齡多一到兩歲。',
};

/**
 * 雜曜在本盤的加權方向(本站約定,依 stars.ts 的分類):只加減分、不推翻主結論。
 * 幸運、封賞、矜貴、才藝類=加分;孤傲、健康類=減分;思想、精神、交際類=看搭配。
 */
const MINOR_WEIGHT: Record<string, string> = {
  幸運類: '加分', 封賞類: '加分', 矜貴類: '加分', 才藝類: '加分',
  孤傲類: '減分', 健康類: '減分',
  思想類: '看搭配', 精神類: '看搭配', 交際類: '看搭配',
};

/** 附錄「這張盤的雜曜與神煞一覽」:程式列出全部雜曜(含一句白話與加權方向)與每宮的四組十二神;不經模型。 */
export function minorStarsAppendix(astro: IFunctionalAstrolabe): string {
  const lines = [
    '## 附：這張盤的雜曜與神煞一覽',
    '',
    '雜曜與神煞只替主結論加分或減分，不推翻主結論；下面是這張盤上全部的雜曜與神煞，各一句白話。煞星另列低階表現與高階運用。',
    '',
    '### 六煞（低階表現／高階運用）',
  ];
  let shaCount = 0;
  for (const name of PALACE_ORDER) {
    const p = astro.palaces.find((x) => String(x.name) === name);
    for (const s of p?.minorStars ?? []) {
      const e = SHADOW_STARS[String(s.name)];
      if (!e) continue;
      shaCount++;
      lines.push(`- **${s.name}**（${name.endsWith('宮') ? name : `${name}宮`}）：${e.nature}低階表現：${e.low}高階運用：${e.high}`);
    }
  }
  if (!shaCount) lines.push('- 這張盤沒有六煞。');
  lines.push('');
  for (const name of PALACE_ORDER) {
    const p = astro.palaces.find((x) => String(x.name) === name);
    if (!p) continue;
    const minors = p.adjectiveStars
      .map((s) => String(s.name))
      .map((n) => {
        const note = STAR_NOTES[n];
        return note ? `${n}（${note.note}；${MINOR_WEIGHT[note.group] ?? '看搭配'}）` : `${n}`;
      });
    const gods = GOD12_SETS.map(([field, label]) => {
      const g = String(p[field] ?? '');
      const note = GOD12_NOTES[field][g];
      return g ? `${label}「${g}」${note ? `：${note}` : ''}` : '';
    }).filter(Boolean);
    lines.push(`### ${name.endsWith('宮') ? name : `${name}宮`}`);
    lines.push(`- 雜曜：${minors.length ? minors.join('、') : '無'}`);
    lines.push(`- 神煞：${gods.join('；')}`);
    lines.push('');
  }
  return lines.join('\n').trimEnd();
}

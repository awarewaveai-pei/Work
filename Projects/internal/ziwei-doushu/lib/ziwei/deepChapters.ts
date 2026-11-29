import type { IFunctionalAstrolabe } from 'iztro/lib/astro/FunctionalAstrolabe';
import type { Fact, PaidItem, ReadingChapter } from '@/lib/ai/twoStage/types';
import type { PalaceKey } from './stars';
import type { ZiweiDeepFacts, ZiweiFact, ZiweiFactCategory } from './deep';

/**
 * 紫微深度報告的章節(卡 Z2b):以讀者會問的人生問題為軸,不以技法為軸。
 * 每章的 facts = 「這個問題相關的宮位 × 本命各類 fact」再加上運限類 fact 的交叉集合,全由程式挑(可測、同盤同結果)。
 * 行動清單(summary)在其他章寫完後才產生;名詞小辭典由程式依報告實際用到的術語附上,不經模型。
 */

/** 以宮位為主角的本命 fact 類別(fact.palaces[0] = 主角宮)。 */
const NATAL_BY_PALACE: ZiweiFactCategory[] = ['reading', 'surround', 'flying', 'jia'];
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
  kind?: 'normal' | 'summary';
}

/** 十年節奏章列到哪一段大限為止(起始虛歲上限):76 起的那段到 85 歲;更晚的大限對讀者沒有意義(Z2b 核對回饋)。 */
export const MAX_TIMELINE_START_AGE = 76;

/** 運限 fact 落到的本命宮(依 fact 順序、去重)。 */
const palacesOf = (deep: ZiweiDeepFacts, pred: (f: ZiweiFact) => boolean) => [
  ...new Set(deep.facts.filter(pred).map((f) => f.palaces[0]).filter(Boolean)),
];

const GUIDE_LIFE = '把相關的星、宮、四化合起來回答本章的問題,不要一條事實寫一段。';

function specs(bodyPalace: PalaceKey, lunarYear: number): ChapterSpec[] {
  const self: PalaceKey[] = bodyPalace === '命宮' || bodyPalace === '福德' ? ['命宮', '福德'] : ['命宮', '福德', bodyPalace];
  return [
    {
      id: 'self', title: '一、你是怎樣的人', question: '我是怎樣的人?我的天賦、盲點與內在矛盾是什麼?',
      guide: `${GUIDE_LIFE}本章同時是後面各章的基礎:寫清楚核心性格、天賦、盲點,以及兩股相反力量如何在同一個人身上拉扯。格局只寫事實列出的。`,
      length: [1800, 3000], palaces: self, whole: ['body', 'pattern'], scopeMutagens: false,
    },
    {
      id: 'love', title: '二、感情與婚姻', question: '我需要什麼樣的關係?容易卡在哪裡?怎麼相處比較好?',
      guide: `${GUIDE_LIFE}分三小段:你需要的關係型態、容易卡住的地方、適合的相處方式。`,
      length: [1500, 2500], palaces: ['夫妻', '福德', '子女', '遷移'], whole: [], scopeMutagens: true,
    },
    {
      id: 'career', title: '三、事業與適合的工作型態', question: '我適合怎麼工作、適合什麼角色、不適合什麼環境?',
      guide: `${GUIDE_LIFE}寫:適合的工作方式、適合的角色、不適合的環境;可以引用第一章的盲點。不點名具體公司或保證收入。`,
      length: [1500, 2500], palaces: ['官祿', '命宮', '財帛', '遷移'], whole: [], scopeMutagens: true,
    },
    {
      id: 'money', title: '四、錢:怎麼賺、怎麼守、怎麼漏', question: '我的錢從哪裡來、怎麼守得住、容易從哪裡漏掉?',
      guide: `${GUIDE_LIFE}只談金錢習慣與型態,不給投資標的、報酬或買賣建議。`,
      length: [1500, 2500], palaces: ['財帛', '田宅', '福德'], whole: [], scopeMutagens: true,
    },
    {
      id: 'wellbeing', title: '五、身心照顧', question: '我的身心容易在哪裡累積壓力?生活節奏要注意什麼?',
      guide: `${GUIDE_LIFE}只談作息、壓力型態與生活節奏;事實裡提到的身體部位只能寫成「可多留意」,不得寫成會得某種病;有不適請就醫。`,
      length: [1200, 2000], palaces: ['疾厄', '福德', '命宮'], whole: [], scopeMutagens: false,
    },
    {
      id: 'people', title: '六、家人與人際', question: '我和父母、手足、朋友、貴人各是怎樣的互動?',
      guide: `${GUIDE_LIFE}依父母、手足、朋友與合作夥伴分小段;貴人從事實裡的吉星與四化看。`,
      length: [1500, 2500], palaces: ['父母', '兄弟', '僕役'], whole: [], scopeMutagens: true,
    },
    {
      id: 'decades', title: '七、人生的十年節奏', question: '我人生每十年的主題是什麼?現在這十年要怎麼走?',
      guide: '已經走過的大限寫成「回頭對照」:幾歲到幾歲、西元哪幾年、那十年的主題,讓讀者對照自己的經歷(用「多半」「常見」的語氣,不斷言發生過什麼事)。現在這個大限寫得最深;下一個大限寫準備方向;更遠的大限各一兩句即可。年份與歲數只能照抄事實。',
      length: [2000, 3000], palaces: [], whole: ['decadal', 'decadal_mutagen', 'decadal_timeline', 'mutagen_stack'], scopeMutagens: false,
      // 目前大限命宮與大限四化落到的宮,附上它們本身的星曜斷語
      readingOf: (d) => palacesOf(d, (f) => f.category === 'decadal' || f.category === 'decadal_mutagen'),
    },
    {
      id: 'year', title: `八、農曆 ${lunarYear} 年`, question: '今年的主題是什麼?最該做與最該避開的事是什麼?',
      guide: '先寫今年的主題,再寫四化牽動了哪些生活領域,最後各列三件「最該做」與「最該避開」,每件都寫出依據。',
      length: [1500, 2500], palaces: [], whole: ['yearly', 'yearly_mutagen', 'yearly_overlay', 'mutagen_stack'], scopeMutagens: false,
      readingOf: (d) => palacesOf(d, (f) => f.category === 'yearly' || f.category === 'yearly_mutagen'),
    },
    {
      id: 'months', title: '九、逐月行事曆', question: '今年每個月適合做什麼、要留意什麼?',
      guide: '每個流月一小節,小節標題用「### 農曆N月」(閏月寫「### 閏N月上半」或「### 閏N月下半」),依事實的順序;每小節 200–300 字,寫這個月的重心、適合做的事、要留意的事;有標記的月份把原因寫清楚。',
      length: [2400, 4000], palaces: [], whole: ['monthly'], scopeMutagens: false,
    },
    {
      id: 'actions', title: '十、給你的行動清單', question: '讀完之後,我具體可以做哪幾件事?',
      guide: '把前面各章最重要的事收成 5–8 件具體可做的事,用編號清單;每件寫成一個動作(何時、做什麼),後面括號標明依據哪一章與哪個星或宮。只能收前面各章已寫過的內容,不新增論斷。',
      length: [800, 1500], palaces: [], whole: [], scopeMutagens: false, kind: 'summary',
    },
  ];
}

const toFact = (f: ZiweiFact): Fact => ({ id: f.id, value: f.text });

/** 一章的 facts:主角宮的本命各類 fact(依 deep.facts 原順序)+ 整類 fact + 落在主角宮的運限四化。 */
export function selectChapterFacts(
  deep: ZiweiDeepFacts,
  spec: Pick<ChapterSpec, 'palaces' | 'whole' | 'scopeMutagens' | 'readingOf'>,
): ZiweiFact[] {
  const set = new Set<string>(spec.palaces);
  const readings = new Set<string>(spec.readingOf?.(deep) ?? []);
  return deep.facts.filter(
    (f) =>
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
        s.kind === 'summary' ? deep.facts.filter((f) => f.hook || f.id === 'body:身宮') : selectChapterFacts(deep, s);
      return {
        id: s.id,
        title: s.title,
        question: s.question,
        guide: s.guide,
        kind: s.kind ?? 'normal',
        length: s.length,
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
    year: `農曆 ${deep.lunarYear} 年：今年的主題、最該做與最該避開的事`,
    months: `逐月行事曆：農曆 ${deep.lunarYear} 年每個月適合做什麼、要留意什麼`,
    actions: '給你的行動清單：把整份報告收成 5–8 件具體可做的事',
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
  虛歲: '傳統算法的年齡：出生就算一歲，之後每過一個農曆新年加一歲，通常比實際年齡多一到兩歲。',
};

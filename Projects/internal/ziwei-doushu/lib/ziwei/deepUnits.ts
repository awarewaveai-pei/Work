import type { IFunctionalAstrolabe } from 'iztro/lib/astro/FunctionalAstrolabe';
import type { Fact, PaidItem, ReportUnit, SlotSpec, UnitSlot } from '@/lib/ai/twoStage/types';
import { GOD12_NOTES, GOD12_SETS, PALACE_ORDER, STAR_NOTES, type PalaceKey } from './stars';
import { SHADOW_STARS } from './shadowStars';
import { PALACE_LINES, type ZiweiDeepFacts, type ZiweiFact, type ZiweiFactCategory } from './deep';
import SLOT_FILE from './report-slots.json';

/**
 * 紫微深度報告 = 固定格子(契約 agency-os/handoffs/2026-12-05-ziwei-fixed-slots/CONTRACT.md;操作者 2026-12-05 定案)。
 * 格子清單(key、標題、格式、順序)只在 report-slots.json;WordPress 外掛存同內容副本。
 * 這裡決定「哪幾格一起寫(一次模型呼叫)、各拿哪些 facts、每格怎麼寫」:總論 → 十二宮各一次 → 大運、今年、逐月 → 清單與信。
 * facts 由程式從 Z1 facts 交叉挑選(可測、同盤同結果);雜曜神煞一覽與名詞小辭典由程式產生,不經模型。
 */

export const REPORT_SCHEMA: string = SLOT_FILE.schema;
export const REPORT_SLOTS = SLOT_FILE.slots as SlotSpec[];
/** 十二宮的 key 與宮名,依報告順序 */
export const REPORT_PALACES = SLOT_FILE.palaces as { key: string; name: PalaceKey }[];

const slot = (key: string): SlotSpec => {
  const s = REPORT_SLOTS.find((x) => x.key === key);
  if (!s) throw new Error(`report-slots.json has no slot ${key}`);
  return s;
};

/** 以宮位為主角的本命 fact 類別(fact.palaces[0] = 主角宮)。 */
const NATAL_BY_PALACE: ZiweiFactCategory[] = ['reading', 'surround', 'flying', 'jia', 'sha_cluster', 'shadow'];
/** 主軸判定(總論算好)在每一組都附上,各組與主軸一致、可以引用。 */
const AXIS: ZiweiFactCategory[] = ['axis'];
/** 運限四化:落點(palaces[0])在本組宮位時一併給。 */
const SCOPE_MUTAGENS: ZiweiFactCategory[] = ['decadal_mutagen', 'yearly_mutagen'];

/** 一組格子挑 facts 的規則。 */
interface FactRule {
  /** 主角宮位(本命各類 fact 依此挑) */
  palaces?: string[];
  /** 不論宮位、整類都給的 fact 類別 */
  whole?: ZiweiFactCategory[];
  /** 是否附上落在主角宮的大限／流年四化 */
  scopeMutagens?: boolean;
  /** 另外附上哪些宮的逐宮斷語(運限組用:運限落到的那一格本身是什麼星) */
  readingOf?: (deep: ZiweiDeepFacts) => string[];
  /** 另外附上的 fact */
  extra?: (deep: ZiweiDeepFacts) => ZiweiFact[];
  /** 十二宮連動 facts(Z2c):id 以這些字串開頭的一併給(六線 line:、立太極 taiji:、忌沖 ji_chong:…) */
  links?: string[];
}

/** 十年節奏列到哪一段大限為止(起始虛歲上限):76 起的那段到 85 歲;更晚的大限對讀者沒有意義(Z2b 核對回饋)。 */
export const MAX_TIMELINE_START_AGE = 76;

const timelineFacts = (deep: ZiweiDeepFacts) =>
  deep.facts.filter(
    (f) => f.category === 'decadal_timeline' && Number(String(f.detail.ageRange).split('-')[0]) <= MAX_TIMELINE_START_AGE,
  );

/** 一組的 facts:主角宮的本命各類 fact(依 deep.facts 原順序)+ 整類 fact + 落在主角宮的運限四化 + 主軸。 */
export function selectFacts(deep: ZiweiDeepFacts, rule: FactRule): ZiweiFact[] {
  const set = new Set<string>(rule.palaces ?? []);
  const whole = rule.whole ?? [];
  const readings = new Set<string>(rule.readingOf?.(deep) ?? []);
  const extra = new Set((rule.extra?.(deep) ?? []).map((f) => f.id));
  const links = rule.links ?? [];
  return deep.facts.filter(
    (f) =>
      extra.has(f.id) ||
      links.some((l) => f.id.startsWith(l)) ||
      AXIS.includes(f.category) ||
      (whole.includes(f.category) &&
        !(f.category === 'decadal_timeline' && Number(String(f.detail.ageRange).split('-')[0]) > MAX_TIMELINE_START_AGE)) ||
      (NATAL_BY_PALACE.includes(f.category) && set.has(f.palaces[0])) ||
      (f.category === 'reading' && readings.has(f.palaces[0])) ||
      (rule.scopeMutagens && SCOPE_MUTAGENS.includes(f.category) && set.has(f.palaces[0])),
  );
}

/** 運限 fact 落到的本命宮(依 fact 順序、去重)。 */
const palacesOf = (deep: ZiweiDeepFacts, pred: (f: ZiweiFact) => boolean) => [
  ...new Set(deep.facts.filter(pred).map((f) => f.palaces[0]).filter(Boolean)),
];

/** 十二宮各組讀者的問題(＝報告上的宮標題);宮的特別寫法限制。 */
const PALACE_QUESTION: Record<PalaceKey, [string, string]> = {
  命宮: ['你是怎樣的人？', '核心性格、天賦、盲點,以及兩股相反力量如何在同一個人身上拉扯;格局只寫事實列出的。'],
  福德: ['什麼讓你真正滿足？', '內心、精神生活與興趣;什麼讓你耗神、什麼讓你充電。'],
  夫妻: ['你會有怎樣的感情？', '你需要的關係型態、容易卡住的地方、適合的相處方式。'],
  官祿: ['你適合怎樣的工作？', '適合的工作方式與角色、不適合的環境;不點名具體公司或保證收入。'],
  財帛: ['你的錢怎麼來、怎麼走？', '只談金錢習慣與型態,不給投資標的、報酬或買賣建議。'],
  田宅: ['家和房子，對你是什麼？', '家、居住環境與家庭氣氛;不預告房產得失。'],
  遷移: ['你在外面是什麼樣子？', '在外的表現、和外界打交道的方式、外出與變動。'],
  僕役: ['誰是你的貴人，誰會拖累你？', '朋友、同事、合作夥伴;貴人從吉星與四化看,不先把某類人認定為阻力。'],
  兄弟: ['手足和同輩，幫得上你嗎？', '兄弟姊妹與同輩的往來;不假設讀者有手足。'],
  父母: ['你和長輩、上司的緣分？', '父母、長輩、上司,以及你和規矩、權威的關係。'],
  子女: ['你和孩子、晚輩的緣分？', '子女、晚輩,以及照顧別人、養成一件事的方式;不假設讀者有孩子,不做生育預告。'],
  疾厄: ['身體和情緒，要顧哪裡？', '只談作息、壓力型態與生活節奏;不寫任何具體身體部位或病名(事實裡有也不寫);有不適請就醫。'],
};

const LINE_OF = (p: PalaceKey) => PALACE_LINES.find(([x, y]) => x === p || y === p)![2];
const pn = (n: string) => (n.endsWith('宮') ? n : `${n}宮`);

const CARD = '每張卡片第一行寫「N. **宮名｜一句話標題**」(N 從 1 起),換行後縮排三格寫內文,卡片之間空一行';

/** 各組定義:哪幾格一起寫、每格怎麼寫、挑哪些 facts。 */
function unitDefs(deep: ZiweiDeepFacts): { id: string; title: string; question: string; kind: ReportUnit['kind']; slots: UnitSlot[]; rule: FactRule; facts?: ZiweiFact[] }[] {
  const lunarYear = deep.lunarYear;
  const hasShadow = deep.facts.some((f) => f.category === 'shadow');
  const leap = deep.facts.some((f) => f.category === 'monthly' && f.detail.isLeapMonth);
  const timeline = timelineFacts(deep);
  // 煞忌密集區幾區就幾張卡片;0 區才寫「盤面不支持」(不讓模型用一段話略過有密集區的盤)
  const clusters = deep.facts.filter((f) => f.category === 'sha_cluster').length;
  const u = (key: string, length: [number, number], guide: string, more: Partial<UnitSlot> = {}): UnitSlot => ({ ...slot(key), guide, length, ...more });

  const overview = {
    id: 'overview', title: '命格總論：這張盤在說什麼', question: '這張盤的人生結構是什麼?推動力在哪、衝突從哪來、卡點怎麼流動?', kind: 'lead' as const,
    slots: [
      u('overview.one_line', [40, 90], '一句話說出這張盤的人生結構:推動力在哪、最要練的是什麼。'),
      u('overview.why', [900, 1600], '先給整體結構,再談細節。依序寫四段(不用小標題):① 人生推動力的主戰場(照事實的主戰場宮組寫,不得自己另挑宮);② 衝突主要來自內在還是外在,兩邊怎麼互動(照事實的衝突來源與化忌飛向);③ 化忌真正的作用是阻礙、逼迫還是修正,它怎麼流動、在什麼條件下被引動(照化忌流向);④ 一句話總結這個人的人生結構。'),
      u('overview.strengths', [600, 1100], `三張卡片,寫這張盤最強的三個面向(指名星與宮);${CARD}。每張寫依據,再寫這個優勢可以怎麼用。`),
      u('overview.struggles', [600, 1100], `三張卡片,寫這張盤最吃力的三個面向(指名星與宮);${CARD}。每張用〔劣勢〕與〔應對〕寫,〔應對〕要點名可以補它的優勢(星與宮)。`),
      u('overview.sha_ji', [400, 1500], `依「煞忌密集區」事實,一區一張卡片(共 ${clusters} 張);${CARD}。逐一寫是固定存在還是運限引動、內耗型還是事件型、原生命題還是運限引動,並寫它的低階表現與高階運用。事實裡沒有煞忌密集區時不寫卡片,改寫一段以「盤面不支持」說明為什麼沒有。`, clusters ? { count: clusters } : {}),
    ],
    rule: {
      whole: ['axis', 'sha_cluster', 'pattern', 'body', 'reading', 'shadow'] as ZiweiFactCategory[],
      links: ['line:', 'ji_chong:命宮', 'ji_chong:福德', 'zhuanji:'],
    },
  };

  const palaces = REPORT_PALACES.map(({ key, name }) => {
    const [question, focus] = PALACE_QUESTION[name];
    const hasJia = deep.facts.some((f) => f.category === 'jia' && f.palaces[0] === name);
    // 命盤上點一宮看到的四段「這一宮怎麼讀」(付費頁命盤區;操作者 2026-12-05「加進報告」):每段只讀一種盤面關係
    const read = (r: string, length: [number, number], what: string) =>
      u(`palace.${key}.read.${r}`, length, `${what}寫法:一句說這個關係在你身上怎麼運作(點名星與宮),再一句生活裡可以怎麼用;提到煞星或化忌時寫〔低階:…〕〔高階:…〕。`);
    return {
      id: `palace.${key}`, title: `【${pn(name)}】${question}`, question, kind: 'normal' as const,
      slots: [
        u(`palace.${key}.conclusion`, [150, 300], `先說結論:${pn(name)}代表的領域裡,你是什麼樣子(白話,先不講術語)。本組重點:${focus}`),
        u(`palace.${key}.why`, [500, 900], `為什麼這樣說:點名${pn(name)}的主星、四化、對宮與三方四正,以及相關的連動事實,寫出推演鏈。`),
        u(`palace.${key}.struggle`, [400, 800], `吃力的地方,和怎麼用:用〔劣勢〕與〔應對〕寫,〔應對〕點名可以補它的優勢(星與宮);本組提到的煞星、化忌在這一格寫〔低階:…〕〔高階:…〕。最後用條列(- 開頭)列 1–3 個具體做法。${pn(name)}沒有煞星與化忌時,寫這一格最容易用偏的地方。`),
        read('sfsz', [80, 220], `三方四正:合看${pn(name)}本宮、對宮與兩個三合宮(以本宮為主),兩種步調怎麼並存。`),
        read('liuhe', [40, 130], `六合:${pn(name)}與它地支六合(暗合)的那一宮,兩件事怎麼暗中互相牽動(照六合事實)。`),
        ...(hasJia ? [read('jia', [40, 130], `夾宮:${pn(name)}左右兩個鄰宮的星怎麼一起影響本宮(只寫夾宮事實列出的組合)。`)] : []),
        read('flying', [40, 150], `四化飛出:${pn(name)}的宮干讓哪顆星化祿權科忌、飛入哪一宮,這件事的力氣流向哪裡(照宮干四化事實)。`),
      ],
      rule: {
        palaces: [name],
        whole: name === '命宮' ? (['pattern'] as ZiweiFactCategory[]) : [],
        scopeMutagens: true,
        links: [`line:${LINE_OF(name)}`, `taiji:${name}:`, `ji_chong:${name}`, `zhuanji:${name}`, `luji_same:${name}`],
        // 六合事實的 palaces 是一對,本宮可能在第二位;NATAL_BY_PALACE 只看第一位,所以這裡補
        extra: (d: ZiweiDeepFacts) =>
          d.facts.filter((f) => (f.category === 'body' && (f.palaces[0] === name || name === '命宮')) || (f.category === 'liuhe' && f.palaces.includes(name))),
      },
    };
  });

  const NOW = (what: string) =>
    `${what}:先寫「**可以把握的：一句話**」接依據與做法,再寫「**要留心的：一句話**」用〔劣勢〕與〔應對〕寫;只寫現在這個大限。`;
  const decade = {
    id: 'decade', title: '你的一生大運', question: '我人生每十年的主題是什麼?現在這十年要怎麼走?', kind: 'normal' as const,
    slots: [
      u('decade.timeline', [600, 1600], `每段大限一項(共 ${timeline.length} 項,依事實順序),每項一行,寫成「- 起訖歲數｜西元起訖年｜走到本命哪一宮｜四字的十年名字:這十年在做什麼(一兩句,點名主星或四化)」。歲數與年份照抄事實。已走過的大限寫成回頭對照(用「多半」「常見」,不斷言發生過什麼事)。`, { items: timeline.length }),
      u('decade.now.title', [4, 8], '現在這個大限的名字,和一生大運裡這一段的名字相同;只寫名字(例:承諾重整期),不加標點。'),
      u('decade.now.career', [250, 450], NOW('事業')),
      u('decade.now.wealth', [250, 450], NOW('財富(不給投資標的或買賣建議)')),
      u('decade.now.love', [250, 450], NOW('感情(不假設讀者已有伴侶)')),
      u('decade.now.people', [250, 450], NOW('人和:誰是助力、誰是阻力')),
      u('decade.now.timing', [250, 450], NOW('天時:這十年特別的機會與要留意的變化')),
      u('decade.next', [250, 500], '下一個大限:歲數、西元年、走到本命哪一宮、這十年的四化(化忌不可省略,用〔劣勢〕〔應對〕寫),要先準備什麼。'),
    ],
    rule: {
      whole: ['decadal', 'decadal_mutagen', 'decadal_timeline', 'mutagen_stack'] as ZiweiFactCategory[],
      readingOf: (d: ZiweiDeepFacts) => palacesOf(d, (f) => f.category === 'decadal' || f.category === 'decadal_mutagen'),
      extra: (d: ZiweiDeepFacts) => d.facts.filter((f) => f.category === 'shadow' && f.scope === 'decadal'),
    },
  };

  const year = {
    id: 'year', title: `農曆 ${lunarYear} 年`, question: '今年的主題是什麼?最該把握與最該留心的事是什麼?', kind: 'normal' as const,
    slots: [
      u('year.theme', [300, 600], '今年的主題:流年命宮落在哪一格、今年四化牽動了哪些生活領域。'),
      u('year.grab', [600, 1100], `三張卡片,今年可以把握的三件事;${CARD}。每件寫依據(星、宮、四化)與具體做法。`),
      u('year.watch', [600, 1100], `三張卡片,今年要留心的三件事;${CARD}。每件用〔劣勢〕與〔應對〕寫,〔應對〕點名可以補它的優勢。`),
    ],
    rule: {
      whole: ['yearly', 'yearly_mutagen', 'yearly_overlay', 'mutagen_stack'] as ZiweiFactCategory[],
      readingOf: (d: ZiweiDeepFacts) => palacesOf(d, (f) => f.category === 'yearly' || f.category === 'yearly_mutagen'),
      extra: (d: ZiweiDeepFacts) => d.facts.filter((f) => f.category === 'shadow' && f.scope === 'yearly'),
    },
  };

  const MONTH = '這個月的焦點落在哪一格、四化牽動哪些生活領域、可以怎麼安排;化祿或化忌進入當月焦點的三方四正時,寫清楚它在結構上牽動什麼,不寫成好月、壞月。事實缺這個月就直接說明。';
  const months = {
    id: 'months', title: '逐月', question: `農曆 ${lunarYear} 年每個月適合做什麼、要留意什麼?`, kind: 'normal' as const,
    slots: [
      ...Array.from({ length: 12 }, (_, i) => u(`month.${i + 1}`, [150, 300], `${slot(`month.${i + 1}`).title}:${MONTH}`)),
      ...(leap ? [u('month.leap', [150, 400], `閏月(上半、下半都寫在這一格):${MONTH}`)] : []),
    ],
    rule: { whole: ['monthly'] as ZiweiFactCategory[] },
  };

  const LIST = '條列 1–3 項(- 開頭),每項一個具體動作或判斷,接著寫依據(哪一宮的哪顆星);只能收前面各組已寫過的內容,不新增論斷。';
  const summary = {
    id: 'summary', title: '四張清單與給你的一封信', question: '讀完之後,我具體可以做哪幾件事?', kind: 'summary' as const,
    slots: [
      u('lists.must', [150, 500], `這一生要修的功課:${LIST}每一項(可以在該項底下的縮排段落)都要放一個標記〔優勢:宮名星名〕,寫用哪個優勢來修這門課,例如〔優勢:官祿宮天機〕;那顆星必須真的在那一宮。`, { itemsNeedStrength: true }),
      u('lists.adjust', [150, 450], `可以調整的做法:${LIST}`),
      u('lists.not_worth', [150, 450], `不值得硬拚的事:${LIST}`),
      u('lists.leverage', [150, 500], `應該借力的方向:${LIST}${hasShadow ? '至少一項來自某顆煞星或化忌的高階運用,那一項以〔高階:星名〕開頭。' : ''}`, { needsHigh: hasShadow }),
      u('letter', [500, 900], '以「親愛的你：」開頭的一封信:你最需要鬆開的是什麼(點名星與宮)、你已經有走過這道功課的本錢(點名星與宮)、把這副牌用好時能給身邊的人什麼;語氣平穩,把選擇權交回讀者;不新增論斷。'),
    ],
    rule: {},
    // 清單與信的 facts = 鉤子類 fact + 身宮 + 主軸 + 煞忌(其餘依據是前面各組的成品)
    facts: deep.facts.filter((f) => f.hook || f.id === 'body:身宮' || f.category === 'axis' || f.category === 'shadow'),
  };

  return [overview, ...palaces, decade, year, months, summary];
}

/** 飛星派的推論在值前標【飛星派】,讓模型分開陳述、不和三合派的推演串成同一條因果鏈(Z2c)。 */
const toFact = (f: ZiweiFact): Fact => ({ id: f.id, value: f.school === '飛星派' ? `【飛星派】${f.text}` : f.text });

/** 深度報告各組(依呼叫順序:總論、十二宮、大運、今年、逐月、清單與信)。 */
export function reportUnits(deep: ZiweiDeepFacts): ReportUnit[] {
  return unitDefs(deep).map((d) => ({
    id: d.id,
    title: d.title,
    question: d.question,
    kind: d.kind,
    slots: d.slots,
    facts: (d.facts ?? selectFacts(deep, d.rule)).map(toFact),
  }));
}

/**
 * 簡批下方「深度報告還會寫到」:依讀者關心的面向一項,寫讀者會得到什麼,附這張盤自己的依據(星名、年齡);
 * 不寫技法名與筆數。每項的 factIds = 對應各組 facts 的聯集。
 */
export function paidListFromUnits(units: ReportUnit[], deep: ZiweiDeepFacts): PaidItem[] {
  const fact = (id: string) => deep.facts.find((f) => f.id === id);
  const starsOf = (palace: string) => fact(`reading:${palace}`)?.stars.slice(0, 2).join('、') ?? '';
  const firstPattern = deep.facts.find((f) => f.category === 'pattern' && f.tone === 'favorable');
  const dec = fact('decadal:命宮');
  const decEnd = dec && !dec.detail.childhood ? Number(String(dec.detail.ageRange).split('-')[1]) : NaN;
  const next = deep.facts.find(
    (f) => f.category === 'decadal_timeline' && Number(String(f.detail.ageRange).split('-')[0]) === decEnd + 1,
  );
  const items: [string[], string][] = [
    [['overview'], '這張盤的主軸：你人生的推動力集中在哪裡、最強與最吃力的三個面向、煞星與化忌集中在哪裡'],
    [['palace.ming', 'palace.fude'], `你是怎樣的人、什麼讓你真正滿足：核心性格、天賦與盲點${firstPattern ? `，以及「${firstPattern.id.slice('pattern:'.length)}」這股助力該怎麼用` : ''}`],
    [['palace.fuqi'], `感情：你需要的關係型態、容易卡住的地方，和適合你的相處方式${starsOf('夫妻') ? `（從你感情位置的${starsOf('夫妻')}看）` : ''}`],
    [['palace.guanlu', 'palace.qianyi'], `事業與在外的樣子：適合你的工作方式與角色、要避開的環境${starsOf('官祿') ? `（從你事業位置的${starsOf('官祿')}看）` : ''}`],
    [['palace.caibo', 'palace.tianzhai'], `錢與家：你怎麼賺、怎麼守、容易從哪裡漏${starsOf('財帛') ? `（從你財務位置的${starsOf('財帛')}看）` : ''}`],
    [['palace.jie'], '身心照顧：壓力容易累積在哪裡、生活節奏要怎麼調'],
    [['palace.puyi', 'palace.xiongdi', 'palace.fumu', 'palace.zinv'], '家人與人際：和長輩、手足、朋友、晚輩各自的相處方式'],
    [
      ['decade'],
      dec && !dec.detail.childhood
        ? `一生大運：每十年的主題，現在 ${dec.detail.ageRange} 歲這十年怎麼走${next ? `，以及 ${next.detail.ageRange} 歲那十年要先準備什麼` : ''}`
        : '一生大運：每十年的主題與現在這段要怎麼走',
    ],
    [['year'], `農曆 ${deep.lunarYear} 年：今年的主題、可以把握與要留心的三件事`],
    [['months'], `逐月：農曆 ${deep.lunarYear} 年每個月的焦點與可以怎麼安排`],
    [['summary'], '四張清單與一封信：躲不掉的功課、可以調整的做法、不值得硬拚的事、應該借力的方向'],
  ];
  return items.map(([ids, text]) => ({
    text,
    factIds: [...new Set(units.filter((x) => ids.includes(x.id)).flatMap((x) => x.facts.map((f) => f.id)))],
  }));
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

/** 格 appendix.minor「雜曜神煞一覽」:程式列出全部雜曜(含一句白話與加權方向)與每宮的四組十二神;不經模型(標題在格子清單)。 */
export function minorStarsAppendix(astro: IFunctionalAstrolabe): string {
  const lines = [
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

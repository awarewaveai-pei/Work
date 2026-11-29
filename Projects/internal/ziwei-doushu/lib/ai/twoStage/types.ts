import type { SystemId } from '@/lib/divination/types';
import type { Locale } from '@/lib/i18n/config';

/**
 * 兩段式 AI 解讀(卡 Z2;SPEC §8)的系統無關型別:免費簡批 + 付費深度報告。
 * 各系統只要產出一份 ReadingPlan(確定性,不呼叫 AI),生成、結構驗證與事實核對全部共用。
 * 目前只有紫微接上(lib/ziwei/twoStage.ts)。
 */

/** 給模型的一條事實:id 穩定(鉤子、付費清單、核對都用它指回來源)。 */
export interface Fact {
  id: string;
  value: string;
}

/** 結尾鉤子:程式挑出的一條 fact;模型只能為這些 key 各寫一句懸念。 */
export interface HookItem {
  /** H1…H4 */
  key: string;
  factId: string;
  /** 該 fact 的文字(寫進提示詞,讓模型知道要寫哪件事) */
  fact: string;
  /** 這個懸念在深度報告哪一章展開(章標題;找不到時 null) */
  chapter: string | null;
}

/** 「付費可得知的內容」清單一項:程式組字,附對得到的 fact id。 */
export interface PaidItem {
  text: string;
  factIds: string[];
}

export interface ReadingChapter {
  id: string;
  title: string;
  /** 這一章回答讀者的哪個問題 */
  question: string;
  /** 本章特有的寫法指引(例如逐月章每月一小節) */
  guide: string;
  /** lead = 最先寫、成品給其餘各章當輸入(主軸);normal = 一般章;summary = 讀完其他章的成品後才寫(行動清單) */
  kind: 'lead' | 'normal' | 'summary';
  /** 目標字數(下限、上限) */
  length: [number, number];
  /** 必須出現的「### 」小節標題(一字不改) */
  requiredSections?: string[];
  /**
   * 這些小節裡每一個條列項(含它底下縮排的續行)都必須帶一個〔優勢:宮名星名〕結構標記,
   * 而且那顆星真的在那一宮(用 vocab.layout 驗);不比對固定字串。
   */
  itemsNeedStrength?: string[];
  facts: Fact[];
}

export interface ReadingPlan {
  systemId: SystemId;
  locale: Locale;
  headline: string;
  /** 簡批固定段落標題(依序) */
  sections: string[];
  briefFacts: Fact[];
  /** 免費附贈的完整段(與付費同深度);null = 這張盤沒有可寫的 */
  bonus: { heading: string; factIds: string[] } | null;
  hooks: HookItem[];
  paidList: PaidItem[];
  chapters: ReadingChapter[];
  /** 本盤的事實核對詞表(含宮星對照) */
  vocab: import('./factCheck').Vocabulary;
  /** 名詞小辭典:報告用到的術語才列,由程式附在報告最後(不經模型) */
  glossary: Record<string, string>;
  /** 程式產生的附錄(markdown,含「## 」標題),接在各章之後、辭典之前;不經模型 */
  appendix: string;
}

/** 深度報告每章最後由程式附上的事實清單標題;DeepReport 依此收合。單一來源。 */
export const BASIS_HEADING = '盤面依據';

/** 一次模型呼叫的 token 用量(成本估算用)。 */
export interface Usage {
  model: string;
  input: number;
  cachedInput: number;
  output: number;
}

export interface LlmRequest {
  model: string;
  system: string;
  user: string;
  maxTokens: number;
  effort: 'low' | 'medium' | 'high';
}

export interface LlmResult {
  text: string;
  usage: Usage;
}

/** 模型呼叫接縫:正式走 OpenAI(lib/ai/providers/openai.ts openaiComplete),測試注入假的。 */
export type Llm = (req: LlmRequest) => Promise<LlmResult>;

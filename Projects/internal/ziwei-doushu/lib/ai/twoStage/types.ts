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
  /** 這個懸念在深度報告哪一部分展開(該部分的標題;找不到時 null) */
  part: string | null;
}

/** 「付費可得知的內容」清單一項:程式組字,附對得到的 fact id。 */
export interface PaidItem {
  text: string;
  factIds: string[];
}

/**
 * 深度報告的一格(固定格子契約,各系統的格子清單 JSON 是 SSOT,例:lib/ziwei/report-slots.json)。
 * format:paragraph 段落;line 一行小標;cards 卡片(count 張,或至少 min 張);list 條列 min–max 項;
 * timeline 條列(每段運限一項,項數由計畫給);paragraph_list 段落+條列;code 程式產生、不經模型。
 */
export interface SlotSpec {
  key: string;
  title: string;
  format: 'paragraph' | 'line' | 'cards' | 'list' | 'timeline' | 'paragraph_list' | 'code';
  count?: number;
  min?: number;
  max?: number;
  /** 可以沒有(例:沒有閏月的年份就沒有 month.leap) */
  optional?: boolean;
}

/** 一次模型呼叫要寫的一格:清單上的規格 + 這張盤這一格的寫法。 */
export interface UnitSlot extends SlotSpec {
  /** 這一格寫什麼 */
  guide: string;
  /** 目標字數(下限、上限) */
  length: [number, number];
  /** timeline 的項數(每段運限一項) */
  items?: number;
  /** 每個條列項(含它底下的續行)都要帶有效的〔優勢:宮名星名〕(星真的在那一宮,用 vocab.layout 驗) */
  itemsNeedStrength?: boolean;
  /** 盤上有煞星或化忌時,這一格至少要有一個〔高階:…〕 */
  needsHigh?: boolean;
}

/**
 * 一次模型呼叫(一組相關的格子,同一份 facts)。
 * lead = 最先寫、成品給其餘各組當輸入;normal = 一般;summary = 讀完其他各組成品後才寫。
 */
export interface ReportUnit {
  id: string;
  /** 報告上這一部分的標題(鉤子、付費清單、提示詞用) */
  title: string;
  /** 這一組回答讀者的哪個問題 */
  question: string;
  kind: 'lead' | 'normal' | 'summary';
  slots: UnitSlot[];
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
  /** 深度報告:格子清單(依序,含程式產生的格)與要呼叫模型的各組 */
  report: {
    schema: string;
    slots: SlotSpec[];
    units: ReportUnit[];
    /** 程式產生、不經模型的格(辭典另由 generate 依報告用到的術語產生) */
    codeSlots: Record<string, string>;
    /** 寫進報告 JSON 的其他欄位(紫微:lunar_year) */
    meta: Record<string, string | number>;
  };
  /** 本盤的事實核對詞表(含宮星對照) */
  vocab: import('./factCheck').Vocabulary;
  /** 名詞小辭典:報告用到的術語才列,由程式產生(不經模型) */
  glossary: Record<string, string>;
}

/** 深度報告資料(一份 = 一個 JSON;固定格子契約 §2)。 */
export interface DeepReport {
  schema: string;
  /** 產生報告的引擎版本(git sha,部署時以 ORACLE_ENGINE_SHA 給) */
  engine: string;
  /** 實際寫字的模型(多個時以逗號分隔) */
  model: string;
  generated_at: string;
  slots: Record<string, string>;
  checks: { passed: true; failed: [] };
  [meta: string]: unknown;
}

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

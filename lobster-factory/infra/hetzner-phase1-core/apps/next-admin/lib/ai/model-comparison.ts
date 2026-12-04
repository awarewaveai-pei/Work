import { GEMINI_VIDEO_RATES, TWD_RATE, VIDEO_MOTION_RATES } from "./cost-model";

export type ModelVendor = "OpenAI" | "Anthropic" | "Google" | "xAI";

export interface TextModelComparison {
  vendor: ModelVendor;
  model: string;
  surface: string;
  bestFor: string;
  style: string;
  cost: string;
  context: string;
  speed: "最快" | "快" | "中" | "慢";
  speedRank: 1 | 2 | 3 | 4 | 5; // 1=fastest
  costInputPer1M: number; // USD per 1M input tokens (for sort)
  costOutputPer1M: number; // USD per 1M output tokens
  strengths: string;
  tradeoffs: string;
  sourceKeys: string[];
}

export interface CodingToolComparison {
  vendor: ModelVendor;
  tool: string;
  model: string;
  surface: string;
  bestFor: string;
  cost: string;
  speed: "最快" | "快" | "中" | "慢" | "早期測試";
  speedRank: 1 | 2 | 3 | 4 | 5; // 1=fastest
  costInputPer1M: number; // USD per 1M input tokens (0 = free)
  costOutputPer1M: number; // USD per 1M output tokens (0 = free)
  context: string;
  workflowStyle: string;
  strengths: string;
  tradeoffs: string;
  sourceKeys: string[];
}

export const AI_MODEL_SOURCES = {
  openaiPricing: "https://openai.com/api/pricing/",
  openaiGpt55: "https://openai.com/index/gpt-5/",
  codexPricing: "https://openai.com/index/codex/",
  claudeModels: "https://docs.anthropic.com/en/docs/about-claude/models/overview",
  claudePricing: "https://www.anthropic.com/pricing",
  claudeCode: "https://claude.ai/download",
  geminiModels: "https://ai.google.dev/gemini-api/docs/models",
  geminiPricing: "https://ai.google.dev/gemini-api/docs/pricing",
  geminiCodeAssist: "https://developers.google.com/gemini-code-assist/docs/overview",
  xaiModels: "https://docs.x.ai/docs/models",
  grokBuild: "https://x.ai/blog/grok-3",
} as const;

export const TEXT_MODEL_COMPARISONS: readonly TextModelComparison[] = [
  {
    vendor: "OpenAI",
    model: "GPT-5.5",
    surface: "ChatGPT / OpenAI API",
    bestFor: "長篇策略、複雜推理、專業寫作、需要高可靠度的內容產出",
    style: "結構清楚、商務感強、會主動整理成可執行輸出",
    cost: "API $5 input / $30 output per 1M tokens；快取 input $0.50",
    context: "1,050,000 context；128,000 max output",
    speed: "中",
    speedRank: 3,
    costInputPer1M: 5.0,
    costOutputPer1M: 30.0,
    strengths: "推理、規格、長上下文與多步驟任務很強；適合做主稿與決策稿",
    tradeoffs: "輸出價高；長上下文或高推理工作會明顯拉高成本",
    sourceKeys: ["openaiPricing", "openaiGpt55"],
  },
  {
    vendor: "OpenAI",
    model: "GPT-5.4 / 5.4 mini",
    surface: "ChatGPT / OpenAI API",
    bestFor: "日常內容、摘要、改寫、客服草稿、成本敏感的批量文案",
    style: "穩定、好控、格式遵循佳",
    cost: "GPT-5.4 $2.50/$15；5.4 mini $0.75/$4.50 per 1M tokens",
    context: "標準價格反映 <270K context；長上下文依詳細 pricing",
    speed: "快",
    speedRank: 2,
    costInputPer1M: 2.5,
    costOutputPer1M: 15.0,
    strengths: "5.4 是成本/能力平衡；mini 適合大量輕任務與分類",
    tradeoffs: "最難的策略、長篇推理、程式規劃不如 GPT-5.5",
    sourceKeys: ["openaiPricing"],
  },
  {
    vendor: "Anthropic",
    model: "Claude Opus 4.8",
    surface: "Claude / Claude API",
    bestFor: "高難度分析、長文編輯、複雜 agentic task、深度程式規劃",
    style: "語氣自然、審慎、長文組織與細節保持佳",
    cost: "$5 input / $25 output per 1M tokens；Fast mode $10/$50",
    context: "1M context；Opus tier 可高輸出上限",
    speed: "中",
    speedRank: 3,
    costInputPer1M: 5.0,
    costOutputPer1M: 25.0,
    strengths: "深思、長文、程式碼審查與高風險 reasoning 很強",
    tradeoffs: "比 Sonnet/Haiku 貴；Fast mode 更貴但可提速",
    sourceKeys: ["claudeModels", "claudePricing", "claudeCode"],
  },
  {
    vendor: "Anthropic",
    model: "Claude Sonnet 4.6",
    surface: "Claude / Claude API",
    bestFor: "文字產線主力、SEO/GEO 草稿、需求整理、一般 coding 協作",
    style: "清楚、耐心、少浮誇，適合改稿與長對話",
    cost: "$3 input / $15 output per 1M tokens；batch 50% off",
    context: "1M context；64K output tier",
    speed: "快",
    speedRank: 2,
    costInputPer1M: 3.0,
    costOutputPer1M: 15.0,
    strengths: "速度/成本/品質平衡最好之一；長內容很穩",
    tradeoffs: "極限推理與高難 agentic work 不如 Opus",
    sourceKeys: ["claudeModels", "claudePricing"],
  },
  {
    vendor: "Anthropic",
    model: "Claude Haiku 5.5",
    surface: "Claude / Claude API",
    bestFor: "大量摘要、分類、短文改寫、JSON 抽取、低成本工作流（本系統快速任務預設）",
    style: "短、快、直接",
    cost: "$0.10 input / $0.50 output per 1M tokens（prompt ≤100K；更長的 prompt 單價較高）",
    context: "prompt 超過 100K 改用較高單價",
    speed: "最快",
    speedRank: 1,
    costInputPer1M: 0.1,
    costOutputPer1M: 0.5,
    strengths: "比 Haiku 4.5 便宜約 10 倍；本系統預設關閉思考，短任務不會被思考吃掉輸出額度",
    tradeoffs: "深度策略、長篇高一致性與複雜程式任務較弱",
    sourceKeys: ["claudeModels", "claudePricing"],
  },
  {
    vendor: "Anthropic",
    model: "Claude Haiku 4.5（上一代）",
    surface: "Claude / Claude API",
    bestFor: "大量摘要、分類、短文改寫、低成本工作流",
    style: "短、快、直接",
    cost: "$1 input / $5 output per 1M tokens",
    context: "200K context",
    speed: "最快",
    speedRank: 1,
    costInputPer1M: 1.0,
    costOutputPer1M: 5.0,
    strengths: "上一代快速模型；選單仍保留，新工作請用 Haiku 5.5",
    tradeoffs: "比 Haiku 5.5 貴約 10 倍；深度策略與複雜程式任務較弱",
    sourceKeys: ["claudeModels", "claudePricing"],
  },
  {
    vendor: "Google",
    model: "Gemini 2.5 Pro",
    surface: "Gemini / Gemini API",
    bestFor: "複雜研究、推理、程式、Google 生態資料工作流",
    style: "資訊密度高，擅長把大量素材整合成結論",
    cost: "$1.25–$2.50 input / $10–$15 output per 1M tokens（依 ≤200K 或 >200K）",
    context: "長上下文，價格依 200K token 門檻分段",
    speed: "中",
    speedRank: 3,
    costInputPer1M: 1.25,
    costOutputPer1M: 10.0,
    strengths: "複雜任務、長上下文、資料整合、Google grounding 生態",
    tradeoffs: "輸出成本不低；prompt 太鬆時會偏分析而非可交付稿",
    sourceKeys: ["geminiModels", "geminiPricing"],
  },
  {
    vendor: "Google",
    model: "Gemini 2.5 Flash / Flash-Lite",
    surface: "Gemini / Gemini API",
    bestFor: "便宜快速文案、摘要、分類、批量內容輔助",
    style: "快速、實用、偏工具型",
    cost: "Flash ~$0.30 input / $2.50 output；Flash-Lite ~$0.10 / $0.40 per 1M tokens",
    context: "Flash family 長上下文；grounding 另依方案計費",
    speed: "最快",
    speedRank: 1,
    costInputPer1M: 0.3,
    costOutputPer1M: 2.5,
    strengths: "速度快、成本低、適合大量管線與即時功能",
    tradeoffs: "高難推理、品牌文字細膩度不如 Pro/Claude/OpenAI 高階",
    sourceKeys: ["geminiModels", "geminiPricing"],
  },
  {
    vendor: "xAI",
    model: "Grok 4.3",
    surface: "Grok / xAI API",
    bestFor: "快速長上下文、工具調用、需要即時感與較直接語氣的內容",
    style: "直接、反應快、語氣較有個性",
    cost: "$1.25 input / $2.50 output per 1M tokens",
    context: "1M context",
    speed: "快",
    speedRank: 2,
    costInputPer1M: 1.25,
    costOutputPer1M: 2.5,
    strengths: "價格低、context 大、工具調用定位明確",
    tradeoffs: "品牌安全與細膩文案仍需人工審稿；生態成熟度低於 OpenAI/Claude/Gemini",
    sourceKeys: ["xaiModels"],
  },
];

// ── Video generation ──────────────────────────────────────────────────────────

export interface VideoModelComparison {
  vendor: string;
  model: string;
  surface: string;
  bestFor: string;
  style: string;
  costPerSecUsd: number;       // USD per second of generated video
  costNote: string;            // human-readable pricing note
  maxDurationSec: number;
  outputRes: string;
  speed: "最快" | "快" | "中等" | "慢";
  speedRank: 1 | 2 | 3 | 4;
  strengths: string;
  tradeoffs: string;
  sourceKeys: string[];
}

// The video models the app runs (operator 2026-11-30: only these three). Prices = cost-model.ts (Gemini: the 720p video
// tokens per second, an estimate; the bill is the run's usage). Strengths / tradeoffs = the 2026-11-30 runs on the 實測紀錄
// tab (MeasuredRuns.tsx story-papercut / story-live). Speed = Replicate predict_time of the 2026-11-30 5 s runs: Kling 4.0 Flash 47-54 s (快), Seedance 2.0 Mini 134 s (慢);
// Gemini was not timed (中等 = unmeasured).
const GEMINI_OMNI = GEMINI_VIDEO_RATES["gemini-omni-1.2-flash"];
const geminiOmniUsdPerSec = (GEMINI_OMNI.videoTokensPerSec * GEMINI_OMNI.outputPerM) / 1e6;
const fiveSecNtd = (usdPerSec: number) => `5 秒約 NT$${(usdPerSec * 5 * TWD_RATE).toFixed(1)}`;

export const VIDEO_MODEL_SOURCES = {
  storyPapercut: "/tools/ai-models?tab=measured&test=story-papercut",
  storyLive: "/tools/ai-models?tab=measured&test=story-live",
  geminiPricing: "https://ai.google.dev/gemini-api/docs/pricing",
  seedanceReplicate: "https://replicate.com/bytedance/seedance-2.0-mini",
  seedanceFastReplicate: "https://replicate.com/bytedance/seedance-2.0-fast",
  breakoutVideo: "/tools/ai-models?tab=measured&test=breakout-video",
  klingReplicate: "https://replicate.com/kwaivgi/kling-v4-flash",
} as const;

export const VIDEO_MODEL_COMPARISONS: readonly VideoModelComparison[] = [
  {
    vendor: "Google",
    model: "Gemini Omni 1.2 Flash",
    surface: "Gemini API（影音工作台預設）",
    bestFor: "真人風、照描述演出",
    style: "真人實拍感；剪紙等插畫風會變柔和插畫",
    costPerSecUsd: geminiOmniUsdPerSec,
    costNote: `依用量計費（估算）；${fiveSecNtd(geminiOmniUsdPerSec)}；有聲（關不掉）`,
    maxDurationSec: 15,
    outputRes: "720p",
    speed: "中等",
    speedRank: 3,
    strengths: "2026-11-30 實測：真人風最像真人、最照描述，臉和衣服一致；有聲音的模型裡最便宜",
    tradeoffs: "剪紙風只剩窗框等少數剪紙花樣；會自己切成幾個鏡頭",
    sourceKeys: ["storyLive", "storyPapercut", "geminiPricing"],
  },
  {
    vendor: "ByteDance",
    model: "Seedance 2.0 Mini",
    surface: "Replicate",
    bestFor: "插畫風（例如剪紙）、照角色圖畫風",
    style: "最照角色圖的畫風，人物前後一致",
    costPerSecUsd: VIDEO_MOTION_RATES["seedance-2-0-mini"].usdPerSec,
    costNote: `$${VIDEO_MOTION_RATES["seedance-2-0-mini"].usdPerSec}/秒（Replicate 帳單）；${fiveSecNtd(VIDEO_MOTION_RATES["seedance-2-0-mini"].usdPerSec)}；有聲，可關`,
    maxDurationSec: 15,
    outputRes: "720p",
    speed: "慢",
    speedRank: 4,
    strengths: "2026-11-30 實測：剪紙風最準、人物一致、有聲；唯一能關掉聲音",
    tradeoffs: "不收看起來像真人的角色圖（E005，不扣錢）；背景會照抄角色圖",
    sourceKeys: ["storyPapercut", "storyLive", "seedanceReplicate"],
  },
  {
    vendor: "ByteDance",
    model: "Seedance 2.0 Fast",
    surface: "Replicate",
    bestFor: "只用在破框貼文動畫",
    style: "照片當第一格，主角衝出貼文框",
    costPerSecUsd: VIDEO_MOTION_RATES["seedance-2-0-fast"].usdPerSec,
    costNote: `$${VIDEO_MOTION_RATES["seedance-2-0-fast"].usdPerSec}/秒（Replicate 帳單）；${fiveSecNtd(VIDEO_MOTION_RATES["seedance-2-0-fast"].usdPerSec)}；有聲，可關`,
    maxDurationSec: 15,
    outputRes: "720p",
    speed: "中等",
    speedRank: 3,
    strengths: "2026-11-15 實測：鯊魚乾淨衝出貼文照片框（破框唯一一次乾淨衝出）",
    tradeoffs: "只用在破框貼文動畫；故事片會把角色圖當成牆上的畫（2026-11-30）；不收看起來像真人的照片（E005）",
    sourceKeys: ["breakoutVideo", "storyPapercut", "seedanceFastReplicate"],
  },
  {
    vendor: "Kuaishou",
    model: "Kling 4.0 Flash",
    surface: "Replicate",
    bestFor: "動作自然、真人或一般動畫",
    style: "一般動畫畫風，不照剪紙",
    costPerSecUsd: VIDEO_MOTION_RATES["kling-v4-flash"].usdPerSec,
    costNote: `$${VIDEO_MOTION_RATES["kling-v4-flash"].usdPerSec}/秒（Replicate 標價）；${fiveSecNtd(VIDEO_MOTION_RATES["kling-v4-flash"].usdPerSec)}；有聲（關不掉）`,
    maxDurationSec: 20,
    outputRes: "720p",
    speed: "快",
    speedRank: 2,
    strengths: "2026-11-30 實測：人物一致、動作最自然、有聲；真人照片角色圖也收",
    tradeoffs: "剪紙專案也拍成一般動畫；真人風開頭照抄角色圖姿勢，結尾可能自己跳鏡頭",
    sourceKeys: ["storyPapercut", "storyLive", "klingReplicate"],
  },
];

// ── Voice / TTS ───────────────────────────────────────────────────────────────

export interface TtsModelComparison {
  vendor: string;
  model: string;
  surface: string;
  bestFor: string;
  costPer1kCharsUsd: number;   // 0 = free
  costNote: string;
  languages: string;
  voiceCount: string;
  cloning: boolean;
  speed: "最快" | "快" | "中等" | "慢";
  speedRank: 1 | 2 | 3 | 4;
  quality: "基礎" | "良好" | "優" | "最佳";
  strengths: string;
  tradeoffs: string;
  sourceKeys: string[];
}

export const TTS_MODEL_SOURCES = {
  edgeTts: "https://github.com/rany2/edge-tts",
  openaiTts: "https://platform.openai.com/docs/guides/text-to-speech",
  elevenLabs: "https://elevenlabs.io/pricing",
  googleTts: "https://cloud.google.com/text-to-speech/pricing",
  geminiTts: "https://aistudio.google.com/docs/speech-generation",
  kokoro: "https://replicate.com/jaaari/kokoro-82m",
} as const;

export const TTS_MODEL_COMPARISONS: readonly TtsModelComparison[] = [
  {
    vendor: "Microsoft",
    model: "Edge TTS",
    surface: "edge-tts CLI / Python（app 現用）",
    bestFor: "影片旁白、批量產線、繁中/英雙語旁白",
    costPer1kCharsUsd: 0,
    costNote: "完全免費；無 API key；已整合進 video-service/pipeline.py",
    languages: "70+ 語言；繁中 zh-TW-HsiaoChenNeural 表現佳",
    voiceCount: "400+ 神經語音",
    cloning: false,
    speed: "最快",
    speedRank: 1,
    quality: "良好",
    strengths: "免費、零設定、現在就在用；繁中自然度在免費中最好",
    tradeoffs: "無音色複製；語氣彈性不如付費方案；需正常網路（Microsoft 後端）",
    sourceKeys: ["edgeTts"],
  },
  {
    vendor: "OpenAI",
    model: "TTS-1 / TTS-1-HD / gpt-4o-mini-tts",
    surface: "OpenAI API",
    bestFor: "高品質英文旁白、品牌語音、需要自訂指令的語氣控制",
    costPer1kCharsUsd: 0.015,
    costNote: "TTS-1 $15/1M chars；HD $30/1M；gpt-4o-mini-tts 依 token 計，約 $0.0144/分鐘音訊（$12/1M 音訊 token × 每秒 20 token）＋文字 $0.6/1M token",
    languages: "57 語言；繁中表現普通",
    voiceCount: "6 基礎音色（Alloy/Echo/Nova/Shimmer…）",
    cloning: false,
    speed: "快",
    speedRank: 2,
    quality: "優",
    strengths: "英文最自然；gpt-4o-mini-tts 可用自然語言指令控制語氣",
    tradeoffs: "OpenAI 2027-01-06 停止 tts-1／tts-1-hd／gpt-4o-mini-tts（影片工作台已改用 Gemini）；繁中腔調偏大陸；無音色複製；6 種音色選擇有限",
    sourceKeys: ["openaiTts"],
  },
  {
    vendor: "Google",
    model: "Gemini 3.8 Flash-Lite TTS",
    surface: "Gemini API（影片工作台配音現用，2026-11-10 起）",
    bestFor: "繁中旁白、短片配音、中英夾雜口白",
    costPer1kCharsUsd: 0.033,
    costNote: "文字 $0.5、音訊 $6／1M token（每秒 25 token）≈ US$0.009／分鐘；2027-01-01 起兩項都加倍。實測 189 字繁中＝40.6 秒＝US$0.0062",
    languages: "100+ 語言，含繁體中文",
    voiceCount: "30 種內建（Kore、Charon、Sulafat…）",
    cloning: false,
    speed: "快",
    speedRank: 2,
    quality: "優",
    strengths: "AA 語音榜 1260 分（OpenAI TTS-1 HD 1106）；繁中多音字（行長、長江）、英文夾雜經語音辨識回測正確（未人工試聽）；語氣用一句文字描述控制；比 gpt-4o-mini-tts 便宜",
    tradeoffs: "長數字可能逐位念（1,234,567 疑似念成一二三四…，2026-11-10 實測待人工試聽）；官方速率表沒列此模型（免費層時曾回每分鐘 3 次）；我們的專案是付費預付制，餘額用完回 402；2027 起價格加倍",
    sourceKeys: ["geminiTts"],
  },
  {
    vendor: "ElevenLabs",
    model: "Turbo v2.5 / Multilingual v2",
    surface: "ElevenLabs API",
    bestFor: "品牌聲音複製、多語言廣告配音、情感豐富的旁白",
    costPer1kCharsUsd: 0.18,
    costNote: "Starter $5/30k chars (~$0.17/1k)；Scale 降至 $0.03/1k；1k字 = NT$0.54–5.8",
    languages: "32 語言；繁中/粵語支援",
    voiceCount: "3000+ 社群音色 + 自訂複製",
    cloning: true,
    speed: "快",
    speedRank: 2,
    quality: "最佳",
    strengths: "情感最豐富；音色複製一鍵搞定；有 Dubbing API 整合影片",
    tradeoffs: "Starter 方案量少很快燒完；繁中質感不如英文",
    sourceKeys: ["elevenLabs"],
  },
  {
    vendor: "Google",
    model: "Chirp 3 / Neural2",
    surface: "Google Cloud TTS API",
    bestFor: "多語言大量產線、Google 生態整合、精確 SSML 控制",
    costPer1kCharsUsd: 0.016,
    costNote: "Neural2 $16/1M chars；WaveNet $4/1M；Chirp 3 ~$16/1M；每月 1M 免費額度",
    languages: "60+ 語言；繁中 cmn-TW 品質佳",
    voiceCount: "380+ Neural2/WaveNet；Chirp 3 多樣化",
    cloning: false,
    speed: "最快",
    speedRank: 1,
    quality: "優",
    strengths: "每月 100 萬字免費；SSML 最完整；GCP 生態整合",
    tradeoffs: "需 GCP 帳號；無音色複製；語氣彈性不如 ElevenLabs",
    sourceKeys: ["googleTts"],
  },
  {
    vendor: "Kokoro / Hugging Face",
    model: "Kokoro-82M",
    surface: "Replicate / 自架",
    bestFor: "低成本英文旁白、開源自架、預算極度有限的產線",
    costPer1kCharsUsd: 0.001,
    costNote: "Replicate 約 $0.001/1k chars；可完全自架免費",
    languages: "英文為主；中文支援有限",
    voiceCount: "54 音色（開源）",
    cloning: false,
    speed: "最快",
    speedRank: 1,
    quality: "良好",
    strengths: "開源可自架；Replicate 上最便宜；英文自然度超出體積",
    tradeoffs: "繁中不支援；需 GPU 才能快速自架",
    sourceKeys: ["kokoro"],
  },
];

// ── Search API ────────────────────────────────────────────────────────────────

export interface SearchApiComparison {
  vendor: string;
  product: string;
  surface: string;
  bestFor: string;
  style: string;
  costPer1kQueriesUsd: number; // 0 = free tier
  costNote: string;
  resultsType: string;         // organic / AI answer / hybrid
  latency: "< 200ms" | "< 500ms" | "< 1s" | "1–3s" | "> 3s";
  strengths: string;
  tradeoffs: string;
  sourceKeys: string[];
}

export const SEARCH_API_SOURCES = {
  serper: "https://serper.dev/pricing",
  brave: "https://brave.com/search/api/",
  tavily: "https://tavily.com/#pricing",
  googlePse: "https://developers.google.com/custom-search/v1/overview",
} as const;

export const SEARCH_API_COMPARISONS: readonly SearchApiComparison[] = [
  {
    vendor: "Serper",
    product: "Serper Dev",
    surface: "Serper API（app 現用於文章生成）",
    bestFor: "Google 搜尋結果抓取、SEO 關鍵字分析、內容生成補充引用",
    style: "Google SERP 精準鏡像；結構化 JSON 方便解析",
    costPer1kQueriesUsd: 1.0,
    costNote: "$50/50k queries = $1/1k；免費 2500 次；現用於 content/article-generate",
    resultsType: "Google SERP organic",
    latency: "< 200ms",
    strengths: "最接近真實 Google 排名；速度快；現已整合",
    tradeoffs: "純搜尋結果，無 AI 摘要；超量費用線性增加",
    sourceKeys: ["serper"],
  },
  {
    vendor: "Brave",
    product: "Brave Search API",
    surface: "Brave Search API",
    bestFor: "獨立索引（非 Google）、隱私導向、去重 AI 摘要",
    style: "自建索引 + AI 摘要，答案較直接",
    costPer1kQueriesUsd: 5.0,
    costNote: "Data for All $5/1k；Free 2k/月；AI summaries 另計",
    resultsType: "organic + AI Summary",
    latency: "< 500ms",
    strengths: "獨立爬蟲不依賴 Google；有 AI 摘要；GDPR 友善",
    tradeoffs: "覆蓋率仍不如 Google；$5/1k 比 Serper 貴 5×",
    sourceKeys: ["brave"],
  },
  {
    vendor: "Tavily",
    product: "Tavily Search",
    surface: "Tavily API",
    bestFor: "LLM/Agent 研究流程、需要乾淨摘要段落的 RAG pipeline",
    style: "專為 AI agent 設計：自動去雜訊、直接返回摘要段落",
    costPer1kQueriesUsd: 1.0,
    costNote: "免費 1k/月；Pro $0.001/query = $1/1k；1000 query = NT$32",
    resultsType: "hybrid organic + AI extract",
    latency: "< 1s",
    strengths: "回傳格式最適合 LLM 消費；自動過濾廣告/無關段落",
    tradeoffs: "免費量少；需 AI 介入的延遲比 Serper 高",
    sourceKeys: ["tavily"],
  },
  {
    vendor: "Google",
    product: "Custom Search JSON API",
    surface: "Google PSE API",
    bestFor: "真實 Google 排名確認、特定網域搜尋、輔助 SEO 監測",
    style: "真實 Google 結果；可限制網域/語言",
    costPer1kQueriesUsd: 5.0,
    costNote: "前 100 次/天免費；$5/1k；上限 10k/天",
    resultsType: "Google SERP organic",
    latency: "< 500ms",
    strengths: "真正的 Google 結果；可搜尋特定網站",
    tradeoffs: "每日 10k 硬上限；無法拿 SERP snippet 完整結構；不如 Serper 方便",
    sourceKeys: ["googlePse"],
  },
];

export const CODING_TOOL_COMPARISONS: readonly CodingToolComparison[] = [
  {
    vendor: "OpenAI",
    tool: "Codex",
    model: "GPT-5.5 / GPT-5.4 family",
    surface: "ChatGPT Codex / API",
    bestFor: "大型 repo 變更、PR 修復、測試驅動、規格到實作",
    cost: "Codex 含 ChatGPT 各方案；API 另按 GPT token 價格",
    speed: "中",
    speedRank: 3,
    costInputPer1M: 5.0,
    costOutputPer1M: 30.0,
    context: "GPT-5.5 1,050,000 context；適合大上下文 coding",
    workflowStyle: "任務代理：讀 repo、改檔、跑測試、整理結果",
    strengths: "工程流程完整，適合真正落地變更與 CI/PR 工作",
    tradeoffs: "高階模型 token 貴；需要良好 repo 權限與測試環境",
    sourceKeys: ["codexPricing", "openaiPricing", "openaiGpt55"],
  },
  {
    vendor: "Anthropic",
    tool: "Claude Code",
    model: "Sonnet 4.6 / Opus 4.8",
    surface: "Terminal / IDE",
    bestFor: "長時間重構、複雜 bug hunt、架構理解、審慎 code review",
    cost: "訂閱 usage credits 或 API；Sonnet $3/$15，Opus $5/$25 per 1M tokens",
    speed: "快",
    speedRank: 2,
    costInputPer1M: 3.0,
    costOutputPer1M: 15.0,
    context: "Sonnet/Opus 1M context；Opus fast mode 2.5x faster 但更貴",
    workflowStyle: "對話式 pair programmer，擅長保持需求脈絡與風險判斷",
    strengths: "讀碼、推理、重構說明與安全感很好",
    tradeoffs: "長 session 容易燒 token；Opus fast mode 成本高",
    sourceKeys: ["claudeCode", "claudeModels", "claudePricing"],
  },
  {
    vendor: "Google",
    tool: "Gemini Code Assist / CLI",
    model: "Gemini 2.5 Pro / Flash",
    surface: "IDE / CLI / Google Cloud",
    bestFor: "Google Cloud 專案、快速 code assist、免費/低成本個人工作流",
    cost: "Code Assist individuals 免費；API 依 Gemini Pro/Flash token pricing",
    speed: "快",
    speedRank: 2,
    costInputPer1M: 0,
    costOutputPer1M: 0,
    context: "Gemini Pro 長上下文；Flash 適合快修與批量輔助",
    workflowStyle: "IDE 輔助 + CLI agent；與 Google Cloud 開發生命週期整合",
    strengths: "免費入口強、速度快、Cloud/devops 任務方便",
    tradeoffs: "非 Google 生態大型 repo 的端到端代理成熟度需實測",
    sourceKeys: ["geminiCodeAssist", "geminiModels", "geminiPricing"],
  },
  {
    vendor: "xAI",
    tool: "Grok Build",
    model: "Grok Build 0.1",
    surface: "Terminal CLI",
    bestFor: "早期試用 agentic coding、快速修小功能、想測 xAI coding stack",
    cost: "grok-build-0.1 $1 input / $2 output per 1M tokens；CLI beta 給 SuperGrok/X Premium Plus",
    speed: "早期測試",
    speedRank: 3,
    costInputPer1M: 1.0,
    costOutputPer1M: 2.0,
    context: "256K context",
    workflowStyle: "終端機 coding agent，定位專業軟體工程與複雜 coding work",
    strengths: "價格低、專門 coding model、速度定位明確",
    tradeoffs: "早期 beta；工具生態、穩定度、企業流程成熟度仍需驗證",
    sourceKeys: ["grokBuild", "xaiModels"],
  },
];

# 影片工作台 路線圖：AI 生成＋剪輯＋自動化（2026-11-30）

讀者＝AI 監工／工人。路徑前綴：VW＝`lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/`，VS＝`…/apps/video-service/`，NA＝`…/apps/next-admin/`。
格式：現況（file:line）→ 差距 → 做法 → 為什麼 → 成本 → 優先序。金額 NT$（匯率 32）。開發成本＝SDK 工人估算；使用費＝每次實扣。
優先序：P0＝下一批（便宜、操作者立刻感受得到）；P1＝P0 之後；P2＝有需求再做；$＝要付費實測，等操作者決定。
外部對照查證日 2026-11-30，來源見文末；標「二手」＝官方頁未讀到。

## 0. 外部基準（只列會改變設計的事實）
- 單次 30 秒＋多鏡頭一次生成已是頂規：Kling 4.0 3–30 秒、多鏡頭、最多 10 關鍵幀、15 個參考（10 圖／5 影片）；Seedance 2.5 4–30 秒、50 個參考、時間戳提示詞；Higgsfield Cinema Studio 4.0 30 秒＋30 多種運鏡預設＋節奏（Tempo）。
- 原生音畫同步（對白對嘴、音效、立體聲）＝Kling 4.0、Seedance 2.5、Gemini Omni 1.2、Pika H3 標配。
- Sora 2 App 與 API 已下架（2026-09-24）；Veo Extend 已退役（2026-11-05）；Google 主力＝Gemini Omni 1.2 Flash（3–15 秒，延長只限 Omni）。
- 流程型產品：LTX（腳本→分鏡→鏡頭、角色 Elements、Retake 只重生一段）、CapCut（腳本→可編輯剪輯稿、Beat Sync）、Descript（改字＝改片、Underlord agent）、Runway（Agent 跑 Workflow、MCP）。
- 價格：Gemini Omni 1.2 約 NT$2.2/秒（官方）；Kling 4.0 720p 約 NT$5.0/秒、1080p NT$7.5/秒（fal，二手）；Seedance 2.5 720p 約 NT$7.4/秒（BytePlus token 換算，24fps 假設）、fal NT$15.1/秒；我們現用 Seedance 2.0 Mini NT$2.9/秒、Kling 4.0 Flash NT$3.0/秒（NA `lib/ai/cost-model.ts:203`，Replicate 實扣）。

## A. 劇情與分鏡
- A1 承接動作自動化 [P0]
  - 現況：「接上一鏡的最後一格」是逐鏡手按（VW `scripts/projects-0.js:97`、`:858`）；一鍵成片不會自動做。
  - 差距：成片相鄰鏡頭動作斷裂（位置、手上道具跳）。
  - 做法：鏡頭加 `continuity: "接上一鏡" | "新場景"`（AI 分鏡預填：同場景同人＝接）；autoRun 依序生影片，接的鏡頭用上一鏡最後一格當第一格（已有 `/tools/last-frame`，免費）。
  - 為什麼：剪輯師的 match on action；觀眾不會注意剪接點，只會注意跳。
  - 成本：開發約 NT$300；使用 0（取格本機）。代價：同一集的影片要排隊生，不能並行。
- A2 AI 分鏡輸出完整鏡頭表 [P0]
  - 現況：鏡頭只有景別 5 種（VW `shared/story-cast.js:6`）、畫面描述、旁白、秒數；無運鏡、無動作節點、無聲音欄。範例分鏡庫有運鏡欄但只供參考（VW `scripts/storyboards-0.js:308`）。
  - 做法：AI 分鏡一次回：景別、運鏡（C1 詞庫）、動作起點／終點、對白／音效提示、與下一鏡的接法（D2）；全部是可按的欄位，不是長文。
  - 為什麼：導演的 shot list＝每鏡「誰、做什麼、鏡頭怎麼動、怎麼接」；少一欄，模型就自己猜。
  - 成本：開發約 NT$300；每次分鏡多約 NT$0.5 文字費。
- A3 一段 30 秒多鏡頭一次生成 [$，P1]
  - 現況：每鏡分開生，最長 Seedance 2.0 Mini 15 秒、Kling 4.0 Flash 20 秒（NA `lib/ai/video-motion-models.ts:86`、`:111`）。
  - 做法：同一場景的 3–6 鏡打包成一個時間戳提示詞（「0–5s 近景…／5–12s 中景…」）送 Kling 4.0 或 Seedance 2.5 一次 30 秒；回來後依時間戳切回各鏡（仍可單鏡 Retake）。
  - 為什麼：同一次生成內人物、光線、空間天然一致，比逐鏡參考圖穩；剪輯點由我們切，節奏仍可控。
  - 成本：開發約 NT$500；使用約 NT$150（Kling 4.0 720p）～NT$222（Seedance 2.5 720p）每 30 秒。需先付費實測 F1。

## B. 角色與畫風一致
- B1 角色三視圖＋表情表 [P0]
  - 現況：角色一張主圖；剪紙主圖畫成整張場景而非乾淨立繪（DISPATCH「未開卡」）；鏡頭最多帶 8 張參考（VW `shared/story-cast.js:13`）。
  - 做法：角色頁「生成三視圖」：正面／側面／背面＋3 種表情，白底或去背（VW `backend/bg-remove.cjs` 已有）；鏡頭依景別挑參考（近景帶表情、遠景帶全身）。
  - 為什麼：美術設計的 model sheet；模型只能照它看得到的角度畫。
  - 成本：開發約 NT$300；每個角色約 NT$5–10 生圖費（一次）。
- B2 依畫風自動選模型 [P0]
  - 現況：三個模型按鈕＋說明（VW `backend/generation-policy.cjs:31-32`）；Seedance 拒真人臉（VW `backend/replicate-video.cjs:53`），要使用者自己懂。
  - 做法：專案風格＝插畫類 → 預設 Seedance 2.0 Mini；真人／照片 → 預設 Gemini Omni；被拒（E005）自動改送 Gemini 並說明，不扣錢。
  - 為什麼：導演不該記模型脾氣；實測結論已在 NA `MeasuredRuns.tsx`（剪紙 Mini 最佳、真人 Omni 最佳）。
  - 成本：開發約 NT$150；使用 0。
- B3 一致性比對 → 自動重生 [P1]
  - 現況：W7 比對每鏡中段／結尾格與核准角色（VW `scripts/projects-bible.js:7`），只報告。
  - 做法：分數低於門檻的鏡頭，在預算內自動重生一次（換種子／加參考）；第二次仍低就停下給人看。
  - 成本：開發約 NT$300；比對約 NT$0.5/格，重生＝一支鏡頭費。
- B4 全片色調統一 [P2]：成片前每鏡對第一鏡做色彩匹配（ffmpeg，免費）；調色師的 look。開發約 NT$200。

## C. 鏡頭語言與運鏡
- C1 運鏡詞庫按鈕 [P0]
  - 現況：無運鏡欄位（A2）。
  - 做法：一列按鈕：固定、推、拉、左右搖、上下搖、跟拍、環繞、升、降、手持、緩慢推近；每顆對應各模型實測有效的英文句子（照 W9「風格句排最前」同一位置規則）。
  - 為什麼：運鏡是情緒（推＝靠近內心、拉＝孤立）；Higgsfield 靠 30 多種預設贏在這裡。
  - 成本：開發約 NT$200；驗證每種運鏡×3 模型約 30 支 5 秒＝約 NT$450 [$]。
- C2 首尾幀 [P1]
  - 現況：只有第一格（VW `backend/generation-policy.cjs:44` `FIRST_FRAME_MODELS`）。
  - 做法：下一鏡的畫面當這鏡的尾幀（Kling、Gemini Omni 支援首尾幀）；與 A1 互補：A1 接頭、C2 接尾。
  - 成本：開發約 NT$300；使用同一般生成。
- C3 參考影片帶運鏡 [P2]：Kling 4.0 收參考影片；先等 A3 實測再說。

## D. 轉場與節奏
- D1 轉場長度 [完成] W18：0.5／1／1.5／2 秒，預設 1 秒，⑤ 與快速輸出共用；轉場不得長於片頭／片尾（VW `shared/episode-spine.js` `joinProblem`）；VS 會把鏡頭間轉場縮到最短鏡頭的一半（VS `pipeline.py:831`）。
- D2 每個接點各自選接法 [P1]
  - 現況：一集只有一種轉場（`episode.join`，VW `shared/episode-spine.js:12`）。
  - 做法：預設硬切；AI 分鏡在「時間跳躍／換地點」的接點標溶解、「段落結束」標黑場；使用者可逐接點改。VS `_xfade_scenes` 改吃每接點的種類與長度。
  - 為什麼：剪輯常規＝連續動作硬切、時間流逝才溶解；全片同一溶解就是「韻律不滑順」的根本原因之一。
  - 成本：開發約 NT$400（VW＋VS 兩層）；使用 0。
- D3 剪輯點對齊音樂節拍 [P1，依賴 E1]
  - 現況：只有「依鏡頭長度建議 BPM」（VW `scripts/editor-panes/audio.js:170`）；鏡頭長度跟旁白走（VS `pipeline.py:528` 最多放慢 1.25 倍）。
  - 做法：VS 讀配樂拍點（ffmpeg／aubio，免費）；每個剪輯點移到最近的拍點（±0.3 秒內，由放慢或裁尾吸收）；轉場長度取 1 或 2 拍。
  - 為什麼：CapCut Beat Sync 的核心；觀眾感受到的「順」多半是剪在拍上。
  - 成本：開發約 NT$400；使用 0。
- D4 J-cut／L-cut [P2]：旁白比畫面早 0.3 秒進下一鏡；剪輯師最常用的口白順化。開發約 NT$200。

## E. 聲音
- E1 快速輸出加配樂＋自動壓低 [P0]
  - 現況：快速輸出每鏡只有旁白音軌（VS `pipeline.py:588`、`:591` 只 map `[1:a]`）；配樂只在剪輯器手動（VW `scripts/editor-panes/audio.js:2`）；ElevenLabs 音樂要付費方案（402，NA `MeasuredRuns.tsx:227`）。
  - 做法：快速輸出／一鍵成片加「配樂」：素材庫音樂或 Lyria 生成；旁白時自動壓低（ffmpeg sidechaincompress）；結尾淡出。
  - 為什麼：沒有配樂的成片聽起來像草稿；這是成本最低、感受最大的一步。
  - 成本：開發約 NT$300；Lyria 一首約見 NA `MeasuredRuns.tsx:225`，素材庫音樂 0。
- E2 保留鏡頭原生音效 [P0]
  - 現況：Seedance／Kling 生成的音效（腳步、環境）在快速輸出被丟掉（同 E1 行號）。
  - 做法：每鏡選「原生音效：保留（壓到 -18dB）／不要」，與旁白混音。
  - 為什麼：音效是空間感；已付錢生成的聲音不該丟。
  - 成本：開發約 NT$200；使用 0。
- E3 每個角色固定聲線＋情緒 [P1]
  - 現況：快速輸出聲線只 Edge／OpenAI（VW `backend/quick-render.cjs:73`）。
  - 做法：角色卡綁聲線（含 ElevenLabs，VW `backend/speech.cjs`）；台詞依角色出聲；旁白另一條。
  - 成本：開發約 NT$300；ElevenLabs 免費方案每月 10,000 點內 0。
- E4 對嘴 [$，P1]
  - 現況：未接（VW `scripts/generator-controls.js:237`、`scripts/tools-voice-music.js:105`）。
  - 做法 A：有對白的鏡頭直接用模型原生對白（Kling 4.0／Gemini Omni 支援對嘴、多說話者）；做法 B：生成後再對嘴（Kling Lipsync 等）。先測 A，因為一次付費。
  - 成本：開發約 NT$300；實測 3 支×5 秒約 NT$45 [$]。

## F. 30 秒長鏡頭（全部要付費實測，等操作者決定）
- F1 Kling 4.0（非 Flash）30 秒 720p，同小夜剪紙參考圖：約 NT$150（fal 二手價）；看人物是否 30 秒不走樣、多鏡頭切換是否照時間戳。
- F2 Seedance 2.5 30 秒 720p，同條件：約 NT$222（BytePlus）／NT$454（fal）；另看是否仍拒真人臉。
- F3 Gemini Omni 1.2 15 秒＋延長到 25 秒：約 NT$55；看延長接縫。
- 前置：Replicate 餘額不足（402）、SDK 額度用完；F1／F2 可能要開 fal 或 BytePlus 帳號（新供應商＝新金鑰，操作者決定）。

## G. 自動化
- G1 一鍵成片改在主機跑 [P0]
  - 現況：一鍵成片只在專案頁開著時推進（VW `scripts/projects-0.js:1071`）；關掉頁面就停（「成片後」的草稿段才在主機排程）。
  - 做法：把 `EpisodeSpine.autoRunNext`（純函式，VW `shared/episode-spine.js`）搬到 VW 後端的排程迴圈；頁面只顯示進度。
  - 為什麼：自動化的定義＝人不在也會做完；批次、排程都建立在這上面。
  - 成本：開發約 NT$500；使用 0。
- G2 大綱 → 成片一條龍含「動起來」 [P1，依賴 G1、B2]
  - 現況：一鍵成片補的是「畫面」（AI 生圖／圖庫），影片段要逐鏡手按（VW `scripts/projects-0.js:653`）。
  - 做法：一鍵成片多一步「缺影片的鏡頭用 B2 選的模型動起來」，照 A1 順序、在花費上限內（VW `scripts/projects-0.js:669`）。
  - 成本：開發約 NT$400；使用＝鏡頭數×約 NT$15（5 秒）。
- G3 多集批次＋排程 [P2]：一季 N 集排隊、每晚跑、早上給審片清單。開發約 NT$300。
- G4 對外 API／MCP [P2]：Runway、Kling 都已開 MCP；等 G1 穩定再開。

## H. 品質檢查
- H1 成片前自動審片擴充 [P1]
  - 現況：黑畫面、凍結、響度（VS `server.py:263-291`）；一致性比對（B3）。
  - 做法：再加：參考圖被當成畫面內的畫（Seedance Fast 失敗型）、開頭殘留設定圖／黑邊（W8 失敗型）、字幕超出畫面、成片響度 -14 LUFS；不過就停在審片並指出哪一鏡。
  - 為什麼：已實測過的失敗型都要變成機器檢查，不靠人看。
  - 成本：開發約 NT$400；每支約 NT$1（看圖模型抽格）。
- H2 失敗自動換路 [P1]：E005、版權音訊被拒等已知錯誤（VW `backend/replicate-video.cjs:53-57`）→ 自動換 B2 的第二模型重送一次。開發約 NT$150。

## I. 成本控制
- I1 草稿先低解析 [P1]：先 480p／短秒數看動作，確認後才 720p 正式生；Gemini Omni 草稿、LTX 分級都這樣做。開發約 NT$200；省約一半重生費。
- I2 供應商不單押 Replicate [P1]：Replicate 餘額不足就全停（DISPATCH R24、R31）；同模型接第二通道（Seedance→BytePlus、Kling→官方或 fal），以 NA `lib/ai/cost-model.ts` 為唯一價目，自動走便宜且有餘額的。開發約 NT$500；新帳號需操作者開。
- I3 每集成本表 [P2]：預算上限已有（VW `scripts/projects-0.js:669`）；加「這集花了多少、花在哪」對帳列。開發約 NT$150。

## 建議順序
1. P0 一批（約 NT$2,250 開發）：G1 → A1 → B2 → E1＋E2 → B1 → A2＋C1。
2. 付費實測（操作者決定）：C1 運鏡驗證 NT$450、E4 對嘴 NT$45、F1 NT$150、F2 NT$222、F3 NT$55。
3. P1：D2 → D3 → A3（依 F 結果）→ C2 → B3 → H1 → H2 → E3 → I1 → I2 → G2。

## 來源
- Kling 4.0：kling.ai/blog/kling-4-ai-video-model；fal 價（二手）aireiter.com/blog/kling-4-0-api-pricing-fal-cost-vs-seedance-vidu
- Seedance 2.5：dreamina.capcut.com/resource/seedance-2-5-launch；fal.ai/models/bytedance/seedance-2.5/text-to-video/llms.txt；docs.byteplus.com/docs/en/modelark/model-pricing.md；capcut.com/tools/seedance-2-5
- Gemini Omni／Flow：blog.google/innovation-and-ai/technology/developers-tools/introducing-gemini-omni-1-2-flash/；support.google.com/flow/answer/16352836；aistudio.google.com/docs/pricing
- Sora 下架：developers.openai.com/api/docs/models/sora-2
- Runway：runway.com/changelog；runway.com/pricing；docs.dev.runwayml.com/api-details/api_changelog/；runway.com/product/aleph-2
- Higgsfield：higgsfield.ai/blog/cinema-studio-4-0；higgsfield.ai/blog/best-ai-video-consistent-characters
- Pika：pika.art/pricing；pika.art/blog/pika-h3-flex
- CapCut：capcut.com/help/auto-cut-in-capcut；capcut.com/resource/ai-video-generator-guide
- Descript：descript.com/underlord；descript.com/features
- LTX：docs.ltx.io/pricing.md；ltx.io/blog/ltx-studio-tutorial

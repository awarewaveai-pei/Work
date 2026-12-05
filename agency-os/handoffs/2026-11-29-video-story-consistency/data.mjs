// 影片工作台「故事片人物一致」監工台 -- 唯一的狀態來源。改這裡，然後 `node build.mjs` 重生 supervisor.html，`node check.mjs` 驗規則，再發布到同一個網址。
// 版面在 scripts/supervisor-kit（各監工台同一套）。細節正本在 DISPATCH.md（每批的 commit、job、RISKS 原文）；這裡只放狀態與白話。
// 狀態：未開始＝not_started；進行中＝in_progress；已上線＝done（必有 commit）。

const D = 'agency-os/handoffs/2026-11-29-video-story-consistency/';
const VW = 'node lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/tests/';
const LIVE = '線上實走：要登入正式站，部分要付費';
export const META = {
  title: '影片工作台・故事片人物一致 監工台',
  updated: '2026-12-05',
  plan: `${D}ROADMAP.md`,
  roadmap: 'https://claude.ai/artifact/LX2zpbvUVWB7wDX5QFEkEe',
  dispatch: `${D}DISPATCH.md`,
  self: D,
  site: 'https://video.aware-wave.com',
};

export const COPY = {
  sub: '目標：同一組角色在每個鏡頭都長得一樣，鏡頭接得順，一鍵就能出整支片；每顆花錢的按鈕都標價。測試專案是正式站的「實測｜深夜的塔羅牌」。共 {total} 張卡。',
  updated: '更新於 {date}',
  nav: { now: '現況', steps: '批次與卡', safe: '不會弄壞現有的東西', open: '要你做的事', risks: '風險與處置', spend: '付費實測花費', paths: '檔案' },
  now: { h: '現況', lead: '目前在正式站上真的能不能用。' },
  steps: { h: '批次與卡', lead: '同一批的卡同時進行，各自改不同的檔案；整批交回後一起看風險，處理完才部署。', count: '{done}／{total} 已上線' },
  safe: { h: '不會弄壞現有的東西', lead: '每批都照同一套規則上線。' },
  open: { h: '要你做的事', lead: '只有這幾步需要你。做到那一步時才問，一次問一件。', none: '目前沒有需要你決定的事。', count: '{n} 項', before: '在 {code} 之前', src: '出處' },
  risks: { h: '風險與處置', lead: '每條風險都有處置：現在處理、實測驗證，或記下不處理的理由。', act: '處置' },
  spend: { h: '付費實測花費', lead: '每次付費實測都經你同意。匯率 32。', total: '合計 {sum}（未記金額的不算）', none: '未記' },
  paths: { h: '檔案', plan: '路線圖（文字）', roadmap: '路線圖頁', dispatch: '派工與驗收', site: '正式站', self: '本頁來源', howto: '修改 data.mjs 後，執行 node build.mjs 和 node check.mjs，再重新發布到同一個網址。' },
  label: { yes: '可以', no: '還不行', todo: '未開始', doing: '進行中', done: '已上線', risk: '風險', who: '模型', evidence: '完成的樣子', details: '細節', depends: '需先完成', none: '無', files: '檔案', card: '卡片', doneAt: '上線於', decided: '決定', group: '可同時進行：', item: '第 {n} 張' },
};

export const NOW = [
  { what: '專案帶入「我的角色」，角色圖真的送進生圖與生影片。', state: 'yes', ev: '線上帶入小夜一次帶齊名稱、設定、圖；生圖模型每顆標「帶角色圖／不帶角色圖」，選錯跳紅框。' },
  { what: '角色有三視圖和表情表（六種表情），近景帶表情表、遠景帶三視圖。', state: 'yes', ev: '付費實測：臉、毛衣、鞋子都對得上。' },
  { what: '影片模型只留三個：Gemini Omni、Seedance 2.0 Mini、Kling 4.0 Flash，按鈕都標價。', state: 'yes', ev: '剪紙等插畫風自動用 Seedance，真人風自動用 Gemini。' },
  { what: '一鍵成片在主機上跑，關掉頁面也會跑完；舊紀錄裡的成片也會自己去問供應商結果。', state: 'yes', ev: '線上 job 9eff080c 跑完、成品進專案。' },
  { what: '下一鏡可以從上一鏡最後一格開始；也可以指定尾幀（停在下一鏡的畫面）。', state: 'yes', ev: '12-05 付費實測 Seedance 尾幀 NT$11.5：構圖到位，但兩鏡差很多時畫風會跑。鏡頭卡已寫「尾幀只適合同一場景的連續動作，差很多改用溶解」。' },
  { what: '每個接點各自選硬切、溶解或黑場；剪接點對齊配樂拍子。', state: 'yes', ev: '全是程式做的，不花錢。12-05 上線。' },
  { what: '每個角色有固定聲線，台詞用那個聲音唸；一鍵成片會自己配台詞。', state: 'yes', ev: '12-05 上線；配音算進每集成本表與花費上限，同一句不重收。' },
  { what: '每集一張成本表：每一步、每個鏡頭、每個模型花多少，對照上限。', state: 'yes', ev: '12-05 上線（批 14）。' },
  { what: '全片色調統一；每個接點可設旁白早進或晚進 0.3 秒（J-cut／L-cut）。', state: 'yes', ev: '12-05 上線，影片服務健康檢查兩項都開著；正式站鏡頭卡看得到選項、設了會存。快速輸出等你重新登入後實走。' },
  { what: '一鍵成片的圖庫補位與草稿檢查在主機跑，頁面全關也會跑完。', state: 'yes', ev: '12-05 上線，主系統兩條內部路由已回應；圖庫補位等你重新登入後實走一次（免費）。' },
  { what: '先出草稿（480p、最短秒數）看動作，滿意再出正式版。', state: 'yes', ev: '12-05 付費實測 NT$5.12：剪紙畫風保留，沒蓋掉正式影片。' },
  { what: '成片前自動審片（字幕出界、黑畫面、凍結、音量對到 -14 LUFS）；人物分數太低自動重生一次。', state: 'yes', ev: '12-05 上線；重生有上限，卡片寫原因與價錢。' },
  { what: '兩個分頁同時改同一個專案，不會默默丟掉修改。', state: 'yes', ev: '12-05 正式站兩分頁同時設尾幀：兩個都留住，提示「兩邊的修改都已保存」。撞到同一處會說「沒存到，請重做」。' },
  { what: '鏡頭接縫不跳回、不閃黑、不凍結；轉場長度可選 0.5、1、1.5、2 秒。', state: 'yes', ev: '線上快速輸出：凍結 0、硬切 0。' },
  { what: '推、拉、搖模型做不到時改用後製做；成品下方顯示提示詞全文。', state: 'yes', ev: '後製最多放大 15%，畫面稍軟。' },
  { what: '生圖、批次生成、一致性比對花錢前標價並在頁內確認。', state: 'yes', ev: '線上看過：四張總價約 NT$2.55，按取消沒扣錢。' },
  { what: '側欄「使用教學」兩支教學片，按章節直接跳。', state: 'yes', ev: '線上兩支都能播、章節跳對時間。' },
  { what: '同場景幾個鏡頭一次生成 30 秒。', state: 'no', ev: '還沒做：要先付費實測（見「要你做的事」）。' },
  { what: 'Replicate 沒錢時改走第二家供應商。', state: 'no', ev: '還沒接：fal.ai 帳號餘額 US$5.05、同模型 12-05 實測可用；以後以筆電本地端為主，這張排在本地端工作之後。' },
  { what: '環繞、升降。', state: 'no', ev: '沒有模型實測做得到，按鈕標「需實測」；你 12-03 決定不花錢測。' },
];

const C = 'DISPATCH.md', P1 = 'briefs/P1-COMMON.md';
const live = { manual: LIVE };
export const STEPS = [
  { n: 1, code: '批0', group: 'G0', title: '生成檔 503、多張參考圖', plain: '生成的圖片全部打不開（503）、許可偶發失敗都修好；可以帶多張參考圖。', gate: '線上圖片 200；Gemini 帶三張參考圖成功。', risk: 'Medium', model: '監工', status: 'done', depends: [], card: C, commit: 'ef7bbfc0e', verify: live },
  { n: 2, code: '批1', group: 'G1', title: '專案帶入我的角色', plain: '專案可以帶入「我的角色」，分鏡綁角色，角色描述進提示詞；角色頁風格清單和專案同一份、下拉改按鈕。', gate: '線上帶入小夜一次帶齊名稱、設定、圖。', risk: 'Medium', model: 'Opus 5.5、Sonnet 5.5', status: 'done', depends: [], card: 'briefs/W1.md', commit: 'c3d1cd3ac', verify: live },
  { n: 3, code: '批2', group: 'G2', title: '讓這鏡動起來', plain: '用角色圖直接生影片，秒數照鏡頭，卡片上看得到進度；生圖標價修正。', gate: '線上 Gemini 6 秒、Veo 8 秒成功。', risk: 'Medium', model: 'Opus 5.5', status: 'done', depends: ['批1'], card: 'briefs/W2.md', commit: '4e8f82849', verify: live },
  { n: 4, code: '批3', group: 'G3', title: '接上一鏡、比對影片', plain: '接上一鏡；一致性比對也比影片；用角色圖生影片開頭不再出現參考圖和黑邊。', gate: '線上鏡頭 4＝鏡頭 3 最後一格。', risk: 'Medium', model: 'Opus 5.5', status: 'done', depends: ['批2'], card: 'briefs/W5.md', commit: '1fca08d76', verify: live },
  { n: 5, code: '批4', group: 'G4', title: '畫風照專案', plain: '用角色圖生影片時，畫風照專案風格。', gate: '已部署。', risk: 'Low', model: 'Opus 5.5', status: 'done', depends: [], card: 'briefs/W9.md', commit: '64570864a', verify: live },
  { n: 6, code: '批5', group: 'G5', title: '接 Seedance、Kling', plain: '接上 Seedance 2.0 Mini、Kling 4.0 Flash（有聲）；實測紀錄頁加故事片兩組。', gate: '線上 Seedance 4 秒：剪紙風、人物一致、有聲，實扣＝標價 NT$11.5。', risk: 'Medium', model: 'Opus 5.5', status: 'done', depends: [], card: 'briefs/W10.md', commit: '41811907e', verify: live },
  { n: 7, code: '批6', group: 'G6', title: '模型精簡、破框、接縫', plain: '模型只留三個；破框介面固定、愛心實心紅；結果視窗按鈕修好；提示詞顯示；接縫、轉場、凍結修好；⑤ 設片頭片尾；轉場長度可選。', gate: '線上破框重跑、快速輸出凍結 0。', risk: 'Medium', model: 'Opus 5.5', status: 'done', depends: [], card: 'briefs/W17.md', commit: 'b8bffac50', verify: live },
  { n: 8, code: '批7', group: 'G7', title: '路線圖 P0', plain: '一鍵成片在主機跑、接上一鏡、依畫風選模型、運鏡按鈕、配樂加原聲、三視圖加表情表；人物只認圖、人物檢查、後製運鏡。', gate: '付費實測 NT$81：接上一鏡、依畫風選模型、三視圖都有效；運鏡只有「推」有效。', risk: 'Medium', model: 'Opus 5.5', status: 'done', depends: [], card: C, commit: '985b80303', verify: live },
  { n: 9, code: '批8', group: 'G8', title: '價格、確認框、鏡頭長度', plain: '生圖標價照實際扣款；花錢前在頁內確認；快速輸出每鏡取影片和旁白較長的那個。', gate: '線上確認框取消不扣錢；長鏡頭成片 18.8 秒、凍結 0。', risk: 'Medium', model: 'Opus 5.5', status: 'done', depends: [], card: C, commit: '89481b168', verify: live },
  { n: 10, code: '批9', group: 'G9', title: '使用教學頁', plain: '側欄「使用教學」頁，章節可跳。', gate: '線上 mp4 回 206、章節跳對時間。', risk: 'Low', model: '監工', status: 'done', depends: [], card: C, commit: 'd62eba354', verify: live },
  { n: 11, code: '批10', group: 'G10', title: '建立剪輯檔停住', plain: '「建立剪輯檔」停在工具清單的根因（讀資料也在寫）修掉。', gate: '本機兩分頁重現修前 409＋重載、修後正常。', risk: 'Medium', model: '監工', status: 'done', depends: [], card: C, commit: '94c99d7e4', verify: { cmd: `${VW}g2-read-no-write.cjs` } },
  { n: 12, code: '批11', group: 'G11', title: '兩支教學片', plain: '使用教學兩支影片（完整流程、開專案後所有功能）。', gate: '線上兩支都能播、章節跳對時間。', risk: 'Low', model: '監工', status: 'done', depends: ['批9'], card: C, commit: '88d96fe0b', verify: live },
  { n: 13, code: '批12', group: 'G12', title: '生圖帶角色圖、時間與光線', plain: '生圖模型帶角色圖（能帶的送、不能帶的標明並警告）；場景的時間與光線每一鏡都帶上。', gate: '線上看過鏡頭卡標示、紅框警告、時間與光線按鈕（沒花錢）。', risk: 'Medium', model: 'Opus 5.5', status: 'done', depends: [], card: C, commit: 'b7b81fba8', verify: live },
  // 批 13：路線圖 P1 第一波，三條線（L1 輸出、L2 生成、L3 審片）
  { n: 14, code: 'C2', group: 'G13', title: '首尾幀', plain: '動起來可以指定尾幀：這鏡結尾停在下一鏡的畫面（Seedance、Gemini 首尾幀；Kling 不收）。', gate: '12-05 付費實測 Seedance 尾幀 NT$11.5，構圖到位；兩鏡差很多時畫風會跑。', risk: 'Medium', model: 'Opus 5.5', status: 'done', depends: [], card: P1, commit: 'b01ece74e', verify: { cmd: `${VW}c2-last-frame.cjs` } },
  { n: 15, code: 'H2', group: 'G13', title: '不扣錢的錯誤自動再送一次', plain: '供應商回「不扣錢」的已知錯誤時，自動再送一次。', gate: '程式測試通過。', risk: 'Low', model: 'Sonnet 5.5', status: 'done', depends: [], card: P1, commit: 'b88b8c439', verify: { cmd: `${VW}replicate-video.cjs` } },
  { n: 16, code: 'I1', group: 'G13', title: '草稿', plain: '先出 480p、最短秒數的草稿看動作，滿意再出正式版。', gate: '12-05 付費實測 NT$5.12：畫風保留、沒蓋掉正式影片。', risk: 'Low', model: 'Opus 5.5', status: 'done', depends: [], card: P1, commit: '0b01b1ad8', verify: { cmd: `${VW}i1-draft.cjs` } },
  { n: 17, code: 'D2', group: 'G13', title: '每個接點各自接法', plain: '每個接點各自選硬切、溶解或黑場；AI 分鏡先填好，每個都能改。', gate: '程式測試通過；12-05 上線。', risk: 'Medium', model: 'Opus 5.5', status: 'done', depends: [], card: P1, commit: '7f3972a84', verify: { cmd: `${VW}d2-cut-joins.cjs` } },
  { n: 18, code: 'H1', group: 'G13', title: '成片前審片', plain: '成片前檢查字幕出界、黑畫面、凍結，音量對到 -14 LUFS。', gate: '影片服務測試通過（Docker）；12-05 上線。', risk: 'Medium', model: 'Opus 5.5', status: 'done', depends: [], card: P1, commit: '14bba0a47', verify: { manual: '影片服務測試要在 Docker 裡跑' } },
  { n: 19, code: 'G1b', group: 'G13', title: '一鍵成片自己問結果', plain: '一鍵成片每一步自己去問供應商結果，不靠頁面開著。', gate: '程式測試通過；12-05 上線。', risk: 'Medium', model: 'Opus 5.5', status: 'done', depends: [], card: P1, commit: '5e14a98ab', verify: { cmd: `${VW}g1b-history-keeps-run.cjs` } },
  { n: 20, code: 'B3', group: 'G13', title: '人物低分自動重生', plain: '人物分數太低自動重生一次，卡片寫原因與價錢。', gate: '程式測試通過；12-05 上線。', risk: 'Medium', model: 'Opus 5.5', status: 'done', depends: ['H1'], card: P1, commit: 'd69612426', verify: { cmd: `${VW}p0-auto-run.cjs` } },
  { n: 21, code: 'D3', group: 'G14', title: '剪接點對齊拍子', plain: '讀配樂的拍子，剪接點移到最近的拍上（前後 0.3 秒內）。', gate: '程式測試通過；12-05 上線，影片服務回報支援。', risk: 'Medium', model: 'Opus 5.5', status: 'done', depends: ['D2'], card: P1, commit: '016be85bc', verify: { cmd: `${VW}d3-beat-sync.cjs` } },
  { n: 22, code: 'E3', group: 'G14', title: '角色固定聲線', plain: '每個角色固定一個聲音，台詞用那個聲音唸。', gate: '程式測試通過；12-05 上線，影片服務回報支援。', risk: 'Medium', model: 'Opus 5.5', status: 'done', depends: [], card: P1, commit: '2ee1c28e2', verify: { cmd: `${VW}e3-character-voice.cjs` } },
  { n: 23, code: 'C2b', group: 'G14', title: '兩分頁存檔不丟修改', plain: '另一個分頁先存檔時，把這邊的修改合進去再存，不再整份丟掉；撞到同一處才說「沒存到，請重做」。尾幀列加何時改用溶解的說明。', gate: '12-05 正式站兩分頁同時設尾幀：兩個都留住。', risk: 'Medium', model: 'Opus 5.5', status: 'done', depends: ['C2'], card: C, commit: '57f1a915b', verify: { cmd: `${VW}c2b-two-tab-save.cjs` } },
  // 批 14：免費、純程式（路線圖 P2 三項＋三條掛著的風險）
  { n: 24, code: 'B4', group: 'G16', title: '全片色調統一', plain: '成片前每個鏡頭對一個參考鏡頭做色彩匹配，切鏡頭時顏色不跳。用程式做，不花錢。', gate: '兩段色調不同的測試片，第二段輸出顏色接近第一段；關掉時輸出和今天一樣。', risk: 'Medium', model: 'Opus 5.5', status: 'done', depends: [], card: 'briefs/P2.md', commit: '88f3fff65', verify: { cmd: `${VW}b4-color-match.cjs` } },
  { n: 25, code: 'D4', group: 'G16', title: '聲音先進或延後（J-cut／L-cut）', plain: '下一鏡的台詞可以比畫面早一點進來，或上一鏡的聲音延到下一鏡；每個接點各自設，預設 0.3 秒。', gate: '測試量到聲音起點和畫面切點差在一格內；字幕跟聲音走；拍點對齊不受影響。', risk: 'Medium', model: 'Opus 5.5', status: 'in_progress', depends: ['D2'], card: 'briefs/P2.md' },
  { n: 26, code: 'E3b', group: 'G16', title: '一鍵成片自動配台詞', plain: '一鍵成片自己幫角色台詞配音，算進報價和花費上限；台詞沒改就不會再收一次錢。', gate: '測試：兩句台詞各配一次；重跑不再配；上限不夠就停在這一步並寫原因；配音那一列出現在每集成本表。', risk: 'Medium', model: 'Opus 5.5', status: 'done', depends: ['E3'], card: 'briefs/P2.md', commit: '375cfc6b0', verify: { cmd: `${VW}p0-auto-run.cjs` } },
  { n: 27, code: 'R35', group: 'G16', title: '素材補位改在主機跑', plain: '一鍵成片的素材補位與草稿檢查改在主機跑，關掉頁面也會完成；做不到就寫明原因。', gate: '測試：頁面關著，含素材補位的一鍵成片跑完；同一步只有一邊在送。', risk: 'Medium', model: 'Opus 5.5', status: 'done', depends: [], card: 'briefs/P2.md', commit: '73d260185', verify: { cmd: `${VW}p0-auto-run.cjs` } },
  { n: 28, code: 'I3', group: 'G16', title: '每集成本表', plain: '每一集一張表：花了多少、花在哪一步、哪個鏡頭、哪個模型，對照花費上限。', gate: '固定的任務資料算出的每列與合計正確；失敗或退款的寫 NT$0 和原因。', risk: 'Low', model: 'Opus 5.5', status: 'done', depends: [], card: 'briefs/P2.md', commit: 'bc5b374ed', verify: { cmd: `${VW}i3-cost-table.cjs` } },
  { n: 29, code: 'R30', group: 'G16', title: '破框 Seedance 介面蓋回', plain: '破框工具用 Seedance 時，模型改掉的頭像、愛心、導覽列都蓋回原樣；主角衝出來的部分照樣看得到。', gate: '用已存的影格離線測：介面區和原樣板一致，主角衝出仍在；不再付費重跑。', risk: 'Medium', model: 'Opus 5.5', status: 'done', depends: ['批6'], card: 'briefs/P2.md', commit: 'db7174eee', verify: { cmd: `${VW}breakout.cjs` } },
  // 下一批（12-05 你提的，排在批 14 之後；都不花錢，除了標明的實測）
  { n: 30, code: 'W1', group: 'G17', title: '換裝送進鏡頭', plain: '角色頁「服裝與配件」存的衣服送進專案：每套衣服各出一張三視圖，每個鏡頭可選這個角色穿哪一套，就把那套的圖送出去；裝備當道具鎖定外觀。', gate: '測試：選了第二套衣服的鏡頭，送出的參考圖是那套的三視圖；沒選的照主圖。', risk: 'Medium', model: 'Opus 5.5', status: 'not_started', depends: [], card: 'DISPATCH.md' },
  { n: 31, code: 'S1', group: 'G17', title: '場景定裝圖（多角度）', plain: '每個場景出一張多角度圖（正、背、左、右加俯視配置），每一鏡依鏡頭方向送對應那一面，家具位置比較不會跑。', gate: '測試：不同景別與方向的鏡頭送出對應的那一面；舊場景沒有定裝圖時照舊。', risk: 'Medium', model: 'Opus 5.5', status: 'not_started', depends: [], card: 'DISPATCH.md' },
  { n: 32, code: 'S2', group: 'G17', title: '3D 場景原型', plain: '用塔羅牌專案的房間試做：每件家具用筆電 Z-Image 免費畫一張剪紙風的圖，筆電轉成 3D 模型，在 Blender 房間裡照配置圖擺好，渲染三個角度；再用筆電 Qwen 改圖（或 Codex）免費把渲染重畫成剪紙風、位置不動。全程 NT$0。', gate: '你看過三個角度的渲染和重畫後的圖，家具位置、大小三張一致。', risk: 'Low', model: 'Opus 5.5', status: 'not_started', depends: [], card: 'DISPATCH.md' },
  { n: 33, code: 'L9d', group: 'G17', title: '筆電模型帶角色圖', plain: '鏡頭卡用筆電 Klein 時送角色圖（引擎收得下兩張），Qwen 改圖也出現在鏡頭卡；再在正式站工作台用筆電模型實畫一張分鏡圖驗收（另一個監工台的 L9c）。', gate: '測試：Klein 送出角色圖、Qwen 沒參考圖時不給按鈕；正式站畫出一張，帳本 NT$0。', risk: 'Medium', model: 'Opus 5.5', status: 'not_started', depends: [], card: 'DISPATCH.md' },
  // 第二波
  { n: 34, code: 'A3', group: 'G15', title: '同場景一次生成 30 秒', plain: '同場景三到六鏡打包成一段有時間點的描述，一次生 30 秒，再照時間切回各鏡；單鏡仍可重生。', gate: '付費實測一支，人物、光線一致，切點對。', risk: 'Medium', model: 'Opus 5.5', status: 'not_started', depends: [], card: C, before: '待決 1', waitFor: '等你批准付費實測' },
  { n: 35, code: 'T1', group: 'G16', title: '影片服務測試加速', plain: '部署影片服務時測試要跑二十六分鐘，其中審片測試一個檔就二十分鐘；換掉很貴的測試畫面，斷言不放鬆。', gate: '和主機同限制的容器裡：審片測試一分鐘內、整套五分鐘內、全綠。', risk: 'Low', model: 'Opus 5.5', status: 'in_progress', depends: [], card: 'DISPATCH.md' },
  { n: 36, code: 'I2', group: 'G15', title: '第二家供應商', plain: '以筆電本地端為主；付費時 Replicate 沒錢就自動改走 fal.ai。fal 上有同一個 Seedance 2.0 Mini，12-05 實測一支 480p 4 秒：131 秒、有聲、剪紙畫風保住，約 NT$9（720p 約 NT$19，比 Replicate 的 NT$11.5 貴）。', gate: '關掉 Replicate 時同一顆按鈕照樣出片，價錢照實記。', risk: 'Medium', model: 'Opus 5.5', status: 'not_started', depends: [], card: C },
];

const ASK = (yes, no) => [{ k: '同意', t: yes, pick: true }, { k: '先不要', t: no }];
export const OPEN = [
  { n: 1, what: '要不要付費實測 A3（同場景一次生 30 秒）？', before: 'A3', src: 'ROADMAP.md A3', options: ASK('實測一支約 NT$150，看人物與切點；開發約 NT$500。', '先不做，維持一鏡一鏡生。') },
];

export const SAFE = [
  { h: '整批一起上線', t: '工人只在自己的分支改檔，不推送、不部署；整批交回後一起看風險，處理完才合併、部署一次。' },
  { h: '部署有退路', t: '只走主機的部署腳本：測試、健康檢查、冒煙測試，失敗自動退回上一版。' },
  { h: '花錢先問', t: '付費實測每次都經你同意；每顆花錢的按鈕都標價，批次在頁內確認。' },
  { h: '不蓋掉別人的資料', t: '兩個分頁同時存檔時伺服器擋舊版本；這邊的修改合進去再存，撞到同一處就說出來。' },
];

export const RISKS = [
  { batch: '還開著', rows: [
    { card: 'B3', risk: '自動檢查人物有沒有走樣，沒用真片驗過準不準；低分重生靠它。', act: '你決定不花錢驗；重生有上限、只一次，卡片寫原因與價錢；看到誤報再調。' },
    { card: 'C2', risk: 'Gemini 尾幀沒付費實測；鏡頭卡沒有 Gemini 首尾幀，要到生成器頁。', act: '接受：兩鏡差很多時任何模型都補不出自然動作，改用溶解；同場景連續動作用 Seedance 尾幀即可。' },
    { card: '批7', risk: '環繞、升降沒有模型實測做得到。', act: '按鈕標「需實測」，不建議模型。' },
    { card: '批7', risk: '鏡頭文字裡自己寫的外觀（例：鏡頭 3「米白毛衣」）仍會送進影片。', act: '保留：可能是刻意換裝；下一輪再看要不要提示。' },
    { card: '批7', risk: '後製運鏡最多放大 15%，畫面略軟。', act: '接受；模型做得到的運鏡不走後製。' },
    { card: '批8', risk: '生圖新價錢只對目前這個生圖模型實測過；沒參考圖那格是推算。', act: '換模型時自動退回官方價（偏高、安全）。' },
    { card: '批8', risk: '影片長於 15 秒的鏡頭，快速輸出只取前 15 秒。', act: '頁面已寫「最多 15 秒」。' },
    { card: 'R30', risk: '模型畫的東西貼著主角（貼得很近）會被當成主角留下，例：袖口旁的紅愛心。', act: '接受：寧可多留一點也不切到主角；看到再調。' },
    { card: 'R30', risk: 'Gemini、Seedance Fast 沒有存下的片可以離線驗。', act: '下次有人用這兩個模型做破框時順便看。' },
    { card: 'R35', risk: '主機跑的圖庫補畫面沒接真的 Pexels 試過，只有測試。', act: '部署後實機跑一次一鍵成片（圖庫補位），免費。' },
    { card: 'R35', risk: '主機做不出浮動通知，停下或完成只看得到狀態條和成本表。', act: '接受。' },
    { card: 'E3b', risk: '配音報價用按分鐘計價的模型時偏高估。', act: '接受：只會提早停，不會超支；預設旁白是免費的 Edge。' },
  ] },
  { batch: '批 14（12-05 已處理）', rows: [
    { card: 'R30', risk: '破框用 Seedance 時，模型改掉的頭像、愛心、導覽列沒蓋回。', act: '已修：主角經過以外的格子一律蓋回範本，實片第三十、六十、一一九格驗過。' },
    { card: 'E3b', risk: '一鍵成片不會自動配角色台詞。', act: '已修：配台詞成為一鍵成片的一步，算進成本表與上限，同句不重收。' },
    { card: 'R35', risk: '一鍵成片的素材補位與草稿檢查要頁面開著。', act: '已修：改在主機跑；部署時主系統與工作台要一起上。' },
  ] },
  { batch: '批 13（12-05 已處理）', rows: [
    { card: 'D2', risk: '新版主系統送接法給舊版影片服務會被拒。', act: '已處理：照順序部署影片服務 → 主系統 → 工作台，三個都健康。' },
    { card: 'C2', risk: '尾幀在「另一個分頁已更新」重載後不見。', act: '已修（C2b）：改成合併再存，正式站兩分頁實測兩個尾幀都留住。' },
    { card: 'C2', risk: 'Seedance 尾幀第一次回「餘額不足」，帳戶其實有錢。', act: 'Replicate 端暫時性，幾分鐘後重送成功；未改程式。長期靠 I2。' },
    { card: 'C2', risk: '兩鏡畫面差很多時，尾幀畫風會跑（Seedance）或最後一秒硬跳（筆電）。', act: '已處理：鏡頭卡尾幀列寫明只用在同一場景，差很多改用溶解（免費）。' },
    { card: 'H1', risk: '審片、人物重生、一鍵成片三張卡當時 Codex 額度用完。', act: '書面自審＋拔掉保護測試變紅驗證；記錄 ORACLE_WAIVED。' },
  ] },
];

export const SPEND = [
  { when: '11-29～30', what: '批 0–5 線上實測與模型比較', ntd: 285 },
  { when: '11-30', what: '破框三模型實測', ntd: 81.5 },
  { when: '11-30', what: '破框工具線上重跑兩支', ntd: 28.8 },
  { when: '11-30', what: '正式流程測試重生四鏡（金額當時未記）', ntd: null },
  { when: '12-03', what: 'Kling 4.0 一次 30 秒', ntd: 151 },
  { when: '12-03', what: 'P0 小額（三視圖、AI 分鏡）', ntd: 3.6 },
  { when: '12-03', what: 'P0 四項付費驗證', ntd: 81 },
  { when: '12-04', what: '表情表驗證', ntd: 0.64 },
  { when: '12-05', what: 'Seedance 尾幀 720p', ntd: 11.5 },
  { when: '12-05', what: 'Seedance 草稿 480p', ntd: 5.12 },
  { when: '12-05', what: '筆電免費首尾幀', ntd: 0 },
  { when: '12-05', what: 'fal.ai Seedance 2.0 Mini 480p 4 秒：只驗證 fal 接得通，對人物一致沒有幫助（估算，fal 帳上還沒扣）', ntd: 9 },
];

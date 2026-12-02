// 筆電免費影片接進影片工作台 監工台 -- 唯一的狀態來源。改這裡，然後 `node build.mjs` 重生 supervisor.html，`node check.mjs` 驗規則。
// 設計正本：PLAN.md；派工與驗收：DISPATCH.md。這裡只放「狀態」與「白話」。
// 狀態：未開始＝not_started；進行中＝in_progress；已併入＝done（必有 commit）。

const D = 'agency-os/handoffs/2026-12-02-local-video-workbench/';
export const META = {
  title: '筆電免費影片 監工台',
  updated: '2026-12-02',
  plan: `${D}PLAN.md`,
  dispatch: `${D}DISPATCH.md`,
  self: D,
};

export const COPY = {
  sub: '在 video.aware-wave.com 的「動起來」多一個「筆電（免費）」來源，跟 Gemini、Replicate 並排。你在網站上操作，影片在筆電顯示卡上生成，NT$0。分鏡圖也可選 Codex 免費生圖。加速的事由另一個監工台負責，這裡不做。共 {total} 張卡。',
  updated: '更新於 {date}',
  nav: { now: '現況', steps: '批次與卡', safe: '不會弄壞現有的東西', open: '到時要你做的事', risks: '風險與處置', paths: '檔案' },
  now: { h: '現況', lead: '目前真的能不能用。' },
  steps: { h: '批次與卡', lead: '同一批的卡同時進行，各自改不同的檔案；整批交回後一起看風險，再開下一批。', count: '{done}／{total} 已併入' },
  safe: { h: '不會弄壞現有的東西', lead: '現有的付費來源原樣保留；筆電是多出來的選項，拿掉就回到今天的樣子。' },
  open: { h: '到時要你做的事', lead: '只有這幾步需要你。做到那一步時才問，一次問一件。', none: '目前沒有需要你決定的事。', count: '{n} 項', before: '在 {code} 之前', src: '出處' },
  risks: { h: '風險與處置', lead: '每批一張表。每條風險都要有處置：現在處理、實測驗證，或記下不處理的理由。', empty: '這一批的工人尚未交回。', cols: '風險', act: '處置' },
  paths: { h: '檔案', plan: '完整計畫', dispatch: '派工與驗收', self: '本頁來源', howto: '修改 data.mjs 後，執行 node build.mjs 和 node check.mjs，再重新發布到同一個網址。' },
  label: { yes: '可以', no: '還不行', todo: '未開始', doing: '進行中', done: '已併入', risk: '風險', who: '模型', evidence: '完成的樣子', details: '細節', depends: '需先完成', none: '無', files: '檔案', card: '卡片', doneAt: '併入於', decided: '決定', group: '可同時進行：', item: '第 {n} 張' },
};

export const NOW = [
  { what: '筆電能免費生成影片。', state: 'yes', ev: '2026-12-02 實測：WSL 裡的 ComfyUI＋Wan 2.2 首尾幀，832×480，一段 5 秒約 9 到 10 分鐘。' },
  { what: '一鏡到底接得起來。', state: 'yes', ev: '15 秒測試片、3 分鐘版前 23 段（115 秒）接縫都連續；你看過，說動作順。' },
  { what: '分鏡圖可以免費畫。', state: 'yes', ev: 'Codex 生圖走 ChatGPT 訂閱，一張約 45 秒、約占 5 小時額度的 0.5%。目前只在筆電上用腳本跑。' },
  { what: '影片工作台能選筆電來源。', state: 'no', ev: '第一、二批要做的事。工作台現在只有 Gemini 和 Replicate 兩個付費來源。' },
  { what: '工作台能用尾幀。', state: 'no', ev: '畫面已有首幀和尾幀欄位，但後端一律擋下「尾幀控制需要專用服務，尚未接入」。筆電來源會是第一個能用尾幀的。' },
  { what: '能沿用生圖的筆電佇列。', state: 'no', ev: '不能：那個佇列存在記憶體、工作只租 4 分鐘，影片一段要 10 分鐘。影片另做一個存在硬碟、能排很多段的佇列。' },
  { what: '生成速度已定案。', state: 'no', ev: '加速監工台在測；定案後只換 L8 的引擎內部，網站和工人不動。' },
];

const C = 'PLAN.md';
export const STEPS = [
  // 第一批
  { n: 1, code: 'L1', group: 'B1', title: '工作台的筆電佇列與來源', plain: '在影片工作台加一個「筆電」來源，用法跟 Gemini、Replicate 一樣。工作排進存在硬碟上的佇列，主機重開也不會丟。筆電來領工作、回報進度、交回影片。',
    gate: '測試涵蓋：領工作、筆電斷線後工作退回佇列、交回影片、取消、主機重開後佇列還在。別的帳號看不到筆電來源。Gemini、Replicate 的既有測試一行不改全過。', risk: 'Medium', model: 'Opus 5.5', status: 'in_progress', depends: [], card: 'briefs/L1.md' },
  { n: 2, code: 'L2', group: 'B1', title: '筆電上的影片工人', plain: '筆電上一支小程式：去網站領工作、下載首尾幀、叫引擎生成、把影片傳回去。跟生圖用同一顆「啟動筆電」按鈕一起開。只往外連，主機不會連進筆電。',
    gate: '用假網站和假引擎測：領工作、回報進度、交回；中途取消會停；引擎失敗回報錯誤；顯示卡被加速測試占用時不領工作。', risk: 'Medium', model: 'Opus 5.5', status: 'in_progress', depends: [], card: 'briefs/L2.md' },
  { n: 3, code: 'L3', group: 'B1', title: '引擎接口第一版', plain: '把今天在筆電上跑的生成腳本收進程式庫，包成一個固定的「生成一段」指令。之後加速版只換裡面，外面不動。也補上「只有首幀」的照片動。',
    gate: '同一對分鏡圖（K04 → K05）跑出 81 格影片；只給首幀跑出一段照片動。', risk: 'Low', model: 'Sonnet 5.5', status: 'in_progress', depends: [], card: 'briefs/L3.md' },
  // 第二批
  { n: 4, code: 'L4', group: 'B2', title: '工作台畫面', plain: '「動起來」多兩顆按鈕：「筆電（免費）照片動」和「筆電（免費）首尾幀」，標 NT$0 和「一段約 9 分鐘」。筆電沒開時顯示「筆電離線」和「啟動筆電」。首尾幀可一鍵把下一鏡的分鏡圖當尾幀。卡片顯示排第幾、跑了幾分鐘。',
    gate: '本機實看兩顆按鈕、離線提示、一鍵帶入尾幀、進度；別的帳號看不到；沒有下拉選單。', risk: 'Medium', model: 'Opus 5.5', status: 'not_started', depends: ['L1'], card: C, before: '待決 2' },
  { n: 5, code: 'L5', group: 'B2', title: '分鏡圖可選 Codex 免費生圖', plain: '工作台畫分鏡圖時，模型清單多「Codex（免費）」，只給你本人。筆電畫好自動帶回工作台。',
    gate: '原本的付費生圖不變；筆電沒開時說清楚原因；測試加一條「等筆電畫完再取回」。', risk: 'Low', model: 'Sonnet 5.5', status: 'not_started', depends: [], card: C },
  { n: 6, code: 'L6', group: 'B2', title: '一鏡到底接片', plain: '首尾幀接起來的兩段，接縫那一格會重複一次（前段最後一格＝後段第一格），看起來會頓一下。快速輸出在「轉場＝無」時自動去掉重複的那一格。',
    gate: '兩段各 81 格，接起來是 161 格；其他轉場的輸出不變。', risk: 'Low', model: 'Sonnet 5.5', status: 'not_started', depends: [], card: C },
  // 第三批
  { n: 7, code: 'L7', group: 'B3', title: '部署與線上實走', plain: '兩個服務一次部署。然後在正式站從頭走一次：開專案 → Codex 畫四格分鏡圖 → 每鏡選筆電首尾幀 → 快速輸出 15 秒，跟今天的測試片比。',
    gate: '正式站做出 15 秒一鏡到底，接縫連續；帳本記 NT$0；付費來源照常可用。', risk: 'High', model: 'Opus 5.5', status: 'not_started', depends: ['L1', 'L2', 'L3', 'L4', 'L5', 'L6'], card: C, before: '待決 1' },
  // 之後
  { n: 8, code: 'L8', group: 'B4', title: '換成加速版引擎', plain: '加速監工台定案後，把 L3 的引擎內部換成加速版。網站和筆電工人都不動。',
    gate: '同一段重跑，畫面不變差，記下新舊秒數。', risk: 'Low', model: 'Sonnet 5.5', status: 'not_started', depends: ['L3'], card: C },
];

const ASK = (yes, no) => [{ k: '同意', t: yes, pick: true }, { k: '先不要', t: no }];
export const OPEN = [
  { n: 1, what: '主機設定三件：影片工作台的容器加筆電工人專用密鑰、加「你是擁有者」的帳號編號；網站轉址加一條，讓筆電交回的影片送到影片工作台。都走失敗會自動還原的工具。', before: 'L7', src: 'PLAN.md 第 2 節 L7', options: ASK('正式站可以派工作給筆電。', '筆電來源只在本機測試，正式站先不開。') },
  { n: 2, what: '筆電免費來源只給你本人用，員工和客戶看不到。', before: 'L4', src: 'PLAN.md 第 0 節 I5', options: ASK('照做：只限本人。', '另外說要開給誰。') },
];

export const SAFE = [
  { h: '現有的付費來源', t: 'Gemini、Replicate 的程式與價格一行不改；沒選筆電時，工作台的行為與今天相同。' },
  { h: '筆電只往外連', t: '主機從不連進筆電；筆電用專用密鑰領工作，跟生圖的密鑰分開。' },
  { h: '顯示卡一次一件事', t: '工人一次只跑一段；加速監工台在跑測試時，工人不領工作，排在後面。' },
  { h: '不花錢', t: '工人執行時拿掉所有 API 金鑰，不可能改走付費 API；帳本照記一筆 NT$0。' },
  { h: '退路', t: '沒有資料庫異動。拿掉「筆電」來源那一行就回到今天的樣子；停掉筆電工人即可。' },
  { h: '工人', t: '工人只在自己的工作區改檔，不推送、不部署、不連主機；這些都由監工做。' },
];

export const RISKS = [
  { batch: '動工前', rows: [
    { card: 'L1', risk: '一段要 10 分鐘，網站那邊的等待時間可能先逾時，把還在生成的工作標成失敗。', act: '已寫進 L1：筆電每 30 秒回報進度就延長租期；網站對筆電來源不設總時限，只看最後一次回報。' },
    { card: 'L2', risk: '筆電睡眠或關機時，工作卡在「生成中」。', act: '已寫進 L1：3 分鐘沒回報就退回佇列一次，第二次標失敗並寫明「筆電離線」。' },
    { card: 'L3', risk: 'WSL 記憶體不足會整個卡死（12-02 發生過）。', act: '已處理：WSL 上限已調到 32 GB、每段開新的生成程式；接口用 exit 3 回報記憶體不足，工人不自動重試第二次。' },
    { card: 'L2', risk: '加速監工台和工人同時用顯示卡，兩邊都變慢或記憶體不足。', act: '已寫進 L2：引擎和加速測試共用同一把顯示卡鎖；有人拿著，引擎就不跑，工作退回佇列、一分鐘後再領。' },
    { card: 'L7', risk: '筆電的內部網址在正式站會被送到別的服務，影片也可能超過那邊 50 MB 上限。', act: '已寫進 L7：nginx 加一條專用轉址到影片工作台並設足夠的上傳上限（待決 1）；L7 實走時驗證。' },
  ] },
  { batch: '第一批（交回後整批審查）', rows: [
    { card: 'L3', risk: '程式被硬殺（筆電睡眠、session 重啟）時來不及放顯示卡鎖，殘鎖會讓加速測試和筆電工人一直等。12-02 發生兩次。', act: '現在處理：兩邊改用作業系統管的鎖（flock），程式一結束就自動放開，不會殘留；加速監工台已改好，L3 明天照改。' },
    { card: 'L1', risk: '正式站每個組織各有一份工作台資料，筆電佇列若跟著拆開，筆電就領不到工作。', act: '現在處理：工人回報後監工核對同意，佇列改放整個服務共用的一份，內部網址在分組織之前處理。' },
  ] },
  { batch: '第二批（交回後整批審查）', rows: [] },
];

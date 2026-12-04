// 系統自我維護監工台 -- 唯一的狀態來源。改這裡，然後 `node build.mjs` 重生 supervisor.html，`node check.mjs` 驗規則，再發布到同一個網址。 網址 https://claude.ai/artifact/HxTVHQNiYiuxZM5WhpBPcZ（slug 89507312-151b-4bd8-8116-44b13863f4e6；發布時前面加 DOCTYPE 包一層）。
// 範圍：讓 agent 工作環境（規則、閘、巡檢、備份）紅燈有人收、會自己變小、活得下來。來源：2026-12-04 對照「五頁讀懂 Harness Engineering」的盤點。
// 狀態：未開始＝not_started；進行中＝in_progress；完成＝done（必有 commit）。RULES 的名單必須等於 mcp/claude-userlevel/hooks/rules.manifest.json（check.mjs 會比）。

import ruleHits from './rule-hits.json' with { type: 'json' };

export const META = {
  title: '系統自我維護監工台',
  updated: '2026-12-04',
  self: 'agency-os/handoffs/2026-12-04-harness-self-maintenance/',
  manifest: 'mcp/claude-userlevel/hooks/rules.manifest.json',
  runner: 'mcp/claude-userlevel/hooks/runner.js',
  smoke: 'agency-os/reports/status/smoke-LATEST.json',
  backup: 'agency-os/reports/status/backup-health-LATEST.md',
  ci: 'agency-os/reports/status/ci-LATEST.md',
  failLog: '~/.claude/verify-gate-failures.log',
};

export const COPY = {
  sub: '目標：系統能一直進化並穩定運行 30 年。盤點結果：偵測幾乎都有了，缺的是紅燈亮了有人收。共 {total} 張卡，先把現在的紅燈修掉，再補機制。',
  updated: '更新於 {date}',
  nav: { now: '現況', design: '設計', steps: '要做的卡', rules: '每條規則有沒有觸發', open: '要你做的事', safe: '怎麼還原', paths: '檔案' },
  now: { h: '現況', lead: '2026-12-04 實際查到的狀態。「還沒」就是現在的紅燈或缺口。' },
  design: { h: '設計', lead: '不新增系統，只在現有的彙整層加幾樣東西。', count: '{n} 條' },
  steps: { h: '要做的卡', lead: '順序：先修現在的紅燈（A），再讓紅燈有人收（B），再讓系統會變小（C），再補「零件會過期、東西會壞」這兩件事和先前的缺口（D、E），以及修到一半的自動修程式流程（F）。', count: '{done}／{total} 完成' },
  rules: { h: '每條規則有沒有觸發', lead: '全部規則都列在這裡，數字從 2026-12-04 開始記，每次收工自動更新，沒觸發的排在最上面。滿 180 天還是 0 次的才列為刪除候選，刪之前先在這裡給你看。', count: '{n} 條', hits: '擋下或提醒的次數', last: '上次觸發', none: '還沒開始記', block: '會擋', soft: '不擋' },
  open: { h: '要你做的事', lead: '只有這幾件需要你，做到那一步才問。', none: '目前沒有需要你做的事。', count: '{n} 件', before: '在 {code} 之前', src: '出處' },
  safe: { h: '怎麼還原', lead: '每張卡都能退回。' },
  paths: { h: '檔案', self: '本頁來源', manifest: '規則名單', runner: '規則執行器', smoke: '巡檢彙整', backup: '備份報告', ci: 'CI 報告', failLog: '閘的故障紀錄', howto: '改 data.mjs 後執行 node build.mjs 和 node check.mjs，再發布到同一個網址。' },
  label: { yes: '是', no: '還沒', todo: '未開始', doing: '進行中', done: '完成', risk: '風險', who: '建議模型', evidence: '完成的樣子', details: '細節', depends: '需先完成', none: '無', files: '檔案', card: '紀錄', doneAt: '完成於', decided: '決定', group: '可同時做：', item: '第 {n} 項' },
};

export const NOW = [
  { what: '每天的備份有跑，而且驗證通過。', state: 'yes', ev: '三組備份 2026-12-03 凌晨都跑完，驗證結果 PASSED。來源：備份報告。' },
  { what: '每月會把備份真的還原一次來檢查。', state: 'yes', ev: 'backup-restore-drill.py：還原到拋棄式容器，逐表比對筆數。' },
  { what: '最近一次還原演練通過。', state: 'no', ev: '失敗兩處：trigger-db 的 TaskSchedule 表在備份裡不見或是空的；lobster-wordpress-db 最新異地備份已 28 小時。' },
  { what: '所有資料卷都在備份清單裡。', state: 'no', ev: '不在清單的：aw-image-probe 的 /data/inbox、lobster-remotion-service 的 /app/data、lobster-video-whisper 的一個卷。' },
  { what: 'CI 全部是綠的。', state: 'no', ev: '兩個都在 2026-12-04 修了根因（卡 A3、A4），等 GitHub 上下一次執行轉綠。' },
  { what: '每週回顧排程有在跑。', state: 'yes', ev: '一直有跑，11-30 有產出。「17 天」是檢查讀本機落後的舊檔造成的誤報，2026-12-04 改成看 GitHub 上的 main（卡 A5）。' },
  { what: '本機和 origin/main 同步。', state: 'yes', ev: '2026-12-04 對齊（卡 A6），沒有丟任何未提交的工作；新版的閘已裝到本機。' },
  { what: '閘沒有故障。', state: 'no', ev: '2026-12-04 起巡檢會列出近 7 天的閘故障（卡 B2）。之前：故障紀錄共 60 筆。最新幾筆都是 worktree-reparse-guard：路徑不存在時它自己當掉，然後直接放行（最新 2026-11-22）。' },
  { what: '每個紅燈都知道紅了幾天。', state: 'yes', ev: '2026-12-04（卡 B1）：主機每天 09:00 的日報算天數，筆電關著也會跑。閘故障還沒有偵測器（卡 B2）。' },
  { what: '紅燈超過期限會一直提醒到有人處理。', state: 'yes', ev: '紅超過 7 天每天在 Telegram 日報列出，直到修好或在 red-acceptances.json 寫明接受到哪天。今晚 03:00 部署後生效。第一天就會列出：安全稽核紅 11 天、筆電狀態報告 35 天沒推。' },
  { what: '知道每條規則有沒有被用到。', state: 'yes', ev: '2026-12-04 起規則執行器每天記一個檔（卡 C1）。累積到 180 天才能判斷哪些沒用。' },
  { what: '只增不減的檔案有大小上限。', state: 'yes', ev: '2026-12-04 起巡檢會查（卡 C3）。WORKLOG.md 36,586 → 8,974 行、TASKS.md 2,078 → 511 行，舊內容搬進歸檔，一行都沒丟。還超標：每輪載入的指令檔 429 行（上限 250，卡 C4）；TASKS.md 超 11 行。' },
  { what: '套件會自動更新。', state: 'yes', ev: '2026-12-04 加 Dependabot（卡 D1）：npm、Docker 映像、GitHub 工具每週開 PR，不自動合併。第一個 PR 還沒出現。' },
  { what: '修復中心的「自動修程式」流程最近有實際跑過。', state: 'no', ev: '2026-12-04 實跑失敗：API 金鑰不能用（卡 F2）。之前：GitHub 上那個 Claude 工作流程最後一次真的執行是 2026-05-22，之後全部是略過。修復紀錄總共 10 筆，最後一筆在 7 月；有開 GitHub issue 的只有 2 筆，都是演練。' },
  { what: '「只分析、不准改程式」在 GitHub 那一端也有擋。', state: 'yes', ev: '2026-12-04 補上（卡 F1）：僅分析的 issue 跑的工作只有讀取權，推不了分支。用測試驗過，還沒在 GitHub 上真的跑（卡 F2）。來源：.github/workflows/auto-repair-claude.yml 的 route 工作。' },
  { what: '筆電沒開的時候，巡檢照樣會跑。', state: 'no', ev: '巡檢彙整只在筆電開工時跑（scripts/ao-resume.ps1 第 939 行）；GitHub 和主機的排程裡都沒有它。筆電關兩週，就沒有人算紅燈。' },
  { what: '執行環境快過期會先知道。', state: 'yes', ev: '2026-12-04 起巡檢會查（卡 D2），離官方到期 180 天亮紅。第一次跑出 6 條紅：php 8.2 剩 27 天；node 20、mysql 8.0、ClickHouse 25.7、grafana 10.4 已過期；node 22 剩 147 天。升級排在卡 D6。' },
  { what: 'AI 模型代號集中在一處。', state: 'yes', ev: '2026-12-04（卡 D3）：next-admin 只准 lib/ai 的集中檔寫代號；COS、紫微、兩支腳本也納入登記檢查。模型退役時，改登記表，測試會列出每個用到的檔。meeting、video 三個服務還各自多檔，之後再收。' },
  { what: '主機整台壞掉時，只靠異地備份重建，有演練過。', state: 'no', ev: '每月演練只還原資料庫（backup-restore-drill.py 第 5–11 行）。換機手冊的做法是從舊機複製過去（runbooks/KS-AW-01-HOST-SWITCH-RUNBOOK.md §4），舊機死了就不能用。' },
  { what: '筆電壞掉時，新筆電能照腳本裝回來，有演練過。', state: 'no', ev: '有一鍵安裝腳本 scripts/bootstrap-mcp-machine.ps1，但金鑰只在這台筆電，沒有實際在乾淨環境跑過的紀錄。' },
  { what: '規則名單只有一份。', state: 'yes', ev: 'rules.manifest.json 是唯一名單，全部經過 runner.js 一個入口。' },
];

export const DESIGN = [
  { h: '紅燈有年齡', t: '巡檢彙整時記下每個紅燈第一次出現的日期。超過 7 天每天發 Telegram，直到修好，或寫明「接受到哪一天」。', small: '例：備份測試紅了 12 天，現在沒有人收到提醒。' },
  { h: '規則有命中紀錄', t: '在規則執行器記下每條規則擋了幾次、提醒幾次。半年沒觸發的列為刪除候選，你看過才刪。', small: '只改執行器一個地方，因為全部規則都經過它。' },
  { h: '每個零件都有到期日', t: '主機、作業系統、Node、資料庫、AI 模型、GitHub 的工具，30 年內每一樣都會換好幾次。把每樣的版本和官方到期日放在一個清單，離到期 180 天就亮紅燈。', small: '例：node:20 已過期 7 個月，現在沒有任何提醒。' },
  { h: '少了任何一樣都活得下來', t: '主機、筆電各演練一次「整個不見了，只靠備份裝回來」。演練過才算有備份。', small: '現在只演練過資料庫。' },
  { h: '檔案有上限', t: '會一直變長的檔案超過上限就亮紅燈，舊內容按年歸檔。', small: '例：WORKLOG.md 現在 35,447 行。' },
];

const OPUS = 'Opus 5.5';
const THINK = 'Fable 5.1';

const STEP_LIST = [
  // A 先修現在的紅燈
  { code: 'A1', group: 'A', title: '3 個資料卷：備份或寫明不備份', plain: '有 3 個資料卷不在備份清單。逐一看裡面放什麼，決定要備份，還是寫明「可重建，不備份」。',
    what: '清單在 lobster-factory/infra/hetzner-phase1-core/scripts/backup-inventory.json。只能是「加入清單」或「在清單裡寫明排除理由」，不能讓檢查閉嘴。',
    gate: '備份報告的清單檢查不再列出這 3 個卷。', risk: 'High', model: OPUS, status: 'not_started', depends: [], before: '待決 1' },
  { code: 'A2', group: 'A', title: '還原演練失敗：查出根因', plain: '還原演練說 trigger-db 的 TaskSchedule 表不見或是空的。查清楚是備份漏了，還是這張表現在本來就該是空的。',
    what: '先看正式資料庫這張表現在有幾筆，再看備份檔。另一處 lobster-wordpress-db 異地備份 28 小時，一起查上傳排程。',
    gate: '還原演練重跑後通過，或演練的期待清單改成符合現況並寫明原因。', risk: 'High', model: OPUS, status: 'not_started', depends: [] },
  { code: 'A3', group: 'A', title: 'CI「Backup scripts tests」修綠', plain: '備份腳本的測試在 CI 連續失敗 6 次，已 12 天。讀失敗紀錄，修到綠。',
    gate: 'CI 報告這一列變成 success。', risk: 'Medium', model: OPUS, status: 'done', commit: '25ced4486', depends: [] },
  { code: 'A4', group: 'A', title: 'CI「Weekly workflows security audit」修綠', plain: '每週的安全稽核在 CI 失敗，已 11 天。讀失敗紀錄，修到綠。',
    what: '正式依賴的高危漏洞 5 → 0。tar 只在部署工具用、上游還沒換新版，登記承認到 2027-03-04。正式環境要等 Trigger.dev 下次重新部署才吃到修正。',
    gate: 'CI 報告這一列變成 success。', risk: 'Medium', model: OPUS, status: 'done', commit: '52b101821', depends: [] },
  { code: 'A5', group: 'A', title: '每週回顧排程恢復', plain: '每週回顧已 17 天沒產出。查它是停了、沒權限，還是來源檔改了。',
    gate: '排程新鮮度報告這一列變成 OK。', risk: 'Low', model: OPUS, status: 'done', commit: 'dfb033d46', depends: [], before: '待決 2' },
  { code: 'A6', group: 'A', title: '本機追上 origin/main', plain: '本機落後 318 個 commit。把擋住的 13 個本機修改逐檔合併，再快轉。',
    what: '用 scripts/git-parity-merge.py，逐檔看完才合併，不用整批覆蓋。',
    gate: '巡檢的 mainline_parity 變成 ok。', risk: 'Medium', model: OPUS, status: 'done', commit: 'ba5504472', depends: [] },
  { code: 'A7', group: 'A', title: '修好會當掉的那條閘', plain: 'worktree-reparse-guard 遇到不存在的路徑會自己當掉，然後放行。改成路徑不存在時正常判斷。',
    what: '加一個測試：路徑不存在時規則不丟例外。',
    gate: '測試通過；故障紀錄不再新增這一條。', risk: 'Low', model: OPUS, status: 'done', commit: '2d30b4180', depends: [] },
  // B 紅燈有人收
  { code: 'B1', group: 'B', title: '紅燈計齡與到期提醒', plain: '巡檢彙整時記下每個紅燈第一次出現的日期，報告裡顯示紅了幾天。超過 7 天每天發 Telegram。',
    what: 'CI 檢查已經會算天數，把同一套算法搬到彙整層讓全部檢查共用，不是每個檢查各寫一份。「接受到哪一天」寫在一個檔，到期自動失效。計齡和發提醒要在 GitHub 的排程跑，不靠筆電開著。',
    gate: '巡檢報告每個紅燈都有天數；筆電關著時，拿一個超過 7 天的紅燈實測收到 Telegram。', risk: 'Medium', model: OPUS, status: 'done', commit: '779849140', depends: ['A3'] },
  { code: 'B2', group: 'B', title: '閘的故障進巡檢', plain: '閘當掉時只寫進一個沒人看的紀錄檔。把它接進巡檢，開工報告就看得到。',
    gate: '故意讓一條測試用的規則當掉，下一次巡檢報告出現它。', risk: 'Low', model: OPUS, verify: { cmd: 'powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/check-smoke-tests.ps1' }, status: 'done', commit: '523241193', depends: ['B1'] },
  // C 會自己變小
  { code: 'C1', group: 'C', title: '記錄每條規則的命中', plain: '在規則執行器記下每條規則每次的結果：擋下、提醒、放行。',
    what: '只改 runner.js 一處。每天一個小檔，只存規則名和結果，不存指令內容。',
    gate: '實際觸發一條會擋的規則，紀錄裡出現那一筆。', risk: 'Low', model: OPUS, status: 'done', commit: '1b2f56bc1', depends: ['A7'] },
  { code: 'C2', group: 'C', title: '這一頁的規則表自動填數字', plain: '「每條規則有沒有觸發」那張表從命中紀錄自動產生，沒觸發的排最上面。滿 180 天後，沒觸發的列為刪除候選。',
    gate: '這一頁的表顯示真實次數和上次觸發日期。', risk: 'Low', model: OPUS, verify: { cmd: 'node scripts/gen-rule-hits.mjs' }, status: 'done', commit: 'fdc116899', depends: ['C1'], before: '待決 3' },
  { code: 'C3', group: 'C', title: '檔案大小上限與按年歸檔', plain: 'WORKLOG.md、TASKS.md、每輪載入的指令檔各訂一個行數上限，超過就亮紅燈。WORKLOG 舊內容按年搬到歸檔檔。',
    what: '歸檔只搬不刪；續號和搜尋腳本要能讀歸檔檔。',
    gate: '巡檢報告多一列檔案大小；WORKLOG.md 低於上限且舊條目在歸檔檔裡找得到。', risk: 'Medium', model: OPUS, verify: { cmd: 'powershell.exe -NoProfile -ExecutionPolicy Bypass -File tests/archive-completed-tasks.test.ps1' }, status: 'done', commit: '8e2c8f36c', depends: ['B1'], decided: '你 2026-12-04 說「你決定」：採建議值——指令檔合計 250 行、WORKLOG.md 只留當年、TASKS.md 500 行。' },
  { code: 'C4', group: 'C', title: '指令檔瘦身', plain: '每輪載入的指令檔現在 428 行。先砍重複和過期的；之後依 C2 的數字，把沒觸發的規則對應的條文移出。',
    gate: '每輪載入的行數低於 C3 訂的上限；治理指標檢查通過。', risk: 'Medium', model: THINK, status: 'not_started', depends: ['C2', 'C3'] },
  // D 活下去
  { code: 'D1', group: 'D', title: '套件自動更新', plain: '裝一個自動更新工具，每週開更新用的 PR。只開 PR，不自動合併，測試綠了才合。',
    gate: '第一個自動開的更新 PR 出現，而且 CI 有跑。', risk: 'Low', model: OPUS, status: 'done', commit: 'c72d18a4b', depends: ['A3'] },
  { code: 'D2', group: 'D', title: '零件到期日清單與提醒', plain: '把每個執行環境的版本和官方到期日放進一個清單。離到期 180 天亮紅燈，進 B1 的計齡。先處理已過期的 node:20。',
    what: '清單從 Dockerfile 和 docker-compose 自動抓版本，不手抄。D1 的自動更新工具同時管套件、Docker 映像、GitHub 工具三種，不另裝一套。升級 node 是另一個 commit，走平常的部署閘。',
    gate: '巡檢報告多一列到期日；node:20 那一列是紅的，升級後變綠。', risk: 'Medium', model: OPUS, verify: { cmd: 'node --test scripts/__tests__/check-runtime-eol.test.mjs' }, status: 'done', commit: 'ce6406e32', depends: ['B1', 'D1'] },
  { code: 'D3', group: 'D', title: 'AI 模型代號集中一處', plain: '模型代號現在散在 58 個檔。改成每個產品只有一個檔寫代號，其他地方用名字引用。再加一個檢查：別處出現代號就擋。',
    what: '先盤點哪些是程式、哪些只是文件或測試；只收程式。不改任何功能現在用的模型。',
    gate: '檢查通過；故意在別的檔寫一個模型代號，檢查會紅。', risk: 'Medium', model: OPUS, status: 'done', commit: 'fdec4f995', depends: [] },
  { code: 'D4', group: 'D', title: '主機整台重建演練', plain: '租一台臨時機器，只用異地備份和 repo 把整套服務裝起來，確認網站開得起來，然後退租。每年一次。',
    what: '不碰正式主機，不改 DNS。演練中缺的每一樣東西（沒備份到的檔、手動設定）寫回備份清單和換機手冊。',
    gate: '臨時機器上主要服務的健康檢查通過；缺口清單寫進換機手冊；記下花了幾小時。', risk: 'High', model: OPUS, status: 'not_started', depends: ['A1', 'A2'], before: '待決 5' },
  { code: 'D5', group: 'D', title: '筆電重建演練', plain: '在一個乾淨的 Windows 環境照一鍵安裝腳本裝一次，看缺什麼。同時確認金鑰有一份加密的副本不在這台筆電上。',
    what: '金鑰的內容全程不印出來、不進 git。',
    gate: '乾淨環境裡開工報告跑得出來；缺的步驟補進安裝腳本。', risk: 'Medium', model: OPUS, status: 'not_started', depends: ['A6'], before: '待決 6' },
  { code: 'D6', group: 'D', title: '依到期清單升級執行環境', plain: '到期清單跑出 6 條紅燈。照急迫度一個一個升：php 8.2（剩 27 天，影響 Soulful 和客戶 WordPress）→ node 20 升 24 → mysql 8.0 → grafana 10.4 → ClickHouse 25.7。',
    what: '每一項一個 commit，各自走部署閘和回滾。php 和 mysql 動客戶網站，ClickHouse 牽涉 Trigger.dev 的相容性；這三項部署前都先問你。ClickHouse 現在規定鎖在 25.7，升級要先確認 Trigger.dev 支援哪一版，再改規定。',
    decided: 'php 已備好（2026-12-04，未推）：升 8.4.28（支援到 2028-12-31），三個映像新舊都 build 過、模組清單完全相同。外掛相容還沒在正式資料上試。部署計畫：先用 Soulful 複本預演 → MainWP → aware-wave.com → Soulful → 客戶範本，每一步先備份、有回滾指令。',
    gate: '到期清單這幾列轉綠；每一項升級後健康檢查和網站巡檢都通過。', risk: 'High', model: OPUS, status: 'in_progress', depends: ['D2'], before: '待決 4' },
  // F 修復中心 → GitHub issue → Claude 自動修（2026-11-28 PR 34 修到一半）
  { code: 'F1', group: 'F', title: '「只分析」的告警在 GitHub 端也擋住', plain: '例：監控說網站掛了，這類告警只該分析原因，不該自動改程式。以前 GitHub 那一端沒擋。現在僅分析的 issue 跑的那個工作只有讀取權，推不了分支，所以開不出 PR；按了「升級」才換成能開 PR 的工作。',
    what: '升級在 GitHub 上只有一則留言，同時是觸發也是授權，不會做到一半。事後自己貼標籤不算數。原本想用換標籤的做法，審查連兩輪抓到會不一致，已整個刪掉。',
    decided: '你 2026-12-04 說「你決定」：留著現在的流程，補上「只分析」的閘。',
    gate: '測試鎖住流程檔的判斷式和兩個工作的權限；故意放寬任一處，指名的測試會變紅。GitHub 上實跑留給 F2。', risk: 'Medium', model: OPUS, status: 'done', commit: '8577361c2', depends: [],
    files: ['.github/workflows/auto-repair-claude.yml', 'lobster-factory/infra/hetzner-phase1-core/apps/next-admin/lib/repair-center/github.ts', 'lobster-factory/infra/hetzner-phase1-core/apps/next-admin/lib/repair-center/__tests__/workflow-trigger-contract.test.ts'] },
  { code: 'F2', group: 'F', title: '整條流程實跑一次，清掉舊的測試 issue', plain: '這條流程從 5 月後沒真的跑過，不知道金鑰和額度還能不能用。用一個測試告警從頭跑到尾，再關掉 5 月留下的兩個測試 issue。',
    what: '上次那個雲端 session 沒辦法在正式站按「升級」，這一步補上。F1 只用測試驗過，還沒在 GitHub 上真的跑；這一步會在公開的 repo 開一個測試 issue，並用到 API 金鑰的額度。',
    gate: '測試告警 → issue → Claude 留言或開 PR，每一步都有紀錄；GitHub 上不再有 5 月的測試 issue。', risk: 'Medium', model: OPUS, status: 'in_progress', depends: ['F1'], before: '待決 7',
    decided: '2026-12-04 實跑第 1 步（issue 36）：分流正確選了「只分析」，但 Claude 0.15 秒就失敗、花費 0。GitHub 上的 ANTHROPIC_API_KEY 最後更新 2026-05-13，最可能是額度用完或失效。換好金鑰後從 issue 36 接著跑。' },
  // E 先前對照出的缺口
  { code: 'E1', group: 'E', title: '工具重疊盤點', plain: '檔案操作、GitHub、瀏覽器各有兩三套工具。列出重疊的，每一類留一套，其餘關掉。',
    gate: '每一類只剩一套；工具路由文件同步更新。', risk: 'Medium', model: THINK, status: 'not_started', depends: [] },
  { code: 'E2', group: 'E', title: '完成狀態綁測試', plain: '監工台的卡現在是 agent 自己標完成。改成「完成的樣子」那條檢查真的跑過才能標完成。',
    what: '在共用的監工台檢查裡加：完成的卡必須附一條跑得出結果的指令。',
    gate: '一張沒附檢查指令的卡標成完成時，檢查會擋。', risk: 'Medium', model: THINK, verify: { cmd: 'node agency-os/handoffs/2026-11-22-platform-membership-ux/check.mjs' }, status: 'done', commit: 'd9efc77ba', depends: [] },
  { code: 'E3', group: 'E', title: '每週小型清理', plain: '每週自動挑一小塊程式碼做清理，開一個小 PR。現在只有文件的月巡和手動的衛生檢查。',
    gate: '第一個清理 PR 出現，改動小於一個檔案群組。', risk: 'Low', model: OPUS, status: 'not_started', depends: ['D1'] },
];

export const STEPS = STEP_LIST.map((s, i) => ({ n: i + 1, ...s }));

export const OPEN = [
  { n: 1, before: 'A1', what: '同意動正式主機的備份設定。動手前會先列出 3 個卷各放什麼、建議備份還是排除，以及怎麼退回。', src: '正式環境的備份屬於高風險' },
  { n: 2, before: 'A5', what: '如果查出來是排程的 GitHub 授權過期，要請你到 claude.ai/code/routines 重新授權。查完才知道需不需要。', src: '授權只有你能按' },
  { n: 3, before: 'C2', what: '刪規則之前，看這一頁的規則表，逐條同意才刪。', src: '你 2026-12-04：要給我看什麼沒觸發' },
  { n: 4, before: 'D6', what: '同意升級會動到客戶網站和正式資料庫的部分（php、mysql、ClickHouse）。每一項動手前會先說影響哪些網站、停機多久、怎麼退回。', src: '正式環境屬於高風險' },
  { n: 7, before: 'F2', what: '到 Anthropic Console 確認 API 額度或換一把新金鑰，再到 GitHub repo 的 Settings → Secrets 更新 ANTHROPIC_API_KEY。金鑰只有你能碰，不要貼給我。做完說一聲，我接著跑 F2。', src: '自動修程式從 2026-05-22 起一直不能用' },
  { n: 5, before: 'D4', what: '同意租一台臨時機器做重建演練。動手前會先報價（NT$）和預計幾小時。', src: '要花錢' },
  { n: 6, before: 'D5', what: '決定金鑰的加密副本放哪裡（例如你的密碼管理器）。放的動作由你做。', src: '金鑰只有你能碰' },
];

export const SAFE = [
  { h: 'A 的修復', t: '每個修復一個 commit，退回就是還原那個 commit。備份設定改之前先存一份原檔。' },
  { h: 'B、C 的機制', t: '都是加在彙整層的新檢查。拿掉那一段，舊的報告照常產生。' },
  { h: '歸檔', t: '只搬不刪。歸檔檔和原檔合起來等於搬之前的內容。' },
  { h: 'D 的演練', t: '演練都在臨時環境做，不碰正式主機和這台筆電。做完就刪。' },
  { h: 'F 的修改', t: '工作流程檔和 app 各一個 commit，還原即可；沒有資料庫變更。' },
  { h: '刪規則', t: '從規則名單拿掉一行即可停用，規則檔留在 git 歷史裡，加回一行就恢復。' },
];

// 規則名單：必須等於 rules.manifest.json 裡出現的規則。block＝這條規則會擋下動作。hits／last 來自 rule-hits.json（scripts 由 AO-CLOSE 重生，卡 C2）。
export const RULES = [
  { name: 'permission-deny-mirror', block: true, plain: '把 Claude 的禁止清單套用到 Codex。' },
  { name: 'dangerous-bash', block: true, plain: '擋 rm -rf 和跳過檢查的 commit。' },
  { name: 'worktree-reparse-guard', block: true, plain: '移除工作副本前，擋掉會連帶刪到主目錄的情況。' },
  { name: 'branch-protection', block: true, plain: '保護 main 等分支不被危險操作。' },
  { name: 'commit-quality', block: true, plain: 'commit 前擋除錯語句和寫死的密鑰。' },
  { name: 'verify-gate-commit', block: true, plain: '改過的程式還沒驗證就不准 commit。' },
  { name: 'high-risk-bash-warn', block: true, plain: '正式環境的高風險指令要先確認。' },
  { name: 'git-add-scope-tracker', block: true, plain: '記下這個 session 自己加進 commit 的檔。' },
  { name: 'git-commit-scope-guard', block: true, plain: 'commit 內容含別的 session 的檔就擋。' },
  { name: 'git-shared-file-guard', block: true, plain: 'WORKLOG、TASKS 只能用專用方式 commit。' },
  { name: 'repeat-failure-guard', block: true, plain: '同一個指令失敗第三次就擋。' },
  { name: 'file-claim-guard', block: true, plain: '別的 session 正在改的檔不准同時改。' },
  { name: 'subagent-budget', block: true, plain: '限制短時間內開太多小幫手。' },
  { name: 'subagent-charter', block: false, plain: '每個小幫手都帶上同一份工程準則。' },
  { name: 'sensitive-file-block', block: true, plain: '擋寫入 .env、金鑰這類檔。' },
  { name: 'git-log-injector', block: true, plain: '第一次改檔前先看 git 紀錄。' },
  { name: 'worklog-entry-number-guard', block: true, plain: '擋 WORKLOG 的重複編號。' },
  { name: 'auto-repair-guard', block: true, plain: '改自動修復的程式前先停一下確認。' },
  { name: 'config-protection', block: true, plain: '不准為了過檢查去改檢查工具的設定。' },
  { name: 'file-path-router', block: true, plain: '依檔案路徑提示該找哪個專門的小幫手。' },
  { name: 'mcp-health', block: true, plain: '外部工具連續失敗時暫停呼叫。' },
  { name: 'large-file-warner', block: true, plain: '讀太大的檔先警告，超大就擋。' },
  { name: 'read-sweep-to-codex', block: false, plain: '讀了很多檔時提醒改交給 Codex。' },
  { name: 'log-error', block: false, plain: '把工具錯誤記下來。' },
  { name: 'audit-log', block: false, plain: '記下每個執行過的指令，密鑰自動遮掉。' },
  { name: 'doc-link-commit-check', block: true, plain: 'commit 後檢查文件裡的連結有沒有斷。' },
  { name: 'accumulator', block: false, plain: '收集改過的程式檔，收尾時一起排版和檢查。' },
  { name: 'design-quality', block: false, plain: '前端改得像套版時提醒。' },
  { name: 'test-runner', block: false, plain: '改完程式自動跑旁邊的測試。' },
  { name: 'code-change-tracker', block: false, plain: '記下改過的程式檔，之後要求驗證。' },
  { name: 'session-edit-tracker', block: false, plain: '記下這個 session 改過哪些檔。' },
  { name: 'agent-dispatch-log', block: false, plain: '記下派出去的小幫手。' },
  { name: 'batch-format', block: false, plain: '收尾時把改過的程式排版並檢查型別。' },
  { name: 'check-console', block: false, plain: '收尾時找遺留的除錯輸出。' },
  { name: 'cost-tracker', block: false, plain: '記每次回覆用了多少額度。' },
  { name: 'session-summary', block: false, plain: '收尾時寫一份 session 摘要。' },
  { name: 'verify-gate-stop', block: false, plain: '收尾時還有沒驗證的程式就提醒。' },
  { name: 'session-banner', block: false, plain: '開場時顯示有幾條規則在作用。' },
  { name: 'vbc-reminder', block: false, plain: '快下結論時提醒先查證。' },
  { name: 'suggest-compact', block: false, plain: '對話快滿時提醒壓縮。' },
].map((r) => ({ ...r, hits: ruleHits.rules[r.name]?.hits ?? null, last: ruleHits.rules[r.name]?.last ?? null }));

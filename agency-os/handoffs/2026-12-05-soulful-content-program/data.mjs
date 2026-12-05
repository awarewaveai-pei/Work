// Soulful 內容工程 監工台 -- 唯一的狀態來源。改這裡，然後 `node build.mjs` 重生 supervisor.html，`node check.mjs` 驗規則。
// 做法與決策正本：DESIGN.md（本資料夾）。這裡只放「狀態」與「白話」。
// 狀態：未開始＝not_started；進行中＝in_progress；已併入＝done（必有 commit）。

const D = 'agency-os/handoffs/2026-12-05-soulful-content-program/';
export const META = {
  title: 'Soulful 內容工程 監工台',
  updated: '2026-12-05',
  plan: `${D}DESIGN.md`,
  dispatch: 'agency-os/handoffs/2026-10-24-auto-content-supervisor/（既有內容管線，已全部完成）',
  self: D,
};

const ASK = (go, no) => [{ k: '建議', t: go, pick: true }, { k: '另一種', t: no }];

export const COPY = {
  sub: '讓 AI 完整操控 soulfulexpression.org（全部欄位、內部連結、安全更新外掛），內容工具一次排一個月、一季或一年的文章。現有內容管線已做好大半，這裡只補缺口。共 {total} 張卡。',
  updated: '更新於 {date}',
  nav: { now: '現況', outcomes: '做完能做到什麼', steps: '批次與卡', safe: '不會弄壞現有的東西', open: '到時要你點頭', risks: '風險與處置', paths: '檔案' },
  now: { h: '現況', lead: '目前真的能不能用。' },
  outcomes: { h: '做完能做到什麼', lead: '每一項都列出靠哪幾張卡做到；檢查程式會確認每項都有卡、每張卡都對應到某一項。', cards: '靠這些卡', check: '核對' },
  steps: { h: '批次與卡', lead: '外掛更新（U）、WP Bridge（B）、內容工具（C）三條線改不同的檔案，可以同時做；最後 G1 在 soulful 實跑。第一批 U1、B1、C1 已派工（2026-12-05）。', count: '{done}／{total} 已併入' },
  safe: { h: '不會弄壞現有的東西', lead: '正式站的每個寫入都先留下原本的值，可以一鍵還原；動到正式站的步驟都由你點頭。' },
  open: { h: '到時要你點頭', lead: '做到那一步時才問，一次問一件。', none: '目前沒有需要你決定的事。', count: '{n} 項', before: '在 {code} 之前', src: '出處' },
  risks: { h: '風險與處置', lead: '每條風險都要有處置：現在處理、實測驗證，或記下不處理的理由。', empty: '這一批尚未有風險紀錄。', cols: '風險', act: '處置' },
  paths: { h: '檔案', plan: '設計與決策', dispatch: '既有內容管線', self: '本頁來源', howto: '修改 data.mjs 後，執行 node build.mjs 和 node check.mjs，再重新發布到同一個網址。' },
  label: { yes: '可以', no: '還不行', todo: '未開始', doing: '進行中', done: '已併入', risk: '風險', who: '模型', evidence: '完成的樣子', details: '細節', depends: '需先完成', none: '無', files: '檔案', card: '卡片', doneAt: '併入於', decided: '決定', group: '可同時進行：', item: '第 {n} 張' },
};

export const NOW = [
  { what: '內容工具每月自動提 28 個題目、寫文章、做 SEO 與 GEO 檢查、存到 WordPress。', state: 'yes', ev: '既有內容管線的卡全部完成（2026-10-28）。' },
  { what: '一次排一季或一年。', state: 'no', ev: '現在只能一個月；題目表限定每月 1 號。' },
  { what: '提題目前先做市場研究。', state: 'no', ev: '市場研究功能存在，但沒有接進提題目的流程。' },
  { what: 'AI 能寫入 soulful 文章的所有欄位（ACF、ACPT、Rank Math 全部、分類、精選圖）。', state: 'no', ev: 'WP Bridge 0.25.1 只能在建立文章時寫標題、內文、分類、精選圖和 Rank Math 三個欄位。' },
  { what: '內部連結。', state: 'yes', ev: 'soulful 用 Internal Link Juicer；bridge 建文章時已寫入關鍵字。' },
  { what: '外掛更新有備份與自動還原。', state: 'yes', ev: '後台按鈕經主機閘逐一更新：先備份資料庫與外掛、檢查網站、失敗還原（U1＋U2，今晚部署後可用）。' },
];

export const STEPS = [
  { n: 1, code: 'H1', group: '前置', title: '退役錯誤主機的紀錄', plain: '把舊 Hostinger 主機的設定註記為已退場，避免之後誤連。', gate: '文件與腳本都不再指向舊主機。', risk: 'Low', model: 'Opus 5.5', status: 'done', commit: '4010a7e21', depends: [], verify: { manual: '文件註記，讀回即可。' } },
  { n: 2, code: 'H2', group: '前置', title: '後台連得到 soulful 的 WordPress 容器', plain: '後台用 SSH 金鑰進主機，在 soulful-wp 容器裡執行 wp-cli。', gate: '金鑰與容器變數經自動還原工具套用，健康檢查通過。', risk: 'High（主機設定與密鑰）', model: 'Opus 5.5', status: 'done', commit: '2de02962f', depends: [], verify: { manual: '設定在主機上，需 SSH 讀回。' } },
  { n: 3, code: 'U1', group: 'U', title: '主機閘：安全更新一個外掛', plain: '在後台唯一能請主機做事的閘口加一個動作：先備份資料庫與外掛資料夾，更新一個外掛，檢查網站，壞了就自動還原；需要授權的外掛直接拒絕。手建的 soulful 也能登記進來。', gate: '故意讓健康檢查失敗時，資料庫與外掛資料夾都還原成原樣。', risk: 'Medium', model: 'Opus 5.5', status: 'done', commit: '65f88febf', depends: [], before: '待決 1（停用後台按鈕）', card: 'briefs/U1.md', verify: { cmd: 'bash lobster-factory/infra/hetzner-phase1-core/tests/host-scripts/hosting-gate-site.test.sh' } },
  { n: 4, code: 'U2', group: 'U', title: '後台按鈕與本機腳本都改用 U1', plain: '刪掉後台按鈕自己的 SSH 更新迴圈，改經閘口呼叫 U1；外掛分批清單只留資料庫一份；拿掉今天加的主機金鑰。', gate: '後台按鈕與本機指令跑出同一份報告；舊的重複程式刪除。', risk: 'Medium', model: 'Opus 5.5', status: 'done', commit: '55c80c29a', depends: ['U1'], before: '待決 2（清單只留資料庫）', card: 'briefs/U2.md', verify: { cmd: 'cd lobster-factory/infra/hetzner-phase1-core/apps/next-admin && npx vitest run "app/api/ops/clients/[slug]/wp-update"' } },
  { n: 5, code: 'B1', group: 'B', title: 'Bridge 安全補強', plain: '設定項只准改允許清單內的；改草稿也要過版面驗證；同一請求重送不會建出第二篇。', gate: '改清單外的設定被拒；重送回同一篇。', risk: 'Medium（資安）', model: 'Opus 5.5', status: 'done', commit: '6d8622219', depends: [], card: 'briefs/B1.md', verify: { cmd: 'cd lobster-factory/infra/hetzner-phase1-core/apps/next-admin && npx vitest run lib/studio lib/content/publish' } },
  { n: 6, code: 'B2', group: 'B', title: 'Bridge 寫入紀錄與還原', plain: '每次寫入都記下誰、改了什麼、原本的值；可以用紀錄編號還原。', gate: '寫入後還原，內容與原本逐字相同。', risk: 'Medium', model: 'Opus 5.5', status: 'done', commit: '69fe3a670', depends: ['B1'], card: 'briefs/B2.md', verify: { manual: 'phpunit 155 綠（工人 php -d extension=sodium -d extension=mbstring vendor/bin/phpunit）；本機整合區無 vendor/。' } },
  { n: 7, code: 'B3', group: 'B', title: 'Bridge 回報站上有哪些欄位', plain: '站上有哪些文章類型、分類、ACF 欄位、ACPT 欄位、Rank Math 欄位，由外掛自己回報；任何網站都適用，不寫死 soulful。', gate: '在 soulful 回報的欄位與清點結果一致（ACF 11 欄、ACPT 11 欄、14 個分類）。', risk: 'Low', model: 'Opus 5.5', status: 'done', commit: '8ab94bdaa', depends: ['B2'], card: 'briefs/B3.md', verify: { manual: 'phpunit 159 綠（工人）；ACPT 屬性名稱要等 B5 在 soulful 實跑確認。' } },
  { n: 8, code: 'B4', group: 'B', title: 'Bridge 寫入所有欄位', plain: '既有文章可以改標題、摘要、發佈狀態、分類、精選圖、自訂文章類型、ACF、ACPT、Rank Math 全部欄位；只准寫 B3 回報的欄位。', gate: '一篇草稿全欄位寫入後讀回一致，再還原回原樣。', risk: 'Medium', model: 'Opus 5.5', status: 'in_progress', commit: null, depends: ['B3'], card: 'briefs/B4.md' },
  { n: 9, code: 'B5', group: 'B', title: 'Bridge 發新版並裝到 soulful', plain: '照既有發版流程發新版，先在 aware-wave.com 試，再裝到 soulful。', gate: 'soulful 健康檢查回報新版本，既有功能不變。', risk: 'High（正式站）', model: 'Opus 5.5', status: 'not_started', commit: null, depends: ['B4'], before: '待決 3（裝到 soulful）' },
  { n: 10, code: 'C1', group: 'C', title: '內容活動：一個月、一季或一年', plain: '設定一次活動（網站、期間、主題、每月幾篇），系統逐月提題目；原本每月的題目表不改。每月題數目前寫死在程式裡，改成活動的設定。', gate: '一季活動產出三個月的題目，全部掛在同一個活動下。', risk: 'Medium（新增資料表）', model: 'Opus 5.5', status: 'done', commit: 'c9c2a291a', depends: [], card: 'briefs/C1.md', verify: { cmd: 'cd lobster-factory/infra/hetzner-phase1-core/apps/next-admin && npx vitest run app/api/content/topics lib/content/topics' } },
  { n: 11, code: 'C2', group: 'C', title: '提題目前先做市場研究', plain: '活動開始時做一次市場研究，結果存起來，每個月提題目時參考。', gate: '提題目的提示裡看得到市場研究結果；同一活動只研究一次。', risk: 'Low', model: 'Opus 5.5', status: 'in_progress', commit: null, depends: ['C1'], card: 'briefs/C2-C4.md' },
  { n: 12, code: 'C3', group: 'C', title: '標題挑最好的一個', plain: '每個題目產生幾個標題，評分後選最吸引人的。', gate: '每題留下評分紀錄與選中的標題。', risk: 'Low', model: 'Sonnet 5.5', status: 'in_progress', commit: null, depends: ['C1'], card: 'briefs/C2-C4.md' },
  { n: 13, code: 'C4', group: 'C', title: 'AI 搜尋（GEO）也要過關', plain: '審核時除了 SEO 綠燈，AI 搜尋的三項檢查也要過，才能發佈。', gate: 'GEO 沒過的文章停在審核，不會發佈。', risk: 'Low', model: 'Sonnet 5.5', status: 'in_progress', commit: null, depends: [], card: 'briefs/C2-C4.md' },
  { n: 14, code: 'C5', group: 'C', title: '發文章時把欄位都填好', plain: '依 B3 回報的欄位，AI 產生每個欄位的值，經 B4 一次寫入。', gate: '測試站一篇文章的所有欄位都有值且通過欄位檢查。', risk: 'Medium', model: 'Opus 5.5', status: 'not_started', commit: null, depends: ['B5'] },
  { n: 15, code: 'C6', group: 'C', title: 'Google Search Console 資料', plain: '從 GSC 取得哪些字有曝光但排名不夠好，當作題目來源，並追蹤文章排名。', gate: '活動提題目時用到 GSC 資料；每篇文章看得到排名變化。', risk: 'Medium（Google 授權）', model: 'Opus 5.5', status: 'not_started', commit: null, depends: ['C1'], before: '待決 4（Google 授權）' },
  { n: 16, code: 'C7', group: 'C', title: '既有文章補齊欄位', plain: '列出 soulful 每篇既有文章缺哪些欄位，你看過清單後，AI 依 B3 回報的欄位補上；每篇都能還原。', gate: '清單經你同意；補完讀回一致；任一篇可用紀錄編號還原。', risk: 'High（改正式內容）', model: 'Opus 5.5', status: 'not_started', commit: null, depends: ['B5'], before: '待決 6（改既有文章）' },
  { n: 17, code: 'G1', group: '上線', title: 'soulful 實跑一個月活動', plain: '在 soulful 開一個月的活動，全部存成草稿，你看過再決定是否發佈。', gate: '一個月的草稿全部欄位都有值、SEO 與 GEO 都過。', risk: 'High（正式站）', model: 'Opus 5.5', status: 'not_started', commit: null, depends: ['C5'], before: '待決 5（正式站實跑）' },
];

export const OPEN = [
  { n: 1, what: '後台「更新外掛」按鈕目前對 soulful 可以用，但沒有備份與還原。在 U2 完成前先停用它。', before: 'U1', decided: '已解：U2 讓按鈕改走主機閘（先備份、失敗還原），舊 SSH 路徑與金鑰已刪。', src: 'DESIGN.md 第 3 節 R1', options: ASK('停用；要更新時用本機腳本（有備份與還原）。', '不停用，但先不要按。') },
  { n: 2, what: '外掛分批清單與「需要授權的外掛」清單只留資料庫一份，刪掉 repo 裡的那份。', before: 'U2', decided: '監工已定：只留資料庫（你說所有事由我決定）；U2 照此實作。', src: 'DESIGN.md 第 5 節 D2', options: ASK('只留資料庫，後台可改。', '只留 repo 檔案，改要經 commit。') },
  { n: 3, what: '把新版 WP Bridge 裝到 soulful。', before: 'B5', decided: '待你點頭。', src: 'DESIGN.md 第 6 節 B5', options: ASK('先在 aware-wave.com 試過再裝。', '先不裝。') },
  { n: 4, what: '授權讀取 soulful 的 Google Search Console 資料。', before: 'C6', decided: '待你點頭。需要你用 Google 帳號按一次授權。', src: 'DESIGN.md 第 6 節 C6', options: ASK('授權，題目與排名追蹤都用得到。', '先不做 C6，其他照做。') },
  { n: 6, what: '補齊 soulful 既有文章的欄位（會改到已發佈的正式內容）。', before: 'C7', decided: '待你點頭。先給你看每篇要改的欄位清單。', src: 'DESIGN.md 第 6 節 C7', options: ASK('看過清單再補，每篇可還原。', '只補草稿，不動已發佈文章。') },
  { n: 5, what: '在 soulful 正式站跑一個月活動（全部存草稿）。', before: 'G1', decided: '待你點頭。', src: 'DESIGN.md 第 6 節', options: ASK('全部草稿，你看過再發。', '先在測試站跑。') },
];

export const OUTCOMES = [
  { what: '一次排好一整季或一整年的文章：設定網站、期間、主題、每月幾篇，按一次；系統每月自動挑話題、寫文章、存草稿。', cards: ['C1', 'C2', 'G1'], check: '每月提題、寫文章、存草稿已在既有管線（plan.ts、generate-core.ts）；缺的「多個月」與「每月幾篇」由 C1 補，市場研究由 C2 接上。' },
  { what: '每篇新文章的欄位都由 AI 填好：標題、摘要、分類、標籤、精選圖、內文圖片、Rank Math 全部欄位、ACF、ACPT、內部連結；換別的網站也能用。', cards: ['B3', 'B4', 'B5', 'C5'], check: '標題、摘要、分類、標籤、精選圖、內文圖片、Rank Math 三欄、內部連結關鍵字在建立文章時已能寫（PostCreator.php）；其餘欄位由 B4 補，B3 讓任何網站都適用。' },
  { what: '既有文章也補齊欄位。', cards: ['C7'], check: '原本沒有卡，核對時補上 C7。' },
  { what: '發佈前自動把關：SEO 綠燈、AI 搜尋三項都過才能發；標題產生多個、選最好的。', cards: ['C3', 'C4'], check: 'SEO 綠燈閘已有（review.ts）；GEO 閘由 C4 加；標題評分由 C3 接進管線。' },
  { what: 'AI 對網站的每次修改都能用紀錄編號一鍵還原。', cards: ['B1', 'B2'], check: '限經由 Bridge 的修改；B1 先關掉設定寫入沒有允許清單的漏洞。' },
  { what: '外掛更新不怕弄壞網站：先備份、逐個更新、逐個檢查、壞了自動還原；需要授權的外掛直接告訴你要手動更新。', cards: ['U1', 'U2'], check: '做法沿用本機腳本已驗證的流程，搬到主機成為唯一的一支；MainWP 照常看狀態與異地備份，不需要新卡。' },
  { what: '知道文章有沒有效：哪些字有人搜但排名不夠好、每篇文章的排名變化。', cards: ['C6'], check: '需要你授權 Google Search Console（待決 4）。' },
];

export const SAFE = [
  { h: '正式站', t: '每次寫入都留下原本的值，可以用紀錄編號還原。' },
  { h: '外掛更新', t: '先備份，一個一個更新，每個都檢查網站，壞了自動還原；需要授權的外掛不碰。' },
  { h: '內容', t: '活動產出一律先存草稿；自動發佈保持關閉，直到你說開。' },
  { h: '既有功能', t: '既有每月題目表與發佈流程不改；新功能只加資料表與欄位。' },
];

export const RISKS = [
  { batch: '設計審查（2026-12-05）', rows: [
    { card: 'U1', risk: '後台更新按鈕已對 soulful 開通但沒有備份閘（今天的改動造成）。', act: '請你決定是否先停用（待決 1）；U1、U2 完成後按鈕才有備份與還原。' },
    { card: 'U2', risk: '今天加的主機金鑰讓後台能直接在主機下指令，繞過唯一的閘口（違反「後台不持有主機 shell」）。', act: 'U2 改走閘口後，移除這把金鑰、容器變數與主機上的授權行。' },
    { card: 'B1', risk: 'Bridge 的設定寫入沒有允許清單，有寫入金鑰就能改網站網址或停用外掛。', act: 'B1 先做，擴充任何寫入能力之前關掉。' },
    { card: 'B4', risk: '改到已發佈文章就是改正式內容。', act: 'B2 先記原本的值；G1 只產草稿，不改既有文章。' },
    { card: 'U1', risk: '需要授權的外掛用指令更新會靜默失敗。', act: 'U1 直接拒絕並回報，改由你在 WordPress 後台手動更新。' },
    { card: 'C6', risk: '排名第一無法保證。', act: '能保證的是 SEO 與 GEO 檢查全過，加上用 GSC 追蹤排名。' },
  ] },
  { batch: '批 2 驗收 U2＋B2＋主機步驟（2026-12-05，main a1c6b8c5d）', rows: [
    { card: 'U2', risk: '主機上所有建站與維護動作共用一個總開關；常態開著會連建站、重設密碼一起開。', act: '主機閘加只放行單一子動詞的設定（797d266d6）；主機只開 plugin-update。' },
    { card: 'U2', risk: '任一外掛失敗或還原，整個 wave 停止；wave3 不再一次全更新。', act: '接受：一次一個、壞了就停，比較安全。' },
    { card: 'U2', risk: '寫回結果是「重讀後合併」，仍有毫秒級空窗；長時間更新時 nginx／Cloudflare 會不會斷線未在線上驗證。', act: '今晚部署後用 soulful 客戶頁實按一次 Wave 1 看完整報告。' },
    { card: 'B2', risk: '建文失敗時側載的圖片留在媒體庫；還原時圖片移垃圾桶失敗後無法重試。', act: '接受：只留下沒被引用的媒體檔，不丟資料（Codex 3a2c1109）。' },
    { card: 'B2', risk: '本輪 Codex 額度用完，最後三個小修正（U2 停止鍵、主機閘開關、B2 事件讀取）未經 Codex。', act: '監工自審＋工人突變驗證各一次；額度恢復後補一次 Codex。' },
  ] },
  { batch: '批 1 驗收 C1（2026-12-05，0190 已套用正式資料庫，main f2c0f2784）', rows: [
    { card: 'C1', risk: '某月已有一般提案時，活動不會覆蓋該月。', act: '建立活動時明確拒絕已提案的月份並說明原因（268e47242），不動已審資料。' },
    { card: 'C1', risk: '同時建立重疊活動沒有鎖；每月 60 題可能超過 100 秒；費用標示固定以 28 題計。', act: 'C2 接手時一併處理費用標示；重疊與逾時列入 C2 驗收。' },
    { card: 'C1', risk: '活動面板尚未在瀏覽器實際看過。', act: '今晚部署後用瀏覽器在 /tools/content 讀回。' },
  ] },
  { batch: '批 1 驗收 U1＋B1（2026-12-05，已推 main b743c7b48）', rows: [
    { card: 'U1', risk: '更新失敗還原資料庫時，備份後到還原前這幾秒的新寫入（表單、留言）會被蓋掉；既有 site-wp plugins 同一取捨。', act: '接受：更新中的外掛 WordPress 會進維護模式擋訪客，實際窗口只有幾秒；閘口回報寫明還原到備份時間點。' },
    { card: 'U1', risk: '更新失敗回 rolled_back 時 exit 0。', act: 'U2 呼叫端把 rolled_back 當失敗處理。' },
    { card: 'U1', risk: '閘口改動不會隨每晚部署上主機。', act: 'U2 裝閘口到 ks-aw-01，並登記 soulful（register-existing-site.sh 先試跑再套用）。' },
    { card: 'B1', risk: 'next-admin 今晚上線；外掛 0.26.0 未發版，舊外掛忽略 request_id，無副作用。', act: 'B5 發版後防重複才在站上生效。' },
    { card: 'B1', risk: '圖片轉檔失敗會退回原圖網址，該次與成功那次送出內容不同。', act: '接受：只在轉檔失敗時發生，重試成功後就穩定。' },
  ] },
];

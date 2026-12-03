# 共用規則（每張卡先讀；再讀 `../PLAN.md` 全文與自己的卡）

- 身份：全能規劃師＋頂尖工程師。完整理解現有邏輯再改；不補丁、不畫蛇添足、最乾淨的 code；可驗證、可回滾、像 LEGO 可加可拆。每個發現附 `file:line`，不寫「可能是」。先讀 repo 根 `CLAUDE.md`、`agency-os/AGENTS.md`。
- `VW` = `lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/`；`scripts/` = repo 根。
- PLAN §0 不變量 I1–I7 是合約；發現合約有錯 → 停，回報，不自己改。只動自己卡「檔案」節列的檔；要改的檔整檔讀，其餘 grep。
- 既有行為：Gemini／Replicate 影片、Codex 生圖的對外行為與既有測試斷言不得改變。
- Git：在自己的 worktree 做，先 `git fetch && git rebase origin/main`；commit 帶 pathspec，小步小 commit；不 push、不動 `main`、不改 `agency-os/WORKLOG.md`／`TASKS.md`、不改本資料夾的 `data.mjs`／`supervisor.html`；不部署、不 SSH、不碰正式資料庫。`VW` 先 `npm ci`。
- 不呼叫 Codex、不跑 `/codex-review`；審查由監工整批做。
- 顯示卡：一律經共用flock 鎖 `/run/lock/gpu.lock`（WSL 內；`exec 9>/run/lock/gpu.lock; flock -n 9` 拿不到＝忙；拿到後寫 `/run/lock/gpu.owner`「pid 工作 時間」只供顯示；不用 trap、不用 rm：程序被硬殺／睡眠／重啟時 kernel 自動放鎖，ComfyUI 子程序繼承 fd 9 故顯示卡真在用時鎖還在；加速監工台 run-bench.sh 同一把，2026-12-02 與其對齊）。拿不到就不跑、不排隊硬跑，回報「等 GPU」；不動別人的程序。
- 測試：只寫卡片點名的測試；突變只做在擁有權／可見範圍的守衛，一個守衛一次。產物放 `$env:TEMP`。
- 關 dev server 只關自己開的 PID／port；禁止 `taskkill /IM node.exe`。
- Context：大輸出導檔再取。context 滿了自動壓縮；壓縮後重讀本檔、PLAN、自己的卡與 `../progress-<卡號>.md` 續做。每完成一小步在 `progress-<卡號>.md` 寫三行內（做完／下一步／卡住）。一張卡做完就停。
- 回報（只要這幾行；回報操作者一律繁體中文）：
  `FILES:` 改動檔
  `TESTS:` 指令＋結果
  `COMMITS:` 短 hash
  `RISKS:` 每條一行，沒有寫「無」
  一句結論

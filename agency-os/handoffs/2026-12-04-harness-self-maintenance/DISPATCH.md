# DISPATCH — 系統自我維護（監工＝主 session）

狀態唯一來源 `data.mjs`；工人不改 data.mjs／supervisor.html。

## 工人規則（每份 brief 照抄）
- 一張卡一個 context：做完 commit → 回報 → 停。
- 在自己的乾淨 worktree：`git -C D:\Work worktree add --detach D:\Worktrees\Work\<name> origin/main`；**不 push**，監工審完 RISKS 才推。
- 不部署、不動正式主機、不動 secrets。
- R0：先 `git log`；補丁判準（不變量）；`.ts` 先 `npx tsc --noEmit`；只寫卡片點名的測試。
- commit 前 `/verify-recent`（清 tracker 用 `scripts/verify-clear.ps1`，不可與 git commit 同指令）。WORKLOG 條目寫進 commit 內 `agency-os/WORKLOG.md`，經 `scripts/worklog-insert-entry.py` 與 `scripts/git-partial-worktree-commit.py`。
- 本機無 pwsh → `powershell.exe`。Bash `cd` 會重置，用絕對路徑。
- 進度三行寫 `<本資料夾>/progress-<name>.md`；長輸出導檔。context 過長時自己先寫 progress 再繼續（系統會自動 compact）。
- 回報（繁中，三行）：`FILES:` / `TESTS:` / `RISKS:` ＋ commit sha ＋ worktree 路徑。

## 批次
| 批 | 卡 | 工人 | 模型 | 狀態 |
|---|---|---|---|---|
| 1 | A3+A4 | ci-fix | Opus | 完成 |
| 1 | A7→C1 | hook-guard | Sonnet | 完成 |
| 1 | A5 | weekly-review | Sonnet | 完成 |
| 1 | D3 | model-ids | Opus | 完成（push 8cd606197）|
| 2 | A6 | parity | Opus | 完成 |
| 2 | B1 | red-age | Opus | 完成 |
| 2 | D1 | ci-fix | Opus | 完成（push c72d18a4b）|
| 2 | F2 | repair-live | Opus | 卡：等她換 API 金鑰（待決 7）|
| 3 | B2 | weekly-review | Sonnet | 完成 |
| 3 | C2 | hook-guard | Sonnet | 完成 |
| 3 | C3 | file-caps | Opus | 退回補 4 件 |
| 3 | D2 | ci-fix | Opus | 完成（push ce6406e32）|
| 4 | D6 第一項 php | parity | Opus | 備好 8a8523c6b（未推，等她）|
| 4 | C4 第一段 | repair-live | Opus | 清單好，等她授權改檔 |
| 4 | E2 | hook-guard | Sonnet | 完成 |
| 4 | C3 收尾、E1、E3、D2 合約 | file-caps、model-ids、weekly-review、ci-fix | — | 完成（push 78f060457）|
| 待她 | C4（授權改指令檔）、F2（換金鑰）、D6（php 部署同意）、待決 8 | | | |
| 擱置 | A1、A2、D4、D5（High／要她同意）；C4、E1、E2（Fable） | | | |

## 監工收批流程
全部回報 → 逐條 RISKS 處理或寫明不處理 → cherry-pick 到乾淨 worktree → next-admin 改動跑全套 `npm test` → push main（next-admin 當晚 03:00 自動部署）→ 更新 data.mjs 重新發佈。

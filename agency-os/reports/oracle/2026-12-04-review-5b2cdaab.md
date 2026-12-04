# codex-oracle review -- 2026-12-04 14:47:03 +08:00

- mode: `review`
- scope: whole repo
- target: `working tree (staged + unstaged + untracked)`
- context: new gate, not a fix: supervisor-kit requires a newly-done card to carry verify {cmd} (run by 'check.mjs verify', results in verify-results.json) or {manual}; cards done before rollout are exempt via verify-baseline.json
- exit: 0 | elapsed: 100318ms | answer: 904B
- files-reviewed: agency-os/docs/System_Foundry_v1.6_ARTIFACT_COMPLETE/scripts/foundry_generate.py, scripts/supervisor-kit/build.mjs, scripts/supervisor-kit/check.mjs, scripts/supervisor-kit/verify-baseline.json
- deletions-reviewed: (none)

> Codex output, NOT verified truth. R0 requires the caller to confirm every
> `file:line` before acting on it. Archived so that SKIPPING the oracle is
> visible -- not so that its findings are trusted.

---

FINDING 1: 通過紀錄未綁定受驗程式版本，舊結果可讓新程式通過閘門
  file:line   -> scripts/supervisor-kit/check.mjs:36
  confidence  -> CONFIRMED
  scenario    -> 卡片的 `verify.cmd` 曾成功；之後修改該指令測試的程式，但指令文字不變。`check.mjs` 仍接受原本的 `exit: 0`，不會驗證修改後的程式。
  why missed  -> 紀錄只比對指令文字與結果，沒有比對受驗版本。

FINDING 2: 基準名單會永久豁免同代號卡片
  file:line   -> scripts/supervisor-kit/check.mjs:33
  confidence  -> CONFIRMED
  scenario    -> 基準名單中的已完成卡片改回 `todo`，日後再標為 `done`。即使沒有 `verify`，檢查仍因代號在基準名單而放行，違反「新標 done 必須驗證」。
  why missed  -> 基準名單記錄代號，無法區分上線前的完成狀態與日後再次完成。

TOTAL: 2 findings
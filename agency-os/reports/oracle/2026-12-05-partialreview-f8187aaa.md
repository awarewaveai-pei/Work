# codex-oracle review -- 2026-12-05 15:45:54 +08:00

- mode: `review`
- scope: -Path lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/shared/runtime.js, lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/scripts/projects-0.js, lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/tests/c2b-two-tab-save.cjs  <-- PARTIAL: does not satisfy the ORACLE gate
- target: `working tree (staged + unstaged + untracked)`
- context: Card C2b. Invariant: no change of one tab is lost without telling the user. shared/runtime.js persist(): on a 409 from PUT /state (backend/api.cjs ~1882 revision check), three-way merge (base = last server-known state) of this tab's db onto the server's state and save; conflicts keep theirs and are listed to the user as 沒存到，請重做. Check: merge correctness (id arrays, reorders, deletions), base tracking (load/refreshState/saveDb), queue/reentrancy (persist inside saveMerged), VW_KEEP_PAGE_ON_CONFLICT callers (scripts/tools-engine-host.js:452, persistRedo), any path where a change is still dropped silently. Test: tests/c2b-two-tab-save.cjs.
- exit: 0 | elapsed: 59214ms | answer: 1040B
- files-reviewed: lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/scripts/projects-0.js, lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/shared/runtime.js, lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/tests/c2b-two-tab-save.cjs
- deletions-reviewed: (none)

> Codex output, NOT verified truth. R0 requires the caller to confirm every
> `file:line` before acting on it. Archived so that SKIPPING the oracle is
> visible -- not so that its findings are trusted.

---

FINDING 1: 409 合併儲存期間的新編輯可能無聲消失  
  file:line   -> `shared/runtime.js:191`  
  confidence  -> CONFIRMED  
  scenario    -> 分頁 A 的尾幀修改觸發 409，合併後的 PUT 尚在傳送時，使用者再次修改同一尾幀；PUT 成功後，第二次合併以已送出的值為準，捨棄剛才的新值。衝突清單傳入空陣列，使用者不會看到「沒存到」。  
  why missed  -> 新測試只在每次儲存完成後才開始下一次編輯，沒有涵蓋合併 PUT 進行中的編輯。

FINDING 2: `persistRedo` 會在衝突提示後覆寫另一分頁的修改  
  file:line   -> `shared/runtime.js:253`  
  confidence  -> CONFIRMED  
  scenario    -> 兩個分頁修改同一個專案列；合併保留先存入的版本並回報 `.conflict`，但 `collection.save` 的 `persistRedo` 隨即重做整列寫入，將另一分頁的版本覆寫。  
  why missed  -> 測試涵蓋一般儲存與保留頁面的路徑，沒有經過 `collection.save` 的重做流程。

TOTAL: 2 findings
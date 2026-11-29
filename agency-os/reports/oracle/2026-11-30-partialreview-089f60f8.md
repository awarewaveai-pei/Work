# codex-oracle review -- 2026-11-30 02:41:46 +08:00

- mode: `review`
- scope: whole repo
- target: `d5ddfcb0c..654d1ea54`
- context: aware-wave-store 1.5.3: member and payment events never silently dropped. disabled -> held and re-queued hourly; gave_up -> 6h tail retry + one wp_mail alert to admin_email; delete/email-change hooks queue regardless of switch; WP-CLI resend-deleted for pre-plugin orphans (refuses if user exists). Check: duplicate sends safe (app dedupe by event_id, lib/payments/provider.ts:24,79), no infinite tight loops, alert sent once, resend-deleted cannot delete a live member, register order change in StoreModule does not run other modules when disabled.
- exit: 0 | elapsed: 153365ms | answer: 2121B
- files-reviewed: lobster-factory/packages/aware-wave-store-plugin/aware-wave-store.php, lobster-factory/packages/aware-wave-store-plugin/includes/HeldDelivery.php, lobster-factory/packages/aware-wave-store-plugin/includes/MemberEvents.php, lobster-factory/packages/aware-wave-store-plugin/includes/PaymentSender.php, lobster-factory/packages/aware-wave-store-plugin/includes/ResendDeletedCommand.php, lobster-factory/packages/aware-wave-store-plugin/includes/StoreModule.php, lobster-factory/packages/aware-wave-store-plugin/tests/MemberEventsTest.php, lobster-factory/packages/aware-wave-store-plugin/tests/PaymentSenderTest.php
- deletions-reviewed: (none)

> Codex output, NOT verified truth. R0 requires the caller to confirm every
> `file:line` before acting on it. Archived so that SKIPPING the oracle is
> visible -- not so that its findings are trusted.

---

FINDING 1: 開關關閉期間發生的付款，不會建立待補送事件。
  file:line   -> lobster-factory/packages/aware-wave-store-plugin/includes/StoreModule.php:71, :81–85
  confidence  -> CONFIRMED
  scenario    -> 開關關閉時訂單完成付款；程式在註冊付款 hook 前返回，因此沒有事件進入佇列。之後開啟開關，`HeldDelivery` 也沒有工作可補送。
  why missed  -> 新測試從已存在的付款工作呼叫 `deliver()`，沒有覆蓋事件建立階段。

FINDING 2: 同一付款事件可能寄出多封「只寄一次」警報。
  file:line   -> lobster-factory/packages/aware-wave-store-plugin/includes/PaymentEvents.php:115, lobster-factory/packages/aware-wave-store-plugin/includes/HeldDelivery.php:40
  confidence  -> CONFIRMED
  scenario    -> 付款 hook 重複觸發，兩個工作帶同一 `event_id`；兩者各自連續失敗至上限時，各自的 `alerted` 都是空值，因此各寄一封信。
  why missed  -> `alerted` 存在工作內容中，測試只重試同一個工作，沒有測兩個工作共用一個事件編號。

FINDING 3: 寄信失敗後，警報會永久被標記為已寄。
  file:line   -> lobster-factory/packages/aware-wave-store-plugin/includes/HeldDelivery.php:40–49
  confidence  -> CONFIRMED
  scenario    -> `wp_mail()` 回傳 `false`；程式已先設定 `alerted = 1`，後續每六小時重試均不再通知管理員。
  why missed  -> 測試的寄信替身不模擬失敗，也沒有檢查回傳值。

FINDING 4: `resend-deleted` 可回報成功，實際卻未排入工作。
  file:line   -> lobster-factory/packages/aware-wave-store-plugin/includes/MemberEvents.php:46–53, :91–92, lobster-factory/packages/aware-wave-store-plugin/includes/ResendDeletedCommand.php:21–23
  confidence  -> CONFIRMED
  scenario    -> 執行指令時 Action Scheduler 的入列函式不可用；`MemberEvents` 只寫入錯誤紀錄，仍回傳 `queued`，CLI 隨即顯示成功，但刪除事件不會送出。
  why missed  -> 指令測試只驗證注入的排程替身，沒有走預設排程失敗分支。

TOTAL: 4 findings
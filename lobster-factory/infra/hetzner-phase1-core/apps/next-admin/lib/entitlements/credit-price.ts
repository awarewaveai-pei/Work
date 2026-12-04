// Price (ADR 017 4b-11): 1 credit = NT$1; a delivered vendor call costs its own cost x CREDIT_MARKUP, rounded up, at least 1.
// The one copy is public/editor-shared/image-models.js (plain JS: the browser's editor blocks and the video workbench read
// the same file, next to TWD_RATE). ledger.ts re-exports these; lib/pricing/viewer-money.ts shows a customer the same number.
export { CREDIT_MARKUP, creditsForTwd, creditsForUsd as creditsForCost } from "../../public/editor-shared/image-models.js";

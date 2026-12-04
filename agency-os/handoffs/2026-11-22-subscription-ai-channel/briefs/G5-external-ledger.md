# G5 外部交稿記帳：「訂閱、NT$0」並帶題目 id

先讀 `briefs/COMMON.md`、`PLAN-GPT-INTAKE.md`。路徑相對於 next-admin。

## 為什麼要做
外部交稿（G2–G4）不呼叫任何付費 AI，所以帳本完全沒有紀錄。題目頁和花費統計因此看不出這篇是由 GPT 訂閱寫的，也就無法比較「訂閱」和「API」各產了幾篇。

## 要做的事
1. 外部題目做完文章收尾時（`make.ts` 走 `finishArticle` 的那個分支），在 `ai_call_logs` 寫一列：
   - 寫法比照 `lib/ai/log-ai-call.ts:151-173`
   - `provider`／`model`：寫明來源，例如 `chatgpt-subscription`，並註明經由哪條路（`mcp` 或 `web`，取自 `source_ref.submitted_via`）
   - 費用：0
   - 帶上題目 id，讓題目頁的花費能讀到這一列
   - 每個題目只寫一列：重試不能重複寫，要能從既有紀錄判斷
2. 確認題目頁和花費統計顯示這一列時，標籤是「訂閱」、金額是 NT$0，不能是空白或出錯：
   - 讀 `lib/content/topics/actual-cost.ts`、`overview-load.ts` 以及題目頁的花費欄
   - 顯示壞掉就修顯示端；只動讀取邏輯，不改帳本格式

## 測試（只寫這些）
- 外部題目做完：只有一列，費用 0，帶題目 id；重跑之後仍然只有一列。
- 花費顯示這一列為「訂閱 NT$0」。
- `npx tsc --noEmit`，以及**全套** `npm test`。

## 邊界
- 不加 migration；`ai_call_logs` 現有欄位不夠時，先停下來回報。
- 不部署、不 push。commit 用 pathspec。

回報操作者一律用繁體中文：FILES／TESTS（全套數字）／COMMITS／RISKS／一句結論。

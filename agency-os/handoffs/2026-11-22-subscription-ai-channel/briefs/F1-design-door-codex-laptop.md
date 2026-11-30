# F1 修主線紅燈：design 產品門呼叫到門外的 `/api/tools/codex-laptop`

先讀以下文件：
- `briefs/COMMON.md`
- ADR 018（`agency-os/docs/architecture/decisions/018-product-doors-and-buyout-delivery.md`）
- next-admin 的 `lib/portal/products.ts`、`lib/portal/doors.ts`
- `lib/portal/__tests__/registry-code.test.ts:120-132`
- Banner R4-L 的 commit `86926ea16`、`33258f787`

路徑相對於 next-admin。

## 現象
`registry-code.test.ts` 的「a built door can reach every API its pages call」測試失敗，訊息是：design door 有一個頁面呼叫的 API，門本身呼叫不到：
`app/(shell)/tools/banner/steps/SceneFlow.tsx` → `/api/tools/codex-laptop`

這個呼叫是 Banner R4-L（2026-11-30 08:58）在橫幅頁加入「GPT 訂閱生圖」時帶進來的。紅燈會擋住所有部署，包含每晚 03:00 的自動部署。

## 要求
1. 找出真正的不變量，關掉的是這一整類問題，而不只是這一個實例。
   - `codex-laptop` 只給操作者本人用，它是免費的 Codex 生圖，靠筆電上的 worker 跑。產品門上的客戶不應該拿得到它。
   - 先讀 `app/api/tools/codex-laptop/**` 在伺服器端怎麼擋人，再讀 SceneFlow 在產品門上會不會顯示這個選項。
2. 依照讀到的結果選一種正確的做法，並寫清楚選這個的理由：
   - **A**：這條 API 本來就有伺服器端的「只限員工或本人」守衛，而且產品門上也應該讓員工能用 → 在 `products.ts`／`doors.ts` 用正規方式登記，例如加進 design 門的 api 清單或 `PLATFORM_APIS`。守衛保持不變。
   - **B**：產品門上根本不該出現這個選項 → SceneFlow 在產品門上不渲染、也不呼叫它，用專案現有的「這頁在門上還是 app 上」的判斷方式。測試仍然照常掃到這支檔案時，要用專案既有的機制讓測試知道這是 app 專屬，**不可以**在測試裡加白名單硬放行。
   - 兩種都不合適時，停下來回報。
3. **禁止**：改測試的斷言、在測試裡加例外名單、放寬伺服器端的守衛、刪掉 Banner 的功能。

## 測試
- `registry-code.test.ts` 變綠。
- 照卡片點名補一個測試：選 A 就測守衛擋得住非員工；選 B 就測產品門上看不到這個選項。
- `npx tsc --noEmit`，加上**全套** `npm test`，都在前景跑完。

## 邊界
- 只動跟這件事有關的檔案。
- 不部署、不 push。
- 要等全套測試跑完、commit 之後才結束。commit 用 pathspec。

回報（繁體中文）：選 A 還是 B、理由（附 `file:line`）、FILES、TESTS（全套數字）、COMMITS、RISKS、一句結論。

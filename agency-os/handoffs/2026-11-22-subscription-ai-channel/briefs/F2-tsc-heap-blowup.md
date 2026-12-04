# F2 型別檢查記憶體爆掉（C1 之後），找根因修掉，不加大記憶體上限

先讀 `briefs/COMMON.md`、`briefs/C1-one-client-list.md`。路徑相對 next-admin。

## 現象（監工與部署工人實測）
- 主機 `sg-deploy.sh` 的 typecheck 閘：`tsc --noEmit` 約 73 秒後 heap 到 4GB 就 OOM（2026-11-30 01:24Z），部署中止。每晚 03:00 的自動部署也會卡在這裡。
- 監工本機在整合用 worktree 合併 C1 之後跑 tsc：4GB OOM，`--max-old-space-size=8192` 也一樣 OOM。
- 同一個環境、沒有 C1 的 origin/main：tsc 會過。
- C1、F1 的 worktree 裡 tsc 會過。**推測是 `tsconfig.tsbuildinfo` 的增量快取把問題遮住了**，冷啟動（沒有快取）才會爆。這點要你證實或推翻。

## 主要嫌疑
`lib/org-list.ts` 的 `orgList<Q extends string>(sb, columns: Q, ...)` 把字串字面量型別傳給 supabase-js 的 `select()`，而 select 會在型別層解析這個字串。C1 讓 19 處呼叫都經過這個泛型，而且各處又再串接 `.ilike` / `.in` / `.range` 等方法，可能造成型別實例化爆量。要用證據確認，不能只靠推測。

## 要做
1. **重現**：刪除 `tsconfig.tsbuildinfo`（以及 `.next/types` 等快取）後冷跑 `npx tsc --noEmit`，確認會 OOM。
2. **定位**：用 `tsc --extendedDiagnostics`、`--generateTrace <dir>`，或做二分法（逐檔把 `orgList` 呼叫改回原樣），找出是哪個型別造成的。附數據：instantiation count、記憶體、時間。
3. **修根因**：從型別設計上解決，讓冷啟動的 tsc 記憶體和時間回到 C1 之前的水準（附前後數字）。可能的做法：
   - `orgList` 改成不讓 select 字串解析爆量的簽名，例如明確宣告回傳列型別、`columns: string`，在呼叫端標註列型別。
   - 其他更乾淨的寫法。
   
   **禁止**：
   - 加大 `NODE_OPTIONS`／heap
   - 把型別改成 `any` 讓檢查閉嘴
   - 關掉 typecheck 閘
   - 改 C1 的行為（只列 active、舊到新、`orgListName`、機械檢查）
4. **補防線**：如果專案有合適的機制，在 CI 或測試加一道「冷啟動 tsc 不超過 N 秒或 N MB」的檢查，避免同類問題再被增量快取遮住。沒有合適機制就寫進 RISKS，不要硬加。

## 驗收
- 冷啟動 `npx tsc --noEmit`，**用預設 heap**，通過；附時間和記憶體數字。
- 全套 `npm test`，在前景跑完。

## 邊界
- 不改部署腳本。
- 不部署、不 push。
- 等全套測試跑完並 commit 之後才結束。commit 用 pathspec。

回報（繁體中文）：根因（附 `file:line` 與數據）、FILES、修前修後的數字、TESTS（全套數字）、COMMITS、RISKS、一句結論。

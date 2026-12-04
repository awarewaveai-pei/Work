# L9b 筆電本機生圖：主系統端（Opus 5.5）

先讀 `COMMON.md`、`../PLAN.md`（§0 I5–I6、§2 L9 合約）。`NA` = `lobster-factory/infra/hetzner-phase1-core/apps/next-admin/`。回報操作者一律繁體中文。不做無效益測試：只寫本卡點名的測試；突變只做在隱私／可見範圍／擦除／同意／擁有權的守衛，一個守衛一次。

## 問題
影片工作台的分鏡圖要多三個筆電本機模型（免費、只限擁有者）。筆電端由 L9a 做（同時進行）；本卡做主系統：佇列、模型表、工作台路由。

## 已知事實（已查證）
- 佇列：`NA/lib/tarot/codex-bridge.ts`。`SubTool`（`:48`）只有 codex／claude；`runOnLaptop`（`:230`）固定 tool codex；`claimJob`（`:259`）依 worker.tools 過濾；回傳圖片工作 `:280` 只挑 `id, prompt, aspectRatio, refs` → **漏傳 `refRole`**（`NA/lib/tarot/image-gen.ts:740` 有送、`scripts/codex-image-worker.mjs:86` 有讀，中間掉了：Banner 的商品參考圖在筆電被當成要改的圖）。
- 延後執行：`deferIfCodex`（`:373`）寫死 `model === "codex-image"`。
- 模型表：`NA/lib/tarot/image-gen.ts:284` `"codex-image": { provider: "codex", ... timeoutMs: CODEX_JOB_MS }`；`:740` 呼叫 `runOnLaptop`。
- 選單：`NA/public/editor-shared/image-models.js:66`（codex-image 列，operatorOnly）、`:73` `VIDEO_SCENE_MODELS`。
- 工作台路由：`NA/app/api/internal/video/workbench/scene-image/route.ts:29`（MODELS）、`:48`、`:56`、`:74` 都寫死 `"codex-image"`。
- 工作台端 `video-workbench/backend/scene-image.cjs:15` 直接讀 `image-models.js`，202 輪詢已有（L5）。

## 已排除
- 不另開佇列（I2 的持久佇列是給 10 分鐘的影片；圖最慢約 2.5 分鐘，4 分鐘租期夠）。
- 不加到工作台以外的選單（Studio、文章配圖、Banner 不動）。

## 檔案
`NA/lib/tarot/codex-bridge.ts`、`NA/lib/tarot/image-gen.ts`、`NA/public/editor-shared/image-models.js`、`NA/app/api/internal/video/workbench/scene-image/route.ts`，各自的既有測試檔（`NA/lib/tarot/__tests__/codex-bridge.test.ts`、`scene-image/route.test.ts`）。claim 路由若要改（tools 驗證），同目錄測試一起。

## 要點
1. 合約照 PLAN §2 L9：`SubTool` 加 `comfy`；圖片工作加 `engine`；`runOnLaptop` 由呼叫端指定 tool／engine（codex-image＝codex，筆電三模型＝comfy＋engine）；comfy 只排 owner 線（`ownerLane` 不得把 comfy 排到 schedule 線；主機沒有顯示卡）。
2. claim 回傳＝`CodexJobInput` 全欄位（含 `refRole`、`engine`）＋`id, kind, timeLeftMs`；用型別保證，不再逐欄挑。
3. 一個集合 `SUB_IMAGE_MODELS`（codex-image＋三個 laptop-*）取代各處寫死的 `"codex-image"`：`deferIfCodex`、scene-image 路由的擁有者判斷與錯誤碼。擁有者規則只用 `codexAllowed`，不另寫。
4. `image-models.js` 三列（operatorOnly、usd 0、group「筆電（免費）」，`VIDEO_SCENE_MODELS` 新增同名組）：
   - `laptop-zimage`「筆電 Z-Image」maxRefs 0，note「優：寫實照片最好；缺：不能放參考圖」
   - `laptop-klein`「筆電 FLUX.2 klein」maxRefs 2，note「優：參考圖顏色最接近、約 15 秒；缺：人像較不像」
   - `laptop-qwen-edit`「筆電 Qwen 改圖」maxRefs 2、至少 1 張，note「優：人像較像；缺：每張 1.5–2 分鐘、一定要參考圖」
   排名依據：`agency-os/reports/model-bakeoff/2026-12-local-image/runs.json` modes.*.pick（操作者判定）。
5. 參考圖張數不符（qwen-edit 0 張、zimage 有圖）在主系統先擋，回 `laptop_bad_refs`，不排進佇列。
6. 帳本：每張記一筆，model＝自己的 id，費用 0（同 codex-image 的記法）。

## 驗收
- `npx vitest run lib/tarot/__tests__/codex-bridge.test.ts app/api/internal/video/workbench/scene-image`、`npx tsc --noEmit`（NA）。
- 新測試只寫這幾條：comfy 工作只給 tools 含 comfy 的工人、且只在 owner 線；claim 回傳帶 `refRole` 與 `engine`；非擁有者選 laptop-* 被擋（擁有者守衛突變一次：拿掉 → 紅 → 還原）；qwen-edit 0 張參考圖回 `laptop_bad_refs`。
- 既有 Codex 生圖、文字工作測試不改斷言全過。

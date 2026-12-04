# D3 模型代號盤點（步驟 1，停在此等監工）

基準：origin/main `d4c927002`，pattern = 卡片原式。命中 **210 檔**（卡片估 58：當時大概沒算 WORKLOG／報告／archive）。
停止原因：程式命中跨 **6 個產品＋7 個零散檔**，超過「>4 產品」門檻。

## 分類總覽
| 類 | 約檔數 | 處置建議 |
|---|---|---|
| 文件／紀錄（WORKLOG*、memory、reports、handoffs、docs/*.md、mockup html） | ~125 | 不動（歷史紀錄） |
| 測試（next-admin `__tests__`／`*.test.*` ~30、COS tests 7、ziwei 3、meeting 1、video-workbench tests 8、tests/hooks 2、mcp-local-wrappers/smoke-test.mjs） | ~52 | 不動（測試寫死 id 是斷言本身） |
| 設定（`.env.example`×3、`.codex/config.toml.example`、`mcp.json.template`、`mcp/registry.template.json`、`mcp/claude-userlevel/settings.template.json`、`.github/workflows/auto-repair-claude.yml`、migrations 0034/0043 註解） | ~10 | 不動；已被 next-admin 掃描（見下） |
| 誤入版控：`agency-os/docs/video_generator/__pycache__/*.pyc`×3 | 3 | 另案刪除 |
| **程式**（下表） | ~33（含純註解 ~12） | 本卡範圍 |

## 程式命中，按產品
| 產品 | 寫死 id 的程式檔（不含純註解） | 已有集中處？ |
|---|---|---|
| next-admin | `lib/ai/cost-model.ts`（TEXT_RATES 價表＝登記表，`FALLBACK_TEXT_MODEL`、TEXT_FEATURES）、`lib/ai/claude-params.ts`（`CLAUDE_DEFAULT_MODEL`/`CLAUDE_FAST_MODEL`/fallback set）、`lib/ai/text-model-options.ts`（選單＋各功能預設＋sub-codex cliModel）、`lib/ai/gemini-models.ts`（`GEMINI_LITE_MODEL`）、**散落**：`lib/ai/cheap-json.ts:10`、`lib/cs/config.ts:16`、`lib/dossier/report.ts:165`、`app/(shell)/tools/banner/banner-design.ts:13-23`、`app/(shell)/tools/studio/StudioWorkbench.tsx:101`、`app/(shell)/tools/social/compose/Writer.tsx:20`（查價表 key）、`scripts/generate-culture-curated.mjs:27` | **有，但是 4 檔不是 1 檔**（`lib/ai/` 下 cost-model／claude-params／text-model-options／gemini-models）。另已有守衛 `lib/ai/__tests__/model-registry.test.ts`：(a) next-admin lib/app/scripts＋video-service 每個字面值必須是 TEXT_RATES key；(a') `DEFAULT_ROOTS`（video-workbench、meeting-service/lib、mcp-local-wrappers、registry/settings 模板、.github/workflows、scripts/claude-account.py）每個預設必須是 ACTIVE 列；`scripts/probe-models.mjs` 逐列實測 |
| COS (`Projects/internal/cognitive-engineering-os`) | `ai_lego/platform/ai_gateway/provider.py:23,33`（DEFAULT_MODEL、FALLBACK_MODELS）、`ai_lego/platform/ai_gateway/pricing.py:19-29`（價表） | **有**：`ai_gateway/`（provider＋pricing）；`ai_execution/gateway.py` 本身無字面值，靠 `model_profile_id` 查 registry。散落只剩註解（`ai_gate.py:68`、`interpret_method_record.py:27-28`） |
| ziwei-doushu | `lib/ai/models.ts:20-28`、`lib/ai/twoStage/generate.ts:12-21`（env 預設＋價表） | **半有**：`lib/ai/models.ts`；twoStage 自帶一份 |
| meeting-service | `lib/live/stt_gemini.py:26`、`lib/live/translate.py:20,22`、`lib/live/usage.py:36-37`、`lib/summarize.py:146` | 無（4 檔各一）；已被 next-admin (a') 掃 |
| video-service | `config.py:29`、`pipeline.py:71`、`server.py:87` | 半有（`config.py`）；已被 next-admin (a) 掃 |
| video-workbench | `backend/api.cjs:342`、`backend/speech.cjs:107-111`、`backend/transcribe.cjs:37`、`backend/video-describe.cjs:9`、`scripts/index-0.js:39` | 無；已被 next-admin (a') 掃 |
| 零散（各自獨立腳本） | `mcp-local-wrappers/llm-mcp.mjs:16,37,64`、`scripts/claude-account.py:194,264`、`scripts/codex-oracle.ps1:60`、`lobster-factory/scripts/script_forge_video.jsx:21`、`agency-os/docs/video_generator/{claude_call,config}.py`（程式放在 docs 下） | 不適用；前兩個已被 (a') 掃 |

## 關鍵發現
1. 「退役日要逐檔找」已部分解決：`model-registry.test.ts` 的不變量是「每個寫出去的 id 都在 TEXT_RATES 登記表且 active」，退役時改登記表 status → 測試紅並列出每個檔。缺口只在 **COS、ziwei-doushu、codex-oracle.ps1、script_forge_video.jsx、video_generator** 沒被掃。
2. 卡片要的不變量「每產品只一檔寫 id」比現有的「每個 id 都登記」更嚴；next-admin 要收斂成 1 檔需把 4 個集中檔合併，改動約 15–20 檔 import，風險中等（純搬家）。

## 建議切法（等監工選）
- **A（建議，最小爆炸半徑）**：不合併 next-admin 4 檔；把現有 (a)/(a') 守衛範圍補上 COS、ziwei、codex-oracle.ps1、script_forge_video.jsx；next-admin 7 處散落改 import 既有集中檔（約 8 檔）。不變量＝「每個 id 登記＋產品內只准集中檔寫字面值」。
- **B（卡片原意）**：拆 6 張子卡，每產品 1 張（next-admin 先合併成 `lib/ai/model-ids.ts`），各自加 lint 式測試。約 30+ 檔。
- 另案：刪 `__pycache__/*.pyc`；`agency-os/docs/video_generator` 是否仍在用要先問。

## 收尾（2026-12-04）
- 監工選 A；已上 main（commit 032b08d4f 守衛＋7 處改 import；fdec4f995 banner 改用自己的功能預設 `TEXT_FEATURE_DEFAULTS.bannerCopy/bannerDesign`）。B 未做；pyc 與 video_generator 仍為另案。

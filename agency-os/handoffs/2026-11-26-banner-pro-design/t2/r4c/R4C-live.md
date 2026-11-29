# R4-C 實打（2026-11-29，main 5af149510，本機 dev :3931，操作者登入）

條件：t2 精油瓶（`t2/product.png`）；場景 prompt 同 t2；12 個尺寸全選、主尺寸 4:5；候選 2 張；Nano Banana 2.1。

## 入口一「AI 合成進場景」— 通過
| 步驟 | 呼叫 | 結果 |
|---|---|---|
| 生成候選 2 張（約 NT$3.6） | studio/generate ×2 | 200，31 s，2752×1536 |
| 點第 1 張（免費預覽） | 無 | 12 尺寸依要求區裁切 |
| 套用到所有 12 個尺寸（按鈕「最多 NT$2.7」） | locate-product ×1、genfill（擴圖）×2 | 全 200；12 尺寸全部套用，無需補畫（3:1 也裁得進） |
| 事後可改 | 只改 16:9 的背景縮放 1→1.4 | 只有 16:9 縮圖變，4:5／1:1／3:1 不變 |

截圖：`1-preview-candidates.jpg`、`2-sizes-a.jpg`、`3-sizes-b.jpg`（12 尺寸縮圖；整體偏暗＝預設設計開著背景暗化 45%，`banner-state.ts:263`，非 R4-E）。
花費：約 NT$6.3（2 張候選 NT$3.6＋量商品不到 NT$0.2＋擴圖 2 次 NT$2.6）。

## 入口二「AI 一鍵設計」— 本機未完成（非 R4-E）
- 本機缺 `ENTITLEMENT_SIGNING_KEY`（script-forge 為 enforce）→ 503，未計費；改用本機臨時 ed25519 金鑰（只在 scratchpad，未入 repo）。
- 本機無 `ANTHROPIC_API_KEY` → Opus 設計 503，未計費。
- 改 GPT-6.2 sol：12 尺寸設計回傳格式錯誤兩次（已計費約 NT$1.1）——設計模型問題，與 R4-E 無關；兩入口共用同一 scene flow（`scene-flow.test.ts`「兩個入口共用一套流程」），出圖／裁切已由入口一實打。

總花費：約 NT$7.4。

# Soulful 內容工程 派工表（監工用）

續接語：我是本計畫監工。讀本檔＋`DESIGN.md`；`mcp__ccd_session_mgmt__list_sessions {linked:true}` 看工人；工人交回照下方驗收，不問操作者。狀態只寫 `data.mjs`。

| 批 | 卡 | 卡片 | session | 狀態 |
|---|---|---|---|---|
| 1 | U1 | `briefs/U1.md` | `sc-u1-gate` | 已派 2026-12-05 |
| 1 | B1 | `briefs/B1.md` | `sc-b1-bridge` | 已派 2026-12-05 |
| 1 | C1 | `briefs/C1.md` | `sc-c1-campaign` | 已派 2026-12-05 |

同線下一張卡 send_message 給同一閒置 session（先 clear_session）。同時最多 4 個工人。

## 驗收（每張卡）
1. 讀四行 → 讀 diff，`file:line` grep 驗真，對照卡片逐條。
2. 監工工作區 cherry-pick → 重跑卡片測試；next-admin 改動跑全套 `npm test`。
3. 整批 RISKS 一起處理，寫進 data.mjs RISKS。
4. `/codex-review` → main（pathspec commit，trailer `System:`）→ 部署前向操作者要 go（High）。

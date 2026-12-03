# B1 修正 2：租約編號（Codex 審查 F3，監工核對屬實）

不變量：**一段工作同一時間只有一個有效租約；只有拿著現行租約的工人能送心跳、交回結果。** 舊租約一律被拒，舊工人收到後停手。

證據：`video-workbench/backend/laptop-video.cjs:171` claimNext 只設 `leaseUntil`；`:252,258` heartbeat 與 `:197,208,223` complete 只用工作 id 比對 `status === "running"`。工人 A 逾時 → `:77` 退回佇列 → 工人 B 領走 → A 仍可交回並記成成功，B 反被 409。

## 契約（L1、L2 同一份，照寫）
- claim 回應加 `lease`：每次領取新產生的隨機字串（`crypto.randomUUID()`），存在紀錄的 `lease`；退回佇列（逾時、`gpu_busy`）時清掉。
- heartbeat body：`{ id, lease, progress }`。`lease` 不符或工作已不是 running → 回 `{ cancel: true }`，不延長租約。
- complete：`POST /complete?id=<id>&lease=<lease>`（mp4 原始位元組或 JSON `{ id, lease, error }`）。`lease` 不符 → 409 `{ error: "stale_lease" }`，不寫任何狀態、不存檔。
- frame 下載不需要 lease（唯讀、同一把密鑰）。

## L1（Opus）
- `laptop-video.cjs` 照契約改；測試加一條：A 領 → 逾時退回 → B 領 → A 交回 409 且狀態仍是 B 的 running → B 交回成功；A 的心跳回 `cancel: true`。
- 重啟後（同 dataDir）租約仍在，B 仍可交回。

## L2（Opus）
- 工人存 claim 回來的 `lease`，心跳與交回都帶上；交回收到 409 `stale_lease` → 記一行 log、清暫存、不重試。
- 測試：假伺服器斷言心跳與交回都帶同一個 `lease`；409 `stale_lease` 不重試。

## 回報
照 COMMON：FILES／TESTS／COMMITS／RISKS＋一句結論。

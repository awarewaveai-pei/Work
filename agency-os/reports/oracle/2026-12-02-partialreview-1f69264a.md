# codex-oracle review -- 2026-12-02 23:50:39 +08:00

- mode: `review`
- scope: -Path lobster-factory/infra/hetzner-phase1-core/apps/video-workbench, scripts/laptop-video-worker.mjs, scripts/__tests__/laptop-video-worker.test.mjs, scripts/codex-image-worker-install.ps1, scripts/local-video-engine  <-- PARTIAL: does not satisfy the ORACLE gate
- target: `8a4833336..69d96dc67`
- context: New free 'Laptop' video vendor for video-workbench: durable server-wide queue + internal claim/heartbeat/complete/frame endpoints routed before tenant resolution (owner-only, same rule as next-admin codexAllowed), a Windows laptop worker that dials out and runs a WSL engine clip.sh (flock GPU lock, exit 3 OOM / 4 busy, --cancel via OUT.pid). Not a bug fix. Check security of the internal endpoints (secret compare, path traversal on frame/complete, body size), lease/requeue correctness, owner gating, and that paid vendors are unchanged.
- exit: 0 | elapsed: 130397ms | answer: 1471B
- files-reviewed: lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/backend/api.cjs, lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/backend/generation-policy.cjs, lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/backend/laptop-video.cjs, lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/backend/provider-cost.cjs, lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/package.json, lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/server.cjs, lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/tests/laptop-video.cjs, scripts/__tests__/laptop-video-worker.test.mjs, scripts/codex-image-worker-install.ps1, scripts/laptop-video-worker.mjs, scripts/local-video-engine/README.md, scripts/local-video-engine/clip.sh, scripts/local-video-engine/flf.py
- deletions-reviewed: (none)

> Codex output, NOT verified truth. R0 requires the caller to confirm every
> `file:line` before acting on it. Archived so that SKIPPING the oracle is
> visible -- not so that its findings are trusted.

---

FINDING 1: 公開網址未將筆電工作路由送到 video-workbench
  file:line   -> lobster-factory/infra/hetzner-phase1-core/nginx/default.conf:715
  confidence  -> CONFIRMED
  scenario    -> 筆電向 `https://video.aware-wave.com/api/laptop-video/claim` 領工作 → 該路徑未命中 workbench 的代理規則，落入 `location /` 並送往 next-admin，無法領取或交回影片。
  why missed  -> 測試直接連接 `server.cjs`，沒有經過 nginx。

FINDING 2: 正式容器未取得啟用筆電來源所需的環境變數
  file:line   -> lobster-factory/infra/hetzner-phase1-core/docker-compose.yml:711
  confidence  -> CONFIRMED
  scenario    -> 以現有 compose 啟動 video-workbench → 其環境設定沒有 `LAPTOP_VIDEO_SECRET` 或 `CODEX_IMAGE_OWNER_USER_ID`；筆電路由回 404，擁有者也看不到模型。
  why missed  -> 測試把兩個值直接傳入 `createServer`，未驗證容器設定。

FINDING 3: 舊租約的工人可以完成新租約的工作
  file:line   -> lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/backend/laptop-video.cjs:223
  confidence  -> CONFIRMED
  scenario    -> 工人 A 的租約逾時，工作重新排隊並由工人 B 領取；A 隨後上傳影片 → `/complete` 只確認同一 ID 仍為 `running`，便將 A 的舊結果記為成功，B 的結果遭拒。
  why missed  -> 重新領取只更新租約時間；心跳與完成請求都沒有辨識領取次數。

TOTAL: 3 findings
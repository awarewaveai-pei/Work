# progress-L1

- 做完：`backend/laptop-video.cjs`（持久佇列＋供應商＋內部端點）、`generation-policy.cjs`（Laptop 兩列、只限擁有者、尾幀只擋不支援的模型、`sentReferences`）、`api.cjs`（who 傳到 validate／videoModelOf／finish、endImageUrl、vendor 回 watchUntil／progress／detail 時延長 deadlineAt）、`provider-cost.cjs`（laptop 模型 videoUsd=0）、`server.cjs`（監工核准：/api/laptop-video/ 在 tenant 前、佇列放根 dataDir/laptop-video 全程序一份）。`node tests/laptop-video.cjs` 9/9 綠；擁有者守衛突變一次（紅→還原綠）。
- 下一步：(1) 跑既有 `npm run test:backend`、`test:flows`、`test:generate`、`test:modes`、`node tests/gate.cjs`（還沒跑；本 worktree 的 `npm ci` 被中斷，`vendor/ffprobe` 沒裝，先補 `npm ci` 再跑）。(2) heartbeat `progress`：L2 送「已跑秒數」（L2-wire-shape.md），L1 目前當百分比夾到 99 → 要嘛 L1 改存 `elapsedSec`、要嘛 L2 改送百分比，監工決定。complete 格式（`?id=`＋`video/mp4` 原始位元組；JSON `{id,error}`）與 L2 一致；claim 沒工作回 204（L2 接受）。
- 卡住：無。L7 要做：nginx video.aware-wave.com 加 `location /api/laptop-video/` → video_workbench；VW 容器加 `LAPTOP_VIDEO_SECRET`、`CODEX_IMAGE_OWNER_USER_ID`。

# 執行環境到期清單（runtime EOL）

- 產生：2026-12-04T07:14:43Z（今天 2026-12-04）；判定 FAIL，這次實際查到日期的 15 列；離官方到期 ≤ 180 天亮紅
- 來源：scripts/runtime-eol-sources.json 列的 Dockerfile／compose；到期日 = endoflife.date API
- 紅 6／讀不到 0／無到期資料 1／綠 9／未分類映像 0

| 狀態 | 產品 | 版本線 | 官方到期 | 剩餘天數 | 映像 | 出現在 | 備註 |
|---|---|---|---|---|---|---|---|
| 🔴 紅 | grafana | 10.4 | 2025-06-05 | -547 | `grafana/grafana:10.4.3` | lobster-factory/infra/hetzner-phase1-core/docker-compose.observability.yml |  |
| 🔴 紅 | clickhouse | 25.7 | 2025-11-01 | -398 | `bitnamilegacy/clickhouse:${CLICKHOUSE_IMAGE_TAG:-25.7.5-debian-12-r0}` | lobster-factory/infra/trigger/docker-compose.yml |  |
| 🔴 紅 | mysql | 8.0 | 2026-04-30 | -218 | `mysql:8.0` | lobster-factory/infra/mainwp/docker-compose.yml |  |
| 🔴 紅 | nodejs | 20 | 2026-04-30 | -218 | `node:20-alpine`<br>`node:20-slim` | Projects/internal/hci30/Dockerfile<br>Projects/internal/hci30/infra/local/fetch-runner/Dockerfile<br>lobster-factory/infra/hetzner-phase1-core/apps/next-admin/Dockerfile<br>lobster-factory/infra/hetzner-phase1-core/apps/node-api/Dockerfile<br>lobster-factory/infra/hetzner-phase1-core/apps/remotion-service/Dockerfile |  |
| 🔴 紅 | php | 8.2 | 2026-12-31 | 27 | `soulful-wordpress:php8.2.35-r1`<br>`wordpress:php8.2-apache` | lobster-factory/infra/hetzner-phase1-core/apps/wordpress/Dockerfile<br>lobster-factory/infra/hetzner-phase1-core/scripts/templates/client-wp/Dockerfile<br>lobster-factory/infra/mainwp/docker-compose.yml<br>lobster-factory/infra/soulful/Dockerfile<br>lobster-factory/infra/soulful/docker-compose.yml |  |
| 🔴 紅 | nodejs | 22 | 2027-04-30 | 147 | `node:22-alpine` | Projects/internal/cognitive-engineering-os/apps/cognitive-web/Dockerfile<br>Projects/internal/ziwei-doushu/Dockerfile<br>lobster-factory/infra/hetzner-phase1-core/apps/aw-image-probe/Dockerfile<br>lobster-factory/infra/hetzner-phase1-core/apps/r2-egress-proxy/Dockerfile |  |
| — 無到期資料 | nginx | ? |  |  | `nginx:stable` | lobster-factory/infra/hetzner-phase1-core/docker-compose.yml | 浮動 tag「stable」看不出版本 |
| 綠 | postgresql | 15 | 2027-11-11 | 342 | `postgres:15.8`<br>`supabase/postgres:15.8.1.085` | lobster-factory/infra/hetzner-phase1-core/docker-compose.yml<br>lobster-factory/infra/supabase/docker-compose.yml |  |
| 綠 | nodejs | 24 | 2028-04-30 | 513 | `node:24.14.0-bookworm-slim` | lobster-factory/infra/hetzner-phase1-core/apps/video-workbench/Dockerfile |  |
| 綠 | mariadb | 11.8 | 2028-06-04 | 548 | `mariadb:11`<br>`mariadb:11.8.8` | lobster-factory/infra/hetzner-phase1-core/docker-compose.yml<br>lobster-factory/infra/soulful/docker-compose.yml |  |
| 綠 | python | 3.12 | 2028-10-31 | 697 | `python:3.12-slim` | Projects/internal/cognitive-engineering-os/Dockerfile<br>lobster-factory/infra/hetzner-phase1-core/apps/video-service/Dockerfile<br>lobster-factory/infra/hetzner-phase1-core/apps/video-whisper-worker/Dockerfile |  |
| 綠 | postgresql | 16 | 2028-11-09 | 706 | `postgres:${POSTGRES_IMAGE_TAG:-16}`<br>`postgres:16` | lobster-factory/infra/postiz/docker-compose.yml<br>lobster-factory/infra/trigger/docker-compose.yml |  |
| 綠 | ubuntu | 24.04 | 2029-05-31 | 909 | `mcr.microsoft.com/playwright:v1.60.0-noble` | lobster-factory/infra/hetzner-phase1-core/apps/renderer/Dockerfile |  |
| 綠 | redis | 7.2 | 2029-12-01 | 1093 | `redis:7.2-alpine` | lobster-factory/infra/postiz/docker-compose.yml |  |
| 綠 | redis | 7.4 | 2029-12-01 | 1093 | `redis:${REDIS_IMAGE_TAG:-7-alpine}`<br>`redis:7-alpine`<br>`redis:7.4.11-alpine` | lobster-factory/infra/hetzner-phase1-core/docker-compose.yml<br>lobster-factory/infra/soulful/docker-compose.yml<br>lobster-factory/infra/trigger/docker-compose.yml |  |
| 綠 | kong-gateway | 3.9 | 仍支援，未公布到期日 |  | `kong/kong:3.9.1` | lobster-factory/infra/supabase/docker-compose.yml |  |

## 無到期資料：應用程式映像（不是執行環境，版本交給 Dependabot／手動升級）

- `bitnamilegacy/minio` — MinIO application image
- `darthsim/imgproxy` — imgproxy application image
- `docker.n8n.io/n8nio/n8n` — n8n application image
- `electricsql/electric` — Electric application image
- `ghcr.io/gitroomhq/postiz-app` — Postiz application image
- `ghcr.io/triggerdotdev/supervisor` — Trigger.dev application image
- `ghcr.io/triggerdotdev/trigger.dev` — Trigger.dev application image
- `grafana/loki` — Loki/Promtail: endoflife.date has no product for them
- `grafana/promtail` — Loki/Promtail: endoflife.date has no product for them
- `postgrest/postgrest` — PostgREST application image
- `registry` — Docker registry application image
- `supabase/edge-runtime` — Supabase service image (its Postgres is a runtime row)
- `supabase/gotrue` — Supabase service image (its Postgres is a runtime row)
- `supabase/logflare` — Supabase service image (its Postgres is a runtime row)
- `supabase/postgres-meta` — Supabase service image (its Postgres is a runtime row)
- `supabase/realtime` — Supabase service image (its Postgres is a runtime row)
- `supabase/storage-api` — Supabase service image (its Postgres is a runtime row)
- `supabase/studio` — Supabase service image (its Postgres is a runtime row)
- `supabase/supavisor` — Supabase service image (its Postgres is a runtime row)
- `tecnativa/docker-socket-proxy` — socket proxy application image
- `temporalio/auto-setup` — Temporal application image
- `timberio/vector` — Vector application image

自建映像（執行環境看它的 Dockerfile 列）：`aw-image-probe`、`hci30-app`、`lobster-phase1-next-admin`、`lobster-phase1-node-api`、`lobster-phase1-renderer`、`lobster-phase1-video-workbench`、`lobster-phase1-wordpress`、`lobster-remotion-service`、`lobster-video-service`、`lobster-video-whisper`、`oracle-web`


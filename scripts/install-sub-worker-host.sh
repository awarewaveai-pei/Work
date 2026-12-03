#!/usr/bin/env bash
# Host worker of the AI subscription channel (schedule lane, codex-bridge.ts): runs scripts/codex-image-worker.mjs
# --lane schedule on ks-aw-01 under its own unprivileged user, logged in to the operator's ChatGPT plan (operator
# 2026-11-30: GPT 訂閱 pressed from the page must work without her laptop). Idempotent; run as root:
#   sudo bash install-sub-worker-host.sh /path/to/codex-image-worker.mjs
# It never prints the secret. After it: the operator logs in once (the script prints the command), then
#   systemctl enable --now sub-worker
# Rollback: systemctl disable --now sub-worker; userdel -r subworker; rm -rf /opt/sub-worker /etc/sub-worker.env
# (the next-admin env line stays harmless: an unset / unused host secret lets no token through, worker-auth.ts).
set -euo pipefail
WORKER_SRC="${1:?path to codex-image-worker.mjs}"
CODEX_VERSION="0.165.0"            # same as the laptop worker's CLI
USER_NAME=subworker
HOME_DIR=/home/$USER_NAME
OPT=/opt/sub-worker
ENV_FILE=/etc/sub-worker.env
APP_ENV=/root/lobster-phase1/.env  # compose interpolates next-admin's SUB_WORKER_HOST_SECRET from here

id "$USER_NAME" >/dev/null 2>&1 || useradd --system --create-home --home-dir "$HOME_DIR" --shell /usr/sbin/nologin "$USER_NAME"
npm ls -g --depth=0 "@openai/codex@$CODEX_VERSION" >/dev/null 2>&1 || npm install -g "@openai/codex@$CODEX_VERSION" >/dev/null
install -d -m 755 "$OPT"
install -m 644 "$WORKER_SRC" "$OPT/codex-image-worker.mjs"

# one secret, two places (the app accepts it as the schedule lane; the worker sends it); never echoed
if ! grep -q '^SUB_WORKER_HOST_SECRET=' "$APP_ENV"; then
  cp -p "$APP_ENV" "$APP_ENV.bak-subworker-$(date +%Y%m%d%H%M%S)"
  printf 'SUB_WORKER_HOST_SECRET=%s\n' "$(openssl rand -hex 24)" >> "$APP_ENV"
fi
SECRET_LINE="$(grep '^SUB_WORKER_HOST_SECRET=' "$APP_ENV" | tail -1)"
umask 077
cat > "$ENV_FILE" <<EOF
$SECRET_LINE
CODEX_WORKER_BASE=http://127.0.0.1:3002
CODEX_HOME=$HOME_DIR/.codex
EOF
chown root:"$USER_NAME" "$ENV_FILE"; chmod 640 "$ENV_FILE"

cat > /etc/systemd/system/sub-worker.service <<EOF
[Unit]
Description=AI subscription host worker (schedule lane, codex-bridge.ts)
After=network-online.target docker.service

[Service]
User=$USER_NAME
EnvironmentFile=$ENV_FILE
WorkingDirectory=$HOME_DIR
ExecStart=/usr/bin/node $OPT/codex-image-worker.mjs --lane schedule
Restart=always
RestartSec=15
NoNewPrivileges=yes
PrivateTmp=yes
ProtectSystem=strict
ReadWritePaths=$HOME_DIR
ProtectHome=tmpfs
BindPaths=$HOME_DIR
InaccessiblePaths=-/root -/var/lib/docker -/run/docker.sock

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
echo "installed. operator login (once): sudo -u $USER_NAME env CODEX_HOME=$HOME_DIR/.codex codex login --device-auth"

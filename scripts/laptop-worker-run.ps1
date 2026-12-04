# Runs one laptop worker (scripts/<Worker>.mjs) and appends its output to %LOCALAPPDATA%\awarewave\<Worker>.log.
# Started by the 「AwareWave 筆電…工人」 logon tasks through docker-desktop-runtime-hidden-launch.vbs, which opens no
# window at all (powershell -WindowStyle Hidden flashed a black window on every 10-minute check: 2026-12-04).
# Stays up as long as node does, so the task sees a live worker and IgnoreNew skips the next check.
param(
  [Parameter(Mandatory)][ValidateSet("codex-image-worker", "laptop-video-worker")][string]$Worker,
  [Parameter(Mandatory)][string]$Node
)
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$logDir = Join-Path $env:LOCALAPPDATA "awarewave"
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$script = Join-Path $PSScriptRoot "$Worker.mjs"
$log = Join-Path $logDir "$Worker.log"
# A missing node would only throw to the hidden console and exit 0: say it in the log and fail the task.
if (-not (Test-Path -LiteralPath $Node)) {
  "$(Get-Date -Format s) 找不到 node：$Node，請重跑 scripts\codex-image-worker-install.ps1" | Out-File -FilePath $log -Append -Encoding utf8
  exit 9009
}
& $Node $script 2>&1 | Out-File -FilePath $log -Append -Encoding utf8
exit $LASTEXITCODE

# One-time laptop setup for the two laptop workers (筆電生圖 scripts/codex-image-worker.mjs, 筆電影片
# scripts/laptop-video-worker.mjs). Current user only, no admin rights. The tasks run the scripts beside this file, so
# run it from a checkout nothing else edits or switches: the laptop uses D:\Worktrees\laptop-workers (detached on
# origin/main). To update the workers: git -C D:\Worktrees\laptop-workers fetch origin; ... checkout --detach
# origin/main; then run this installer again: it stops the running workers first (by their pid lock file, whole process
# tree -- ending the task in Task Scheduler only ends wscript and leaves the old node running).
#  - Two Windows logon tasks keep them running while the operator sleeps or is out (2026-12-04): started at logon,
#    re-checked every 10 minutes. A running worker is left alone (MultipleInstances IgnoreNew + each worker's own pid
#    lock); one that died is started again. No window at all (wscript + docker-desktop-runtime-hidden-launch.vbs runs
#    laptop-worker-run.ps1); output appended to %LOCALAPPDATA%\awarewave\<worker>.log. Shown on /ops/schedules as 「筆電工人」 (lib/schedules/adapters/laptop-workers.ts).
#  - The awarewave-codex:// link, so the app's 「啟動筆電」 button can also start them in minimized windows.
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts\codex-image-worker-install.ps1            # install
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts\codex-image-worker-install.ps1 -Uninstall
#
# The link takes no arguments: whatever follows awarewave-codex:// is ignored, so a web page can at most start this
# same worker (which only talks to app.aware-wave.com with the secret it already has).
param([switch]$Uninstall)
$ErrorActionPreference = "Stop"
$key = "HKCU:\Software\Classes\awarewave-codex"
# Task name -> worker script (scripts/<name>.mjs). The names are what /ops/schedules tells the operator to look for.
$tasks = [ordered]@{ "AwareWave 筆電生圖工人" = "codex-image-worker"; "AwareWave 筆電影片工人" = "laptop-video-worker" }

# Stop-ScheduledTask ends only the process the task started (wscript); node keeps running old code and holds the pid
# lock, so a new worker would exit at once. Found by command line, not by the pid lock file: that file can name a
# dead or reused pid while the real worker runs on (seen 2026-12-04). /T also ends the worker's codex/engine children.
function Stop-Workers {
  $nodes = @(Get-CimInstance Win32_Process | Where-Object { $_.Name -eq "node.exe" })
  foreach ($t in $tasks.Keys) {
    Stop-ScheduledTask -TaskName $t -ErrorAction SilentlyContinue
    $needle = "\scripts\$($tasks[$t]).mjs"
    foreach ($p in $nodes | Where-Object { $_.CommandLine -and $_.CommandLine.Contains($needle) }) {
      & taskkill.exe /PID $p.ProcessId /T /F | Out-Null
    }
    Remove-Item -LiteralPath (Join-Path $env:LOCALAPPDATA "awarewave\$($tasks[$t]).pid") -Force -ErrorAction SilentlyContinue
  }
}

if ($Uninstall) {
  Remove-Item -Path $key -Recurse -Force -ErrorAction SilentlyContinue
  Stop-Workers
  foreach ($t in $tasks.Keys) { Unregister-ScheduledTask -TaskName $t -Confirm:$false -ErrorAction SilentlyContinue }
  Write-Output "已移除 awarewave-codex:// 連結與兩個筆電工人排程。"
  exit 0
}

$node = (Get-Command node -ErrorAction Stop).Source
$worker = Join-Path $PSScriptRoot "codex-image-worker.mjs"
if (-not (Test-Path $worker)) { throw "找不到 $worker" }
$workDir = Split-Path $PSScriptRoot -Parent

# cmd /c start /min: a minimized window titled 「Codex 生圖」 the operator can see and close; %1 (the URL) is not passed on.
$command = "`"$env:ComSpec`" /c start `"Codex 生圖`" /min /d `"$workDir`" `"$node`" `"$worker`""

# Same button also starts the laptop video worker (video.aware-wave.com 「筆電（免費）」), in its own minimized window.
# Each worker keeps its own single-instance lock (%LOCALAPPDATA%\awarewave\*.pid): pressing twice opens no second copy.
$videoWorker = Join-Path $PSScriptRoot "laptop-video-worker.mjs"
if (-not (Test-Path $videoWorker)) { throw "找不到 $videoWorker" }
$command += " & start `"筆電影片`" /min /d `"$workDir`" `"$node`" `"$videoWorker`""

New-Item -Path $key -Force | Out-Null
Set-ItemProperty -Path $key -Name "(default)" -Value "URL:AwareWave Codex 生圖"
Set-ItemProperty -Path $key -Name "URL Protocol" -Value ""
New-Item -Path "$key\shell\open\command" -Force | Out-Null
Set-ItemProperty -Path "$key\shell\open\command" -Name "(default)" -Value $command

$logDir = Join-Path $env:LOCALAPPDATA "awarewave"
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$wscript = Join-Path $env:SystemRoot "System32\wscript.exe"
$launcher = Join-Path $PSScriptRoot "docker-desktop-runtime-hidden-launch.vbs"
$runner = Join-Path $PSScriptRoot "laptop-worker-run.ps1"
foreach ($f in $launcher, $runner) { if (-not (Test-Path $f)) { throw "找不到 $f" } }
Stop-Workers
foreach ($t in $tasks.Keys) {
  # wscript waits on the hidden PowerShell, which waits on node: the task stays Running while the worker lives, and a
  # dead worker lets the next check restart it. powershell -WindowStyle Hidden flashed a window on every check
  # (2026-12-04); conhost --headless exits at once and leaves nothing running (tried 2026-12-04).
  $action = New-ScheduledTaskAction -Execute $wscript -WorkingDirectory $workDir `
    -Argument "//B //Nologo `"$launcher`" `"$runner`" -Worker $($tasks[$t]) -Node `"$node`""
  # Two triggers: at logon (after a reboot), and from now on (a logon trigger's 10-minute repeat only begins at the
  # next logon, so without this one the session it is installed in gets no checks: NextRunTime was empty).
  $every10 = (New-ScheduledTaskTrigger -Once -At (Get-Date) -RepetitionInterval (New-TimeSpan -Minutes 10)).Repetition
  $atLogon = New-ScheduledTaskTrigger -AtLogOn -User "$env:USERDOMAIN\$env:USERNAME"
  $atLogon.Repetition = $every10
  $fromNow = New-ScheduledTaskTrigger -Once -At (Get-Date) -RepetitionInterval (New-TimeSpan -Minutes 10)
  $trigger = @($atLogon, $fromNow)
  $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable `
    -MultipleInstances IgnoreNew -ExecutionTimeLimit ([TimeSpan]::Zero)
  Register-ScheduledTask -TaskName $t -Action $action -Trigger $trigger -Settings $settings -Force | Out-Null
  Start-ScheduledTask -TaskName $t
}
Write-Output "完成：兩個筆電工人已常駐（登入時啟動、每 10 分鐘確認還在、不會自己關），記錄在 $logDir。"
Write-Output "完成：app 的「啟動筆電」按鈕也能開啟它們。"
if (-not (Get-ItemProperty -Path "HKCU:\Environment" -Name CODEX_WORKER_SECRET -ErrorAction SilentlyContinue)) {
  Write-Output "注意：Windows 使用者環境沒有 CODEX_WORKER_SECRET，按鈕開的工人會連不上；先跑一次 . .\mcp\user-env.ps1。"
}
if (-not (Get-ItemProperty -Path "HKCU:\Environment" -Name LAPTOP_VIDEO_SECRET -ErrorAction SilentlyContinue)) {
  Write-Output "注意：Windows 使用者環境沒有 LAPTOP_VIDEO_SECRET，按鈕開的筆電影片工人會印一行說明就結束；先跑一次 . .\mcp\user-env.ps1。"
}
Write-Output "指令：$command"

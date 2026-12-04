# Inventory of the laptop's own Windows scheduled tasks, for /ops/schedules (the host cannot see the laptop).
# Writes agency-os/reports/status/laptop-tasks-LATEST.json; AO-RESUME runs it, AO-CLOSE commits it, and the host's
# report-host-schedules.py reads it from origin/main (same route as the other laptop status reports).
# "Ours" = a task whose action runs something under this monorepo or D:\Worktrees, or named AgencyOS-*/AwareWave*:
# each becomes a row (registered in next-admin lib/schedules/host-jobs.ts, else shown as 未登記). Every other
# non-Microsoft task (OneDrive, Google, Zoom, drivers...) is only listed by name in "skipped".
param([string]$WorkRoot = (Split-Path $PSScriptRoot -Parent))
$ErrorActionPreference = "Stop"

$roots = @((Join-Path $WorkRoot ""), "\Worktrees\") | ForEach-Object { $_.ToLowerInvariant() }
# Task Scheduler COM trigger types -> the cadence words report-host-schedules.py passes on.
$cadence = @{ 1 = "@once"; 2 = "@daily"; 3 = "@weekly"; 4 = "@monthly"; 5 = "@monthly"; 8 = "@boot"; 9 = "@logon" }

# The JSON is committed to a public repo: secrets must be gone BEFORE it is written (Codex oracle 2026-12-04; the host's
# own redact() runs too late). Same rules as report-host-schedules.py SECRET / SECRET_ARGS, plus base64 arguments
# (-ExtraArgsB64 ...), which could carry anything and are not needed to recognise a task.
function Hide-Secrets([string]$cmd) {
  # A quoted value (set API_KEY="x y") counts too (Codex oracle 2026-12-04).
  $cmd = [regex]::Replace($cmd, '(?i)\b(\w*(?:TOKEN|SECRET|PASSWORD|PASSWD|API_?KEY|PRIVATE_KEY)\w*)=("[^"]*"|''[^'']*''|[^\s&''"]+)',
    { param($m) if ($m.Groups[1].Value.ToUpperInvariant().EndsWith("_FILE")) { $m.Value } else { $m.Groups[1].Value + "=***" } })
  foreach ($r in @(
      @('(?i)((?:authorization|x-[\w-]*(?:key|token|secret))\s*:\s*)(?:bearer\s+|basic\s+)?[^''"\s]+', '$1***'),
      @('(\s(?:-u|--user)\s+)\S+', '$1***'),
      @('(://)[^/\s:@]+:[^/\s@]+@', '$1***@'),
      @('(?i)(--?\w*(?:password|passwd|token|secret|api-?key|apikey|b64)\w*[ =])\S+', '$1***'),
      @('(?i)([?&]\w*(?:token|secret|key|password|sig)\w*=)[^&\s''"]+', '$1***'))) {
    $cmd = [regex]::Replace($cmd, $r[0], $r[1])
  }
  return $cmd
}

# Never-run / no next run come back as $null or year 1999: both are "no time".
function Iso($t) { if ($null -eq $t -or $t.Year -lt 2000) { $null } else { $t.ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ") } }

$svc = New-Object -ComObject Schedule.Service
$svc.Connect()
$tasks = @()
$skipped = @()
foreach ($t in Get-ScheduledTask | Where-Object { $_.TaskPath -notlike "\Microsoft\*" }) {
  $raw = (@($t.Actions) | ForEach-Object { ("{0} {1}" -f $_.Execute, $_.Arguments).Trim() }) -join " || "
  $low = $raw.ToLowerInvariant()
  $command = Hide-Secrets $raw
  $ours = $t.TaskName -like "AgencyOS-*" -or $t.TaskName -like "AwareWave*" -or @($roots | Where-Object { $low.Contains($_) }).Count -gt 0
  # The Work repo is public: vendor task names carry the user's SID, which is not needed to recognise them.
  if (-not $ours) { $skipped += (($t.TaskPath + $t.TaskName) -replace 'S-1-5-21-[\d-]+', 'S-*'); continue }
  $info = $t | Get-ScheduledTaskInfo
  $folder = $t.TaskPath.TrimEnd("\")
  if (-not $folder) { $folder = "\" }
  $def = $svc.GetFolder($folder).GetTask($t.TaskName).Definition
  $types = @($def.Triggers | ForEach-Object { $_.Type })
  # Most frequent cadence first: a daily-or-logon task is judged daily.
  $sched = $null
  foreach ($k in 2, 9, 8, 3, 4, 5, 1) { if ($types -contains $k) { $sched = $cadence[$k]; break } }
  $repeat = $null
  foreach ($tr in $def.Triggers) { if ($tr.Repetition.Interval -match '^PT(\d+)M$') { $repeat = [int]$Matches[1]; break } }
  $tasks += [ordered]@{
    name = $t.TaskPath.TrimStart("\") + $t.TaskName
    state = [string]$t.State
    schedule = $(if ($sched) { $sched } else { "@timer" })
    repeat_minutes = $repeat
    last_run = Iso $info.LastRunTime
    last_result = [int64]$info.LastTaskResult
    next_run = Iso $info.NextRunTime
    command = $(if ($command.Length -gt 300) { $command.Substring(0, 300) } else { $command })
  }
}

# Detector contract (scripts/lib/_detector-contract.ps1): overall / measured / generated_utc. measured = our tasks seen;
# WARN when one of them last ended with a real failure (0, running, skipped-while-running and never-ran are not).
# Decimal on purpose: PowerShell reads the literal 0x800710E0 as a negative Int32, last_result is the unsigned value.
[int64[]]$okCodes = 0, 267009, 267011, 2147946720   # 0 / 0x41301 running / 0x41303 never ran / 0x800710E0 skipped, still running
$failing = @($tasks | Where-Object { $_.last_run -and $okCodes -notcontains $_.last_result })
. (Join-Path $PSScriptRoot 'lib\_detector-contract.ps1')
$out = Join-Path $WorkRoot "agency-os\reports\status\laptop-tasks-LATEST.json"
# Written LF without BOM (Write-RepoTextFile): the host reads it with Python's json, which rejects a BOM.
Write-DetectorArtifact -Path $out -Overall $(if ($failing.Count) { "WARN" } else { "PASS" }) -Measured $tasks.Count -Fields @{
  machine = $env:COMPUTERNAME
  failing = @($failing | ForEach-Object { $_.name })
  tasks = $tasks
  skipped = @($skipped | Sort-Object)
} | Out-Null
Write-Output ("laptop-tasks: {0} ours ({1} failing), {2} skipped -> {3}" -f $tasks.Count, $failing.Count, $skipped.Count, $out)

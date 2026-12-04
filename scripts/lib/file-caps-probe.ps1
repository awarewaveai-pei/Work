# Line caps for files that only ever grow (supervisor card C3, 2026-12-04). Dot-sourced by check-smoke-tests.ps1.
# Caps live ONLY in agency-os/config/file-caps.json. A file that cannot be measured is a warn with NoEvidence,
# never ok: an unmeasured cap is not a kept cap.

function Get-ClaudeMemoryDir {
    param([Parameter(Mandatory = $true)][string]$Root)
    # Claude Code keys project memory by the MAIN checkout path (D:\Work -> D--Work), also from a linked worktree.
    if (-not (Get-Command Invoke-WithUtf8Console -ErrorAction SilentlyContinue)) { . (Join-Path $PSScriptRoot "..\_console-encoding-helpers.ps1") }
    $common = (Invoke-WithUtf8Console { & git -C $Root rev-parse --path-format=absolute --git-common-dir 2>$null } | Out-String).Trim()
    $main = if ($LASTEXITCODE -eq 0 -and $common) { Split-Path -Parent ($common -replace '/', '\') } else { $Root }
    $slug = ($main.TrimEnd('\') -replace '[^A-Za-z0-9]', '-')
    # CLAUDE_CONFIG_DIR first (the wda account sets it, scripts/claude-wda.ps1); ~/.claude otherwise.
    $cfgDir = if ($env:CLAUDE_CONFIG_DIR) { $env:CLAUDE_CONFIG_DIR } else { Join-Path $env:USERPROFILE ".claude" }
    return (Join-Path $cfgDir "projects\$slug\memory")
}

function Get-LineCount {
    param([string]$Path)
    if (-not (Test-Path -LiteralPath $Path)) { return $null }
    return [System.IO.File]::ReadAllLines($Path).Count
}

# Returns @{ Results = @{key=verdict}; NoEvidence = @{key=$true}; Detail = @{...} }.
function Get-FileCapsVerdicts {
    param([Parameter(Mandatory = $true)][string]$Root, [DateTime]$NowUtc = [DateTime]::UtcNow)
    $res = @{}; $blind = @{}; $detail = [ordered]@{}
    $keys = @("file_caps_instructions", "file_caps_tasks", "file_caps_worklog")
    $cfgPath = Join-Path $Root "agency-os\config\file-caps.json"
    try {
        $cfg = Get-Content -LiteralPath $cfgPath -Raw -Encoding UTF8 -ErrorAction Stop | ConvertFrom-Json
    } catch {
        foreach ($k in $keys) { $res[$k] = "warn:config_unreadable"; $blind[$k] = $true }
        return @{ Results = $res; NoEvidence = $blind; Detail = $detail }
    }

    # 1. Instruction files loaded every turn: one combined cap.
    try {
        $memDir = Get-ClaudeMemoryDir -Root $Root
        $total = 0; $missing = @(); $per = [ordered]@{}
        foreach ($p in @($cfg.instruction_files.paths)) {
            $full = if ($p -like "<claude-memory>*") { Join-Path $memDir ($p.Substring("<claude-memory>".Length).TrimStart('/', '\')) } else { Join-Path $Root ($p -replace '/', '\') }
            $n = Get-LineCount -Path $full
            if ($null -eq $n) { $missing += $p; continue }
            $per[$p] = $n; $total += $n
        }
        $cap = [int]$cfg.instruction_files.max_lines
        $detail["instructions"] = [ordered]@{ lines = $total; max = $cap; files = $per; missing = $missing }
        if ($missing.Count -gt 0) {
            $res["file_caps_instructions"] = "warn:missing_" + (($missing | ForEach-Object { Split-Path -Leaf $_ }) -join ",")
            $blind["file_caps_instructions"] = $true
        } elseif ($total -gt $cap) {
            $res["file_caps_instructions"] = "warn:lines_${total}_over_${cap}"
        } else {
            $res["file_caps_instructions"] = "ok:lines_${total}_of_${cap}"
        }
    } catch { $res["file_caps_instructions"] = "warn:exception"; $blind["file_caps_instructions"] = $true }

    # 2. TASKS.md line cap.
    try {
        $cap = [int]$cfg.tasks.max_lines
        $n = Get-LineCount -Path (Join-Path $Root ($cfg.tasks.path -replace '/', '\'))
        $detail["tasks"] = [ordered]@{ lines = $n; max = $cap }
        if ($null -eq $n) { $res["file_caps_tasks"] = "warn:missing"; $blind["file_caps_tasks"] = $true }
        elseif ($n -gt $cap) { $res["file_caps_tasks"] = "warn:lines_${n}_over_${cap}" }
        else { $res["file_caps_tasks"] = "ok:lines_${n}_of_${cap}" }
    } catch { $res["file_caps_tasks"] = "warn:exception"; $blind["file_caps_tasks"] = $true }

    # 3. WORKLOG.md holds only the current year (Asia/Taipei). scripts/rotate-worklog.mjs (AO-CLOSE) keeps the current
    # and previous UTC month, so in January last December is allowed too: one retention rule, never a red that the
    # rotation cannot clear. Older blocks belong in agency-os/WORKLOG-archive/<YYYY-MM>.md (rotate-worklog.mjs).
    # Fence-aware, the same block boundary rule as rotate-worklog.mjs parse().
    try {
        if ([string]$cfg.worklog.keep -ne "current_year") { throw "unknown_keep_rule" }
        $tpe = $NowUtc.AddHours(8); $year = $tpe.Year
        $allowMonths = @{}
        foreach ($d in @($NowUtc, $NowUtc.AddMonths(-1), $tpe, $tpe.AddMonths(-1))) { $allowMonths[$d.ToString("yyyy-MM", [Globalization.CultureInfo]::InvariantCulture)] = $true }
        $wl = Join-Path $Root ($cfg.worklog.path -replace '/', '\')
        if (-not (Test-Path -LiteralPath $wl)) {
            $res["file_caps_worklog"] = "warn:missing"; $blind["file_caps_worklog"] = $true
        } else {
            $lines = [System.IO.File]::ReadAllLines($wl)
            $inFence = $false; $byMonth = @{}
            foreach ($l in $lines) {
                if ($l -match '^(```|~~~)') { $inFence = -not $inFence; continue }
                if (-not $inFence -and $l -match '^## (20\d{2}-\d{2})-\d{2}') { $byMonth[$Matches[1]] = 1 + [int]$byMonth[$Matches[1]] }
            }
            $old = @($byMonth.Keys | Where-Object { [int]$_.Substring(0, 4) -lt $year -and -not $allowMonths.ContainsKey($_) } | Sort-Object)
            $detail["worklog"] = [ordered]@{ lines = $lines.Count; keep = "current_year"; year = $year; blocks_by_month = $byMonth }
            if ($old.Count -gt 0) { $res["file_caps_worklog"] = "warn:older_than_${year}_" + ($old -join ",") }
            else { $res["file_caps_worklog"] = "ok:only_${year}_lines_$($lines.Count)" }
        }
    } catch { $res["file_caps_worklog"] = "warn:exception"; $blind["file_caps_worklog"] = $true }

    return @{ Results = $res; NoEvidence = $blind; Detail = $detail }
}

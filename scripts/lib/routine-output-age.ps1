# Age of a cloud routine's report = last commit touching it on origin/main, same measure as
# scripts/routine-output-watchdog.sh. Never use the checkout's file mtime: a local main that
# cannot fast-forward keeps an old file and reports a healthy routine as stopped.
# Returns whole days, or $null when the path is not on origin/main now (or git fails).
# A deletion is also a commit touching the path, so check the file exists before aging it.
# Call once before aging. Offline: the fetch fails, the old ref stays and ages upward (warns).
function Update-RoutineOutputRef {
    param([Parameter(Mandatory = $true)] [string] $Root)
    & git -C $Root fetch -q origin main
}

function Get-RoutineOutputAgeDays {
    param(
        [Parameter(Mandatory = $true)] [string] $Root,
        [Parameter(Mandatory = $true)] [string] $RelPath
    )
    $path = $RelPath -replace '\\', '/'
    if (-not (& git -C $Root ls-tree --name-only origin/main -- $path)) { return $null }
    $ct = & git -C $Root log -1 --format=%ct origin/main -- $path
    if ($LASTEXITCODE -ne 0 -or -not $ct) { return $null }
    $age = ([DateTimeOffset]::UtcNow.ToUnixTimeSeconds() - [long]$ct) / 86400
    return [int][Math]::Max(0, [Math]::Floor($age))
}

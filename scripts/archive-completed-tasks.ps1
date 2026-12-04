param(
    [string]$WorkRoot = "",
    [switch]$DryRun
)

# AO-CLOSE step: moves top-level "- [x]" blocks (the line + every deeper-indented child line) out of
# agency-os/TASKS.md "### 未完成" into the top of agency-os/TASKS-archive/<YYYY>.md (newest first, under the
# marker line) as "### YYYY-MM-DD — AO-CLOSE 自動歸檔". Invariant (card C3, 2026-12-04): TASKS.md holds no
# history, so it can shrink. "## Next — 已完成歷程（查詢用）" stays only as the end-of-open-area anchor plus one
# pointer line; anything else under it, and whole "## Backlog — 已完成歷程" / "## 歷史封存…" sections, is moved
# verbatim to the end of the archive file on every run (idempotent: text already there is not appended again).
# Indented "  - [x]" items inside open parents are NOT moved.
# A checked parent that still holds open "[ ]" children is split: each open child (with its deeper lines) is
# promoted in place to a top-level "- [ ]" followed by "  - 出自：<parent>", and the parent with its other
# lines is archived with a note that its open children stayed behind. No [x] parent stays in 未完成.
# Sub-headings (#### ...) never move. Lines are moved verbatim apart from the dedent and the two added notes.
# Also gates duplicate open tasks (only two conservative rules, fuzzy matching is deliberately absent):
#   (1) one handoffs/<file> referenced by >=2 open "- [ ]" lines in 未完成
#   (2) normalized-identical text on >=2 open "- [ ]" lines in 未完成
# Exit 1: anchor missing/ambiguous, TASKS.md missing, or duplicate found (nothing written).
# Exit 0: moved, or nothing to move (no write). -DryRun: report counts, never write.
# Write order: archive file first, then TASKS.md: a crash in between can at worst repeat moved lines on rerun, never lose one.

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"
. (Join-Path $PSScriptRoot 'lib\repo-text.ps1')

if ($WorkRoot) {
    $WorkRoot = (Resolve-Path -LiteralPath $WorkRoot).Path
} else {
    $WorkRoot = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot "..")).Path
}

$tasksPath = Join-Path (Join-Path $WorkRoot "agency-os") "TASKS.md"
if (-not (Test-Path -LiteralPath $tasksPath)) {
    Write-Error "archive-completed-tasks: TASKS.md missing at $tasksPath"
    exit 1
}

$utf8 = [System.Text.UTF8Encoding]::new($false)
$lines = [System.Collections.Generic.List[string]]::new()
foreach ($l in [System.IO.File]::ReadAllLines($tasksPath, $utf8)) { $lines.Add($l) }

$openAnchor = '### 未完成'
$archiveAnchor = '## Next — 已完成歷程（查詢用）'

$openHits = @(for ($i = 0; $i -lt $lines.Count; $i++) { if ($lines[$i].TrimEnd() -ceq $openAnchor) { $i } })
$archHits = @(for ($i = 0; $i -lt $lines.Count; $i++) { if ($lines[$i].TrimEnd() -ceq $archiveAnchor) { $i } })
if ($openHits.Count -ne 1 -or $archHits.Count -ne 1) {
    Write-Error ("archive-completed-tasks: anchor must match exactly once (open '{0}': {1}, archive '{2}': {3}). Nothing written." -f $openAnchor, $openHits.Count, $archiveAnchor, $archHits.Count)
    exit 1
}
$openStart = [int]$openHits[0]
$archIdx = [int]$archHits[0]
if ($openStart -ge $archIdx) {
    Write-Error "archive-completed-tasks: '$openAnchor' (line $($openStart + 1)) is not before '$archiveAnchor' (line $($archIdx + 1)). Nothing written."
    exit 1
}

# --- duplicate gate on open tasks
$rxOpen = [regex]'^\s*-\s+\[ \]\s+(?<text>.*)$'
$rxHandoff = [regex]'handoffs[\\/](?<f>[A-Za-z0-9_.\-]+\.md)'
$byHandoff = @{}
$byText = @{}
for ($i = $openStart + 1; $i -lt $archIdx; $i++) {
    $m = $rxOpen.Match($lines[$i])
    if (-not $m.Success) { continue }
    foreach ($hm in $rxHandoff.Matches($m.Groups['text'].Value)) {
        $f = $hm.Groups['f'].Value
        if (-not $byHandoff.ContainsKey($f)) { $byHandoff[$f] = [System.Collections.Generic.HashSet[int]]::new() }
        [void]$byHandoff[$f].Add($i + 1)
    }
    $norm = ([regex]::Replace($m.Groups['text'].Value, '\s+', ' ')).Trim().ToLowerInvariant()
    if ($norm) {
        if (-not $byText.ContainsKey($norm)) { $byText[$norm] = [System.Collections.Generic.List[int]]::new() }
        $byText[$norm].Add($i + 1)
    }
}
$dups = New-Object System.Collections.Generic.List[string]
foreach ($k in $byHandoff.Keys) {
    if ($byHandoff[$k].Count -ge 2) {
        $dups.Add(("same handoff handoffs/{0} on open lines {1}" -f $k, ((@($byHandoff[$k]) | Sort-Object) -join ', ')))
    }
}
foreach ($k in $byText.Keys) {
    if ($byText[$k].Count -ge 2) {
        $dups.Add(("identical open task text on lines {0}: {1}" -f ($byText[$k] -join ', '), $(if ($k.Length -le 72) { $k } else { $k.Substring(0, 72) + '...' })))
    }
}
if ($dups.Count -gt 0) {
    Write-Error ("archive-completed-tasks: duplicate open tasks (resolve in TASKS.md; nothing written):`n  " + (($dups | Sort-Object) -join "`n  "))
    exit 1
}

# --- collect top-level [x] blocks inside 未完成
$rxDone = New-Object System.Text.RegularExpressions.Regex('^- \[x\]\s', [System.Text.RegularExpressions.RegexOptions]::IgnoreCase)
$rxOpenChild = [regex]'^(?<ind>[ \t]+)- \[ \]'
$today = (Get-Date).ToString("yyyy-MM-dd")
$moved = [System.Collections.Generic.List[string]]::new()
$stayAt = @{}     # block start index -> lines left in place (promoted open children)
$endAt = @{}      # block start index -> exclusive end index
$blocks = 0
$split = 0
$i = $openStart + 1
while ($i -lt $archIdx) {
    if (-not $rxDone.IsMatch($lines[$i])) { $i++; continue }
    $block = [System.Collections.Generic.List[int]]::new()
    $block.Add($i)
    $i++
    while ($i -lt $archIdx) {
        $ln = $lines[$i]
        if ($ln -match '^[ \t]+\S') { $block.Add($i); $i++; continue }
        if ($ln.Trim().Length -eq 0) {
            $j = $i
            while ($j -lt $archIdx -and $lines[$j].Trim().Length -eq 0) { $j++ }
            if ($j -lt $archIdx -and $lines[$j] -match '^[ \t]+\S') {
                for ($k = $i; $k -lt $j; $k++) { $block.Add($k) }
                $i = $j
                continue
            }
        }
        break
    }
    # Split off open children: each "[ ]" line plus every following line indented deeper than it.
    $title = ([regex]::Replace($lines[$block[0]], '^- \[x\]\s+', '', 'IgnoreCase')).Replace('**', '').Trim()
    if ($title.Length -gt 60) { $title = $title.Substring(0, 60) + '…' }
    $stay = [System.Collections.Generic.List[string]]::new()
    $b = 0
    while ($b -lt $block.Count) {
        $ln = $lines[$block[$b]]
        $m = $rxOpenChild.Match($ln)
        if (-not $m.Success) { $moved.Add($ln); $b++; continue }
        $d = $m.Groups['ind'].Value.Length
        $sub = [System.Collections.Generic.List[string]]::new()
        $sub.Add($ln); $b++
        while ($b -lt $block.Count) {
            $nx = $lines[$block[$b]]
            if ($nx.Trim().Length -gt 0 -and ($nx.Length - $nx.TrimStart(' ', "`t").Length) -le $d) { break }
            $sub.Add($nx); $b++
        }
        while ($sub[$sub.Count - 1].Trim().Length -eq 0) { $sub.RemoveAt($sub.Count - 1) }
        foreach ($s in $sub) {
            if ($s.Trim().Length -eq 0) { $stay.Add('') }
            elseif ($s.Substring(0, $d).Trim().Length -eq 0) { $stay.Add($s.Substring($d)) }
            else { $stay.Add($s.TrimStart()) }
        }
        $stay.Add(("  - 出自：{0}（母項已完成，{1} 歸檔）" -f $title, $today))
    }
    if ($stay.Count -gt 0) {
        $moved.Add(("  - 未完成子項已拆成獨立項，留在未完成區（{0}）" -f $today))
        $split++
        Write-Host ("archive-completed-tasks: split line {0} (checked parent archived, open children promoted in place)" -f ($block[0] + 1)) -ForegroundColor Yellow
    }
    $blocks++
    $stayAt[$block[0]] = $stay
    $endAt[$block[0]] = $block[$block.Count - 1] + 1
}

$rebuilt = [System.Collections.Generic.List[string]]::new()
$k = 0
while ($k -lt $lines.Count) {
    if ($stayAt.ContainsKey($k)) { $rebuilt.AddRange($stayAt[$k]); $k = $endAt[$k]; continue }
    $rebuilt.Add($lines[$k]); $k++
}
$lines = $rebuilt

# --- history sections still inside TASKS.md -> legacy text for the archive file
$year = (Get-Date).ToString("yyyy")
$archFile = Join-Path (Join-Path $WorkRoot "agency-os\TASKS-archive") "$year.md"
$pointerPrefix = '> 已完成項在 `agency-os/TASKS-archive/'
$pointer = $pointerPrefix + '<年>.md`（新到舊，scripts/archive-completed-tasks.ps1 每次收工搬入；查舊項搜整個資料夾）。'
$rxHistory = [regex]'^## (Next — 已完成歷程|Backlog — 已完成歷程|歷史封存)'
$legacy = [System.Collections.Generic.List[string]]::new()
$kept = [System.Collections.Generic.List[string]]::new()
$openInHistory = [System.Collections.Generic.List[string]]::new()
$n = 0
while ($n -lt $lines.Count) {
    if (-not $rxHistory.IsMatch($lines[$n])) { $kept.Add($lines[$n]); $n++; continue }
    $isAnchor = ($lines[$n].TrimEnd() -ceq $archiveAnchor)
    $end = $n + 1
    while ($end -lt $lines.Count -and $lines[$end] -notmatch '^## ') { $end++ }
    $body = @(for ($q = $n + 1; $q -lt $end; $q++) { $lines[$q] })
    $real = @($body | Where-Object { $_.Trim().Length -gt 0 -and -not $_.StartsWith($pointerPrefix) })
    for ($q = $n + 1; $q -lt $end; $q++) { if ($lines[$q] -match '^\s*-\s+\[ \]') { $openInHistory.Add(('  TASKS.md line ~{0}: {1}' -f ($q + 1), $lines[$q])) } }
    if ($real.Count -gt 0) {
        if ($legacy.Count -gt 0) { $legacy.Add('') }
        $legacy.Add($lines[$n])
        $legacy.AddRange([string[]]$body)
        while ($legacy[$legacy.Count - 1].Trim().Length -eq 0) { $legacy.RemoveAt($legacy.Count - 1) }
    }
    if ($isAnchor) { $kept.Add($lines[$n]); $kept.Add(''); $kept.Add($pointer); $kept.Add('') }
    elseif ($real.Count -eq 0) { $kept.AddRange([string[]](@($lines[$n]) + $body)) }   # empty section: leave as is
    $n = $end
}

# Invariant: the archive never holds an open item (print-open-tasks.ps1 and AO-RESUME read TASKS.md only).
if ($openInHistory.Count -gt 0) {
    Write-Error ("archive-completed-tasks: open '- [ ]' lines inside a history section; move them to '### 未完成' first (nothing written):`n" + ($openInHistory -join "`n"))
    exit 1
}

if ($blocks -eq 0 -and $legacy.Count -eq 0) {
    Write-Host "archive-completed-tasks: nothing to archive (0 top-level [x] blocks in 未完成, no history left in TASKS.md)." -ForegroundColor DarkGray
    exit 0
}

if ($DryRun) {
    Write-Host ("archive-completed-tasks: DRY RUN would move {0} blocks / {1} lines, {2} split, plus {3} history lines to {4} (TASKS.md {5} -> {6} lines)." -f $blocks, $moved.Count, $split, $legacy.Count, $archFile, $rebuilt.Count, $kept.Count) -ForegroundColor Yellow
    exit 0
}

# --- archive file: new section under the marker (newest first), legacy history at the end
$marker = '<!-- archive-completed-tasks: newest section first, below this line -->'
$arch = [System.Collections.Generic.List[string]]::new()
if (Test-Path -LiteralPath $archFile) {
    foreach ($l in [System.IO.File]::ReadAllLines($archFile, $utf8)) { $arch.Add($l) }
} else {
    $arch.AddRange([string[]]@(("# TASKS 已完成歷程 {0}" -f $year), '', '> 從 agency-os/TASKS.md 搬來，只搬不刪；新到舊。不要手寫：完成的項目在 TASKS.md 打 [x]，收工時自動搬入。', '', $marker))
}
$mHits = @(for ($a = 0; $a -lt $arch.Count; $a++) { if ($arch[$a] -ceq $marker) { $a } })
if ($mHits.Count -ne 1) {
    Write-Error "archive-completed-tasks: marker line must appear exactly once in $archFile ($($mHits.Count)). Nothing written."
    exit 1
}
if ($blocks -gt 0) {
    $header = "### {0} — AO-CLOSE 自動歸檔" -f $today
    $p = [int]$mHits[0] + 1
    while ($p -lt $arch.Count -and $arch[$p].Trim().Length -eq 0) { $p++ }
    if ($p -lt $arch.Count -and $arch[$p].TrimEnd() -ceq $header) {
        # same-day rerun after new [x] appeared: extend the existing section
        $arch.InsertRange($p + 1, [string[]](@('') + $moved.ToArray()))
    } else {
        $arch.InsertRange([int]$mHits[0] + 1, [string[]](@('', $header, '') + $moved.ToArray()))
    }
}
$archText = (($arch -join "`n").TrimEnd() + "`n")
$legacyText = ($legacy -join "`n")
if ($legacy.Count -gt 0 -and -not $archText.Contains($legacyText + "`n")) { $archText = $archText + "`n" + $legacyText + "`n" }
Write-RepoTextFile -Path $archFile -Content $archText -Atomic

Write-RepoTextFile -Path $tasksPath -Content (($kept -join "`n").TrimEnd() + "`n") -Atomic
Write-Host ("archive-completed-tasks: moved {0} blocks / {1} lines ({2} split) and {3} history lines to {4}; TASKS.md now {5} lines." -f $blocks, $moved.Count, $split, $legacy.Count, $archFile, $kept.Count) -ForegroundColor Green
exit 0

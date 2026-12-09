# Export transparent sprites (alpha) for the game.
# Uses the final_objects junction (same folder as "итоговые объекты").
# Runs sequentially, one headless Chrome at a time.
$ErrorActionPreference = 'Stop'
$root = 'C:\Users\admin\hex-galaxy\art\final_objects'
$ex = Join-Path $root 'tools\export.ps1'

$jobs = @(
    @{ page = 'build-ai-tiles.html'; type = 'continental'; out = 'sprites/planets/continental' },
    @{ page = 'build-ai-tiles.html'; type = 'ocean';       out = 'sprites/planets/ocean' },
    @{ page = 'build-ai-tiles.html'; type = 'desert';      out = 'sprites/planets/desert' },
    @{ page = 'build-all.html';      type = 'frozen';      out = 'sprites/planets/frozen' },
    @{ page = 'build-all.html';      type = 'gas';         out = 'sprites/planets/gas-giant' },
    @{ page = 'build-all.html';      type = 'solid';       out = 'sprites/planets/solid-giant' },
    @{ page = 'build-stars-gas.html'; type = 'star'; star = 'red-dwarf';  out = 'sprites/stars/red-dwarf' },
    @{ page = 'build-stars-gas.html'; type = 'star'; star = 'yellow';     out = 'sprites/stars/yellow' },
    @{ page = 'build-stars-gas.html'; type = 'star'; star = 'blue-giant'; out = 'sprites/stars/blue-giant' },
    @{ page = 'build-stars-gas.html'; type = 'star'; star = 'red-giant';  out = 'sprites/stars/red-giant' }
)

$total = 0
foreach ($j in $jobs) {
    for ($from = 0; $from -lt 24; $from += 12) {
        $to = $from + 12
        if ($j.star) { $q = "?alpha&export&type=star&star=$($j.star)&from=$from&to=$to" }
        else { $q = "?alpha&export&type=$($j.type)&from=$from&to=$to" }
        & powershell -NoProfile -ExecutionPolicy Bypass -File $ex -Page $j.page -Query $q -OutDir $j.out -Budget 40000
        if ($LASTEXITCODE -ne 0) { throw "export failed: $($j.out) $from-$to" }
        $total += 12
        "RAM free: {0:N0} MB" -f ((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory / 1KB)
    }
}

& powershell -NoProfile -ExecutionPolicy Bypass -File $ex -Page 'build-blackholes.html' -Query '?alpha&export&type=blackhole&from=0&to=5' -OutDir 'sprites/blackholes' -Budget 40000

"TOTAL exported: $total sprites + 5 black holes"

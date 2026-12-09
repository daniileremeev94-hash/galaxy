param(
    [Parameter(Mandatory = $true)][string]$Page,
    [string]$Query = '?export',
    [Parameter(Mandatory = $true)][string]$OutDir,
    [int]$Budget = 60000
)

$ErrorActionPreference = 'Stop'
$chrome = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
$t      = 'C:\Users\admin\AppData\Local\Temp\opencode'
$dir    = 'C:\Users\admin\hex-galaxy\art\final_objects'
$url    = 'file:///C:/Users/admin/hex-galaxy/art/final_objects/' + $Page + $Query
$dest   = Join-Path $dir $OutDir

$dom = Join-Path $t 'export-dom.html'
$err = Join-Path $t 'export-err.log'
Remove-Item $dom, $err -Force -ErrorAction SilentlyContinue

$arguments = @(
    '--headless=new', '--disable-gpu', '--no-first-run', '--allow-file-access-from-files',
    '--hide-scrollbars', '--force-device-scale-factor=1',
    "--virtual-time-budget=$Budget", "--user-data-dir=$t\cprofile",
    '--dump-dom', $url
)
$sw = [Diagnostics.Stopwatch]::StartNew()
$proc = Start-Process -FilePath $chrome -ArgumentList $arguments -Wait -NoNewWindow -PassThru `
          -RedirectStandardOutput $dom -RedirectStandardError $err
$sw.Stop()

$html = Get-Content $dom -Raw -Encoding UTF8
$m = [regex]::Match($html, 'BEGIN_JSON(.*)END_JSON', [System.Text.RegularExpressions.RegexOptions]::Singleline)
if (-not $m.Success) {
    Write-Host "FAILED $Page  (chrome exit $($proc.ExitCode), dom $($html.Length), $($sw.Elapsed.TotalSeconds.ToString('0.0'))s)"
    if (Test-Path $err) { Get-Content $err -Raw -Encoding Unicode | Select-String -Pattern 'CONSOLE|Uncaught|ERROR' | Select-Object -First 10 }
    exit 1
}

if (-not (Test-Path $dest)) { New-Item -ItemType Directory -Path $dest | Out-Null }
$obj = $m.Groups[1].Value | ConvertFrom-Json
$count = 0
foreach ($prop in $obj.PSObject.Properties) {
    $b64   = $prop.Value -replace '^data:image/png;base64,', ''
    $bytes = [Convert]::FromBase64String($b64)
    $file  = Join-Path $dest ($prop.Name + '.png')
    $sub   = Split-Path $file -Parent
    if (-not (Test-Path $sub)) { New-Item -ItemType Directory -Path $sub -Force | Out-Null }
    [IO.File]::WriteAllBytes($file, $bytes)
    $count++
}
Write-Host ("OK  {0,-28} -> {1,-14} {2} files  {3}s" -f $Page, $OutDir, $count, $sw.Elapsed.TotalSeconds.ToString('0.0'))

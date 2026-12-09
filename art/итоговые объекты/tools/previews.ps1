param(
    [string]$Root = 'C:\Users\admin\hex-galaxy\art\final_objects'
)
Add-Type -AssemblyName System.Drawing

$bg = [System.Drawing.Color]::FromArgb(4, 5, 10)
$fg = [System.Drawing.Color]::FromArgb(236, 242, 250)
$fontTitle = New-Object System.Drawing.Font('Segoe UI', 12, [System.Drawing.FontStyle]::Bold)
$fontLabel = New-Object System.Drawing.Font('Segoe UI', 10, [System.Drawing.FontStyle]::Bold)

function Get-Files {
    param($Folder, $Prefix)
    $dir = Join-Path $Root $Folder
    if (-not (Test-Path $dir)) { return @() }
    return @(Get-ChildItem $dir -Filter "$Prefix-*.png" | Sort-Object Name | ForEach-Object { $_.FullName })
}

function Save-Row {
    param($Path, $Title, $Images, $Labels, $Thumb, $Gap, $TitleWidth, $LabelHeight)
    $cols = $Images.Count
    if ($cols -eq 0) { return }
    $w = $TitleWidth + $cols * $Thumb + ($cols - 1) * $Gap + $Gap
    $h = $Thumb + $LabelHeight + 20
    $bmp = New-Object System.Drawing.Bitmap($w, $h)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = 'HighQuality'
    $g.InterpolationMode = 'HighQualityBicubic'
    $g.Clear($bg)
    $g.DrawString($Title, $fontTitle, (New-Object System.Drawing.SolidBrush($fg)), 12, 12)
    for ($i = 0; $i -lt $cols; $i++) {
        $img = [System.Drawing.Image]::FromFile($Images[$i])
        $x = $TitleWidth + $i * ($Thumb + $Gap)
        $g.DrawImage($img, $x, 10, $Thumb, $Thumb)
        if ($Labels -and $Labels[$i]) {
            $g.DrawString($Labels[$i], $fontLabel, (New-Object System.Drawing.SolidBrush($fg)), $x, $Thumb + 12)
        }
        $img.Dispose()
    }
    $g.Dispose()
    $bmp.Save($Path, [System.Drawing.Imaging.ImageFormat]::Png)
    $bmp.Dispose()
    Write-Host "saved $Path ($w x $h)"
}

function Save-Grid {
    param($Path, $Rows, $Thumb, $Gap, $TitleWidth, $RowGap)
    $cols = 0
    foreach ($r in $Rows) { if ($r.Images.Count -gt $cols) { $cols = $r.Images.Count } }
    $w = $TitleWidth + $cols * $Thumb + ($cols - 1) * $Gap + $Gap
    $h = $Rows.Count * ($Thumb + $RowGap) + 10
    $bmp = New-Object System.Drawing.Bitmap($w, $h)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = 'HighQuality'
    $g.InterpolationMode = 'HighQualityBicubic'
    $g.Clear($bg)
    for ($r = 0; $r -lt $Rows.Count; $r++) {
        $row = $Rows[$r]
        if ($row.Images.Count -eq 0) { continue }
        $y = 10 + $r * ($Thumb + $RowGap)
        if ($row.Title) {
            $g.DrawString($row.Title, $fontTitle, (New-Object System.Drawing.SolidBrush($fg)), 10, $y + $Thumb / 2 - 12)
        }
        for ($i = 0; $i -lt $row.Images.Count; $i++) {
            $img = [System.Drawing.Image]::FromFile($row.Images[$i])
            $x = $TitleWidth + $i * ($Thumb + $Gap)
            $g.DrawImage($img, $x, $y, $Thumb, $Thumb)
            $img.Dispose()
        }
    }
    $g.Dispose()
    $bmp.Save($Path, [System.Drawing.Imaging.ImageFormat]::Png)
    $bmp.Dispose()
    Write-Host "saved $Path ($w x $h)"
}

# --- чёрные дыры ---
Save-Row -Path (Join-Path $Root 'blackholes-preview.png') -Title 'Чёрные дыры' `
    -Images (Get-Files 'blackholes' 'blackhole') -Thumb 186 -Gap 12 -TitleWidth 132

# --- газовые облака: 6 газов по 10 вариантов ---
$gasNames = @{ h2 = 'H2'; he = 'He'; o2 = 'O2'; n2 = 'N2'; ch4 = 'CH4'; nh3 = 'NH3' }
$gasRows = @()
foreach ($k in @('h2', 'he', 'o2', 'n2', 'ch4', 'nh3')) {
    $gasRows += @{ Title = $gasNames[$k]; Images = (Get-Files "gas-clouds\$k" $k) }
}
Save-Grid -Path (Join-Path $Root 'gasclouds-preview.png') -Rows $gasRows -Thumb 84 -Gap 6 -TitleWidth 70 -RowGap 6

# --- метеориты: 20 крупных + 50 мелких ---
$large = Get-Files 'meteorites\large' 'meteorite-large'
$small = Get-Files 'meteorites\small' 'meteorite-small'
$mtRows = @()
for ($i = 0; $i -lt [Math]::Ceiling($large.Count / 10); $i++) {
    $slice = $large[($i * 10)..([Math]::Min($large.Count - 1, $i * 10 + 9))]
    $mtRows += @{ Title = if ($i -eq 0) { 'Крупные' } else { '' }; Images = $slice }
}
for ($i = 0; $i -lt [Math]::Ceiling($small.Count / 10); $i++) {
    $slice = $small[($i * 10)..([Math]::Min($small.Count - 1, $i * 10 + 9))]
    $mtRows += @{ Title = if ($i -eq 0) { 'Мелкие' } else { '' }; Images = $slice }
}
Save-Grid -Path (Join-Path $Root 'meteorites-preview.png') -Rows $mtRows -Thumb 92 -Gap 6 -TitleWidth 110 -RowGap 6

# --- звёзды: 4 типа по 24 ---
$starRows = @(
    @{ Title = 'Красный карлик'; Images = (Get-Files 'stars\red-dwarf' 'red-dwarf') },
    @{ Title = 'Жёлтая звезда';  Images = (Get-Files 'stars\yellow' 'yellow') },
    @{ Title = 'Голубой гигант'; Images = (Get-Files 'stars\blue-giant' 'blue-giant') },
    @{ Title = 'Красный гигант'; Images = (Get-Files 'stars\red-giant' 'red-giant') }
)
Save-Grid -Path (Join-Path $Root 'stars-preview.png') -Rows $starRows -Thumb 46 -Gap 4 -TitleWidth 130 -RowGap 5

# --- планеты: 6 типов по 24 ---
$planetRows = @(
    @{ Title = 'Материки';       Images = (Get-Files 'planets\continental' 'continental') },
    @{ Title = 'Океан';          Images = (Get-Files 'planets\ocean' 'ocean') },
    @{ Title = 'Пустыня';        Images = (Get-Files 'planets\desert' 'desert') },
    @{ Title = 'Замерзшая';      Images = (Get-Files 'planets\frozen' 'frozen') },
    @{ Title = 'Газовый гигант'; Images = (Get-Files 'planets\gas-giant' 'gas-giant') },
    @{ Title = 'Твердый гигант'; Images = (Get-Files 'planets\solid-giant' 'solid-giant') }
)
Save-Grid -Path (Join-Path $Root 'planets-preview.png') -Rows $planetRows -Thumb 46 -Gap 4 -TitleWidth 130 -RowGap 5

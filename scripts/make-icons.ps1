# Renders the PNG app icons (iOS ignores SVG for the Home Screen icon).
# Run from the project root: npm run icons
Add-Type -AssemblyName System.Drawing
$out = Join-Path $PSScriptRoot '..\public\icons'
function New-Icon([int]$size, [string]$name, [bool]$rounded) {
  $bmp = New-Object System.Drawing.Bitmap $size, $size
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'AntiAlias'
  $g.Clear([System.Drawing.Color]::FromArgb(255, 11, 11, 12))
  $s = $size / 512.0
  $pen = New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(255, 245, 245, 242)), (22 * $s)
  $g.DrawEllipse($pen, [single](106 * $s), [single](106 * $s), [single](300 * $s), [single](300 * $s))
  $brush = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 255, 59, 48))
  $g.FillEllipse($brush, [single](168 * $s), [single](168 * $s), [single](176 * $s), [single](176 * $s))
  $g.Dispose()
  $bmp.Save((Join-Path $out $name), [System.Drawing.Imaging.ImageFormat]::Png)
  $bmp.Dispose()
}
New-Icon 180 'apple-touch-icon.png' $false
New-Icon 192 'icon-192.png' $false
New-Icon 512 'icon-512.png' $false

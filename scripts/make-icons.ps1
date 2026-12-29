# Renders the PNG app icons from the same design as public/icons/icon.svg
# (iOS ignores SVG for the Home Screen icon). Run: npm run icons
Add-Type -AssemblyName System.Drawing
$out = Join-Path $PSScriptRoot '..\public\icons'
function C([int]$r, [int]$g, [int]$b, [int]$a = 255) { [System.Drawing.Color]::FromArgb($a, $r, $g, $b) }
function Circle($g, $brush, [double]$cx, [double]$cy, [double]$r, [double]$s) {
  $g.FillEllipse($brush, [single](($cx - $r) * $s), [single](($cy - $r) * $s), [single](2 * $r * $s), [single](2 * $r * $s))
}
function Radial([double]$cx, [double]$cy, [double]$r, [double]$s, $center, $edge, [double]$fx, [double]$fy) {
  $path = New-Object System.Drawing.Drawing2D.GraphicsPath
  $path.AddEllipse([single](($cx - $r) * $s), [single](($cy - $r) * $s), [single](2 * $r * $s), [single](2 * $r * $s))
  $b = New-Object System.Drawing.Drawing2D.PathGradientBrush $path
  $b.CenterPoint = New-Object System.Drawing.PointF ([single](($cx - $r + 2 * $r * $fx) * $s)), ([single](($cy - $r + 2 * $r * $fy) * $s))
  $b.CenterColor = $center
  $b.SurroundColors = @($edge)
  return $b
}
function New-Icon([int]$size, [string]$name) {
  $bmp = New-Object System.Drawing.Bitmap $size, $size
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'AntiAlias'
  $s = $size / 512.0
  # Full-bleed sage (iOS rounds the corners itself).
  $rect = New-Object System.Drawing.Rectangle 0, 0, $size, $size
  $bg = New-Object System.Drawing.Drawing2D.LinearGradientBrush $rect, (C 195 205 190), (C 159 174 153), 45
  $g.FillRectangle($bg, $rect)
  Circle $g (New-Object System.Drawing.SolidBrush (C 40 55 40 46)) 256 270 168 $s
  Circle $g (Radial 256 256 168 $s (C 255 255 255) (C 196 200 196) 0.38 0.3) 256 256 168 $s
  Circle $g (New-Object System.Drawing.SolidBrush (C 213 216 213)) 256 256 112 $s
  Circle $g (New-Object System.Drawing.SolidBrush (C 42 46 48)) 256 256 92 $s
  Circle $g (Radial 256 256 68 $s (C 75 107 176) (C 7 9 15) 0.4 0.35) 256 256 68 $s
  Circle $g (New-Object System.Drawing.SolidBrush (C 255 255 255 140)) 230 230 18 $s
  Circle $g (New-Object System.Drawing.SolidBrush (C 56 211 107)) 256 124 9 $s
  $g.Dispose()
  $bmp.Save((Join-Path $out $name), [System.Drawing.Imaging.ImageFormat]::Png)
  $bmp.Dispose()
}
New-Icon 180 'apple-touch-icon.png'
New-Icon 192 'icon-192.png'
New-Icon 512 'icon-512.png'

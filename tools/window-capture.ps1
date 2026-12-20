param(
  [Parameter(Mandatory = $true)][int]$TargetPid,
  [Parameter(Mandatory = $true)][string]$Out,
  [int]$ClientTop = 30,
  [int]$SampleStep = 4
)

Add-Type -AssemblyName System.Drawing
Add-Type @"
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class YakushaWindowCapture {
  public delegate bool EnumProc(IntPtr hwnd, IntPtr state);
  [StructLayout(LayoutKind.Sequential)] public struct Rect { public int Left; public int Top; public int Right; public int Bottom; }
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc callback, IntPtr state);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hwnd, out Rect rect);
  [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr hwnd, StringBuilder text, int capacity);
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr hwnd, IntPtr hdc, uint flags);
}
"@

$found = [hashtable]::Synchronized(@{})
[YakushaWindowCapture]::EnumWindows({
  param($hwnd, $state)
  [uint32]$owner = 0
  [YakushaWindowCapture]::GetWindowThreadProcessId($hwnd, [ref]$owner)
  if ($owner -ne [uint32]$TargetPid) { return $true }
  $rect = New-Object YakushaWindowCapture+Rect
  [YakushaWindowCapture]::GetWindowRect($hwnd, [ref]$rect)
  $width = $rect.Right - $rect.Left
  $height = $rect.Bottom - $rect.Top
  if ($width -le 500 -or $height -le 300) { return $true }
  $title = New-Object Text.StringBuilder 512
  [YakushaWindowCapture]::GetWindowText($hwnd, $title, 512)
  $found.Hwnd = $hwnd
  $found.Title = $title.ToString()
  $found.Width = $width
  $found.Height = $height
  return $true
}, [IntPtr]::Zero)

if (-not $found.Hwnd) { throw "no visible game window found for PID $TargetPid" }
$parent = Split-Path -Parent $Out
if ($parent) { New-Item -ItemType Directory -Force -Path $parent | Out-Null }
$bitmap = [System.Drawing.Bitmap]::new($found.Width, $found.Height)
$graphics = [System.Drawing.Graphics]::FromImage($bitmap)
$hdc = $graphics.GetHdc()
$printed = [YakushaWindowCapture]::PrintWindow($found.Hwnd, $hdc, 2)
$graphics.ReleaseHdc($hdc)
$bitmap.Save($Out, [System.Drawing.Imaging.ImageFormat]::Png)
$sampleStep = [Math]::Max(1, $SampleStep)
$top = [Math]::Min([Math]::Max(0, $ClientTop), $bitmap.Height)
$sampled = 0
$nonWhite = 0
$sumLuma = 0.0
for ($y = $top; $y -lt $bitmap.Height; $y += $sampleStep) {
  for ($x = 0; $x -lt $bitmap.Width; $x += $sampleStep) {
    $pixel = $bitmap.GetPixel($x, $y)
    $sampled++
    $luma = 0.2126 * $pixel.R + 0.7152 * $pixel.G + 0.0722 * $pixel.B
    $sumLuma += $luma
    if ($pixel.A -ge 8 -and ($pixel.R -lt 245 -or $pixel.G -lt 245 -or $pixel.B -lt 245)) { $nonWhite++ }
  }
}
$contentRatio = if ($sampled) { [Math]::Round($nonWhite / $sampled, 4) } else { 0 }
$meanLuma = if ($sampled) { [Math]::Round($sumLuma / $sampled, 2) } else { 0 }
$graphics.Dispose()
$bitmap.Dispose()
[pscustomobject]@{
  pid = $TargetPid
  title = $found.Title
  width = $found.Width
  height = $found.Height
  printWindow = $printed
  clientTop = $top
  contentRatio = $contentRatio
  meanLuma = $meanLuma
  visualReady = ($contentRatio -ge 0.02)
  path = [IO.Path]::GetFullPath($Out)
} | ConvertTo-Json -Compress

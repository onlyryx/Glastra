param(
  [string]$Source = (Join-Path $PSScriptRoot '..\release\win-unpacked')
)

$ErrorActionPreference = 'Stop'

$source = (Resolve-Path -LiteralPath $Source).Path
$target = Join-Path $env:LOCALAPPDATA 'Programs\Glastra'

Get-Process -Name 'Glastra' -ErrorAction SilentlyContinue | Stop-Process -Force

if (Test-Path $target) {
  Remove-Item $target -Recurse -Force
}
New-Item -ItemType Directory -Path $target -Force | Out-Null
Copy-Item (Join-Path $source '*') $target -Recurse -Force

$wshell = New-Object -ComObject WScript.Shell

$desktopShortcut = Join-Path ([Environment]::GetFolderPath('Desktop')) 'Glastra.lnk'
$shortcut = $wshell.CreateShortcut($desktopShortcut)
$shortcut.TargetPath = Join-Path $target 'Glastra.exe'
$shortcut.WorkingDirectory = $target
$shortcut.IconLocation = (Join-Path $target 'Glastra.exe') + ',0'
$shortcut.Description = 'Glastra'
$shortcut.Save()

$startMenu = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs'
$startShortcut = Join-Path $startMenu 'Glastra.lnk'
$shortcut = $wshell.CreateShortcut($startShortcut)
$shortcut.TargetPath = Join-Path $target 'Glastra.exe'
$shortcut.WorkingDirectory = $target
$shortcut.IconLocation = (Join-Path $target 'Glastra.exe') + ',0'
$shortcut.Description = 'Glastra'
$shortcut.Save()

Write-Output ("installed=" + (Test-Path (Join-Path $target 'Glastra.exe')))
Write-Output ("desktop_shortcut=" + (Test-Path $desktopShortcut))
Write-Output ("start_shortcut=" + (Test-Path $startShortcut))
Write-Output ("size_mb=" + [math]::Round(((Get-ChildItem $target -Recurse -File | Measure-Object Length -Sum).Sum / 1MB), 1))

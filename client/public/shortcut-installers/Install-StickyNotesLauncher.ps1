param(
  [switch]$Launch,
  [switch]$Uninstall
)

$ErrorActionPreference = 'Stop'
$installDirectory = Join-Path $env:LOCALAPPDATA 'Pangaea\StickyNotesLauncher'
$launcherPath = Join-Path $installDirectory 'Launch-StickyNotes.ps1'
$protocolPath = 'HKCU:\Software\Classes\pangaea-sticky-notes'

if ($Uninstall) {
  Remove-Item -LiteralPath $protocolPath -Recurse -Force -ErrorAction SilentlyContinue
  Remove-Item -LiteralPath $installDirectory -Recurse -Force -ErrorAction SilentlyContinue
  Write-Host 'Pangaea Sticky Notes launcher removed.'
  exit 0
}

if ($Launch) {
  $stickyNotesApp = Get-StartApps |
    Where-Object { $_.Name -eq 'Sticky Notes (new)' } |
    Select-Object -First 1

  if (-not $stickyNotesApp) {
    $stickyNotesApp = Get-StartApps |
      Where-Object { $_.Name -like 'Sticky Notes*' } |
      Select-Object -First 1
  }

  if (-not $stickyNotesApp) {
    throw 'Sticky Notes (new) is not installed for this Windows account.'
  }

  Start-Process -FilePath (Join-Path $env:WINDIR 'explorer.exe') `
    -ArgumentList "shell:AppsFolder\$($stickyNotesApp.AppID)"
  exit 0
}

if (-not $PSCommandPath) {
  throw 'Run this installer from the downloaded PowerShell script file.'
}

New-Item -Path $installDirectory -ItemType Directory -Force | Out-Null
Copy-Item -LiteralPath $PSCommandPath -Destination $launcherPath -Force

New-Item -Path $protocolPath -Force | Out-Null
Set-Item -LiteralPath $protocolPath -Value 'URL:Pangaea Sticky Notes Launcher'
New-ItemProperty -LiteralPath $protocolPath -Name 'URL Protocol' -Value '' -PropertyType String -Force | Out-Null

$commandPath = Join-Path $protocolPath 'shell\open\command'
New-Item -Path $commandPath -Force | Out-Null
$powershellPath = Join-Path $env:WINDIR 'System32\WindowsPowerShell\v1.0\powershell.exe'
$launchCommand = '"{0}" -NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File "{1}" -Launch' -f $powershellPath, $launcherPath
Set-Item -LiteralPath $commandPath -Value $launchCommand

Write-Host 'Pangaea Sticky Notes launcher installed for this Windows account.'
Write-Host 'Click the Sticky Notes shortcut in Pangaea to open the desktop app.'

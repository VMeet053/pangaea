# Pangaea Pathways CRM for Windows

`release/Pangaea Pathways CRM.exe` opens the production CRM in a Chrome app window when Chrome is installed, then falls back to Edge. It uses that browser's profile; sign in to the CRM as usual. The CRM's existing pages, API, integrations, downloads, and permissions remain in place.

This is a lightweight online launcher. An internet connection and Microsoft Edge or Google Chrome are required; it does not bundle the CRM database or backend.

Build on Windows with the .NET Framework compiler already installed:

```powershell
$compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$env:TEMP = Join-Path (Get-Location) 'desktop\temp'
$env:TMP = $env:TEMP
New-Item -ItemType Directory -Force $env:TEMP | Out-Null
New-Item -ItemType Directory -Force desktop\release | Out-Null
& $compiler /nologo /target:winexe /platform:anycpu /win32icon:desktop\assets\pangaea.ico /out:"desktop\release\Pangaea Pathways CRM.exe" /reference:System.dll /reference:System.Windows.Forms.dll desktop\launcher.cs
```

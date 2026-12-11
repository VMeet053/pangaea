# Pangaea Pathways CRM for Windows

Build `temp/installer-final-v3/Pangaea Pathways CRM Setup.exe` to install the desktop CRM with all web pages bundled in the app. The installer presents `EULA.txt` and requires acceptance of the desktop screen-capture notice. Only a separate Master Admin login captures the primary display every 60-120 seconds and uploads images to the CRM server; other CRM logins do not capture or upload screenshots. The main window can be hidden to the visible system tray while Master Admin captures continue. Signing out or choosing “Exit and stop screenshots” stops captures without clearing the saved login. Master Admin sees its own screenshots in its user folder with date subfolders (Asia/Kolkata); other user folders remain at zero, and captures are deleted after 7 days. The app uses the existing production CRM API for authentication, records, documents, email, payments and integrations, so internet access is required and the CRM database remains on the server.

The app serves its bundled frontend locally and securely proxies `/api` requests to the CRM server. The installer creates a Start menu entry and a desktop shortcut. Google account registration opens the trusted CRM page inside the app so Google OAuth continues to use its approved web origin.

Build the installer on Windows:

```powershell
Set-Location desktop
$env:TEMP = Join-Path (Get-Location) 'temp'
$env:TMP = $env:TEMP
$env:npm_config_cache = Join-Path (Get-Location) '..\.npm-cache'
$env:LOCALAPPDATA = Join-Path (Get-Location) 'temp\local-appdata'
$env:ELECTRON_BUILDER_CACHE = Join-Path (Get-Location) 'temp\electron-builder-cache'
New-Item -ItemType Directory -Force $env:TEMP | Out-Null
New-Item -ItemType Directory -Force $env:LOCALAPPDATA,$env:ELECTRON_BUILDER_CACHE | Out-Null
npm.cmd install --no-audit --no-fund
npm.cmd run build:win
```

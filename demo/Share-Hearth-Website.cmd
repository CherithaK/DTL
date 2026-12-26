@echo off
setlocal
cd /d "%~dp0"
echo This shares the running Hearth website using a temporary public HTTPS link.
echo Keep this and the Hearth launcher window open for the duration of the demo.
powershell.exe -NoProfile -Command "try { if (-not (Invoke-RestMethod 'http://localhost:4180/api/health' -TimeoutSec 3).ok) {exit 1} } catch {exit 1}"
if errorlevel 1 (
  echo Start the website first with Start-Hearth-Demo.cmd.
  pause
  exit /b 1
)
powershell.exe -NoProfile -Command "$ErrorActionPreference='Stop'; $exe=Join-Path (Get-Location) 'cloudflared-demo.exe'; $digest='6957105acaf646bd45a85f651057bde93738a7124dc41d6324f8abfe530a7264'; if (!(Test-Path $exe) -or (Get-FileHash $exe).Hash -ne $digest) { Invoke-WebRequest -UseBasicParsing 'https://github.com/cloudflare/cloudflared/releases/download/2026.12.2/cloudflared-windows-amd64.exe' -OutFile $exe }; if ((Get-FileHash $exe).Hash -ne $digest) {throw 'Tunnel client download failed verification'}; & $exe tunnel --no-autoupdate --url http://127.0.0.1:4180; exit $LASTEXITCODE"
if errorlevel 1 pause

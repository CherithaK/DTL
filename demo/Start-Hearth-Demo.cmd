@echo off
setlocal
cd /d "%~dp0"
set "PORT=4180"
echo Hearth kitchen - keep this window open during the demo.
echo Laptop website: http://localhost:4180/
node.exe --input-type=module -e "import os from 'node:os'; for (const group of Object.values(os.networkInterfaces())) for (const nic of group || []) if (nic.family==='IPv4' && !nic.internal) console.log('Phone address: http://'+nic.address+':4180');"
echo To install on Android, open the phone address followed by /Hearth.apk
start "" /b powershell.exe -NoProfile -WindowStyle Hidden -Command "for ($i=0; $i -lt 30; $i++) { try { if ((Invoke-RestMethod 'http://localhost:4180/api/health').ok) { Start-Process 'http://localhost:4180/'; break } } catch {} Start-Sleep -Milliseconds 500 }"
node.exe --env-file-if-exists=.env server/index.js
if errorlevel 1 pause

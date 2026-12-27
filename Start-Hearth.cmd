@echo off
setlocal
cd /d "%~dp0"
if not exist "node_modules\express\package.json" (
  call npm.cmd ci
  if errorlevel 1 goto failed
)
if not exist "dist\index.html" (
  call npm.cmd run build
  if errorlevel 1 goto failed
)
set "PORT=4180"
echo Laptop website: http://localhost:4180/
node --input-type=module -e "import os from 'node:os'; for (const group of Object.values(os.networkInterfaces())) for (const nic of group || []) if (nic.family==='IPv4' && !nic.internal) console.log('Phone address: http://'+nic.address+':4180');"
node --env-file-if-exists=.env server/index.js --open-mobile
if errorlevel 1 goto failed
exit /b 0
:failed
pause
exit /b 1

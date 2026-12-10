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
echo Open http://localhost:4180/mobile.html for the mobile presentation.
node --env-file-if-exists=.env server/index.js --open-mobile
if errorlevel 1 goto failed
exit /b 0
:failed
pause
exit /b 1

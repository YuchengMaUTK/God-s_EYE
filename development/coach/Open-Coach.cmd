@echo off
setlocal
cd /d "%~dp0.."
if not exist "dist\GodsEye-Coach.html" (
  call npm.cmd run build:coach
  if errorlevel 1 goto :error
)
node coach/server.mjs --open
if errorlevel 1 goto :error
exit /b 0
:error
echo Cannot start GodsEye Coach. See development\coach\README.md.
pause
exit /b 1

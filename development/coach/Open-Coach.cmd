@echo off
setlocal
cd /d "%~dp0.."
node coach/launch.mjs
if errorlevel 1 goto :error
exit /b 0
:error
echo Cannot start GodsEye Coach. See development\coach\README.md.
pause
exit /b 1

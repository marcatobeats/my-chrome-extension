@echo off
setlocal
title EcomSniper overlay updater

REM Drag-drop a NEW unpacked EcomSniper folder onto this .bat
REM or double-click and paste the path.

cd /d "%~dp0"

if "%~1"=="" (
  echo.
  echo  Drag the new unpacked extension folder onto this file,
  echo  or paste its path below.
  echo.
  set /p VENDOR=New vendor folder: 
) else (
  set "VENDOR=%~1"
)

if "%VENDOR%"=="" (
  echo No folder given.
  pause
  exit /b 1
)

powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0update-from-vendor.ps1" "%VENDOR%"
set ERR=%ERRORLEVEL%
echo.
if %ERR% neq 0 (
  echo FAILED with error %ERR%.
) else (
  echo All set. You can close this window.
)
pause
exit /b %ERR%

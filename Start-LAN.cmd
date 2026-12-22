@echo off
setlocal
cd /d "%~dp0"
set PYTHONUTF8=1
where py.exe >nul 2>&1
if not errorlevel 1 (
  py -3 tools\serve.py --lan %*
) else (
  python tools\serve.py --lan %*
)
if errorlevel 1 (
  echo Please check Python 3.9+ and the messages above.
  pause
  exit /b 1
)

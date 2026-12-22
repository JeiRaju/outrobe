@echo off
title Outrobe - closes by itself when you close the tab
cd /d "%~dp0"

rem First start: set up inside this folder. Without the internet the app still works,
rem and photos are cut out by colour.
if not exist ".venv\Scripts\python.exe" (
  python -c "import sys; sys.exit(sys.version_info < (3, 12))" 2>nul || (
    echo Outrobe needs Python 3.12 or newer. Get it free from python.org,
    echo tick "Add python.exe to PATH" while installing, then open this again.
    pause
    exit /b 1
  )
  echo Setting up Outrobe for the first time. This takes a few minutes.
  python install.py
)

if exist ".venv\Scripts\python.exe" (
  ".venv\Scripts\python.exe" -m outrobe
) else (
  python -m outrobe
)

rem A normal stop, after the tab is closed, ends with 0 and closes this window.
if errorlevel 1 (
  echo.
  echo Outrobe stopped because of the problem above.
  pause
)

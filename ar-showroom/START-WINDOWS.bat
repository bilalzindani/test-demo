@echo off
rem Roomora: double-click to start on Windows. Keep this window open while you use it.
title Roomora AR showroom
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo Roomora needs Node.js, which isn't installed.
  echo Install the LTS version from https://nodejs.org , then double-click this file again.
  echo.
  start "" "https://nodejs.org/en/download"
  pause
  exit /b 1
)

node -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>22||(a===22&&b>=12)?0:1)"
if errorlevel 1 (
  echo.
  for /f "delims=" %%v in ('node --version') do echo Your Node.js %%v is too old. Roomora needs 22.12 or newer.
  echo Install the LTS version from https://nodejs.org , then double-click this file again.
  echo.
  start "" "https://nodejs.org/en/download"
  pause
  exit /b 1
)

if not exist "node_modules\.package-lock.json" (
  echo Installing Roomora. This takes a few minutes the first time and needs the internet...
  echo.
  call npm install
  if errorlevel 1 (
    echo.
    echo The install failed. Check your internet connection, then double-click this file again.
    pause
    exit /b 1
  )
)

echo.
echo   1  Open it on this computer
echo   2  Also open it on my phone, to try AR (phone and computer on the same Wi-Fi)
echo.
choice /c 12 /n /m "Type 1 or 2: "
if errorlevel 2 goto phone

echo.
echo Opening http://localhost:5173 in your browser...
echo Keep this window open while you use Roomora. Close it to stop.
echo.
call npm run dev -- --open
goto end

:phone
echo.
echo On this COMPUTER, open the "Network" address shown below (https://192.168...:5173).
echo Then open a product, click "View in your room" and scan the QR code with your phone.
echo Browsers warn that the connection isn't private: that's expected here, continue anyway.
echo If Windows asks whether Node.js may use the network, click Allow.
echo Keep this window open while you use Roomora. Close it to stop.
echo.
call npm run dev:https

:end
pause

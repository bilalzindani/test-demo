@echo off
rem Starts TableFlow on this computer with Docker: builds the app, starts its database, opens the browser.
rem Needs Docker Desktop for Windows. Nothing else.
rem
rem   Stop:            docker compose --env-file .env.docker down
rem   Stop and erase:  docker compose --env-file .env.docker down -v
setlocal
cd /d "%~dp0"

where docker >nul 2>nul
if errorlevel 1 goto :no_docker
docker info >nul 2>nul
if errorlevel 1 goto :docker_stopped

rem Settings for this computer, created once. The secret signs guest table tokens: keep the file private.
if exist .env.docker goto :start
powershell -NoProfile -ExecutionPolicy Bypass -Command "$b = New-Object byte[] 48; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); $s = -join ($b | ForEach-Object { $_.ToString('x2') }); Set-Content -Path '.env.docker' -Encoding ascii -Value @(('GUEST_TOKEN_SECRET=' + $s), 'HOST_PORT=3000', 'PUBLIC_ORIGIN=http://localhost:3000')"
if not exist .env.docker goto :no_settings
echo Created .env.docker with a new random secret.

:start
echo Building and starting TableFlow. The first run downloads and builds everything: allow a few minutes.
docker compose --env-file .env.docker up --build --detach --wait
if errorlevel 1 goto :failed

set "URL=http://localhost:3000"
for /f "usebackq tokens=1,* delims==" %%a in (".env.docker") do if "%%a"=="PUBLIC_ORIGIN" set "URL=%%b"
echo.
echo TableFlow is running at %URL%
echo.
echo Staff sign-in (password: ember-demo-2026)
echo   owner@ember-saffron.test     dashboard, settings, staff
echo   manager@ember-saffron.test   dashboard, menu
echo   kitchen@ember-saffron.test   kitchen display
echo   waiter@ember-saffron.test    floor
echo   cashier@ember-saffron.test   floor and payments
echo Guests: open a demo table from the home page (try it on your phone on the same Wi-Fi, see README).
echo.
echo Stop it with: docker compose --env-file .env.docker down
start "" "%URL%"
pause
exit /b 0

:no_docker
echo Docker is not installed. Install Docker Desktop from https://www.docker.com/products/docker-desktop/ and run this again.
pause
exit /b 1

:docker_stopped
echo Docker is installed but not running. Start Docker Desktop, wait until it says it is running, then run this again.
pause
exit /b 1

:no_settings
echo Could not create .env.docker. Create it next to this file with one line: GUEST_TOKEN_SECRET= followed by 64 or more random letters and digits.
pause
exit /b 1

:failed
echo.
echo Something went wrong: the messages above say what. To see the app's own log, run:
echo   docker compose --env-file .env.docker logs app
pause
exit /b 1

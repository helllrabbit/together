@echo off
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 goto static
if not exist node_modules\ws\package.json goto static
start "Together server" /min node server.js
goto open
:static
start "Together static" /min py -m http.server 5177 --directory .
:open
timeout /t 2 /nobreak >nul
start "" http://localhost:5177

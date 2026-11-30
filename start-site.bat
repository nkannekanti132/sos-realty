@echo off
cd /d "%~dp0"
title SOS Realty local server
echo Starting SOS Realty at http://localhost:8787  (keep this window open)
echo.
where npx >/dev/null 2>/dev/null || (echo Node.js is not installed. Get the LTS version from https://nodejs.org and run this again. & pause & exit /b 1)
npx --yes wrangler dev --local --port 8787
echo.
echo The server stopped. Copy the lines above if you need help.
pause

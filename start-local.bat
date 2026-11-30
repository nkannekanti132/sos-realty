@echo off
REM Starts the SOS Realty site locally at http://localhost:8787 (local test database, keys from .dev.vars).
cd /d "%~dp0"
npx --yes wrangler dev --local --port 8787
pause

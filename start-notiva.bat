@echo off
title Notiva Convert - Launcher
cd /d "%~dp0"

echo Starting Notiva Convert Backend...
start "Notiva Backend" cmd /k "pnpm --filter backend dev"

echo Starting Notiva Convert Frontend...
start "Notiva Frontend" cmd /k "pnpm --filter frontend dev"

timeout /t 3 /nobreak >nul
start http://localhost:5173

echo Both servers are starting. Close the terminal windows to stop them.

@echo off
cd /d "%~dp0"
if not exist .env (
  copy .env.example .env
  echo Created .env. Please edit it, set ADMIN_EMAIL, ADMIN_PASSWORD and JWT_SECRET, then run this file again.
  notepad .env
  pause
  exit /b 1
)
where node >nul 2>nul || (echo Node.js 20 or newer is required. Install from https://nodejs.org/ && pause && exit /b 1)
if not exist node_modules (
  echo Installing dependencies...
  call npm install || (echo Dependency installation failed. Check your internet connection. & pause & exit /b 1)
)
call npm start
pause

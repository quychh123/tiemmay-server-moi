@echo off
setlocal
cd /d "%~dp0.."
echo [1/3] Installing dependencies in %CD%
call pnpm install --frozen-lockfile
if errorlevel 1 goto :fail
echo [2/3] Running TypeScript check
call pnpm check
if errorlevel 1 goto :fail
echo [3/3] Building Windows Web/PWA
call pnpm build:windows
if errorlevel 1 goto :fail
echo.
echo BUILD WINDOWS THANH CONG. Output: dist-windows
exit /b 0
:fail
echo.
echo BUILD THAT BAI. Hay xem loi o phia tren.
exit /b 1

@echo off
setlocal
cd /d "%~dp0.."
echo [1/2] Installing dependencies in %CD%
call pnpm install --frozen-lockfile
if errorlevel 1 goto :fail
echo [2/2] Running TypeScript check and tests
call pnpm check
if errorlevel 1 goto :fail
call pnpm test
if errorlevel 1 goto :fail
echo.
echo ANDROID SOURCE CHECK THANH CONG.
echo Chay pnpm android de mo Expo Android.
exit /b 0
:fail
echo.
echo CHECK THAT BAI. Hay xem loi o phia tren.
exit /b 1

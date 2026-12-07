@echo off
REM Builds tuna-lyrics for production and serves dist\spa with the first
REM available server from the README, through the generated Tuna Server.bat.
REM Usage: build_and_serve.bat [port]   (default 8000)
REM Rebuild after adding files to public\yaml or public\lrc.
setlocal
cd /d "%~dp0"
set "PORT=%~1"
if "%PORT%"=="" set "PORT=8000"
set "DIST=%~dp0dist\spa"

echo === Building tuna-lyrics ===
call npx quasar build
if errorlevel 1 (
  echo Build failed.
  exit /b 1
)
if not exist "%DIST%\index.html" (
  echo Build finished but "%DIST%\index.html" is missing.
  exit /b 1
)

echo.
REM The build copies scripts\Tuna Server.bat into dist\spa; it finds an
REM installed server (simple-http-server, Python or serve) and serves there.
call "%DIST%\Tuna Server.bat" %PORT%

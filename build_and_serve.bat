@echo off
REM Builds tuna-lyrics for production and serves dist\spa with the first
REM available server from the README: simple-http-server, Python or serve.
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
echo === Looking for a server ===
for %%S in (simple-http-server.exe x86_64-pc-windows-msvc-simple-http-server.exe) do (
  where %%S >nul 2>&1 && (
    call :url "simple-http-server (%%S)"
    %%S -i -p %PORT% "%DIST%"
    exit /b
  )
)

REM The Microsoft Store placeholders for py/python exist but fail --version
for %%P in (py python) do (
  %%P --version >nul 2>&1 && (
    call :url "Python (%%P)"
    %%P -m http.server %PORT% --directory "%DIST%"
    exit /b
  )
)

where serve >nul 2>&1 && (
  call :url "serve"
  call serve -l %PORT% "%DIST%"
  exit /b
)

echo No server found. Install one of:
echo   - simple-http-server: https://github.com/TheWaWaR/simple-http-server
echo   - Python: https://www.python.org/
echo   - serve: npm install --global serve
exit /b 1

:url
echo Serving "%DIST%" with %~1
echo URL: http://localhost:%PORT%/#/
echo Press Ctrl+C to stop.
echo.
exit /b

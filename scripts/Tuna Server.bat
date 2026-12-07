@echo off
REM Serves this folder (the built tuna-lyrics) with the first available
REM server from the README: simple-http-server, Python or serve (Node).
REM All of them use the same port, so the OBS URL never changes.
REM Usage: "Tuna Server.bat" [port]   (default 8000)
REM Copied into dist\spa by the build (quasar.config.ts, afterBuild).
setlocal
set "PORT=%~1"
if "%PORT%"=="" set "PORT=8000"
REM Drop the trailing backslash: some servers read "C:\dir\" + quote as an escaped quote.
set "DIR=%~dp0"
set "DIR=%DIR:~0,-1%"

for %%S in (simple-http-server.exe x86_64-pc-windows-msvc-simple-http-server.exe) do (
  where %%S >nul 2>&1 && (
    call :url "simple-http-server (%%S)"
    %%S -i -p %PORT% "%DIR%"
    goto :end
  )
)

REM The Microsoft Store placeholders for py/python exist but fail --version
for %%P in (py python) do (
  %%P --version >nul 2>&1 && (
    call :url "Python (%%P)"
    %%P -m http.server %PORT% --directory "%DIR%"
    goto :end
  )
)

where serve >nul 2>&1 && (
  call :url "serve (Node)"
  call serve -l %PORT% "%DIR%"
  goto :end
)

echo No server found. Install one of:
echo   - simple-http-server: https://github.com/TheWaWaR/simple-http-server
echo   - Python: https://www.python.org/
echo   - serve: npm install --global serve

:end
REM Keep the window open when started with a double-click.
pause
exit /b

:url
echo Serving "%DIR%" with %~1
echo URL: http://localhost:%PORT%/#/
echo Press Ctrl+C to stop.
echo.
exit /b

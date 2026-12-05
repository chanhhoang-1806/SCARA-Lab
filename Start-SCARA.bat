@echo off
setlocal
set "PYTHONUTF8=1"
set "PYTHONDONTWRITEBYTECODE=1"
title SCARA Lab - Teaching va Code
pushd "%~dp0" || exit /b 1
if not exist "start_scara.py" goto extract_first
if not exist "serve.py" goto extract_first
if not exist "build_offline.py" goto extract_first
if not exist "offline-loader.js" goto extract_first
if not exist "dist\index.html" goto extract_first
if not exist "dist\teaching-panel.mjs" goto extract_first
if not exist "dist\code-progress.mjs" goto extract_first
echo SCARA Lab - Dang tim Python de mo ban Teaching va Code...
set "SCARA_PYTHON="
set "SCARA_PY_ARGS="
where.exe py.exe >nul 2>&1
if not errorlevel 1 (
  py -3 -c "import sys; sys.exit(sys.version_info < (3, 9))" >nul 2>&1
  if not errorlevel 1 (
    set "SCARA_PYTHON=py.exe"
    set "SCARA_PY_ARGS=-3"
  )
)
if not defined SCARA_PYTHON for /f "delims=" %%I in ('where.exe python.exe 2^>nul') do if not defined SCARA_PYTHON if /i not "%%~dpI"=="%LOCALAPPDATA%\Microsoft\WindowsApps\" (
  "%%I" -c "import sys; sys.exit(sys.version_info < (3, 9))" >nul 2>&1
  if not errorlevel 1 set "SCARA_PYTHON=%%I"
)
if not defined SCARA_PYTHON for /d %%I in ("%LOCALAPPDATA%\Programs\Python\Python3*") do if not defined SCARA_PYTHON if exist "%%I\python.exe" (
  "%%I\python.exe" -c "import sys; sys.exit(sys.version_info < (3, 9))" >nul 2>&1
  if not errorlevel 1 set "SCARA_PYTHON=%%I\python.exe"
)
if not defined SCARA_PYTHON for /f "delims=" %%I in ('powershell.exe -NoProfile -Command "$node = Get-Command node.exe -ErrorAction SilentlyContinue; if ($node.Source -like '*\OpenAI.CodexPrimaryRuntime.*\dependencies\node\bin\node.exe') { $runtime = Split-Path (Split-Path (Split-Path $node.Source)); Join-Path $runtime 'python/python.exe' }" 2^>nul') do if exist "%%I" set "SCARA_PYTHON=%%I"
if not defined SCARA_PYTHON for /f "delims=" %%I in ('powershell.exe -NoProfile -Command "Get-AppxPackage -Name 'OpenAI.CodexPrimaryRuntime*' ^| ForEach-Object { Join-Path $_.InstallLocation 'dependencies/python/python.exe' }" 2^>nul') do if not defined SCARA_PYTHON if exist "%%I" set "SCARA_PYTHON=%%I"
if not defined SCARA_PYTHON for /f "delims=" %%I in ('where.exe python.exe 2^>nul') do if not defined SCARA_PYTHON if /i "%%~dpI"=="%LOCALAPPDATA%\Microsoft\WindowsApps\" (
  "%%I" -c "import sys; sys.exit(sys.version_info < (3, 9))" >nul 2>&1
  if not errorlevel 1 set "SCARA_PYTHON=%%I"
)
if not defined SCARA_PYTHON (
  echo Can cai Python 3.9 tro len tu https://www.python.org/downloads/ de chay SCARA Lab.
  pause
  popd
  exit /b 1
)
if "%~1"=="" (
  "%SCARA_PYTHON%" %SCARA_PY_ARGS% start_scara.py
) else (
  echo SCARA Lab - Nhan Ctrl+C de dung may chu.
  "%SCARA_PYTHON%" %SCARA_PY_ARGS% serve.py "%~1" --open
)
set "SCARA_EXIT=%ERRORLEVEL%"
if not "%SCARA_EXIT%"=="0" pause
popd
exit /b %SCARA_EXIT%

:extract_first
echo Khong tim thay day du tep Teaching va Code cua SCARA Lab.
echo Hay chon Extract All de giai nen toan bo ZIP, roi mo Start-SCARA.bat trong thu muc da giai nen.
pause
popd
exit /b 1

@echo off
setlocal
set "PYTHONUTF8=1"
title SCARA Lab - Mo phong robot 3D
pushd "%~dp0" || exit /b 1
if not exist "serve.py" goto extract_first
if not exist "dist\index.html" goto extract_first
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
if not defined SCARA_PYTHON for /f "delims=" %%I in ('where.exe python.exe 2^>nul') do if not defined SCARA_PYTHON (
  "%%I" -c "import sys; sys.exit(sys.version_info < (3, 9))" >nul 2>&1
  if not errorlevel 1 set "SCARA_PYTHON=%%I"
)
if not defined SCARA_PYTHON for /d %%I in ("%LOCALAPPDATA%\Programs\Python\Python3*") do if not defined SCARA_PYTHON if exist "%%I\python.exe" (
  "%%I\python.exe" -c "import sys; sys.exit(sys.version_info < (3, 9))" >nul 2>&1
  if not errorlevel 1 set "SCARA_PYTHON=%%I\python.exe"
)
if not defined SCARA_PYTHON for /f "delims=" %%I in ('powershell.exe -NoProfile -Command "Get-AppxPackage -Name 'OpenAI.CodexPrimaryRuntime*' ^| ForEach-Object { Join-Path $_.InstallLocation 'dependencies/python/python.exe' }" 2^>nul') do if not defined SCARA_PYTHON if exist "%%I" set "SCARA_PYTHON=%%I"
if not defined SCARA_PYTHON for /f "delims=" %%I in ('powershell.exe -NoProfile -Command "$node = Get-Command node.exe -ErrorAction SilentlyContinue; if ($node.Source -like '*\OpenAI.CodexPrimaryRuntime.*\dependencies\node\bin\node.exe') { $runtime = Split-Path (Split-Path (Split-Path $node.Source)); Join-Path $runtime 'python/python.exe' }" 2^>nul') do if exist "%%I" set "SCARA_PYTHON=%%I"
if not defined SCARA_PYTHON (
  echo Can cai Python 3.9 tro len tu https://www.python.org/downloads/ de chay SCARA Lab.
  pause
  popd
  exit /b 1
)
echo SCARA Lab - Nhan Ctrl+C de dung.
if "%~1"=="" (
  "%SCARA_PYTHON%" %SCARA_PY_ARGS% serve.py --open
) else (
  "%SCARA_PYTHON%" %SCARA_PY_ARGS% serve.py "%~1" --open
)
set "SCARA_EXIT=%ERRORLEVEL%"
if not "%SCARA_EXIT%"=="0" pause
popd
exit /b %SCARA_EXIT%

:extract_first
echo Khong tim thay day du tep cua SCARA Lab.
echo Hay chon Extract All de giai nen toan bo ZIP, roi mo Start-SCARA.bat trong thu muc da giai nen.
pause
popd
exit /b 1

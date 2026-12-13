@echo off
setlocal
cd /d "%~dp0"
if not exist "runtime\node.exe" (
  echo Dayflow runtime is missing. Please extract the complete Dayflow ZIP.
  pause
  exit /b 1
)
if not exist "dist\index.html" (
  echo Dayflow interface files are missing. Please extract the complete Dayflow ZIP.
  pause
  exit /b 1
)
powershell.exe -NoProfile -NonInteractive -Command "$ErrorActionPreference='Stop'; $app=Start-Process -FilePath (Resolve-Path -LiteralPath '.\runtime\node.exe').Path -ArgumentList 'server.mjs','--open' -WorkingDirectory (Get-Location).Path -WindowStyle Hidden -PassThru; if ($app.WaitForExit(2200)) {exit $app.ExitCode}"
if errorlevel 1 (
  echo Unable to launch Dayflow. Diagnostic message follows.
  ".\runtime\node.exe" server.mjs --open
  pause
)

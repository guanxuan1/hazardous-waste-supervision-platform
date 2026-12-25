@echo off
setlocal
cd /d "%~dp0"
if exist "%~dp0logs\runtime\jdk-21\bin\java.exe" (
  set "JAVA_HOME=%~dp0logs\runtime\jdk-21"
  set "PATH=%~dp0logs\runtime\jdk-21\bin;%PATH%"
)
if exist "%~dp0logs\runtime\node\npm.cmd" set "PATH=%~dp0logs\runtime\node;%PATH%"
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File "%~dp0scripts\preview.ps1" %*
if errorlevel 1 pause

@echo off
setlocal
cd /d "%~dp0"
if exist "%JAVA_HOME%\bin\java.exe" set "PATH=%JAVA_HOME%\bin;%PATH%"
if exist "D:\pycharm\PyCharm 2026.3.1\jbr\bin\java.exe" set "PATH=D:\pycharm\PyCharm 2026.3.1\jbr\bin;%PATH%"
if exist "%~dp0logs\npm.cmd" set "PATH=%~dp0logs;%PATH%"
call "%~dp0Start-preview.cmd" -Port 18850 -Landing dongguan %*

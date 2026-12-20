@echo off
setlocal
"%~dp0runtime\node.exe" "%~dp0dist\cli\main.js" %*
exit /b %errorlevel%

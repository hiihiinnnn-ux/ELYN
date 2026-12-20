@echo off
setlocal
"%~dp0runtime\node.exe" "%~dp0scripts\verify-example.mjs"
exit /b %errorlevel%

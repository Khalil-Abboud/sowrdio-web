@echo off
cd /d "%~dp0"
call npm.cmd start -- --open
if errorlevel 1 pause

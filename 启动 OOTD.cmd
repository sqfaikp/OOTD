@echo off
cd /d "%~dp0"
node prototype\server.cjs --open
if errorlevel 1 pause

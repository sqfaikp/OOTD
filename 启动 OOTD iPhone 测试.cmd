@echo off
cd /d "%~dp0backend"
".venv\Scripts\python.exe" iphone_preview.py
if errorlevel 1 pause

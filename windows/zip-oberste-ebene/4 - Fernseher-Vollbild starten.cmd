@echo off
rem Oeffnet das Dashboard wieder im Vollbild auf diesem PC. Verlassen: Esc oder Alt+F4.
start "" powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "%~dp0programm\windows\kiosk-start.ps1"

@echo off
rem Richtet das Dashboard ein: Node.js, Pakete, Autostart, automatische Anmeldung, Vollbild, Firewall.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0programm\windows\einrichten.ps1"

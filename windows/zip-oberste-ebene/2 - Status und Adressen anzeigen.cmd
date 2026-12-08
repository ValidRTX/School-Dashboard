@echo off
rem Zeigt, ob der Server laeuft, und die Adressen fuer Fernseher, Lehrkraft und Schueler.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0programm\windows\status.ps1"
pause

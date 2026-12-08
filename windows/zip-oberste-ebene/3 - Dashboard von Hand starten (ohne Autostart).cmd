@echo off
rem Startet den Server in diesem Fenster (zum Ausprobieren). Fenster schliessen = Server aus.
rem Nicht gleichzeitig mit dem Autostart verwenden.
cd /d "%~dp0programm"
set "PROJEKTWERK_DATA_DIR=%~dp0daten"
echo Dashboard startet ... Adresse auf diesem PC: http://localhost:3000/tv
node scripts\start.mjs
pause

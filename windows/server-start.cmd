@echo off
rem ============================================================
rem  Projektwerk: Server-Start fuer die geplante Aufgabe.
rem  Aufruf:  server-start.cmd "<Pfad zu node.exe>" <Port>
rem  Schreibt die Ausgabe nach <daten>\logs\server.log
rem ============================================================
setlocal
cd /d "%~dp0.."
set "NODE=%~1"
if "%NODE%"=="" set "NODE=node"
if not "%~2"=="" set "PORT=%~2"
rem Datenordner: im ZIP-Aufbau liegt "daten" neben "programm" (bleibt bei Updates erhalten)
if exist "..\LIESMICH-ZUERST.txt" (set "PROJEKTWERK_DATA_DIR=%CD%\..\daten") else (set "PROJEKTWERK_DATA_DIR=%CD%\data")
if not exist "%PROJEKTWERK_DATA_DIR%\logs" mkdir "%PROJEKTWERK_DATA_DIR%\logs"
set "LOG=%PROJEKTWERK_DATA_DIR%\logs\server.log"

rem Log ueber ca. 5 MB wegsichern (eine alte Version bleibt)
if exist "%LOG%" for %%F in ("%LOG%") do if %%~zF GTR 5000000 move /y "%LOG%" "%PROJEKTWERK_DATA_DIR%\logs\server.alt.log" >nul

echo. >> "%LOG%"
echo ===== Start %DATE% %TIME% ===== >> "%LOG%"
"%NODE%" scripts\start.mjs >> "%LOG%" 2>&1
set "RC=%ERRORLEVEL%"
echo ===== Ende %DATE% %TIME% (Code %RC%) ===== >> "%LOG%"
exit /b %RC%

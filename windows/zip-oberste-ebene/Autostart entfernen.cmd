@echo off
rem Entfernt Autostart, automatische Anmeldung und Firewall-Regeln. Daten bleiben erhalten.
powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "Start-Process powershell.exe -Verb RunAs -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-NoExit','-File','\"%~dp0programm\windows\autostart-entfernen.ps1\"'"

# Changelog

Alle wichtigen Änderungen stehen in dieser Datei.
Das Format folgt [Keep a Changelog](https://keepachangelog.com/de/1.1.0/). Die Versionierung folgt [Semantic Versioning](https://semver.org/lang/de/).

## [Unreleased]

### Neu
- Look „Glut-Gerät“ (Standard): fast schwarzer Grund mit treibender Glut und Funken, Gruppen als Kacheln, Fortschritt als LED-Balken in einer Mulde, Uhr im Punktschrift-Display, Klassenfortschritt als Drehregler, Verlauf als LED-Säulen, laufende Stunde als leuchtende Taste. Verwaltung, Abgabe- und Gruppenseite im selben Stil. Der blaue Look bleibt als „Werkstatt bei Nacht“ wählbar.

## [1.0.0] - 2026-12-08

Erste öffentliche Version.

### Hinzugefügt

- TV-Ansicht mit Fortschrittsbalken, Stundenplan-Spalte, Jahreszeiten-Looks und Musik.
- Schülerseite `/upload` mit Gruppen-PIN zum Abhaken von Aufgaben und Hilfe-Knopf.
- Lehreransicht `/lehrer` mit Gruppen, Projekten, Meilensteinen und Prüfen.
- Abgaben per Upload, Abgabeordner (Netzfreigabe) und Fusion-Add-In.
- 3D-Projektschau aller Modelle (STL, 3MF, OBJ, GLB).
- WebUntis-Anbindung per QR-Schlüssel, Kalender-Link oder Login.
- Galerie, Projektbericht zum Drucken, Sicherungen und Archiv.
- Windows-Einrichtung per Skript (Autostart, Kiosk, Firewall).
- Läuft komplett lokal, ohne Cloud.
- Neu gegenüber der internen Vorversion: Konfigurationsdatei `config/projektwerk.json`, Schulname/Klasse/Untertitel in `/lehrer` einstellbar, Fusion-Freigabename konfigurierbar, alle schulspezifischen Vorgaben entfernt.

[Unreleased]: https://github.com/ValidRTX/projektwerk/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/ValidRTX/projektwerk/releases/tag/v1.0.0

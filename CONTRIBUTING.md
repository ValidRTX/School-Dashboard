# Mitmachen

Danke für dein Interesse an Projektwerk. Diese Seite sagt, wie du Fehler meldest, Ideen einbringst und Code beisteuerst.

## Fehler melden

- Nutze die Vorlage "Fehler" unter [Issues](https://github.com/ValidRTX/projektwerk/issues/new/choose).
- Beschreibe, was passiert ist, was du erwartet hast und wie man den Fehler nachstellt.
- Nenne Version, Betriebssystem und Browser.
- Sicherheitslücken bitte **nicht** als Issue melden, sondern nach [SECURITY.md](SECURITY.md).

## Ideen und Fragen

- Ideen: Vorlage "Idee" in den Issues.
- Fragen und Austausch: [Discussions](https://github.com/ValidRTX/projektwerk/discussions).

## Keine personenbezogenen Daten

Hänge nichts an Issues oder Pull Requests an, das echte Personen oder Schulen erkennbar macht:

- keine echten Schülernamen, Noten oder PINs,
- keine Schulnamen, Passwörter, IP-Adressen oder Rechnernamen aus dem Schulnetz,
- keine Logdateien oder Datenbanken ohne vorheriges Schwärzen.

Screenshots nur mit Testdaten. In der Lehreransicht gibt es dafür "Testdaten anlegen". Als Platzhalter eignen sich "Musterschule Beispielstadt", "Klasse 10a" und "192.168.1.20".

## Entwicklung lokal

Voraussetzung: Node.js 20 oder neuer.

```
git clone https://github.com/ValidRTX/projektwerk.git
cd projektwerk
npm ci
npm run dev
```

- `npm run dev` startet den Server (Port 3000) und Vite (Port 5173).
- `npm test` führt die Tests aus.
- `npm run typecheck` prüft die Typen.
- `npm run build` baut die Oberfläche.

## Pull Requests

- Die Tests müssen grün sein: `npm test` und `npm run typecheck`.
- Kleine, fokussierte PRs sind leichter zu prüfen als große. Eine Änderung pro PR.
- Neue Logik bekommt einen Test, wo es sinnvoll ist.
- Ergänze den [CHANGELOG](CHANGELOG.md) unter "Unreleased".
- Bei Änderungen an der Oberfläche hilft ein Screenshot (mit Testdaten).

## Stil

- Oberfläche, Fehlermeldungen und Kommentare sind auf Deutsch.
- Texte sachlich und kurz halten. Schüler sollen sie ohne Erklärung verstehen.
- Halte dich an den Stil der Umgebung (TypeScript, bestehende Benennung).
- Es werden nur Vornamen von Schülern gespeichert. Das soll so bleiben.

## Versionierung und Release

- Versionen folgen [SemVer](https://semver.org/lang/de/): `MAJOR.MINOR.PATCH`.
- Jede Änderung steht im [CHANGELOG](CHANGELOG.md).
- Ein Release entsteht so: Version in `package.json` und CHANGELOG anpassen, dann den Tag `vX.Y.Z` setzen und pushen. GitHub Actions baut daraus automatisch die Windows-ZIP und hängt sie an das Release.

Mit deinem Beitrag stimmst du zu, dass er unter der [MIT-Lizenz](LICENSE) steht.

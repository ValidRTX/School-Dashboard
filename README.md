# Projektwerk

Fortschritts-Dashboard für Schulprojekte: Der Fernseher zeigt, wie weit jedes Team ist.

## Was ist das?

Projektwerk ist eine lokale Web-App für den Unterricht mit Teamprojekten, zum Beispiel in CAD- und 3D-Druck-Kursen an berufsbildenden Schulen. Auf dem Klassenzimmer-Fernseher sieht man, wer in welchem Team arbeitet, wie weit jedes Team ist, die 3D-Modelle und den Stundenplan. Schüler haken Aufgaben ab und geben Dateien ab. Die Lehrkraft prüft und verwaltet.

Alles läuft auf einem Rechner in der Schule, zum Beispiel einem Mini-PC. Es gibt keine Cloud, kein Tracking und keine Konten für Schüler.

![TV-Ansicht mit Fortschrittsbalken und Stundenplan](docs/screenshots/tv.png)
![Lehreransicht mit Gruppen und Projekten](docs/screenshots/lehrer.png)
![Schülerseite mit Gruppen-PIN und Abgabe](docs/screenshots/upload.png)
![Galerie mit allen 3D-Modellen](docs/screenshots/galerie.png)

## Funktionen

- **TV-Ansicht** `/tv`: Fortschrittsbalken pro Gruppe, Stundenplan-Spalte, Jahreszeiten-Looks und Musik.
- **Schülerseite** `/upload`: Aufgaben mit der Gruppen-PIN abhaken, Dateien abgeben, Hilfe-Knopf.
- **Lehreransicht** `/lehrer`: Gruppen, Projekte, Meilensteine und Prüfen von Aufgaben.
- **Abgaben** per Upload, Abgabeordner (Netzfreigabe) und Fusion-Add-In.
- **3D-Projektschau** aller Modelle (STL, 3MF, OBJ, GLB).
- **WebUntis-Anbindung** per QR-Schlüssel, Kalender-Link oder Login.
- **Galerie**, **Projektbericht** zum Drucken, **Sicherungen** und Archiv.
- **Läuft komplett lokal**, ohne Cloud.

## Inhalt

1. [Schnellstart](#schnellstart)
2. [Konfiguration](#konfiguration)
3. [Einrichten unter Windows](#einrichten-unter-windows)
4. [Einrichten unter Linux](#einrichten-unter-linux)
5. [Einrichten unter macOS](#einrichten-unter-macos)
6. [Erster Start](#erster-start)
7. [Im Unterricht](#im-unterricht)
8. [Abgabe: drei Wege](#abgabe-drei-wege)
9. [Fernseher](#fernseher)
10. [WebUntis](#webuntis)
11. [Daten, Sicherung und Archiv](#daten-sicherung-und-archiv)
12. [Datenschutz und Rechte](#datenschutz-und-rechte)
13. [Probleme lösen](#probleme-lösen)
14. [Für Entwickler](#für-entwickler)
15. [Mitmachen](#mitmachen) und [Lizenz](#lizenz)

## Schnellstart

Voraussetzung: [Node.js](https://nodejs.org) 20 oder neuer.

```
git clone https://github.com/ValidRTX/projektwerk.git
cd projektwerk
npm ci
cp config/projektwerk.example.json config/projektwerk.json
npm start
```

Statt `git clone` geht auch das Release-ZIP von der GitHub-Seite. Unter Windows: `copy` statt `cp`. Die Datei `config/projektwerk.json` muss man vorher anpassen (siehe [Konfiguration](#konfiguration)). Sie ist optional.

Beim ersten Start wird die Oberfläche gebaut (ca. 30 Sekunden). Danach:

- Fernseher: <http://localhost:3000/tv>
- Lehrkraft: <http://localhost:3000/lehrer>
- Schüler: <http://localhost:3000/upload>

## Konfiguration

Die Datei `config/projektwerk.json` ist optional. Vorlage: `config/projektwerk.example.json`. Fehlende Schlüssel nehmen den Standardwert, unbekannte Schlüssel werden ignoriert. Ist die Datei kein gültiges JSON, bricht der Start mit einer Fehlermeldung ab.

**Wichtig:** Die Werte sind Vorgaben für den **ersten Start**. Danach ändert man alles in der Lehreransicht `/lehrer`. Schule und Klasse stehen dort in den Fernseher-Einstellungen im Abschnitt "Schule und Klasse". Ausnahmen: `server.port`, `server.datenordner` und `abgabe.freigabeName` werden bei **jedem Start** aus der Datei gelesen.

| Schlüssel | Bedeutung | Standard |
|---|---|---|
| `schule.name` | Name der Schule, erscheint in der Kopfzeile | leer |
| `schule.klasse` | Name der Klasse oder des Kurses | `Meine Klasse` |
| `schule.untertitel` | Untertitel unter dem Titel | `Projekt-Dashboard` |
| `server.port` | Port des Servers (1 bis 65535) | `3000` |
| `server.datenordner` | Ordner für alle Daten. Leer = `data` im Projektordner. Relative Pfade gelten ab dem Projektordner. | leer |
| `untis.server` | WebUntis-Server, zum Beispiel `schulname.webuntis.com` | leer |
| `untis.schule` | Schulname bei WebUntis | leer |
| `untis.klasse` | Klasse bei WebUntis | leer |
| `abgabe.ordner` | Abgabeordner. Leer = `eingang` im Datenordner. | leer |
| `abgabe.freigabeName` | Name der Netzfreigabe für das Fusion-Add-In | `projektwerk-eingang` |
| `fernseher.*` | Beliebige Fernseher-Einstellung (siehe unten) | siehe unten |

Beispiel für `fernseher`:

| Schlüssel | Werte |
|---|---|
| `season` | `auto`, `herbst`, `winter`, `fruehling`, `sommer`, `aus` |
| `music` | `aus`, `youtube`, `ordner` |
| `showcaseSeconds` | Sekunden zwischen zwei 3D-Projektschauen, zum Beispiel `120` |
| `deadline` | Datum als Text, zum Beispiel `"2026-12-18T12:00"`, oder `null` |
| `mode` | `scroll` (langsam scrollen) oder `pages` (seitenweise) |
| `theme` | `dark` oder `light` |

Weitere `fernseher.*`-Schlüssel entsprechen den Fernseher-Einstellungen, zum Beispiel `scrollSpeed`, `pauseSeconds`, `effects`, `ticker`, `showcase` und `volume`.

**Umgebungsvariablen** haben Vorrang:

| Variable | Wirkung |
|---|---|
| `PORT` | Port des Servers |
| `PROJEKTWERK_DATA_DIR` | Datenordner |
| `PROJEKTWERK_CONFIG` | Pfad zur Konfigurationsdatei |

Werte, die vor dem Start feststehen müssen (Port, Datenordner), lassen sich nicht in `/lehrer` ändern.

## Einrichten unter Windows

Getestet ist Projektwerk für Windows 10/11 und Windows Server 2022.

**Variante A: Release-ZIP mit Einrichtung per Doppelklick**

1. Das Release-ZIP von der GitHub-Seite laden und nach `C:\Projektwerk` entpacken. Pfade ohne Umlaute und Leerzeichen sind am sichersten.
2. Auf `1 - Einrichten (einmalig).cmd` doppelklicken und die Administrator-Abfrage bestätigen. Das Skript `windows/einrichten.ps1` erledigt:
   - Node.js prüfen und bei Bedarf installieren (Internet nötig),
   - Pakete installieren und die Oberfläche bauen,
   - Autostart des Servers, automatische Anmeldung, Fernseher-Vollbild (Kiosk) und Firewall.
3. Den PC neu starten. Nach etwa einer Minute steht der Fernseher im Vollbild.

Die Daten liegen im Ordner `daten` neben `programm`. Der Ordner wird beim ersten Start angelegt und darf bei Updates nicht gelöscht werden. Details zu Autostart, Kiosk, Netzwerk und Freigaben: [docs/windows-autostart-und-netzwerk.md](docs/windows-autostart-und-netzwerk.md). Eine kurze Anleitung liegt im ZIP als `LIESMICH-ZUERST.txt`.

**Variante B: von Hand**

1. **Node.js installieren:** Die LTS-Version von [nodejs.org](https://nodejs.org) herunterladen und mit den Standardeinstellungen installieren.
2. Projekt entpacken oder klonen, zum Beispiel nach `C:\Projektwerk`.
3. Im Explorer in die Adresszeile `cmd` tippen und Enter drücken. Einmalig `npm ci`, danach jedes Mal `npm start`.
4. **Firewall freigeben:** Fragt Windows nach dem Zugriff, "Private Netzwerke" erlauben. Kommt keine Frage, als Administrator in PowerShell ausführen:
   ```
   New-NetFirewallRule -DisplayName "Projektwerk" -Direction Inbound -Protocol TCP -LocalPort 3000 -Action Allow
   ```
5. **Autostart ohne Skript (optional):** Mit `Win+R` den Befehl `shell:startup` öffnen und dort eine Datei `Projektwerk.cmd` anlegen:
   ```
   cd /d C:\Projektwerk
   npm start
   ```
   Das startet erst nach der Anmeldung. Ohne Anmeldung startet der Server nur über die geplante Aufgabe aus Variante A (`windows/autostart-einrichten.ps1`).

**Fernseher-Kiosk:** `windows/kiosk-start.ps1` öffnet Chrome (sonst Edge) im Vollbild auf `/tv`. Das Skript `autostart-einrichten.ps1` richtet das mit ein. Beenden mit Esc oder Alt+F4.

**Browser:** Ein aktueller Edge oder Chrome ist am besten. Das Dashboard läuft auch mit älteren Versionen ab 87.

## Einrichten unter Linux

1. Node.js 20 oder neuer installieren (Paketquelle der Distribution oder [nodejs.org](https://nodejs.org)).
2. Projekt klonen und einrichten:
   ```
   sudo git clone https://github.com/ValidRTX/projektwerk.git /opt/projektwerk
   sudo useradd --system --home /opt/projektwerk projektwerk
   cd /opt/projektwerk
   sudo npm ci
   sudo cp config/projektwerk.example.json config/projektwerk.json
   sudo chown -R projektwerk: /opt/projektwerk
   ```
3. Zum Ausprobieren: `npm start`.
4. Als Dienst: Datei `/etc/systemd/system/projektwerk.service` anlegen:
   ```
   [Unit]
   Description=Projektwerk
   After=network.target

   [Service]
   User=projektwerk
   WorkingDirectory=/opt/projektwerk
   ExecStart=/usr/bin/node scripts/start.mjs
   Restart=on-failure

   [Install]
   WantedBy=multi-user.target
   ```
   Dann ausführen:
   ```
   sudo systemctl daemon-reload
   sudo systemctl enable --now projektwerk
   ```
   Der Pfad zu `node` kann abweichen (`which node`). Die Daten liegen dann in `/opt/projektwerk/data`. Logs: `journalctl -u projektwerk`.
5. Firewall: Port 3000 für das Schulnetz öffnen, zum Beispiel `sudo ufw allow 3000/tcp`.

## Einrichten unter macOS

1. Node.js (LTS) von [nodejs.org](https://nodejs.org) installieren.
2. Das Projekt klonen oder die ZIP entpacken, zum Beispiel nach `~/Projektwerk`.
3. Das Terminal öffnen und eingeben:
   ```
   cd ~/Projektwerk
   npm ci
   npm start
   ```
4. Fragt macOS, ob eingehende Verbindungen für „node“ erlaubt sein sollen, mit „Erlauben“ antworten.
5. Der Mac darf nicht in den Ruhezustand gehen: Systemeinstellungen → Energie → „Ruhezustand verhindern“.

## Erster Start

Nach `npm start` stehen im Fenster die Adressen, zum Beispiel:

```
Auf diesem PC:   http://localhost:3000/tv
Im Netzwerk:     http://192.168.1.20:3000/tv   (Lehrer: /lehrer, Abgabe: /upload)
```

1. `http://<Adresse>:3000/lehrer` öffnen und ein Passwort für die Lehrkraft festlegen. Es wird nur verschlüsselt (gehasht) gespeichert.
2. **Schüler anlegen:** einzeln, über „Liste importieren“ (eine Zeile pro Name oder CSV mit Spalte „Vorname“) oder zum Ausprobieren mit „Testdaten anlegen“. Gespeichert werden nur Vornamen. Bei gleichen Vornamen kommt der Anfangsbuchstabe des Nachnamens dazu.
3. **Gruppen bilden:** Namen per Drag-and-drop in Gruppen ziehen oder „Zufällige Gruppen“ mit Vorschau nutzen. Jede Gruppe bekommt ein Projekt, eine Farbe, ein Symbol und eine **4-stellige PIN**. Die PIN steht auf der Gruppenkarte.
4. **Fernseher:** `http://<Adresse>:3000/tv` öffnen und mit der Taste F in den Vollbildmodus schalten.

## Im Unterricht

| Adresse | Wer | Wofür |
|---|---|---|
| `/tv` | Fernseher | Übersicht mit Fortschritt, Stundenplan, Statistik. Klick auf eine Zeile öffnet die Gruppe. |
| `/upload` | Schüler | Gruppe wählen, PIN eingeben, Aufgaben abhaken, Dateien abgeben, Projekttagebuch |
| `/gruppe/<Nr>` | alle | 3D-Vitrine einer Gruppe mit Versionen, Druck-Check und Tagebuch |
| `/galerie` | alle | Neuestes Modell jeder Gruppe |
| `/lehrer` | Lehrkraft | Verwaltung (Passwort) |

**Ablauf einer Aufgabe:**
1. Die Gruppe tippt „Arbeiten wir dran“. Auf dem Fernseher steht dann „Arbeitet gerade an …“.
2. Die Gruppe tippt „Fertig, bitte prüfen“. Im Balken erscheint die Aufgabe schraffiert.
3. Unter `/lehrer` → **Prüfen** bestätigt die Lehrkraft die Aufgabe. Erst dann zählt sie voll.
4. Mit Kommentar kann die Lehrkraft eine Aufgabe auch zurückgeben. Den Kommentar sieht nur die Gruppe, nie der Fernseher.

**Hilfe:** Der Knopf „Wir brauchen Hilfe“ setzt die Gruppe auf dem Fernseher auf „Braucht Hilfe“ und erscheint oben im Reiter „Prüfen“.

**Projekte:**
- Im Reiter **Projekte** bearbeitest du Meilensteine, Aufgaben und Punkte.
- Kopieren sowie Export und Import als JSON sind möglich.
- Bestätigte Aufgaben bleiben beim Bearbeiten erhalten.

**Abschlussrunde:**
- Der Knopf „Abschlussrunde“ in der Verwaltung schaltet den Fernseher auf „Heute geschafft“: Er zeigt pro Gruppe die heute bestätigten Aufgaben und Abgaben.
- In den letzten 5 Minuten jeder Stunde erinnert der Fernseher automatisch ans Speichern und Abgeben.

## Abgabe: drei Wege

Die Wege findest du unter `/lehrer` → **Abgabe-Wege**. Erlaubt sind die Formate STL, 3MF, GLB, OBJ, STEP und F3D bis 150 MB. Lädt eine Gruppe eine Datei mit gleichem Namen hoch, wird daraus eine neue Version. Eine unveränderte Datei wird nicht doppelt gespeichert.

1. **Webseite `/upload`:** Die Datei hineinziehen. Das Vorschaubild rendert der Browser der Schüler.
2. **Abgabeordner:**
   - Im Ordner `data/eingang` gibt es automatisch einen Unterordner pro Gruppe („Gruppe 01“ usw.).
   - Neue oder geänderte Dateien darin werden nach wenigen Sekunden übernommen.
   - Den Ordner im Explorer per Rechtsklick → Eigenschaften → Freigabe im Schulnetz freigeben, damit die Schüler direkt aus Fusion dorthin exportieren.
   - Der Pfad lässt sich in der Verwaltung ändern.
3. **Fusion-Skript:**
   - Unter „Abgabe-Wege“ oder auf `/upload` das Fusion-Skript herunterladen und entpacken.
   - In Fusion unter Dienstprogramme → Add-Ins → Skripte und Add-Ins auf „+“ klicken und den Ordner „Projektwerk-Abgabe“ wählen.
   - Beim ersten Start fragt das Skript nach Gruppennummer und PIN.
   - Danach schickt ein Klick das offene Modell als STL und F3D.

Für Abgaben aus dem Ordner und aus Fusion rendert der Browser der Lehrkraft das Vorschaubild, sobald `/lehrer` geöffnet ist.

**3D-Druck-Check:** Für STL und OBJ prüft das Dashboard:
- Maße und Volumen
- ob das Modell geschlossen ist
- ob es auf ein Druckbett von 220 × 220 × 250 mm passt

Hinweise erscheinen bei der Abgabe und in der Vitrine.

## Fernseher

Einstellungen gibt es unter `/lehrer` → **Fernseher-Einstellungen**:
- **Liste:** langsam scrollen (Anzeigetafel) oder seitenweise umblättern. Tempo und Pause lassen sich einstellen. Bei Maus- oder Tastatureingabe pausiert der Fernseher und läuft nach 15 Sekunden weiter.
- **Farbschema:** Hell oder Dunkel.
- **Jahreszeit:** Herbst, Winter, Frühling, Sommer, Aus oder Automatisch, mit dezenten Effekten.
- **Ticker:** Laufende Erfolge im Kopf. Er zeigt nur bestätigte Aufgaben, Meilensteine und Abgaben und keine Rangliste.
- **Musik:**
  - Entweder einen YouTube-Link eintragen. Das braucht Internet, und Inhalte kommen dann von YouTube.
  - Oder Dateien (MP3, M4A, OGG, WAV) in den Ordner `data/musik` legen.
  - Browser starten Ton erst nach einem Klick, außer Autoplay ist erlaubt (Chrome/Edge mit `--autoplay-policy=no-user-gesture-required`).
- **Deadline und Unterrichtszeiten:** Die Unterrichtszeiten gelten nur, wenn WebUntis aus ist.

Tasten am Fernseher: **F** schaltet den Vollbildmodus um. Der Mauszeiger verschwindet nach 3 Sekunden.

## WebUntis

Unter `/lehrer` → **WebUntis**. Die Zugangsdaten gibst du nur dort ein. Sie werden nie an Browser oder Fernseher geschickt.
- **Anmeldung über eine Schulplattform wie IServ:**
  - In der Untis-App unter Profil → Freigaben → „Zugriff über Untis Mobile“ einen QR-Code anzeigen.
  - Den Text des QR-Codes (`untis://setschool?…`) mit einem QR-Scanner auslesen und in das Feld „Schlüssel aus dem QR-Code“ einfügen.
- **Alternativ:** einen Kalender-Link (iCal) oder Benutzername und Passwort eintragen.
- Der Stundenplan wird alle 15 Minuten aktualisiert. Fächer, die nach Projekt klingen, werden hervorgehoben.

## Daten, Sicherung und Archiv

Alles liegt im Datenordner. Standard ist `data` im Projektordner, im Windows-Release-ZIP heißt er `daten`. Mit `server.datenordner` oder `PROJEKTWERK_DATA_DIR` lässt er sich verlegen.

| Ordner/Datei | Inhalt |
|---|---|
| `projektwerk.db` | Datenbank (Schüler, Gruppen, Aufgaben, Einstellungen) |
| `abgaben\`, `vorschau\` | Abgegebene Dateien und Vorschaubilder |
| `eingang\` | Abgabeordner pro Gruppe |
| `musik\` | Musik für den Fernseher |
| `backups\` | Tägliche Sicherung der Datenbank. Die letzten 14 bleiben erhalten. |
| `archiv\` | Abgeschlossene Projekte |

Unter `/lehrer` → **Daten**:
- **Export:** Übersicht und Aufgaben als CSV für Excel, der Stand als JSON, ein Bericht zum Drucken oder als PDF.
- **Sicherung:** „Jetzt sichern“ und herunterladen. Für eine komplette Sicherung den ganzen Ordner `data` kopieren, zum Beispiel auf einen USB-Stick.
- **Projekt abschließen:**
  - Speichert Stand, CSV, Datenbank und alle Dateien im Archiv.
  - Danach setzt es auf Wunsch den Fortschritt zurück, oder für ein neues Schuljahr alles, auch Schüler und Gruppen.

**Umzug auf einen anderen Rechner:** Projektwerk neu einrichten, den alten Datenordner hineinkopieren und `npm ci` sowie `npm start` ausführen.

## Datenschutz und Rechte

- Gespeichert werden nur Vornamen, bei Bedarf mit dem Anfangsbuchstaben des Nachnamens.
- Keine externen Dienste, kein Tracking. Ausnahmen gibt es nur, wenn du sie selbst einschaltest: WebUntis und YouTube-Musik.
- Auf dem Fernseher und den öffentlichen Seiten erscheinen nie PINs, Kommentare der Lehrkraft, Noten oder Notizen. Es gibt bewusst keine Rangliste.
- Die Rechte prüft der Server:
  - Nur die Lehrkraft bestätigt Aufgaben, ändert Gruppen und Projekte und löscht Dateien.
  - Eine Gruppe ändert nur ihre eigenen Aufgaben und Abgaben.
  - Nach 8 falschen PINs ist das Gerät 2 Minuten gesperrt.
- Löschen fragt immer nach.

## Probleme lösen

| Problem | Lösung |
|---|---|
| Fernseher zeigt nur Text ohne Layout | Den Browser aktualisieren oder die neueste Version des Dashboards verwenden. |
| Andere PCs erreichen die Adresse nicht | Firewall-Regel (siehe [Windows](#einrichten-unter-windows)). Sind die PCs im selben Netz? Schüler-WLAN ist oft abgeschottet. Dann den Abgabeordner nutzen. |
| „Port 3000 belegt“ | Läuft das Dashboard schon in einem anderen Fenster? Oder mit anderem Port starten: `set PORT=3001` (macOS/Linux: `PORT=3001 npm start`) oder `server.port` in der Konfiguration. |
| WebUntis zeigt einen Fehler | Die Meldung steht im WebUntis-Dialog. Den QR-Schlüssel neu erzeugen. Der Rechner braucht Internet. |
| Keine Vorschaubilder für Ordner-Abgaben | Einmal `/lehrer` öffnen. Der Browser rendert sie dann. |
| PIN vergessen | Sie steht auf der Gruppenkarte unter `/lehrer`. Mit dem Schlüssel-Symbol erzeugst du eine neue PIN. |

## Für Entwickler

```
npm ci
npm run dev
```

- `npm run dev`: Server (Port 3000) und Vite (Port 5173) mit Neuladen.
- `npm test`: Tests (Rechenlogik, Rechte, Untis, Abgaben, Ordner, Druck-Check, Export).
- `npm run typecheck`: prüft die Typen.
- `npm run build`: baut die Oberfläche nach `dist/`. `npm start` macht das bei Bedarf selbst.
- Stack: Node 20+, Express 5, better-sqlite3, ws, React 19, Vite, Tailwind 4, three.js. `scripts/legacy-css.ts` macht das CSS für Browser ab Chrome/Edge 87 lesbar.

Struktur:

| Ordner | Inhalt |
|---|---|
| `client/` | React-Oberfläche (Seiten in `client/src/pages`) |
| `server/` | Express-Server (`server/src`, Routen in `server/src/routes`), Tests in `server/test`, Fusion-Add-In in `server/fusion` |
| `shared/` | Gemeinsame Typen und Rechenlogik |
| `config/` | Konfigurationsvorlage |
| `scripts/` | Startskript und Hilfsskripte |
| `windows/` | Einrichtungsskripte für Windows |
| `docs/` | Ausführliche Anleitungen |

Weitere Anleitungen: [Windows: Autostart und Netzwerk](docs/windows-autostart-und-netzwerk.md), [Fusion-Add-In](docs/fusion-add-in.md).

## Mitmachen

Fehler, Ideen und Pull Requests sind willkommen. Siehe [CONTRIBUTING.md](CONTRIBUTING.md). Sicherheitslücken bitte nach [SECURITY.md](SECURITY.md) melden. Der Umgang miteinander steht in [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).

## Lizenz

MIT, siehe [LICENSE](LICENSE). Änderungen stehen im [CHANGELOG](CHANGELOG.md).

## English summary

Projektwerk is a local web app that shows the progress of student teams in school projects on a classroom TV. It was built for CAD and 3D-printing classes at technical schools. Students tick off tasks with a group PIN and hand in files. Teachers manage groups, projects and milestones and review the work. Submissions arrive by upload, a watched shared folder or a Fusion add-in, and a 3D showcase displays all models (STL, 3MF, OBJ, GLB). The timetable can come from WebUntis. Everything runs on one machine in the school network, with no cloud and no tracking. It needs Node.js 20 or newer: run `npm ci`, copy `config/projektwerk.example.json` to `config/projektwerk.json`, run `npm start` and open `http://localhost:3000/tv`. The user interface and documentation are in German. The project is licensed under the MIT License.

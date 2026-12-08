# Autostart und Netzwerk (Mini-PC mit Windows)

Für die Lehrkraft oder Schul-IT. Ziel: PC einschalten, und das Dashboard läuft. Ohne Anmelden, ohne Tippen.

## 1. Einmal einrichten

Voraussetzung: Node.js ist installiert und im Projektordner wurde einmal `npm install` ausgeführt (siehe [README](../README.md)).

1. Startmenü → „Windows PowerShell“ → Rechtsklick → **Als Administrator ausführen**.
2. In den Projektordner wechseln und das Skript starten:

```powershell
cd C:\Projektwerk\windows
Set-ExecutionPolicy -Scope Process Bypass
.\autostart-einrichten.ps1
```

Weitere Beispiele:

```powershell
# Standard: fragt nach Benutzerkonto (Enter = aktueller Benutzer) und Passwort,
# richtet Server-Autostart, automatische Anmeldung und Vollbild-Kiosk ein
.\autostart-einrichten.ps1

# Konto gleich angeben
.\autostart-einrichten.ps1 -Benutzer Fernseher

# Nur Server-Autostart, ohne Vollbild und ohne automatische Anmeldung
.\autostart-einrichten.ps1 -OhneKiosk -OhneAutoLogin

# Anderer Port (muss zum Port des Servers passen, Umgebungsvariable PORT)
.\autostart-einrichten.ps1 -Port 8080
```

Das Skript kann mehrfach laufen, es überschreibt nur die eigenen Einträge. Es legt an:

- eine geplante Aufgabe **Projektwerk**, die den Server beim Systemstart startet, auch ohne angemeldeten Benutzer,
- Firewall-Regeln für den Port (TCP) und für Ping,
- Energieoptionen „nie schlafen, Bildschirm bleibt an“,
- die Aufgabe **Projektwerk-Kiosk** (Chrome, sonst Edge, Vollbild auf `/tv`), abschaltbar mit `-OhneKiosk`,
- die automatische Windows-Anmeldung, abschaltbar mit `-OhneAutoLogin`.

**Zur automatischen Anmeldung:** Am sichersten ist [Sysinternals Autologon](https://learn.microsoft.com/sysinternals/downloads/autologon). `Autologon64.exe` einfach in den Ordner `windows\` legen, das Skript nutzt sie dann automatisch (Passwort wird verschlüsselt gespeichert). Ohne diese Datei fragt das Skript, ob es die Registry-Methode nehmen soll. Dabei liegt das Passwort **lesbar** in der Registry. Deshalb ein eigenes Konto ohne Adminrechte (z. B. „Fernseher“) verwenden, nie ein Lehrer- oder Admin-Konto. Das Passwort wird nur abgefragt und nirgends im Projekt gespeichert.

### Was passiert nach dem Einschalten?

**Einschalten → nach ca. 1 Minute steht das Dashboard im Vollbild.** Der Server startet schon beim Hochfahren (ohne Anmeldung), Windows meldet das Fernseher-Konto selbst an und der Browser zeigt `/tv` im Vollbild. Schüler und Lehrer können in dieser Zeit schon per Browser zugreifen. Mit `-OhneKiosk -OhneAutoLogin` läuft nur der Server.

### Tipps

- **BIOS/UEFI:** Die Option „Restore on AC Power Loss“ (oder „After Power Loss“) auf **Power On** stellen. Dann startet der PC auch, wenn die Steckdosenleiste eingeschaltet wird.
- **Windows Update:** Unter Einstellungen → Windows Update → „Nutzungszeit“ (Active hours) die Schulzeit eintragen, damit kein Neustart mitten im Unterricht passiert. Nach einem Neustart startet das Dashboard von selbst wieder.
- Beim allerersten Start baut der Server die Oberfläche (ca. 30 Sekunden).

## 2. „Die Rechner können sich pingen, aber nicht den Mini-PC“

Wahrscheinliche Ursachen, in dieser Reihenfolge:

**a) Die Windows-Firewall blockt Ping.** Unter Windows Server ist ICMP standardmäßig gesperrt. Das Skript `autostart-einrichten.ps1` erlaubt Ping und den Dashboard-Port. Prüfen: `.\status.ps1`.

**b) Das Netzwerkprofil ist „Public“.** Öffentliche Netze haben die strengste Firewall. Prüfen und ändern (als Admin):

```powershell
Get-NetConnectionProfile
Set-NetConnectionProfile -InterfaceAlias "Ethernet" -NetworkCategory Private
```

Ist der PC in einer Domäne, steht dort `DomainAuthenticated`. Das ist richtig und wird nicht geändert. Die Dashboard-Regeln gelten ohnehin für alle Profile.

**c) Anderes Subnetz oder VLAN.** Schulnetze trennen oft Lehrer-, Schüler- und Servernetz, oder WLAN und Kabel. Außerdem blockiert WLAN manchmal die Verbindung zwischen Geräten („Client-Isolation“). So prüfen:

- Am PC: `ipconfig` (IPv4-Adresse und Subnetzmaske).
- Am Mac oder Linux-Rechner: Systemeinstellungen → Netzwerk → Details, oder im Terminal `ifconfig | grep "inet "`.
- Beispiel mit Maske `255.255.255.0` (= /24): Alle Adressen von `192.168.1.0` bis `192.168.1.255` liegen im selben Netz. `192.168.1.20` und `192.168.1.57` sind im selben Netz, `192.168.2.5` nicht.
- Liegen die Adressen in verschiedenen Netzen oder VLANs, kann nur die **Schul-IT** erlauben und routen. Dann dort nachfragen, am besten mit dem Wunsch „TCP-Port 3000 vom Lehrer-/Schülernetz zum Mini-PC erlauben“.

**d) Testreihenfolge am Mac oder Linux-Rechner** (im Terminal, `<ip>` = Adresse des Mini-PCs aus `status.ps1`):

```bash
ping <ip>
nc -vz <ip> 3000
curl http://<ip>:3000/api/auth/status
```

Danach im Browser `http://<ip>:3000/tv` öffnen. Wo es zuerst hakt, zeigt die Ursache: Ping geht nicht → Firewall/Netz (a bis c). Ping geht, aber `nc` nicht → Port-Regel oder Server läuft nicht. `nc` geht, aber `curl` nicht → Server-Problem, Log ansehen.

## 3. Zugriff aus anderen Netzen (zu Hause usw.)

Empfehlung: **Tailscale** (für private Nutzung kostenlos). Es verbindet Geräte über ein privates, verschlüsseltes Netz, ohne dass am Schulrouter etwas freigeschaltet wird.

1. Tailscale auf dem Mini-PC und auf den Rechner installieren und mit demselben Konto anmelden.
2. Im Tailscale-Fenster/der Admin-Seite die Adresse des Mini-PCs ansehen (`100.x.y.z`) oder den MagicDNS-Namen verwenden.
3. Im Browser `http://100.x.y.z:3000/lehrer` öffnen.

**Wichtig:**

- Das nur **mit Erlaubnis der Schul-IT bzw. der Schulleitung** einrichten. Tailscale umgeht das Schulnetz.
- Datenschutz: Im Dashboard stehen Vornamen von Schülern. Die Erlaubnis sollte das mit abdecken.
- Das Lehrer-Passwort im Dashboard muss **stark** sein (lang, nicht erratbar).
- **Kein Port-Forwarding** und nichts direkt ins Internet stellen. Das Dashboard ist dafür nicht gedacht.
- Alternative: die Schul-IT nach einem **VPN** der Schule fragen. Mit VPN verbunden, funktioniert die normale Adresse `http://<ip>:3000`.

## 4. Probleme lösen

**Status ansehen** (Admin-PowerShell im Ordner `windows`):

```powershell
.\status.ps1
```

Das zeigt Aufgabe, Port, IP-Adressen mit Links und Netzwerkprofile.

**Logdatei:** `daten\logs\server.log` (im ZIP-Aufbau neben `programm`, sonst `<Projektordner>\data\logs`) (große Logs werden automatisch zu `server.alt.log`).

**Server stoppen und starten:**

```powershell
Stop-ScheduledTask -TaskName "Projektwerk"
Start-ScheduledTask -TaskName "Projektwerk"
```

Falls nach `Stop` noch ein `node.exe` läuft, im Task-Manager beenden.

**Neue Version einspielen (ZIP):**

1. `Stop-ScheduledTask -TaskName "Projektwerk"` (und `node.exe` im Task-Manager beenden, falls noch aktiv).
2. Den neuen ZIP-Inhalt über den Projektordner kopieren. **Den Ordner `data` nicht löschen oder überschreiben**, dort sind alle Daten.
3. Im Projektordner `npm install` ausführen (falls sich Pakete geändert haben).
4. `Start-ScheduledTask -TaskName "Projektwerk"`.

**Alles wieder entfernen:** `.\autostart-entfernen.ps1` (fragt vorher nach).

## 5. Abgabeordner im Netz freigeben (Fusion-Add-In)

Das Fusion-Add-In „Projektwerk-Abgabe“ legt das Modell nach jedem Speichern als 3MF in den Ordner der Gruppe, z. B. `\\192.168.1.20\projektwerk-eingang\Gruppe 03`. Dafür muss der Abgabeordner auf dem Mini-PC freigegeben sein (Standard: `C:\Projektwerk\daten\eingang`, im Dashboard unter „Abgabe-Wege“ zu sehen). PowerShell als Administrator, Gruppennamen an eure Umgebung anpassen:

```powershell
$pfad = "C:\Projektwerk\daten\eingang"
New-SmbShare -Name "projektwerk-eingang" -Path $pfad -ChangeAccess "DOMAENE\Schueler","DOMAENE\Lehrer" -FullAccess "Administratoren"
icacls $pfad /grant "DOMAENE\Schueler:(OI)(CI)M" "DOMAENE\Lehrer:(OI)(CI)M"
Get-NetFirewallRule -Group "@FirewallAPI.dll,-28502" | Enable-NetFirewallRule   # Datei- und Druckerfreigabe (TCP 445)
```

Installation des Add-Ins in Fusion, Einstellen von Gruppe und Ordner sowie die Variante ohne Domäne (lokales Konto): siehe [Fusion-Add-In](fusion-add-in.md).

# Fusion-Add-In "Projektwerk-Abgabe"

Das Add-In gibt Modelle aus Autodesk Fusion automatisch beim Speichern ab.

## Was macht das Add-In?

- Nach jedem Speichern eines Designs in Fusion wird das Modell als 3MF-Datei (falls das nicht geht: STL) in den Abgabeordner der Gruppe gelegt, zum Beispiel `\\192.168.1.20\projektwerk-eingang\Gruppe 03`.
- Das Dashboard schaut alle 5 Sekunden in diesen Ordner. Nach etwa 10 bis 20 Sekunden ist die neue Version auf dem Fernseher.
- Mehrfaches schnelles Speichern ist kein Problem. Es wird nur einmal exportiert (frühestens 6 Sekunden nach dem letzten Speichern, höchstens alle 20 Sekunden).
- Zusätzlich gibt es den Befehl "Projektwerk: Abgeben". Er schickt STL und F3D direkt an das Dashboard und fragt nach Gruppe und PIN.

## 1. Add-In installieren (einmal pro PC bzw. Benutzer)

1. Im Dashboard "Fusion-Skript herunterladen" klicken und die ZIP-Datei entpacken. Es entsteht der Ordner `Projektwerk-Abgabe` mit `Projektwerk-Abgabe.py` und `Projektwerk-Abgabe.manifest`. Den Ordner an einen festen Platz legen (zum Beispiel `Dokumente\Fusion\Projektwerk-Abgabe`), nicht im Download-Ordner lassen.
2. Fusion öffnen: Reiter "Dienstprogramme" (Utilities) > "Add-Ins" > "Skripte und Add-Ins".
3. Reiter "Add-Ins" wählen, auf das grüne "+" klicken und den Ordner `Projektwerk-Abgabe` auswählen.
4. In der Liste "Projektwerk-Abgabe" markieren, "Beim Start ausführen" (Run on Startup) anhaken und "Ausführen" (Run) klicken. In neueren Fusion-Versionen gibt es die Schalter "Ausführen" und "Beim Start" direkt in der Liste.

Danach gibt es unter Dienstprogramme > Add-Ins zwei neue Befehle: "Projektwerk: Automatisch abgeben" und "Projektwerk: Abgeben".

## 2. Gruppe und Ordner einstellen (einmal)

1. Dienstprogramme > Add-Ins > "Projektwerk: Automatisch abgeben".
2. Gruppennummer eingeben (steht auf dem Fernseher), zum Beispiel 3.
3. Abgabeordner eingeben, zum Beispiel `\\192.168.1.20\projektwerk-eingang`. Der Unterordner `Gruppe 03` wird automatisch angehängt. Möglich ist auch der ganze Pfad (`\\192.168.1.20\projektwerk-eingang\Gruppe 03`) oder ein verbundenes Netzlaufwerk (zum Beispiel `Z:\Gruppe 03`).
   Mac: im Finder "Gehe zu" > "Mit Server verbinden" > `smb://192.168.1.20/projektwerk-eingang`, dann als Ordner `/Volumes/projektwerk-eingang/Gruppe 03` eingeben.
4. Das Add-In prüft, ob der Ordner beschreibbar ist, und merkt sich alles in der Datei `.projektwerk-abgabe.json` im Benutzerordner.

Ausschalten: denselben Befehl aufrufen und den Ordner leer lassen. Andere Gruppe: denselben Befehl erneut aufrufen.

Wichtig:

- Der Dateiname ist der Name des Fusion-Dokuments (ohne "v3"). Gleicher Name ergibt eine neue Version derselben Abgabe. Anderer Name ergibt eine eigene Abgabe.
- Klappt der Export nicht (Netz weg, Server aus), kommt einmal eine Meldung. Weitere Hinweise stehen im Fenster "Textbefehle" (unten am Bildschirmrand oder Strg+Alt+C).
- Das Add-In schreibt zuerst eine Zwischendatei (`.~projektwerk-....part`) und benennt sie erst am Ende um. Das Dashboard liest deshalb nie halbe Dateien.

## 3. Abgabeordner auf dem Server freigeben (Lehrkraft oder Schul-IT)

Der Abgabeordner ist standardmäßig `<Datenordner>\eingang`, im ZIP-Aufbau zum Beispiel `C:\Projektwerk\daten\eingang`. Im Dashboard steht er unter "Abgabe-Wege" und ist dort änderbar. Darin legt das Dashboard für jede Gruppe einen Ordner `Gruppe 01`, `Gruppe 02` usw. an.

Der Name der Netzfreigabe ist über `abgabe.freigabeName` in `config/projektwerk.json` einstellbar (Standard: `projektwerk-eingang`). Er wird bei jedem Start gelesen und in das heruntergeladene Fusion-Skript eingesetzt. Er muss zur Freigabe unten passen.

PowerShell als Administrator öffnen. `DOMAENE\Schueler` und `DOMAENE\Lehrer` durch die echten Gruppen ersetzen (Domäne\Gruppe). Ohne Domäne: ein lokales Konto (zum Beispiel `abgabe`) anlegen und verwenden.

```powershell
$pfad = "C:\Projektwerk\daten\eingang"
New-Item -ItemType Directory -Force -Path $pfad | Out-Null

# Freigabe "projektwerk-eingang": Lesen und Schreiben (Ändern) für Schüler und Lehrer
New-SmbShare -Name "projektwerk-eingang" -Path $pfad `
  -ChangeAccess "DOMAENE\Schueler","DOMAENE\Lehrer" `
  -FullAccess "Administratoren" `
  -FolderEnumerationMode AccessBased

# NTFS-Rechte: Ändern für Schüler und Lehrer (auch in Unterordnern)
icacls $pfad /grant "DOMAENE\Schueler:(OI)(CI)M" "DOMAENE\Lehrer:(OI)(CI)M"

# Windows-Firewall: Datei- und Druckerfreigabe (SMB, TCP 445) erlauben
Get-NetFirewallRule -Group "@FirewallAPI.dll,-28502" | Enable-NetFirewallRule

# Kontrolle
Get-SmbShare -Name "projektwerk-eingang"
Get-SmbShareAccess -Name "projektwerk-eingang"
```

Ohne Domäne (lokales Konto für alle Schüler-PCs):

```powershell
$pw = Read-Host "Passwort für das Konto abgabe" -AsSecureString
New-LocalUser -Name "abgabe" -Password $pw -PasswordNeverExpires -UserMayNotChangePassword
New-SmbShare -Name "projektwerk-eingang" -Path $pfad -ChangeAccess "abgabe" -FullAccess "Administratoren"
icacls $pfad /grant "abgabe:(OI)(CI)M"
```

Auf den Schüler-PCs einmal verbinden (das Passwort wird gespeichert). `SERVER-PC` ist der Computername des Servers (Ausgabe von `hostname`):

```
net use Z: \\192.168.1.20\projektwerk-eingang /user:SERVER-PC\abgabe /persistent:yes
```

Freigabe wieder entfernen: `Remove-SmbShare -Name "projektwerk-eingang"`

Liegen Schüler-PCs und Server in verschiedenen Netzen oder VLANs, muss die Schul-IT TCP-Port 445 zum Server erlauben. Siehe [Autostart und Netzwerk](windows-autostart-und-netzwerk.md).

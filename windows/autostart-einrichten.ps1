#Requires -RunAsAdministrator
<#
.SYNOPSIS
  Richtet das Projektwerk so ein, dass es nach dem Einschalten des PCs von selbst laeuft.

.DESCRIPTION
  - Geplante Aufgabe "Projektwerk": startet den Server beim Systemstart, OHNE dass sich jemand anmeldet.
  - Firewall: oeffnet den Dashboard-Port (TCP) und Ping (ICMPv4).
  - Standard: Kiosk:     Browser im Vollbild auf /tv nach der Anmeldung (abschaltbar mit -OhneKiosk).
  - Standard: AutoLogin: Windows meldet beim Start automatisch einen Benutzer an (abschaltbar mit -OhneAutoLogin).
    Der Benutzername wird erfragt (Vorgabe: aktueller Benutzer), das Passwort sicher abgefragt.

.EXAMPLE
  .\autostart-einrichten.ps1
.EXAMPLE
  .\autostart-einrichten.ps1 -Benutzer Fernseher
.EXAMPLE
  .\autostart-einrichten.ps1 -OhneKiosk -OhneAutoLogin
.EXAMPLE
  .\autostart-einrichten.ps1 -Port 8080 -Konto Dienst
#>
param(
    [int]$Port = 3000,            # Dasselbe wie die Umgebungsvariable PORT (Standard des Servers: 3000)
    [string]$Konto = 'SYSTEM',    # Konto, unter dem der Server laeuft. SYSTEM braucht kein Passwort.
    [switch]$OhneKiosk,           # Kiosk-Aufgabe (Vollbild auf /tv) NICHT anlegen
    [switch]$OhneAutoLogin,       # Automatische Windows-Anmeldung NICHT einrichten
    [string]$Benutzer             # Benutzer fuer Kiosk/AutoLogin (sonst wird gefragt)
)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$TaskServer = 'Projektwerk'
$TaskKiosk  = 'Projektwerk-Kiosk'
$FwPort     = 'Projektwerk (TCP)'
$FwPing     = 'Projektwerk Ping (ICMPv4)'

$projekt = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$wrapper = Join-Path $PSScriptRoot 'server-start.cmd'
$kioskPs = Join-Path $PSScriptRoot 'kiosk-start.ps1'

function Schritt([string]$t) { Write-Host ''; Write-Host "== $t" -ForegroundColor Cyan }

$Kiosk = -not $OhneKiosk
$AutoLogin = -not $OhneAutoLogin
if (($Kiosk -or $AutoLogin) -and -not $Benutzer) {
    $vorgabe = $env:USERNAME
    $eingabe = Read-Host "Benutzerkonto fuer Fernseher/Auto-Anmeldung (Enter = $vorgabe)"
    if ([string]::IsNullOrWhiteSpace($eingabe)) { $Benutzer = $vorgabe } else { $Benutzer = $eingabe.Trim() }
}

# --- 1. Voraussetzungen ------------------------------------------------------
Schritt 'Voraussetzungen pruefen'
$nodeCmd = Get-Command node.exe -ErrorAction SilentlyContinue
if (-not $nodeCmd) {
    throw 'Node.js wurde nicht gefunden. Bitte Node.js (LTS) von https://nodejs.org installieren, danach eine NEUE PowerShell als Administrator oeffnen und das Skript erneut starten.'
}
$node = $nodeCmd.Source
Write-Host "Node.js:  $node"
if (-not (Test-Path (Join-Path $projekt 'scripts\start.mjs'))) { throw "scripts\start.mjs nicht gefunden in $projekt" }
if (-not (Test-Path (Join-Path $projekt 'node_modules'))) {
    throw "Der Ordner node_modules fehlt. Bitte zuerst im Projektordner (${projekt}) einmal 'npm install' ausfuehren."
}
Write-Host "Projekt:  $projekt"
Write-Host "Port:     $Port"
# Datenordner: im ZIP-Aufbau liegt "daten" neben "programm" (bleibt bei Updates erhalten)
if (Test-Path (Join-Path $projekt '..\LIESMICH-ZUERST.txt')) { $daten = [IO.Path]::GetFullPath((Join-Path $projekt '..\daten')) } else { $daten = Join-Path $projekt 'data' }
New-Item -ItemType Directory -Force -Path (Join-Path $daten 'logs') | Out-Null
Write-Host "Daten:    $daten"

# --- 2. Geplante Aufgabe fuer den Server -------------------------------------
Schritt "Geplante Aufgabe '$TaskServer' anlegen"
# cmd /c mit aeusseren Anfuehrungszeichen, damit Pfade mit Leerzeichen funktionieren
$argStr = '/c ""' + $wrapper + '" "' + $node + '" ' + $Port + '"'
$aktion = New-ScheduledTaskAction -Execute 'cmd.exe' -Argument $argStr -WorkingDirectory $projekt
$ausloeser = New-ScheduledTaskTrigger -AtStartup
$einst = New-ScheduledTaskSettingsSet `
    -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1) `
    -ExecutionTimeLimit (New-TimeSpan -Seconds 0) `
    -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
    -StartWhenAvailable -MultipleInstances IgnoreNew

if ($Konto -eq 'SYSTEM') {
    $prinzip = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
    $reg = @{ Principal = $prinzip }
} else {
    $pw = Read-Host "Passwort fuer das Konto '$Konto' (wird nur an Windows uebergeben)" -AsSecureString
    $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($pw)
    try { $klartext = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr) }
    finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
    $reg = @{ User = $Konto; Password = $klartext; RunLevel = 'Highest' }
}
$def = New-ScheduledTask -Action $aktion -Trigger $ausloeser -Settings $einst `
    -Description 'Projektwerk (Server) - startet beim Systemstart ohne Anmeldung'
if ($Konto -eq 'SYSTEM') {
    $def.Principal = $reg.Principal
    Register-ScheduledTask -TaskName $TaskServer -InputObject $def -Force | Out-Null
} else {
    Register-ScheduledTask -TaskName $TaskServer -InputObject $def -User $reg.User -Password $reg.Password -RunLevel Highest -Force | Out-Null
    $klartext = $null
}
Write-Host "Aufgabe '$TaskServer' ist eingerichtet (Start beim Systemstart, Konto: $Konto)."

# --- 3. Firewall -------------------------------------------------------------
Schritt 'Windows-Firewall'
# Profile Domain,Private,Public: In Schulnetzen stuft Windows das Netz oft als "Public" ein
# (oder als "Domain"). Damit der Zugriff in jedem Fall klappt, gilt die Regel fuer alle Profile.
# Die Regel gilt nur eingehend und nur fuer genau diesen Port.
Get-NetFirewallRule -DisplayName $FwPort -ErrorAction SilentlyContinue | Remove-NetFirewallRule
New-NetFirewallRule -DisplayName $FwPort -Direction Inbound -Action Allow -Protocol TCP `
    -LocalPort $Port -Profile Domain,Private,Public | Out-Null
Write-Host "Eingehend erlaubt: TCP $Port (alle Profile)."

# Ping (ICMPv4 Echo-Anfrage). Unter Windows Server ist das standardmaessig gesperrt.
Get-NetFirewallRule -DisplayName $FwPing -ErrorAction SilentlyContinue | Remove-NetFirewallRule
New-NetFirewallRule -DisplayName $FwPing -Direction Inbound -Action Allow -Protocol ICMPv4 `
    -IcmpType 8 -Profile Domain,Private,Public | Out-Null
Write-Host 'Eingehend erlaubt: Ping (ICMPv4 Echo).'

# --- 4. Energieoptionen ------------------------------------------------------
Schritt 'Energieoptionen (kein Ruhezustand, Bildschirm bleibt an)'
powercfg /change standby-timeout-ac 0 | Out-Null
powercfg /change monitor-timeout-ac 0 | Out-Null
powercfg /change hibernate-timeout-ac 0 | Out-Null
Write-Host 'Standby, Bildschirm-Aus und Ruhezustand (Netzbetrieb) auf "nie" gestellt.'
try {
    Set-ItemProperty -Path 'HKCU:\Control Panel\Desktop' -Name ScreenSaveActive -Value '0'
    Write-Host 'Bildschirmschoner fuer den aktuellen Benutzer aus.'
} catch { Write-Host "Hinweis: Bildschirmschoner nicht geaendert ($($_.Exception.Message))" }

# --- 5. Kiosk (optional) -----------------------------------------------------
if ($Kiosk) {
    Schritt "Kiosk-Aufgabe '$TaskKiosk' anlegen"
    $kArg = '-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + $kioskPs + '" -Port ' + $Port
    $kAkt = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument $kArg -WorkingDirectory $projekt
    # Priority 4 = hoeher als der Standard (7); Trigger ohne Verzoegerung, damit das schwarze Fenster sofort erscheint
    $kSet = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
        -ExecutionTimeLimit (New-TimeSpan -Seconds 0) -MultipleInstances IgnoreNew -Priority 4
    if ($Benutzer) {
        $kTrig = New-ScheduledTaskTrigger -AtLogOn -User $Benutzer
        $kPrinz = New-ScheduledTaskPrincipal -UserId $Benutzer -LogonType Interactive
    } else {
        $kTrig = New-ScheduledTaskTrigger -AtLogOn
        $kPrinz = New-ScheduledTaskPrincipal -GroupId 'S-1-5-32-545' -RunLevel Limited   # Gruppe "Benutzer"
    }
    Register-ScheduledTask -TaskName $TaskKiosk -Action $kAkt -Trigger $kTrig -Settings $kSet -Principal $kPrinz `
        -Description 'Oeffnet das Dashboard im Vollbild (Kiosk) nach der Anmeldung' -Force | Out-Null
    Write-Host "Aufgabe '$TaskKiosk' ist eingerichtet: Beim Anmelden startet der Browser im Vollbild auf http://localhost:$Port/tv"
    Write-Host 'Vollbild verlassen: Esc, Alt+F4 oder Knopf "Vollbild beenden" oben rechts (Maus bewegen).'
    # Verknuepfung auf dem Desktop aller Benutzer zum erneuten Oeffnen des Vollbilds
    try {
        $lnk = Join-Path ([Environment]::GetFolderPath('CommonDesktopDirectory')) 'Fernseher-Vollbild starten.lnk'
        $sc = (New-Object -ComObject WScript.Shell).CreateShortcut($lnk)
        $sc.TargetPath = 'powershell.exe'
        $sc.Arguments = $kArg
        $sc.WorkingDirectory = $projekt
        $sc.WindowStyle = 7
        $sc.Description = 'Oeffnet das Projektwerk im Vollbild'
        $sc.Save()
        Write-Host "Desktop-Verknuepfung angelegt: $lnk"
    } catch { Write-Host 'Hinweis: Desktop-Verknuepfung konnte nicht angelegt werden.' }
}

# --- 5b. Desktop beim Start ausblenden (schwarzer Hintergrund, keine Anmelde-Animation, kein Server-Manager) ---
if ($Kiosk) {
    Schritt 'Anmeldung ohne sichtbaren Desktop vorbereiten'
    $sicherung = Join-Path $env:ProgramData 'Projektwerk\desktop-vorher.json'
    New-Item -ItemType Directory -Force -Path (Split-Path $sicherung) | Out-Null

    # Registry-Hive des Kiosk-Benutzers (HKEY_USERS\<SID>); der Hive ist nur geladen, wenn der Benutzer angemeldet ist
    $sid = $null
    try {
        $kb = if ($Benutzer) { $Benutzer } else { $env:USERNAME }
        if ($kb -notmatch '\\') { $kb = "$env:COMPUTERNAME\$kb" }
        $sid = (New-Object Security.Principal.NTAccount($kb)).Translate([Security.Principal.SecurityIdentifier]).Value
    } catch { Write-Host "Hinweis: Benutzer-SID nicht ermittelt ($($_.Exception.Message))" }
    $hive = $null
    if ($sid -and (Test-Path "Registry::HKEY_USERS\$sid")) { $hive = "Registry::HKEY_USERS\$sid" }

    # Nur beim ersten Mal sichern, damit ein erneuter Lauf die echten Originalwerte nicht ueberschreibt
    $alt = $null
    if (Test-Path $sicherung) { try { $alt = Get-Content $sicherung -Raw | ConvertFrom-Json } catch { $alt = $null } }

    $eintraege = @()
    if ($hive) {
        $eintraege += @{ Pfad = "$hive\Control Panel\Desktop"; Name = 'Wallpaper'; Wert = ''; Typ = 'String' }
        $eintraege += @{ Pfad = "$hive\Control Panel\Colors"; Name = 'Background'; Wert = '0 0 0'; Typ = 'String' }
        $eintraege += @{ Pfad = "$hive\Software\Microsoft\ServerManager"; Name = 'DoNotOpenServerManagerAtLogon'; Wert = 1; Typ = 'DWord' }
    } else {
        Write-Host 'Hinweis: Der Benutzer ist gerade nicht angemeldet - schwarzer Hintergrund/Server-Manager-Einstellung des Benutzers uebersprungen.' -ForegroundColor Yellow
        Write-Host '         Skript nach der ersten Anmeldung dieses Benutzers erneut ausfuehren, falls kurz der Desktop aufblitzt.' -ForegroundColor Yellow
    }
    $eintraege += @{ Pfad = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System'; Name = 'EnableFirstLogonAnimation'; Wert = 0; Typ = 'DWord' }

    $stServer = $null
    try { $stServer = Get-ScheduledTask -TaskPath '\Microsoft\Windows\Server Manager\' -TaskName 'ServerManager' -ErrorAction Stop } catch { }

    if (-not $alt) {
        $liste = @()
        foreach ($e in $eintraege) {
            $vorhanden = $false; $wert = $null
            try { $wert = (Get-ItemProperty -Path $e.Pfad -Name $e.Name -ErrorAction Stop).($e.Name); $vorhanden = $true } catch { }
            $liste += [pscustomobject]@{ Pfad = $e.Pfad; Name = $e.Name; Typ = $e.Typ; Vorhanden = $vorhanden; Wert = $wert }
        }
        $stAktiv = $null
        if ($stServer) { $stAktiv = [bool]($stServer.State -ne 'Disabled') }
        $json = [pscustomobject]@{ Sid = $sid; Eintraege = $liste; ServerManagerAufgabeWarAktiv = $stAktiv }
        $json | ConvertTo-Json -Depth 5 | Set-Content -Path $sicherung -Encoding UTF8
        Write-Host "Vorherige Werte gesichert: $sicherung"
    } else {
        Write-Host "Sicherung existiert bereits (bleibt unveraendert): $sicherung"
    }

    foreach ($e in $eintraege) {
        try {
            if (-not (Test-Path $e.Pfad)) { New-Item -Path $e.Pfad -Force | Out-Null }
            Set-ItemProperty -Path $e.Pfad -Name $e.Name -Value $e.Wert -Type $e.Typ
            Write-Host "Gesetzt: $($e.Name) = '$($e.Wert)'"
        } catch { Write-Host "Hinweis: $($e.Name) nicht gesetzt ($($_.Exception.Message))" }
    }

    # Server-Manager nicht bei jeder Anmeldung oeffnen (wuerde sich vor den Fernseher schieben)
    if ($stServer) {
        try { $stServer | Disable-ScheduledTask | Out-Null; Write-Host 'Server-Manager-Aufgabe deaktiviert.' }
        catch { Write-Host "Hinweis: Server-Manager-Aufgabe nicht deaktiviert ($($_.Exception.Message))" }
    } else { Write-Host 'Hinweis: Server-Manager-Aufgabe nicht gefunden.' }
}

# --- 6. Automatische Anmeldung (optional) -----------------------------------
if ($AutoLogin) {
    Schritt "Automatische Anmeldung fuer '$Benutzer'"
    Write-Host 'Hinweis: Wer den PC einschaltet, ist dann sofort als dieser Benutzer angemeldet.' -ForegroundColor Yellow
    Write-Host 'Nimm dafuer ein Konto OHNE Administratorrechte und stelle den PC an einen verschlossenen/sicheren Ort.' -ForegroundColor Yellow
    $pw2 = Read-Host "Passwort von '$Benutzer' (wird nirgends im Projekt gespeichert)" -AsSecureString
    $b2 = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($pw2)
    try { $pwKlar = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($b2) }
    finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($b2) }

    $domaene = $env:COMPUTERNAME
    if ($Benutzer -match '^(.+)\\(.+)$') { $domaene = $Matches[1]; $Benutzer = $Matches[2] }

    $autologon = $null
    foreach ($n in 'Autologon64.exe', 'Autologon.exe') {
        $p = Join-Path $PSScriptRoot $n
        if (Test-Path $p) { $autologon = $p; break }
    }
    if ($autologon) {
        Write-Host "Sysinternals Autologon gefunden ($autologon): Passwort wird verschluesselt (LSA) abgelegt."
        & $autologon $Benutzer $domaene $pwKlar /accepteula | Out-Null
        Write-Host 'Automatische Anmeldung eingerichtet.'
    } else {
        Write-Host 'WARNUNG: Autologon.exe von Sysinternals liegt nicht neben diesem Skript.' -ForegroundColor Yellow
        Write-Host 'Die Registry-Methode speichert das Passwort im KLARTEXT in der Registry (HKLM\...\Winlogon).' -ForegroundColor Yellow
        Write-Host 'Besser: https://learn.microsoft.com/sysinternals/downloads/autologon herunterladen, Autologon64.exe in den Ordner windows\ legen und dieses Skript erneut starten.' -ForegroundColor Yellow
        $ja = Read-Host 'Trotzdem Registry-Methode verwenden? (j/N)'
        if ($ja -match '^(j|y)') {
            $wl = 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon'
            Set-ItemProperty -Path $wl -Name AutoAdminLogon -Value '1'
            Set-ItemProperty -Path $wl -Name DefaultUserName -Value $Benutzer
            Set-ItemProperty -Path $wl -Name DefaultDomainName -Value $domaene
            Set-ItemProperty -Path $wl -Name DefaultPassword -Value $pwKlar
            Write-Host 'Automatische Anmeldung per Registry eingerichtet (Passwort lesbar gespeichert!).'
        } else {
            Write-Host 'Automatische Anmeldung NICHT eingerichtet.'
        }
    }
    $pwKlar = $null
}

# --- 7. Server jetzt starten -------------------------------------------------
Schritt 'Server jetzt starten'
Start-ScheduledTask -TaskName $TaskServer
Write-Host 'Aufgabe gestartet. Der erste Start baut die Oberflaeche (ca. 30 Sekunden).'
Write-Host ''
Write-Host 'Fertig. Pruefen mit:  .\status.ps1' -ForegroundColor Green
Write-Host "Logdatei:             $(Join-Path $daten 'logs\server.log')"

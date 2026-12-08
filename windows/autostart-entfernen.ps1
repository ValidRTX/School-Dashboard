#Requires -RunAsAdministrator
<#
.SYNOPSIS
  Entfernt Autostart-Aufgaben, Firewall-Regeln und die automatische Anmeldung des Projektwerks.
  Der Projektordner und die Daten bleiben unveraendert.
#>
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$aufgaben = 'Projektwerk', 'Projektwerk-Kiosk'
$regeln   = 'Projektwerk (TCP)', 'Projektwerk Ping (ICMPv4)'

Write-Host 'Folgendes wird entfernt:'
Write-Host '  - Geplante Aufgaben: Projektwerk, Projektwerk-Kiosk'
Write-Host '  - Firewall-Regeln:   Dashboard-Port und Ping'
Write-Host '  - Automatische Anmeldung (AutoAdminLogon wird ausgeschaltet)'
Write-Host '  - Desktop-Verknuepfung und Desktop-Einstellungen (Hintergrund, Anmelde-Animation, Server-Manager) werden zurueckgesetzt'
$antwort = Read-Host 'Wirklich entfernen? (j/N)'
if ($antwort -notmatch '^(j|y)') { Write-Host 'Abgebrochen.'; return }

foreach ($a in $aufgaben) {
    $t = Get-ScheduledTask -TaskName $a -ErrorAction SilentlyContinue
    if ($t) {
        Stop-ScheduledTask -TaskName $a -ErrorAction SilentlyContinue
        Unregister-ScheduledTask -TaskName $a -Confirm:$false
        Write-Host "Aufgabe entfernt: $a"
    } else { Write-Host "Aufgabe nicht vorhanden: $a" }
}

foreach ($r in $regeln) {
    $f = Get-NetFirewallRule -DisplayName $r -ErrorAction SilentlyContinue
    if ($f) { $f | Remove-NetFirewallRule; Write-Host "Firewall-Regel entfernt: $r" }
    else { Write-Host "Firewall-Regel nicht vorhanden: $r" }
}

$wl = 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon'
Set-ItemProperty -Path $wl -Name AutoAdminLogon -Value '0'
Remove-ItemProperty -Path $wl -Name DefaultPassword -ErrorAction SilentlyContinue
Write-Host 'Automatische Anmeldung ausgeschaltet (AutoAdminLogon=0, gespeichertes Registry-Passwort geloescht).'
Write-Host 'Hinweis: Hat Sysinternals Autologon ein Passwort im LSA gespeichert, wird es mit AutoAdminLogon=0 nicht mehr benutzt.'

# Desktop-Einstellungen zuruecksetzen (aus der Sicherung von autostart-einrichten.ps1)
$sicherung = Join-Path $env:ProgramData 'Projektwerk\desktop-vorher.json'
if (Test-Path $sicherung) {
    try {
        $j = Get-Content $sicherung -Raw | ConvertFrom-Json
        foreach ($e in @($j.Eintraege)) {
            try {
                if ($e.Vorhanden) {
                    if (-not (Test-Path $e.Pfad)) { New-Item -Path $e.Pfad -Force | Out-Null }
                    Set-ItemProperty -Path $e.Pfad -Name $e.Name -Value $e.Wert -Type $e.Typ
                } else {
                    Remove-ItemProperty -Path $e.Pfad -Name $e.Name -ErrorAction SilentlyContinue
                }
                Write-Host "Zurueckgesetzt: $($e.Name)"
            } catch { Write-Host "Hinweis: $($e.Name) nicht zurueckgesetzt ($($_.Exception.Message))" }
        }
        if ($j.ServerManagerAufgabeWarAktiv) {
            try {
                Get-ScheduledTask -TaskPath '\Microsoft\Windows\Server Manager\' -TaskName 'ServerManager' -ErrorAction Stop | Enable-ScheduledTask | Out-Null
                Write-Host 'Server-Manager-Aufgabe wieder aktiviert.'
            } catch { Write-Host 'Hinweis: Server-Manager-Aufgabe nicht gefunden.' }
        }
        Remove-Item $sicherung -Force
    } catch { Write-Host "Hinweis: Sicherung nicht lesbar ($($_.Exception.Message)) - Desktop-Einstellungen bitte von Hand pruefen." }
} else { Write-Host 'Keine Desktop-Sicherung gefunden (nichts zurueckzusetzen).' }

$lnk = Join-Path ([Environment]::GetFolderPath('CommonDesktopDirectory')) 'Fernseher-Vollbild starten.lnk'
if (Test-Path $lnk) { Remove-Item $lnk -Force; Write-Host 'Desktop-Verknuepfung entfernt.' }
Write-Host 'Die Server-Prozesse stoppen: ggf. node.exe im Task-Manager beenden. Fertig.'

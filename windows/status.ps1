<#
.SYNOPSIS
  Zeigt, ob das Projektwerk laeuft, welche Adressen gelten und wie die Netzwerke eingestuft sind.
#>
param([int]$Port = 3000)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Continue'

Write-Host '== Geplante Aufgaben' -ForegroundColor Cyan
foreach ($n in 'Projektwerk', 'Projektwerk-Kiosk') {
    $t = Get-ScheduledTask -TaskName $n -ErrorAction SilentlyContinue
    if ($t) {
        $i = Get-ScheduledTaskInfo -TaskName $n
        Write-Host ("{0,-22} Status: {1,-10} letzter Lauf: {2}  Ergebnis: {3}" -f $n, $t.State, $i.LastRunTime, $i.LastTaskResult)
    } else { Write-Host ("{0,-22} nicht eingerichtet" -f $n) }
}

Write-Host ''
Write-Host "== Port $Port" -ForegroundColor Cyan
$l = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
if ($l) {
    $pid1 = @($l)[0].OwningProcess
    $p = Get-Process -Id $pid1 -ErrorAction SilentlyContinue
    $pn = 'unbekannt'; if ($p) { $pn = $p.ProcessName }
    Write-Host "Port $Port lauscht (Prozess: $pn, PID $pid1)" -ForegroundColor Green
    try {
        $r = Invoke-WebRequest -Uri "http://localhost:$Port/api/auth/status" -UseBasicParsing -TimeoutSec 5
        Write-Host "Server antwortet: HTTP $($r.StatusCode) $($r.Content)" -ForegroundColor Green
    } catch { Write-Host "Server antwortet nicht richtig: $($_.Exception.Message)" -ForegroundColor Yellow }
} else {
    Write-Host "Port $Port lauscht NICHT. Server laeuft nicht (Log pruefen)." -ForegroundColor Red
}

Write-Host ''
Write-Host '== Adressen (im Netzwerk oeffnen)' -ForegroundColor Cyan
$ips = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
    Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' }
foreach ($ip in $ips) {
    Write-Host ("Adapter {0}: {1}/{2}" -f $ip.InterfaceAlias, $ip.IPAddress, $ip.PrefixLength)
    Write-Host "   http://$($ip.IPAddress):$Port/tv      (Fernseher)"
    Write-Host "   http://$($ip.IPAddress):$Port/lehrer  (Lehrkraft)"
    Write-Host "   http://$($ip.IPAddress):$Port/upload  (Abgabe)"
}
if (-not $ips) { Write-Host 'Keine IPv4-Adresse gefunden (Netzwerkkabel?).' -ForegroundColor Yellow }

Write-Host ''
Write-Host '== Netzwerkprofil je Adapter' -ForegroundColor Cyan
Get-NetConnectionProfile -ErrorAction SilentlyContinue |
    ForEach-Object { Write-Host ("{0,-20} {1,-22} {2}" -f $_.InterfaceAlias, $_.NetworkCategory, $_.Name) }
Write-Host '(Public = strengste Firewall. Die Dashboard-Regeln gelten trotzdem in allen Profilen.)'

Write-Host ''
Write-Host '== Firewall-Regeln' -ForegroundColor Cyan
foreach ($r in 'Projektwerk (TCP)', 'Projektwerk Ping (ICMPv4)') {
    $f = Get-NetFirewallRule -DisplayName $r -ErrorAction SilentlyContinue
    if ($f) { Write-Host ("{0}: aktiv={1}" -f $r, $f.Enabled) } else { Write-Host "${r}: FEHLT" -ForegroundColor Red }
}
Write-Host ''
$proj = Split-Path $PSScriptRoot -Parent
if (Test-Path (Join-Path $proj '..\LIESMICH-ZUERST.txt')) { $log = Join-Path $proj '..\daten\logs\server.log' } else { $log = Join-Path $proj 'data\logs\server.log' }
Write-Host "Log: $([IO.Path]::GetFullPath($log))"

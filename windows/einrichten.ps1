<#
.SYNOPSIS
  Einmalige Einrichtung des Projektwerks auf dem Mini-PC (Windows Server 2022).
  1. Node.js pruefen (fehlt es, wird die LTS-Version von nodejs.org installiert)
  2. Pakete installieren (npm ci) und die Oberflaeche bauen
  3. Autostart: Server beim Einschalten, automatische Anmeldung, Fernseher im Vollbild, Firewall
  Aufruf ueber "1 - Einrichten (einmalig).cmd". Fragt selbst nach Administratorrechten.
#>
param([int]$Port = 3000)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

# Als Administrator neu starten, falls noetig
$admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $admin) {
    Start-Process powershell.exe -Verb RunAs -ArgumentList @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$PSCommandPath`"", '-Port', $Port)
    exit
}

$projekt = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
function Schritt([string]$t) { Write-Host ''; Write-Host "== $t" -ForegroundColor Cyan }

try {
    Schritt 'Node.js'
    if (-not (Get-Command node.exe -ErrorAction SilentlyContinue)) {
        Write-Host 'Node.js fehlt. Die LTS-Version wird von nodejs.org geladen und installiert (Internet noetig) ...'
        [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
        $idx = Invoke-RestMethod 'https://nodejs.org/dist/index.json'
        $v = ($idx | Where-Object { $_.lts -and ($_.files -contains 'win-x64-msi') } | Select-Object -First 1).version
        $msi = Join-Path $env:TEMP "node-$v-x64.msi"
        Invoke-WebRequest "https://nodejs.org/dist/$v/node-$v-x64.msi" -OutFile $msi -UseBasicParsing
        $p = Start-Process msiexec.exe -ArgumentList @('/i', "`"$msi`"", '/qn', '/norestart') -Wait -PassThru
        if ($p.ExitCode -ne 0) { throw "Installation von Node.js fehlgeschlagen (Code $($p.ExitCode))." }
        $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
    }
    Write-Host ("Node.js " + (& node.exe -v))

    # Bei einem Update laeuft der Server noch und sperrt Dateien in node_modules (better-sqlite3)
    Schritt 'Laufenden Server anhalten (falls vorhanden)'
    Stop-ScheduledTask -TaskName 'Projektwerk' -ErrorAction SilentlyContinue
    Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -like "*$projekt*" -or $_.CommandLine -like '*scripts\start.mjs*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
    Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }
    Start-Sleep -Seconds 2

    Schritt 'Pakete installieren (1 bis 3 Minuten)'
    Set-Location $projekt
    $ErrorActionPreference = 'Continue'
    & npm.cmd ci --no-audit --no-fund
    if ($LASTEXITCODE -ne 0) { throw 'npm ci ist fehlgeschlagen. Internetverbindung pruefen und erneut starten.' }

    Schritt 'Oberflaeche bauen'
    & node.exe (Join-Path $projekt 'node_modules\vite\bin\vite.js') build
    if ($LASTEXITCODE -ne 0) { throw 'Bauen der Oberflaeche ist fehlgeschlagen.' }
    $ErrorActionPreference = 'Stop'

    Schritt 'Autostart, automatische Anmeldung, Fernseher, Firewall'
    & (Join-Path $PSScriptRoot 'autostart-einrichten.ps1') -Port $Port

    Schritt 'Status'
    Start-Sleep -Seconds 8
    & (Join-Path $PSScriptRoot 'status.ps1') -Port $Port
    Write-Host ''
    Write-Host 'Fertig. Zum Pruefen den PC neu starten: Nach etwa einer Minute steht das Dashboard im Vollbild.' -ForegroundColor Green
} catch {
    Write-Host ''
    Write-Host ('FEHLER: ' + $_.Exception.Message) -ForegroundColor Red
}
Read-Host 'Enter zum Schliessen'

# Startet Chrome (sonst Edge) im Vollbild auf der /tv-Seite, sobald der Server antwortet.
# Wird von der Aufgabe "Projektwerk-Kiosk" bei der Anmeldung aufgerufen (oder ueber die Desktop-Verknuepfung).
# Ablauf: sofort schwarzes Vollbildfenster auf allen Bildschirmen (kein Desktop sichtbar) -> auf den Server warten
#         -> Browser starten -> warten bis das Browserfenster da ist -> schwarzes Fenster schliessen.
# Notausgang: Esc auf dem schwarzen Fenster oder spaetestens nach dem Timeout erscheint wieder der normale Desktop.
param([int]$Port = 3000)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$basis = "http://localhost:$Port"
$serverTimeoutSek  = 90   # so lange auf den Server warten
$fensterTimeoutSek = 30   # so lange auf das Browserfenster warten

# --- Schwarzes Vollbildfenster auf allen Bildschirmen ------------------------
$script:schwarz = @()
$script:abbruch = $false
try {
    Add-Type -AssemblyName System.Windows.Forms
    Add-Type -AssemblyName System.Drawing
    $erster = $true
    foreach ($s in [System.Windows.Forms.Screen]::AllScreens) {
        $f = New-Object System.Windows.Forms.Form
        $f.FormBorderStyle = [System.Windows.Forms.FormBorderStyle]::None
        $f.StartPosition = [System.Windows.Forms.FormStartPosition]::Manual
        $f.Bounds = $s.Bounds
        $f.BackColor = [System.Drawing.Color]::Black
        $f.TopMost = $true
        $f.ShowInTaskbar = $false
        $f.KeyPreview = $true
        $f.Add_KeyDown({ if ($_.KeyCode -eq 'Escape') { $script:abbruch = $true } })
        if ($erster) {
            $l = New-Object System.Windows.Forms.Label
            $l.Text = 'Dashboard startet ...'
            $l.ForeColor = [System.Drawing.Color]::FromArgb(90, 90, 90)
            $l.BackColor = [System.Drawing.Color]::Black
            $l.Font = New-Object System.Drawing.Font('Segoe UI', 14)
            $l.AutoSize = $false
            $l.Dock = [System.Windows.Forms.DockStyle]::Bottom
            $l.Height = 70
            $l.TextAlign = [System.Drawing.ContentAlignment]::MiddleCenter
            $f.Controls.Add($l)
            $erster = $false
        }
        $f.Show()
        $script:schwarz += $f
    }
    [System.Windows.Forms.Cursor]::Hide()
    [System.Windows.Forms.Application]::DoEvents()
} catch {
    Write-Host "Schwarzes Fenster nicht moeglich: $($_.Exception.Message)"
}

function Pumpen([int]$ms) {
    # wartet $ms Millisekunden und haelt dabei die Fenster am Leben
    $ende = [DateTime]::UtcNow.AddMilliseconds($ms)
    do {
        try { [System.Windows.Forms.Application]::DoEvents() } catch { }
        Start-Sleep -Milliseconds 50
    } while ([DateTime]::UtcNow -lt $ende)
}

function ServerDa {
    # Direkt an 127.0.0.1, ohne Proxy (Invoke-WebRequest haengt hier an der Proxy-Erkennung)
    try {
        $req = [System.Net.HttpWebRequest]::Create("http://127.0.0.1:$Port/api/auth/status")
        $req.Proxy = $null
        $req.Timeout = 2000
        $req.ReadWriteTimeout = 2000
        $resp = $req.GetResponse()
        $ok = ([int]$resp.StatusCode -eq 200)
        $resp.Close()
        return $ok
    } catch { return $false }
}

function SchwarzSchliessen {
    try { [System.Windows.Forms.Cursor]::Show() } catch { }
    foreach ($f in $script:schwarz) {
        try { $f.Close(); $f.Dispose() } catch { }
    }
    $script:schwarz = @()
}

try {
    # --- Auf den Server warten ----------------------------------------------
    $bereit = $false
    $start = [DateTime]::UtcNow
    while (-not $script:abbruch -and (([DateTime]::UtcNow - $start).TotalSeconds -lt $serverTimeoutSek)) {
        if (ServerDa) { $bereit = $true; break }
        Pumpen 1000
    }
    if ($script:abbruch) {
        Write-Host "Mit Esc abgebrochen - zeige den Desktop."
        SchwarzSchliessen
        exit 1
    }
    if (-not $bereit) { Write-Host "Server antwortet nicht nach $serverTimeoutSek s - starte den Browser trotzdem." }

    # --- Browser suchen ------------------------------------------------------
    $kandidaten = @(
        "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
        "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
        "$env:LocalAppData\Google\Chrome\Application\chrome.exe",
        "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
        "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe"
    )
    $browser = $null
    foreach ($k in $kandidaten) { if ($k -and (Test-Path $k)) { $browser = $k; break } }
    if (-not $browser) { throw 'Weder Chrome noch Edge gefunden.' }
    $prozessName = [IO.Path]::GetFileNameWithoutExtension($browser)

    # Eigenes Profil, damit "Sitzung wiederherstellen"-Hinweise und Fremdfenster nicht stoeren
    $profil = Join-Path $env:LocalAppData 'Projektwerk-Kiosk-Profil'
    $chromeArgs = @(
        '--kiosk', "$basis/tv",
        "--user-data-dir=$profil",
        '--no-first-run', '--noerrdialogs',
        '--disable-session-crashed-bubble', '--disable-infobars', '--hide-crash-restore-bubble',
        '--autoplay-policy=no-user-gesture-required',
        '--default-background-color=000000',
        '--disable-features=Translate,TranslateUI', '--lang=de'
    )
    Start-Process -FilePath $browser -ArgumentList $chromeArgs

    # --- Warten, bis das Kiosk-Fenster existiert, dann schwarzes Fenster schliessen ---
    $fenster = $false
    $start = [DateTime]::UtcNow
    while (-not $script:abbruch -and (([DateTime]::UtcNow - $start).TotalSeconds -lt $fensterTimeoutSek)) {
        try {
            $pids = @(Get-CimInstance Win32_Process -Filter "Name = '$prozessName.exe'" |
                Where-Object { $_.CommandLine -and $_.CommandLine -like '*Projektwerk-Kiosk-Profil*' } |
                ForEach-Object { $_.ProcessId })
            if ($pids.Count -gt 0) {
                $mit = @(Get-Process -Name $prozessName -ErrorAction SilentlyContinue |
                    Where-Object { $pids -contains $_.Id -and $_.MainWindowHandle -ne [IntPtr]::Zero })
                if ($mit.Count -gt 0) { $fenster = $true; break }
            }
        } catch { }
        Pumpen 500
    }
    if ($fenster) { Pumpen 2000 }   # Seite in Ruhe aufbauen lassen
} finally {
    SchwarzSchliessen
}

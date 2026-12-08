# Projektwerk-Abgabe: Fusion-Add-In für das Projekt-Dashboard.
#
# 1. Befehl „Projektwerk: Abgeben“ (Dienstprogramme > Add-Ins): schickt das offene Modell als STL und F3D
#    direkt an das Dashboard (fragt beim ersten Mal nach Gruppe und PIN).
# 2. Automatik: Nach jedem Speichern eines Designs wird es als 3MF (sonst STL) in den Abgabeordner
#    der Gruppe gelegt, z. B. \\192.168.1.20\projektwerk-eingang\Gruppe 03. Das Dashboard holt es dort ab.
#    Einrichten mit „Projektwerk: Automatisch abgeben“.
#
# Einrichtung: Fusion > Dienstprogramme > Add-Ins > Skripte und Add-Ins > Reiter „Add-Ins“ > grünes „+“
# > diesen Ordner wählen > „Beim Start ausführen“ anhaken. Anleitung: LIESMICH-FUSION.txt

import json
import os
import re
import shutil
import tempfile
import threading
import time
import traceback
import urllib.error
import urllib.parse
import urllib.request

import adsk.core
import adsk.fusion

SERVER = '__SERVER__'  # wird beim Herunterladen vom Dashboard eingetragen
CONFIG = os.path.join(os.path.expanduser('~'), '.projektwerk-abgabe.json')
TIMEOUT = 60
TITEL = 'Projektwerk-Abgabe'
FREIGABE = '__FREIGABE__'  # Name der Netzwerkfreigabe, wird beim Herunterladen eingetragen (config/projektwerk.json)
if FREIGABE.startswith('__'):
    FREIGABE = 'projektwerk-eingang'

CMD_ABGABE = 'projektwerkAbgabeSenden'
CMD_AUTO = 'projektwerkAbgabeAutomatik'
EVENT_EXPORT = 'projektwerkAbgabeExportFaellig'
PANEL = 'SolidScriptsAddinsPanel'  # Dienstprogramme > Add-Ins

WARTEN_S = 6.0  # so lange nach dem letzten Speichern warten (mehrfaches Speichern = ein Export)
ABSTAND_S = 20.0  # höchstens alle 20 s ein Export pro Dokument

_handlers = []  # Fusion vergisst Handler ohne Referenz: deshalb global festhalten
_pending = {}  # Dokument-Schlüssel -> [Dokument, Zeit des letzten Speicherns]
_last_export = {}
_lock = threading.Lock()
_timer = None
_warned = False


class AbgabeFehler(Exception):
    pass


# ---------------------------------------------------------------------------
# Hilfen
# ---------------------------------------------------------------------------

def _app():
    return adsk.core.Application.get()


def log(msg):
    """Meldung im Fenster „Textbefehle“ (stört beim Arbeiten nicht)."""
    try:
        _app().log('[Projektwerk-Abgabe] ' + msg)
    except Exception:
        pass


def load_config():
    try:
        with open(CONFIG, encoding='utf-8') as f:
            return json.load(f)
    except Exception:
        return {}


def save_config(cfg):
    tmp = CONFIG + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(cfg, f, ensure_ascii=False, indent=1)
    os.replace(tmp, CONFIG)


def safe_name(name):
    name = re.sub(r'\s+v\d+$', '', name)  # Fusion hängt „v3“ an den Dokumentnamen
    return re.sub(r'[\\/:*?"<>|]+', '_', name).strip(' .') or 'Modell'


def server_host(server):
    try:
        return urllib.parse.urlparse(server).hostname or ''
    except Exception:
        return ''


def group_folder(path, nummer):
    """Pfad zum Gruppenordner. Endet der Pfad schon auf „Gruppe 03“ (oder nur „03“), bleibt er so."""
    path = path.strip().strip('"').rstrip('\\/')
    last = re.split(r'[\\/]', path)[-1] if path else ''
    if re.match(r'^(?:gruppe[\s_-]*\d{1,3}(?:\D.*)?|\d{1,3})$', last.strip(), re.I):
        return path
    return path + os.sep + 'Gruppe {:02d}'.format(nummer)  # nicht os.path.join: „D:“ + Ordner wäre relativ


# ---------------------------------------------------------------------------
# Manuelle Abgabe über das Dashboard (HTTP)
# ---------------------------------------------------------------------------

def _request(url, data=None, headers=None, method=None):
    req = urllib.request.Request(url, data=data, headers=headers or {}, method=method)
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT) as res:
            return json.loads(res.read().decode('utf-8') or '{}')
    except urllib.error.HTTPError as e:
        try:
            msg = json.loads(e.read().decode('utf-8')).get('error')
        except Exception:
            msg = None
        raise AbgabeFehler(msg or 'Fehler {} vom Dashboard.'.format(e.code))
    except (urllib.error.URLError, OSError):
        raise AbgabeFehler('Dashboard nicht erreichbar: {}\nIst der Mini-PC an und im selben Netz?'.format(url))


def find_group(server, nummer):
    """Gruppennummer (wie auf dem Fernseher) in die interne ID übersetzen."""
    for g in _request(server.rstrip('/') + '/api/gruppe'):
        if g.get('nummer') == nummer:
            return g['id']
    raise AbgabeFehler('Gruppe {} gibt es im Dashboard nicht.'.format(nummer))


def check_pin(server, gid, pin):
    _request('{}/api/gruppe/{}'.format(server.rstrip('/'), gid), headers={'X-Group-Pin': pin})


def upload(server, gid, pin, path, name):
    with open(path, 'rb') as f:
        data = f.read()
    res = _request('{}/api/gruppe/{}/files'.format(server.rstrip('/'), gid), data=data, method='POST', headers={
        'X-Group-Pin': pin, 'X-File-Name': urllib.parse.quote(name), 'Content-Type': 'application/octet-stream'})
    return res['sub']['version'], bool(res.get('duplicate'))


def ask(ui, prompt, default):
    value, cancelled = ui.inputBox(prompt, TITEL, default)
    if cancelled:
        raise KeyboardInterrupt
    return value.strip()


def abgeben():
    app = _app()
    ui = app.userInterface
    try:
        design = adsk.fusion.Design.cast(app.activeProduct)
        if not design:
            ui.messageBox('Bitte zuerst ein Fusion-Design öffnen.', TITEL)
            return
        cfg = load_config()
        server = cfg.get('server') or SERVER

        # Gruppe und PIN beim ersten Mal (oder wenn sie nicht mehr stimmen) abfragen
        for attempt in range(3):
            if not cfg.get('gid') or attempt:
                if server.startswith('__') or attempt:
                    server = ask(ui, 'Adresse des Dashboards (wie im Browser), z. B. http://192.168.1.20:3000', server if not server.startswith('__') else 'http://')
                nummer = ask(ui, 'Eure Gruppennummer (steht auf dem Fernseher):', str(cfg.get('nummer') or ''))
                pin = ask(ui, 'PIN eurer Gruppe:', '')
                if not nummer.isdigit():
                    ui.messageBox('Bitte nur die Zahl der Gruppe eingeben.', TITEL)
                    continue
                try:
                    gid = find_group(server, int(nummer))
                    check_pin(server, gid, pin)
                except AbgabeFehler as e:
                    ui.messageBox(str(e), TITEL)
                    continue
                cfg.update({'server': server, 'gid': gid, 'nummer': int(nummer), 'pin': pin})
                save_config(cfg)
            break
        else:
            return

        name = safe_name(app.activeDocument.name)
        tmp = tempfile.mkdtemp(prefix='projektwerk-')
        try:
            em = design.exportManager
            stl = os.path.join(tmp, name + '.stl')
            opts = em.createSTLExportOptions(design.rootComponent, stl)
            opts.isBinaryFormat = True
            opts.meshRefinement = adsk.fusion.MeshRefinementSettings.MeshRefinementMedium
            em.execute(opts)
            f3d = os.path.join(tmp, name + '.f3d')
            em.execute(em.createFusionArchiveExportOptions(f3d))

            lines = []
            for path in (stl, f3d):
                try:
                    version, dup = upload(cfg['server'], cfg['gid'], cfg['pin'], path, os.path.basename(path))
                except AbgabeFehler as e:
                    if 'PIN' in str(e):
                        for k in ('gid', 'pin'):
                            cfg.pop(k, None)  # beim nächsten Mal neu fragen, Ordner-Einstellung bleibt
                        save_config(cfg)
                    raise
                lines.append('{}: {}'.format(os.path.basename(path), 'unverändert' if dup else 'Version {}'.format(version)))
        finally:
            shutil.rmtree(tmp, ignore_errors=True)
        ui.messageBox('Abgegeben für Gruppe {:02d}.\n\n{}'.format(cfg['nummer'], '\n'.join(lines)), TITEL)
    except KeyboardInterrupt:
        pass
    except AbgabeFehler as e:
        ui.messageBox(str(e), TITEL)
    except Exception:
        ui.messageBox('Unerwarteter Fehler:\n{}'.format(traceback.format_exc()), TITEL)


# ---------------------------------------------------------------------------
# Automatik: beim Speichern in den Abgabeordner exportieren
# ---------------------------------------------------------------------------

def automatik_einrichten():
    ui = _app().userInterface
    try:
        cfg = load_config()
        nummer = ask(ui, 'Automatisch abgeben beim Speichern.\n\nEure Gruppennummer (steht auf dem Fernseher):', str(cfg.get('nummer') or ''))
        if not nummer.isdigit():
            ui.messageBox('Bitte nur die Zahl der Gruppe eingeben.', TITEL)
            return
        nummer = int(nummer)
        server = cfg.get('server') or SERVER
        host = '' if server.startswith('__') else server_host(server)
        if cfg.get('ordner'):
            basis = re.sub(r'[\\/][^\\/]*$', '', cfg['ordner'])  # bisherigen Gruppenordner abschneiden
        elif host:
            basis = '\\\\{}\\{}'.format(host, FREIGABE)
        else:
            basis = ''
        vorschlag = group_folder(basis, nummer) if basis else ''
        pfad = ask(ui, 'Abgabeordner (Netzwerkfreigabe oder Laufwerk), z. B.\n\\\\192.168.1.20\\projektwerk-eingang\\Gruppe {:02d}\n\n'
                       'Leer lassen = Automatik ausschalten.'.format(nummer), vorschlag)
        if not pfad:
            cfg.update({'auto': False, 'nummer': nummer})
            save_config(cfg)
            ui.messageBox('Automatische Abgabe ist ausgeschaltet.', TITEL)
            return
        ziel = group_folder(pfad, nummer)
        try:
            os.makedirs(ziel, exist_ok=True)
            probe = os.path.join(ziel, '.~projektwerk-test.part')
            with open(probe, 'wb') as f:
                f.write(b'ok')
            os.remove(probe)
            hinweis = 'Der Ordner ist erreichbar.'
        except OSError as e:
            hinweis = ('Achtung: Der Ordner ist gerade nicht erreichbar oder schreibgeschützt ({}).\n'
                       'Die Einstellung wird trotzdem gespeichert. Netzwerk und Freigabe prüfen.').format(e.strerror or e)
        cfg.update({'auto': True, 'ordner': ziel, 'nummer': nummer})
        save_config(cfg)
        ui.messageBox('Automatische Abgabe ist an.\n\nNach jedem Speichern landet das Modell als 3MF in:\n{}\n\n{}'.format(ziel, hinweis), TITEL)
    except KeyboardInterrupt:
        pass
    except Exception:
        ui.messageBox('Unerwarteter Fehler:\n{}'.format(traceback.format_exc()), TITEL)


def _doc_key(doc):
    try:
        if doc.dataFile:
            return doc.dataFile.id
    except Exception:
        pass
    return doc.name


def _schedule(delay):
    """Nach delay Sekunden ein Fusion-Ereignis auslösen; der Export selbst läuft im Fusion-Hauptthread."""
    global _timer
    with _lock:
        if _timer:
            _timer.cancel()
        _timer = threading.Timer(max(0.5, delay), _fire)
        _timer.daemon = True
        _timer.start()


def _fire():
    try:
        _app().fireCustomEvent(EVENT_EXPORT, '')
    except Exception:
        pass


def _replace(src, dst):
    """Atomar ersetzen. Liest das Dashboard die alte Datei gerade, kurz warten und erneut versuchen."""
    for i in range(10):
        try:
            os.replace(src, dst)
            return
        except PermissionError:
            if i == 9:
                raise
            time.sleep(0.5)


def export_document(doc):
    global _warned
    cfg = load_config()
    if not cfg.get('auto') or not cfg.get('ordner'):
        return
    if not doc or not doc.isValid:
        return
    design = adsk.fusion.Design.cast(doc.products.itemByProductType('DesignProductType'))
    if not design:
        return
    ziel = cfg['ordner']
    name = safe_name(doc.name)
    tmp = tempfile.mkdtemp(prefix='projektwerk-')
    try:
        em = design.exportManager
        out = os.path.join(tmp, name + '.3mf')
        ok = False
        try:
            opts = em.createC3MFExportOptions(design.rootComponent, out)
            opts.meshRefinement = adsk.fusion.MeshRefinementSettings.MeshRefinementHigh
            ok = em.execute(opts) and os.path.isfile(out) and os.path.getsize(out) > 0
        except Exception:
            ok = False
        if not ok:  # ältere Fusion-Version oder 3MF klappt nicht: STL
            out = os.path.join(tmp, name + '.stl')
            opts = em.createSTLExportOptions(design.rootComponent, out)
            opts.isBinaryFormat = True
            opts.meshRefinement = adsk.fusion.MeshRefinementSettings.MeshRefinementHigh
            ok = em.execute(opts) and os.path.isfile(out) and os.path.getsize(out) > 0
        if not ok:
            log('Export von „{}“ nicht möglich (keine Körper?).'.format(name))
            return
        # erst unter einem Namen kopieren, den das Dashboard ignoriert, dann in einem Schritt umbenennen
        os.makedirs(ziel, exist_ok=True)
        datei = os.path.basename(out)
        part = os.path.join(ziel, '.~projektwerk-{}.part'.format(datei))
        shutil.copyfile(out, part)
        try:
            _replace(part, os.path.join(ziel, datei))
        except Exception:
            try:
                os.remove(part)
            except OSError:
                pass
            raise
        log('{} abgelegt in {}'.format(datei, ziel))
        _warned = False
    except Exception as e:
        log('Abgabe fehlgeschlagen: {}'.format(e))
        if not _warned:  # nur einmal melden, nicht bei jedem Speichern
            _warned = True
            try:
                _app().userInterface.messageBox(
                    'Das Modell konnte nicht in den Abgabeordner gelegt werden:\n{}\n\n{}\n\n'
                    'Ist der Mini-PC an und die Freigabe erreichbar? Einstellung ändern: '
                    'Dienstprogramme > Add-Ins > „Projektwerk: Automatisch abgeben“.'.format(ziel, e), TITEL)
            except Exception:
                pass
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def _export_due():
    now = time.time()
    due = []
    wait = None
    with _lock:
        for key, (doc, t) in list(_pending.items()):
            ready_at = max(t + WARTEN_S, _last_export.get(key, 0) + ABSTAND_S)
            if now >= ready_at - 0.2:
                due.append((key, doc))
                del _pending[key]
            else:
                wait = ready_at - now if wait is None else min(wait, ready_at - now)
    for key, doc in due:
        _last_export[key] = time.time()
        try:
            export_document(doc)
        except Exception:
            log('Fehler beim Export:\n' + traceback.format_exc())
    if wait is not None:
        _schedule(wait)


# ---------------------------------------------------------------------------
# Ereignisse
# ---------------------------------------------------------------------------

class SavedHandler(adsk.core.DocumentEventHandler):
    def notify(self, args):
        try:
            cfg = load_config()
            if not cfg.get('auto') or not cfg.get('ordner'):
                return
            doc = args.document
            if not doc or not adsk.fusion.Design.cast(doc.products.itemByProductType('DesignProductType')):
                return
            with _lock:
                _pending[_doc_key(doc)] = [doc, time.time()]
            _schedule(WARTEN_S)
        except Exception:
            log('Fehler beim Speichern-Ereignis:\n' + traceback.format_exc())


class ExportHandler(adsk.core.CustomEventHandler):
    def notify(self, args):
        try:
            _export_due()
        except Exception:
            log('Fehler beim Export:\n' + traceback.format_exc())


class ExecuteHandler(adsk.core.CommandEventHandler):
    def __init__(self, fn):
        super().__init__()
        self.fn = fn

    def notify(self, args):
        try:
            self.fn()
        except Exception:
            log(traceback.format_exc())


class CreatedHandler(adsk.core.CommandCreatedEventHandler):
    def __init__(self, fn):
        super().__init__()
        self.fn = fn

    def notify(self, args):
        try:
            cmd = args.command
            cmd.isAutoExecute = True  # kein leerer Dialog, direkt ausführen
            h = ExecuteHandler(self.fn)
            cmd.execute.add(h)
            _handlers.append(h)
        except Exception:
            log(traceback.format_exc())


def _add_command(ui, panel, cmd_id, name, tooltip, fn):
    old = ui.commandDefinitions.itemById(cmd_id)
    if old:
        old.deleteMe()
    d = ui.commandDefinitions.addButtonDefinition(cmd_id, name, tooltip)
    h = CreatedHandler(fn)
    d.commandCreated.add(h)
    _handlers.append(h)
    if panel and not panel.controls.itemById(cmd_id):
        panel.controls.addCommand(d)


def run(context):
    app = _app()
    ui = app.userInterface
    try:
        panel = ui.allToolbarPanels.itemById(PANEL)
        _add_command(ui, panel, CMD_ABGABE, 'Projektwerk: Abgeben',
                     'Schickt das offene Modell (STL und F3D) an das Projekt-Dashboard.', abgeben)
        _add_command(ui, panel, CMD_AUTO, 'Projektwerk: Automatisch abgeben',
                     'Gruppe und Abgabeordner einstellen. Danach wird das Modell bei jedem Speichern als 3MF in den Ordner gelegt.',
                     automatik_einrichten)

        ev = app.registerCustomEvent(EVENT_EXPORT)
        h = ExportHandler()
        ev.add(h)
        _handlers.append(h)

        s = SavedHandler()
        app.documentSaved.add(s)
        _handlers.append(s)

        startup = bool(context and context.get('IsApplicationStartup'))
        cfg = load_config()
        if cfg.get('auto') and cfg.get('ordner'):
            log('Automatische Abgabe an: {}'.format(cfg['ordner']))
        elif not startup:
            ui.messageBox('Projektwerk-Abgabe ist aktiv.\n\nEinmal einrichten: Dienstprogramme > Add-Ins > „Projektwerk: Automatisch abgeben“.\n'
                          'Danach landet das Modell bei jedem Speichern auf dem Dashboard.', TITEL)
    except Exception:
        try:
            ui.messageBox('Projektwerk-Abgabe konnte nicht starten:\n{}'.format(traceback.format_exc()), TITEL)
        except Exception:
            pass


def stop(context):
    global _timer
    try:
        app = _app()
        ui = app.userInterface
        with _lock:
            if _timer:
                _timer.cancel()
                _timer = None
            _pending.clear()
        for h in _handlers:
            if isinstance(h, SavedHandler):
                try:
                    app.documentSaved.remove(h)
                except Exception:
                    pass
        try:
            app.unregisterCustomEvent(EVENT_EXPORT)
        except Exception:
            pass
        panel = ui.allToolbarPanels.itemById(PANEL)
        for cmd_id in (CMD_ABGABE, CMD_AUTO):
            try:
                c = panel.controls.itemById(cmd_id) if panel else None
                if c:
                    c.deleteMe()
                d = ui.commandDefinitions.itemById(cmd_id)
                if d:
                    d.deleteMe()
            except Exception:
                pass
        _handlers.clear()
    except Exception:
        pass

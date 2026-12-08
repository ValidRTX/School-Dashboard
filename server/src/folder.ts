import fs from 'node:fs';
import path from 'node:path';
import { db, DATA_DIR, getSetting, setSetting } from './db.js';
import { storeUpload, typeOf } from './files.js';
import type { FolderSettings, FolderStatus } from '../../shared/types.js';

/**
 * Abgabeordner: Je Gruppe ein Unterordner „Gruppe 01“ usw. Neue oder geänderte Dateien darin werden
 * automatisch als Abgabe übernommen. Der Ordner kann im Schulnetz freigegeben werden.
 * Es wird abgefragt (alle 5 s) statt fs.watch, weil das auf Netzfreigaben unter Windows unzuverlässig ist.
 * Wird eine Datei mit gleichem Namen überschrieben (z. B. vom Fusion-Add-In bei jedem Speichern), entsteht
 * eine neue Version, sobald Größe und Änderungszeit zwei Durchläufe lang gleich bleiben.
 * Dateien, die mit „.“ oder „~$“ beginnen, werden ignoriert (Zwischendateien beim Schreiben).
 */
export const DEFAULT_PFAD = path.join(DATA_DIR, 'eingang');
const INTERVAL_MS = 5000;
const MIN_AGE_MS = 3000; // Datei muss so lange unverändert sein (Fusion schreibt in mehreren Schritten)
const TRANSIENT = new Set(['EBUSY', 'EPERM', 'EACCES', 'ENOENT', 'EAGAIN']); // Datei gesperrt oder gerade ersetzt

export function folderSettings(): FolderSettings {
  try { return { enabled: true, pfad: DEFAULT_PFAD, ...JSON.parse(getSetting('ordner') || '{}') }; }
  catch { return { enabled: true, pfad: DEFAULT_PFAD }; }
}

export function saveFolderSettings(input: Partial<FolderSettings>) {
  const cur = folderSettings();
  const next = { ...cur };
  if (input.enabled !== undefined) next.enabled = !!input.enabled;
  if (input.pfad !== undefined) {
    const p = String(input.pfad).trim() || DEFAULT_PFAD;
    if (!path.isAbsolute(p)) throw new Error('Bitte einen vollständigen Pfad angeben, z. B. D:\\Projektwerk-Abgabe.');
    try { fs.mkdirSync(p, { recursive: true }); } catch { throw new Error('Der Ordner kann nicht angelegt werden. Pfad und Rechte prüfen.'); }
    next.pfad = path.resolve(p);
  }
  setSetting('ordner', JSON.stringify(next));
  pending.clear();
}

const nr = (n: number) => String(n).padStart(2, '0');
const pending = new Map<string, { size: number; mtime: number }>();
const status: Omit<FolderStatus, keyof FolderSettings> = { lastScan: null, error: null, recent: [] };
export const folderStatus = (): FolderStatus => ({ ...folderSettings(), ...status });

function log(datei: string, gruppe: number, ok: boolean, meldung: string) {
  status.recent.unshift({ datei, gruppe, ok, meldung, zeit: new Date().toISOString() });
  status.recent.length = Math.min(status.recent.length, 20);
}

/** Unterordner für alle Gruppen anlegen, damit Schüler wissen, wohin. */
function ensureGroupFolders(root: string, groups: { nummer: number }[], existing: string[]) {
  for (const g of groups) {
    if (existing.some((d) => groupNumber(d) === g.nummer)) continue;
    try { fs.mkdirSync(path.join(root, `Gruppe ${nr(g.nummer)}`)); } catch { /* egal */ }
  }
}

/** „Gruppe 03“, „03“, „gruppe3“ → 3 */
export function groupNumber(dirName: string): number | null {
  const m = /^(?:gruppe[\s_-]*)?0*(\d{1,3})(?:\D.*)?$/i.exec(dirName.trim());
  return m ? Number(m[1]) : null;
}

let running = false;
export async function scanFolder(onChange: () => void, now = Date.now()) {
  const cfg = folderSettings();
  if (!cfg.enabled || running) return;
  running = true;
  let changed = false;
  try {
    fs.mkdirSync(cfg.pfad, { recursive: true });
    const groups = db.prepare('SELECT id, nummer FROM groups').all() as { id: number; nummer: number }[];
    const dirs = fs.readdirSync(cfg.pfad, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
    ensureGroupFolders(cfg.pfad, groups, dirs);
    const seen = db.prepare('SELECT groesse, mtime_ms FROM folder_seen WHERE pfad = ?');
    const mark = db.prepare('INSERT INTO folder_seen (pfad, groesse, mtime_ms, submission_id) VALUES (?, ?, ?, ?) ON CONFLICT(pfad) DO UPDATE SET groesse = excluded.groesse, mtime_ms = excluded.mtime_ms, submission_id = excluded.submission_id');

    for (const dir of dirs) {
      const num = groupNumber(dir);
      const g = num !== null ? groups.find((x) => x.nummer === num) : undefined;
      if (!g) continue;
      for (const e of fs.readdirSync(path.join(cfg.pfad, dir), { withFileTypes: true })) {
        if (!e.isFile() || e.name.startsWith('.') || e.name.startsWith('~$') || !typeOf(e.name)) continue;
        const full = path.join(cfg.pfad, dir, e.name);
        let st: fs.Stats;
        try { st = fs.statSync(full); } catch { continue; }
        const key = path.relative(cfg.pfad, full);
        const prev = seen.get(key) as { groesse: number; mtime_ms: number } | undefined;
        if (prev && prev.groesse === st.size && prev.mtime_ms === Math.floor(st.mtimeMs)) continue;
        // erst übernehmen, wenn die Datei zwischen zwei Durchläufen gleich geblieben ist
        const p = pending.get(key);
        pending.set(key, { size: st.size, mtime: st.mtimeMs });
        if (!p || p.size !== st.size || p.mtime !== st.mtimeMs || now - st.mtimeMs < MIN_AGE_MS) continue;
        pending.delete(key);
        // Datei gerade gesperrt (wird unter Windows noch geschrieben oder ersetzt): beim nächsten Mal erneut versuchen
        let fd: number;
        try { fd = fs.openSync(full, 'r'); } catch (err) {
          if (TRANSIENT.has((err as NodeJS.ErrnoException).code ?? '')) continue;
          mark.run(key, st.size, Math.floor(st.mtimeMs), null);
          log(e.name, g.nummer, false, (err as Error).message);
          continue;
        }
        // zwischen stat und open ersetzt? Dann beim nächsten Durchlauf die neue Datei abwarten
        const now2 = fs.fstatSync(fd);
        if (now2.size !== st.size || now2.mtimeMs !== st.mtimeMs) { fs.closeSync(fd); continue; }
        const stream = fs.createReadStream(full, { fd });
        try {
          const { sub, duplicate } = await storeUpload(stream, g.id, e.name, 'ordner');
          mark.run(key, st.size, Math.floor(st.mtimeMs), sub.id);
          log(e.name, g.nummer, true, duplicate ? 'unverändert' : `Version ${sub.version}`);
          if (!duplicate) changed = true;
        } catch (err) {
          stream.destroy(); // Datei wieder freigeben, falls sie nicht zu Ende gelesen wurde
          mark.run(key, st.size, Math.floor(st.mtimeMs), null); // nicht endlos erneut versuchen
          log(e.name, g.nummer, false, (err as Error).message);
        }
      }
    }
    status.error = null;
  } catch (err) {
    status.error = `Abgabeordner nicht lesbar: ${(err as Error).message}`;
  } finally {
    status.lastScan = new Date().toISOString();
    running = false;
  }
  if (changed) onChange();
}

export function startFolderWatch(onChange: () => void) {
  return setInterval(() => { scanFolder(onChange).catch(() => {}); }, INTERVAL_MS);
}

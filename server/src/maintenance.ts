import fs from 'node:fs';
import path from 'node:path';
import { db, DATA_DIR, getSetting, setSetting } from './db.js';
import { computeProgress, localDate } from './progress.js';
import { checklist, journal } from './tasks.js';
import { ABGABEN, VORSCHAU, listSubmissions } from './files.js';
import { loadStudents } from './state.js';

export const BACKUPS = path.join(DATA_DIR, 'backups');
export const ARCHIV = path.join(DATA_DIR, 'archiv');
const KEEP = 14;

const stamp = (d = new Date()) => `${localDate(d)}_${String(d.getHours()).padStart(2, '0')}-${String(d.getMinutes()).padStart(2, '0')}`;

// ---------- Sicherung der Datenbank ----------

/** Sicherung der Datenbank (läuft im laufenden Betrieb, SQLite-Backup-API). Hält die letzten 14. */
export async function backupNow(label = ''): Promise<string> {
  fs.mkdirSync(BACKUPS, { recursive: true });
  const name = `projektwerk_${stamp()}${label ? `_${label}` : ''}.db`;
  await db.backup(path.join(BACKUPS, name));
  const all = listBackups();
  for (const old of all.slice(KEEP)) fs.rmSync(path.join(BACKUPS, old.name), { force: true });
  setSetting('lastBackup', new Date().toISOString());
  return name;
}

export function listBackups() {
  if (!fs.existsSync(BACKUPS)) return [];
  return fs.readdirSync(BACKUPS).filter((f) => /^projektwerk_[\w-]+\.db$/.test(f))
    .map((name) => { const st = fs.statSync(path.join(BACKUPS, name)); return { name, size: st.size, time: st.mtime.toISOString() }; })
    .sort((a, b) => b.time.localeCompare(a.time));
}

/** Einmal am Tag automatisch sichern (beim Start und dann stündlich geprüft). */
export function startDailyBackup() {
  const check = () => {
    const last = getSetting('lastBackup');
    if (!last || localDate(new Date(last)) !== localDate()) backupNow().catch((e) => console.error('Sicherung fehlgeschlagen:', e.message));
  };
  check();
  return setInterval(check, 60 * 60 * 1000);
}

// ---------- Export ----------

/** CSV für Excel: Semikolon, UTF-8 mit BOM, Formeln entschärft. */
export function toCsv(rows: (string | number | null)[][]): string {
  const cell = (v: string | number | null) => {
    let s = v === null ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // keine Formeln aus Schülertexten
    return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return '﻿' + rows.map((r) => r.map(cell).join(';')).join('\r\n') + '\r\n';
}

function memberNames() {
  const names = new Map(loadStudents().map((s) => [s.id, s.anzeigename]));
  const m = new Map<number, string>();
  for (const r of db.prepare('SELECT group_id, student_id FROM group_members ORDER BY position, rowid').all() as { group_id: number; student_id: number }[]) {
    m.set(r.group_id, [m.get(r.group_id), names.get(r.student_id)].filter(Boolean).join(' & '));
  }
  return m;
}

const de = (n: number) => n.toLocaleString('de-DE', { maximumFractionDigits: 1 });
const dt = (iso: string | null) => (iso ? new Date(iso).toLocaleString('de-DE') : '');

export function overviewCsv(): string {
  const { byGroup } = computeProgress();
  const names = memberNames();
  const groups = db.prepare('SELECT g.id, g.nummer, p.name AS projekt FROM groups g LEFT JOIN projects p ON p.id = g.project_id ORDER BY g.nummer').all() as { id: number; nummer: number; projekt: string | null }[];
  const rows: (string | number | null)[][] = [['Gruppe', 'Mitglieder', 'Projekt', 'Fortschritt %', 'Zur Prüfung %', 'Bonuspunkte', 'Status', 'Meilensteine erreicht', 'Letzte Abgabe', 'Dateien']];
  for (const g of groups) {
    const p = byGroup.get(g.id);
    rows.push([g.nummer, names.get(g.id) ?? '', g.projekt, p ? de(p.percent) : '', p ? de(p.pendingPercent) : '', p?.bonusPoints ?? '', p?.status ?? '',
      p ? `${p.milestones.filter((m) => m.reached).length}/${p.milestones.length}` : '', dt(p?.lastSubmissionAt ?? null), listSubmissions(g.id).length]);
  }
  return toCsv(rows);
}

export function tasksCsv(): string {
  const names = memberNames();
  const rows: (string | number | null)[][] = [['Gruppe', 'Mitglieder', 'Projekt', 'Meilenstein', 'Aufgabe', 'Punkte', 'Bonus', 'Status', 'Kommentar der Lehrkraft', 'Geändert']];
  for (const { id } of db.prepare('SELECT id FROM groups ORDER BY nummer').all() as { id: number }[]) {
    const c = checklist(id);
    for (const m of c.milestones) for (const t of m.tasks) {
      rows.push([c.nummer, names.get(id) ?? '', c.projectName, m.titel, t.titel, t.punkte, t.bonus ? 'ja' : 'nein', t.status, t.kommentar, dt(t.updatedAt)]);
    }
  }
  return toCsv(rows);
}

// ---------- Archiv ----------

/** Vollständiger Stand als JSON (für das Archiv und zum Nachlesen). */
export function snapshot() {
  const { byGroup, stats } = computeProgress();
  const names = memberNames();
  const groups = (db.prepare('SELECT id FROM groups ORDER BY nummer').all() as { id: number }[]).map(({ id }) => ({
    ...checklist(id), mitglieder: names.get(id) ?? '', fortschritt: byGroup.get(id) ?? null, dateien: listSubmissions(id), tagebuch: journal(id),
  }));
  return { erstellt: new Date().toISOString(), schule: getSetting('schulname'), klasse: getSetting('klasse'), statistik: stats, gruppen: groups };
}

export function listArchives() {
  if (!fs.existsSync(ARCHIV)) return [];
  return fs.readdirSync(ARCHIV, { withFileTypes: true }).filter((d) => d.isDirectory())
    .map((d) => ({ name: d.name, hasFiles: fs.existsSync(path.join(ARCHIV, d.name, 'abgaben')) }))
    .sort((a, b) => b.name.localeCompare(a.name));
}

/**
 * Projekt abschließen: Stand und Dateien ins Archiv, dann zurücksetzen.
 * „fortschritt“: Aufgabenstatus, Abgaben, Tagebuch, Hilfe, Verlauf. „alles“: zusätzlich Schüler und Gruppen.
 */
export async function archiveAndReset(titel: string, scope: 'keiner' | 'fortschritt' | 'alles') {
  const safe = titel.replace(/[^\p{L}\p{N} _-]+/gu, '').trim().slice(0, 60) || 'Projekt';
  const dir = path.join(ARCHIV, `${stamp()}_${safe}`);
  if (fs.existsSync(dir)) throw new Error('Ein Archiv mit diesem Namen gibt es schon.');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'stand.json'), JSON.stringify(snapshot(), null, 2));
  fs.writeFileSync(path.join(dir, 'uebersicht.csv'), overviewCsv());
  fs.writeFileSync(path.join(dir, 'aufgaben.csv'), tasksCsv());
  await db.backup(path.join(dir, 'projektwerk.db'));
  if (scope === 'keiner') return path.basename(dir);
  // Dateien verschieben statt löschen: bleiben im Archivordner erhalten.
  // folder_seen bleibt, damit alte Dateien im Abgabeordner nicht erneut übernommen werden.
  if (fs.existsSync(ABGABEN)) fs.renameSync(ABGABEN, path.join(dir, 'abgaben'));
  if (fs.existsSync(VORSCHAU)) fs.renameSync(VORSCHAU, path.join(dir, 'vorschau'));
  fs.mkdirSync(ABGABEN, { recursive: true });
  fs.mkdirSync(VORSCHAU, { recursive: true });
  db.transaction(() => {
    for (const t of ['task_status', 'task_events', 'help_requests', 'submissions', 'journal', 'progress_snapshots']) db.prepare(`DELETE FROM ${t}`).run();
    if (scope === 'alles') { db.prepare('DELETE FROM groups').run(); db.prepare('DELETE FROM students').run(); }
  })();
  return path.basename(dir);
}

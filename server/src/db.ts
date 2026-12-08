import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, config } from './config.js';

export { ROOT };
export const DATA_DIR = process.env.PROJEKTWERK_DATA_DIR
  || (config.server.datenordner ? path.resolve(ROOT, config.server.datenordner) : path.join(ROOT, 'data'));
fs.mkdirSync(DATA_DIR, { recursive: true });

/** Musikordner für den Fernseher (lokale Dateien statt YouTube). */
export const MUSIK = path.join(DATA_DIR, 'musik');
const AUDIO = /\.(mp3|m4a|aac|ogg|oga|opus|wav|flac)$/i;
export const musicFiles = () => (fs.existsSync(MUSIK) ? fs.readdirSync(MUSIK, { withFileTypes: true }) : [])
  .filter((e) => e.isFile() && AUDIO.test(e.name)).map((e) => e.name).sort((a, b) => a.localeCompare(b, 'de'));

export const db = new Database(path.join(DATA_DIR, 'projektwerk.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// Versionierte Migrationen: neue Phasen hängen nur neue Einträge an.
const migrations: string[] = [
  /* 1: Grundmodell */ `
  CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE sessions (token TEXT PRIMARY KEY, created_at TEXT NOT NULL DEFAULT (datetime('now')));

  CREATE TABLE students (
    id INTEGER PRIMARY KEY,
    vorname TEXT NOT NULL,
    initial TEXT NOT NULL DEFAULT '',
    is_test INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE projects (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    beschreibung TEXT NOT NULL DEFAULT '',
    is_template INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE milestones (
    id INTEGER PRIMARY KEY,
    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    titel TEXT NOT NULL,
    gewicht REAL NOT NULL DEFAULT 0,
    position INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE tasks (
    id INTEGER PRIMARY KEY,
    milestone_id INTEGER NOT NULL REFERENCES milestones(id) ON DELETE CASCADE,
    titel TEXT NOT NULL,
    beschreibung TEXT NOT NULL DEFAULT '',
    punkte REAL NOT NULL DEFAULT 1,
    bonus INTEGER NOT NULL DEFAULT 0,
    position INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE groups (
    id INTEGER PRIMARY KEY,
    nummer INTEGER NOT NULL UNIQUE,
    name TEXT NOT NULL,
    farbe TEXT NOT NULL,
    symbol TEXT NOT NULL,
    pin TEXT NOT NULL,
    project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL,
    is_test INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE group_members (
    group_id INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    student_id INTEGER NOT NULL UNIQUE REFERENCES students(id) ON DELETE CASCADE,
    position INTEGER NOT NULL DEFAULT 0
  );

  -- Status je Gruppe und Aufgabe (Phase 3)
  CREATE TABLE task_status (
    group_id INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'offen', -- offen | aktuell | zur_pruefung | bestaetigt | zurueckgegeben
    kommentar_lehrer TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (group_id, task_id)
  );
  CREATE TABLE task_events (
    id INTEGER PRIMARY KEY,
    group_id INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
    status TEXT NOT NULL,
    kommentar TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  `,
  /* 2: Hilfe, Verlauf, Abgaben */ `
  CREATE TABLE help_requests (
    id INTEGER PRIMARY KEY,
    group_id INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    resolved_at TEXT
  );
  CREATE TABLE progress_snapshots (
    date TEXT PRIMARY KEY, -- YYYY-MM-DD (lokal)
    value REAL NOT NULL,
    is_test INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE submissions (
    id INTEGER PRIMARY KEY,
    group_id INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    version INTEGER NOT NULL,
    dateiname TEXT NOT NULL,
    typ TEXT NOT NULL,
    sha256 TEXT NOT NULL,
    groesse INTEGER NOT NULL,
    pfad TEXT NOT NULL,
    vorschau TEXT,
    metadaten TEXT,
    quelle TEXT NOT NULL DEFAULT 'upload',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX idx_task_events_created ON task_events(created_at);
  `,
  /* 3: Abgabeordner */ `
  CREATE TABLE folder_seen (
    pfad TEXT PRIMARY KEY,
    groesse INTEGER NOT NULL,
    mtime_ms INTEGER NOT NULL,
    submission_id INTEGER
  );
  `,
  /* 4: Projekttagebuch der Gruppen */ `
  CREATE TABLE journal (
    id INTEGER PRIMARY KEY,
    group_id INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    text TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX idx_journal_group ON journal(group_id, created_at);
  `,
];

db.exec('CREATE TABLE IF NOT EXISTS schema_version (version INTEGER NOT NULL)');
const row = db.prepare('SELECT version FROM schema_version').get() as { version: number } | undefined;
let current = row?.version ?? 0;
if (!row) db.prepare('INSERT INTO schema_version (version) VALUES (0)').run();
for (let i = current; i < migrations.length; i++) {
  db.transaction(() => {
    db.exec(migrations[i]);
    db.prepare('UPDATE schema_version SET version = ?').run(i + 1);
  })();
  current = i + 1;
}

export function getSetting(key: string, fallback = ''): string {
  const r = db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string } | undefined;
  return r?.value ?? fallback;
}
export function setSetting(key: string, value: string) {
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value);
}

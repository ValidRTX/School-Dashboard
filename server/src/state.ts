import { db, getSetting } from './db.js';
import type { AdminState, GroupAdmin, GroupProgress, PublicState, SchoolInfo, Student, ViewMode } from '../../shared/types.js';
import { computeProgress, getTvSettings } from './progress.js';
import { timetable, untisSettings } from './untis.js';
import { reviewQueue, helpQueue } from './tasks.js';
import { latestModels } from './files.js';
import { ticker, today } from './feed.js';

interface StudentRow { id: number; vorname: string; initial: string; is_test: number; group_id: number | null }
interface GroupRow { id: number; nummer: number; name: string; farbe: string; symbol: string; pin: string; project_id: number | null; project_name: string | null; is_test: number }

/** Vornamen eindeutig machen: bei gleichen Vornamen den Anfangsbuchstaben des Nachnamens ergänzen. */
export function loadStudents(): Student[] {
  const rows = db.prepare(`
    SELECT s.id, s.vorname, s.initial, s.is_test, gm.group_id
    FROM students s LEFT JOIN group_members gm ON gm.student_id = s.id
    ORDER BY s.vorname COLLATE NOCASE, s.initial`).all() as StudentRow[];
  const count = new Map<string, number>();
  for (const r of rows) count.set(r.vorname.toLowerCase(), (count.get(r.vorname.toLowerCase()) ?? 0) + 1);
  return rows.map((r) => ({
    id: r.id,
    vorname: r.vorname,
    initial: r.initial,
    anzeigename: (count.get(r.vorname.toLowerCase()) ?? 0) > 1 && r.initial ? `${r.vorname} ${r.initial}.` : r.vorname,
    groupId: r.group_id,
    isTest: !!r.is_test,
  }));
}

function loadGroups(students: Student[], progress: Map<number, GroupProgress> = new Map()): GroupAdmin[] {
  const rows = db.prepare(`
    SELECT g.*, p.name AS project_name FROM groups g
    LEFT JOIN projects p ON p.id = g.project_id ORDER BY g.nummer`).all() as GroupRow[];
  const order = db.prepare('SELECT group_id, student_id FROM group_members ORDER BY position, rowid').all() as { group_id: number; student_id: number }[];
  const byId = new Map(students.map((s) => [s.id, s]));
  const models = latestModels();
  return rows.map((g) => ({
    id: g.id,
    nummer: g.nummer,
    name: g.name,
    farbe: g.farbe,
    symbol: g.symbol,
    pin: g.pin,
    projectId: g.project_id,
    projectName: g.project_name,
    isTest: !!g.is_test,
    progress: progress.get(g.id) ?? null,
    model: models.get(g.id) ?? null,
    members: order.filter((o) => o.group_id === g.id).map((o) => ({ id: o.student_id, anzeigename: byId.get(o.student_id)?.anzeigename ?? '?' })),
  }));
}

/** Schulname, Klasse und Untertitel für Kopfzeile und Berichte. */
export function schoolInfo(): SchoolInfo {
  return { name: getSetting('schulname'), klasse: getSetting('klasse'), untertitel: getSetting('untertitel', 'Projekt-Dashboard') };
}

export function adminState(): AdminState {
  const students = loadStudents();
  const projects = (db.prepare('SELECT id, name, beschreibung, is_template FROM projects ORDER BY id').all() as { id: number; name: string; beschreibung: string; is_template: number }[])
    .map((p) => ({ id: p.id, name: p.name, beschreibung: p.beschreibung, isTemplate: !!p.is_template }));
  return {
    viewMode: getSetting('viewMode', 'team') as ViewMode,
    schule: schoolInfo(),
    students,
    groups: loadGroups(students),
    projects,
    tv: getTvSettings(),
    untis: untisSettings(),
    review: reviewQueue(),
    help: helpQueue(),
    missingPreviews: db.prepare("SELECT id, typ FROM submissions WHERE vorschau IS NULL AND typ IN ('stl','3mf','glb','obj') ORDER BY id DESC LIMIT 20").all() as { id: number; typ: string }[],
    hasTestData: !!db.prepare('SELECT 1 FROM students WHERE is_test = 1 UNION SELECT 1 FROM groups WHERE is_test = 1').get(),
  };
}

/** Nur Daten, die auf dem Fernseher erscheinen dürfen: keine PINs, keine internen Notizen. */
export function publicState(): PublicState {
  const students = loadStudents();
  const { byGroup, stats } = computeProgress();
  const groups = loadGroups(students, byGroup).map(({ pin: _pin, isTest: _t, ...g }) => g);
  return {
    stats,
    tv: getTvSettings(),
    timetable: timetable(),
    serverTime: new Date().toISOString(),
    klasse: getSetting('klasse'),
    schule: schoolInfo(),
    viewMode: getSetting('viewMode', 'team') as ViewMode,
    groups,
    ticker: ticker(),
    heute: today(),
    einzel: students.map((s) => ({ id: s.id, anzeigename: s.anzeigename, groupId: s.groupId })),
  };
}

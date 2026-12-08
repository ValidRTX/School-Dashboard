import { db } from './db.js';
import { loadStudents } from './state.js';
import type { TickerItem, TodayGroup } from '../../shared/types.js';

/** Nur Erfolge und Abgaben, ohne Kommentare der Lehrkraft und ohne Vergleich zwischen Gruppen. */
const iso = (t: string) => t.replace(' ', 'T') + 'Z';

function namesByGroup() {
  const names = new Map(loadStudents().map((s) => [s.id, s.anzeigename]));
  const map = new Map<number, string[]>();
  for (const r of db.prepare('SELECT group_id, student_id FROM group_members ORDER BY position, rowid').all() as { group_id: number; student_id: number }[]) {
    map.set(r.group_id, [...(map.get(r.group_id) ?? []), names.get(r.student_id) ?? '?']);
  }
  return map;
}

export function ticker(limit = 12): TickerItem[] {
  const names = namesByGroup();
  const events = db.prepare(`
    SELECT e.status, e.created_at, g.id AS gid, g.nummer, t.titel, m.titel AS mtitel
    FROM task_events e JOIN groups g ON g.id = e.group_id JOIN tasks t ON t.id = e.task_id JOIN milestones m ON m.id = t.milestone_id
    WHERE e.status IN ('bestaetigt', 'meilenstein') AND e.created_at >= datetime('now', '-7 days')
    ORDER BY e.created_at DESC, e.id DESC LIMIT ?`).all(limit) as { status: string; created_at: string; gid: number; nummer: number; titel: string; mtitel: string }[];
  const subs = db.prepare(`
    SELECT s.created_at, s.dateiname, s.version, g.id AS gid, g.nummer FROM submissions s JOIN groups g ON g.id = s.group_id
    WHERE s.created_at >= datetime('now', '-7 days') ORDER BY s.created_at DESC, s.id DESC LIMIT ?`).all(limit) as { created_at: string; dateiname: string; version: number; gid: number; nummer: number }[];
  const items: TickerItem[] = [
    ...events.map((e) => ({
      kind: e.status === 'meilenstein' ? 'meilenstein' as const : 'aufgabe' as const, nummer: e.nummer, names: (names.get(e.gid) ?? []).join(' & '),
      text: e.status === 'meilenstein' ? `Meilenstein „${e.mtitel}“ geschafft` : `„${e.titel}“ bestätigt`, zeit: iso(e.created_at),
    })),
    ...subs.map((s) => ({ kind: 'abgabe' as const, nummer: s.nummer, names: (names.get(s.gid) ?? []).join(' & '), text: `${s.dateiname} abgegeben${s.version > 1 ? ` (Version ${s.version})` : ''}`, zeit: iso(s.created_at) })),
  ];
  return items.sort((a, b) => b.zeit.localeCompare(a.zeit)).slice(0, limit);
}

/** Abschlussrunde: was jede Gruppe heute geschafft hat (heute = seit Mitternacht Ortszeit). */
export function today(now = new Date()): TodayGroup[] {
  const midnight = new Date(now); midnight.setHours(0, 0, 0, 0);
  const since = midnight.toISOString().replace('T', ' ').slice(0, 19);
  const names = namesByGroup();
  const groups = db.prepare('SELECT id, nummer, farbe, project_id FROM groups ORDER BY nummer').all() as { id: number; nummer: number; farbe: string; project_id: number | null }[];
  const done = db.prepare(`SELECT DISTINCT t.id, t.titel, t.punkte, t.bonus FROM task_events e JOIN tasks t ON t.id = e.task_id
    JOIN task_status s ON s.group_id = e.group_id AND s.task_id = e.task_id
    WHERE e.group_id = ? AND e.status = 'bestaetigt' AND s.status = 'bestaetigt' AND e.created_at >= ?`);
  const files = db.prepare('SELECT DISTINCT dateiname FROM submissions WHERE group_id = ? AND created_at >= ?');
  const total = db.prepare('SELECT COALESCE(SUM(t.punkte), 0) AS p FROM tasks t JOIN milestones m ON m.id = t.milestone_id WHERE m.project_id = ? AND t.bonus = 0');
  return groups.map((g) => {
    const tasks = done.all(g.id, since) as { titel: string; punkte: number; bonus: number }[];
    const sum = g.project_id ? (total.get(g.project_id) as { p: number }).p : 0;
    return {
      nummer: g.nummer, names: (names.get(g.id) ?? []).join(' & '), farbe: g.farbe,
      tasks: tasks.map((t) => t.titel), files: (files.all(g.id, since) as { dateiname: string }[]).map((f) => f.dateiname),
      percentToday: sum ? Math.round((tasks.filter((t) => !t.bonus).reduce((a, t) => a + t.punkte, 0) / sum) * 100) : 0,
    };
  });
}

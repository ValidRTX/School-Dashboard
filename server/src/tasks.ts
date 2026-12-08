import { db } from './db.js';
import { loadStudents } from './state.js';
import type { JournalEntry, HelpItem, GroupChecklist, MilestoneDef, ProjectDetail, ReviewItem, TaskStatus } from '../../shared/types.js';

const iso = (t: string | null) => (t ? t.replace(' ', 'T') + 'Z' : null);

export function projectDetail(id: number): ProjectDetail {
  const p = db.prepare('SELECT * FROM projects WHERE id = ?').get(id) as { id: number; name: string; beschreibung: string; is_template: number } | undefined;
  if (!p) throw new Error('Projekt nicht gefunden.');
  const ms = db.prepare('SELECT * FROM milestones WHERE project_id = ? ORDER BY position, id').all(id) as { id: number; titel: string; gewicht: number }[];
  const tasks = db.prepare('SELECT t.* FROM tasks t JOIN milestones m ON m.id = t.milestone_id WHERE m.project_id = ? ORDER BY t.position, t.id').all(id) as { id: number; milestone_id: number; titel: string; beschreibung: string; punkte: number; bonus: number }[];
  return {
    id: p.id, name: p.name, beschreibung: p.beschreibung, isTemplate: !!p.is_template,
    usedBy: (db.prepare('SELECT COUNT(*) AS n FROM groups WHERE project_id = ?').get(id) as { n: number }).n,
    milestones: ms.map((m) => ({
      id: m.id, titel: m.titel, gewicht: m.gewicht,
      tasks: tasks.filter((t) => t.milestone_id === m.id).map((t) => ({ id: t.id, titel: t.titel, beschreibung: t.beschreibung, punkte: t.punkte, bonus: !!t.bonus })),
    })),
  };
}

/** Prüft und normalisiert Meilensteine aus dem Editor oder einem JSON-Import. */
export function validateStructure(raw: unknown): MilestoneDef[] {
  if (!Array.isArray(raw) || raw.length === 0) throw new Error('Ein Projekt braucht mindestens einen Meilenstein.');
  if (raw.length > 20) throw new Error('Höchstens 20 Meilensteine.');
  return raw.map((m: any, i) => {
    const titel = String(m?.titel ?? '').trim().slice(0, 80);
    if (!titel) throw new Error(`Meilenstein ${i + 1} braucht einen Titel.`);
    const tasks = Array.isArray(m.tasks) ? m.tasks : [];
    if (tasks.length > 40) throw new Error(`Meilenstein „${titel}“ hat zu viele Aufgaben (höchstens 40).`);
    return {
      id: Number.isInteger(m.id) ? m.id : undefined,
      titel,
      gewicht: Math.max(0, Math.min(100, Number(m.gewicht) || 0)),
      tasks: tasks.map((t: any, j: number) => {
        const tt = String(t?.titel ?? '').trim().slice(0, 120);
        if (!tt) throw new Error(`Aufgabe ${j + 1} in „${titel}“ braucht einen Titel.`);
        const punkte = Number(t.punkte);
        if (!Number.isFinite(punkte) || punkte <= 0 || punkte > 100) throw new Error(`„${tt}“: Punkte zwischen 1 und 100 angeben.`);
        return { id: Number.isInteger(t.id) ? t.id : undefined, titel: tt, beschreibung: String(t.beschreibung ?? '').trim().slice(0, 300), punkte, bonus: !!t.bonus };
      }),
    };
  });
}

/** Speichert die Struktur. Bestehende IDs bleiben erhalten, damit der Fortschritt der Gruppen nicht verloren geht. */
export function saveStructure(projectId: number, milestones: MilestoneDef[]) {
  const oldMs = new Set((db.prepare('SELECT id FROM milestones WHERE project_id = ?').all(projectId) as { id: number }[]).map((r) => r.id));
  const oldTasks = new Set((db.prepare('SELECT t.id FROM tasks t JOIN milestones m ON m.id = t.milestone_id WHERE m.project_id = ?').all(projectId) as { id: number }[]).map((r) => r.id));
  const keepMs = new Set<number>(), keepTasks = new Set<number>();
  milestones.forEach((m, mi) => {
    let mid = m.id;
    if (mid && oldMs.has(mid)) db.prepare('UPDATE milestones SET titel = ?, gewicht = ?, position = ? WHERE id = ?').run(m.titel, m.gewicht, mi, mid);
    else mid = db.prepare('INSERT INTO milestones (project_id, titel, gewicht, position) VALUES (?, ?, ?, ?)').run(projectId, m.titel, m.gewicht, mi).lastInsertRowid as number;
    keepMs.add(mid);
    m.tasks.forEach((t, ti) => {
      if (t.id && oldTasks.has(t.id)) {
        db.prepare('UPDATE tasks SET milestone_id = ?, titel = ?, beschreibung = ?, punkte = ?, bonus = ?, position = ? WHERE id = ?').run(mid, t.titel, t.beschreibung, t.punkte, t.bonus ? 1 : 0, ti, t.id);
        keepTasks.add(t.id);
      } else {
        db.prepare('INSERT INTO tasks (milestone_id, titel, beschreibung, punkte, bonus, position) VALUES (?, ?, ?, ?, ?, ?)').run(mid, t.titel, t.beschreibung, t.punkte, t.bonus ? 1 : 0, ti);
      }
    });
  });
  for (const id of oldTasks) if (!keepTasks.has(id)) db.prepare('DELETE FROM tasks WHERE id = ?').run(id);
  for (const id of oldMs) if (!keepMs.has(id)) db.prepare('DELETE FROM milestones WHERE id = ?').run(id);
}

export function exportProject(id: number) {
  const p = projectDetail(id);
  return { name: p.name, beschreibung: p.beschreibung, milestones: p.milestones.map((m) => ({ titel: m.titel, gewicht: m.gewicht, tasks: m.tasks.map(({ id: _id, ...t }) => t) })) };
}

function groupMembers(groupId: number): string[] {
  const names = new Map(loadStudents().map((s) => [s.id, s.anzeigename]));
  return (db.prepare('SELECT student_id FROM group_members WHERE group_id = ? ORDER BY position, rowid').all(groupId) as { student_id: number }[]).map((r) => names.get(r.student_id) ?? '?');
}

export function checklist(groupId: number): GroupChecklist {
  const g = db.prepare('SELECT g.id, g.nummer, g.name, g.project_id, p.name AS pname FROM groups g LEFT JOIN projects p ON p.id = g.project_id WHERE g.id = ?').get(groupId) as { id: number; nummer: number; name: string; project_id: number | null; pname: string | null } | undefined;
  if (!g) throw new Error('Gruppe nicht gefunden.');
  const base = { groupId: g.id, nummer: g.nummer, name: g.name, members: groupMembers(g.id), projectName: g.pname };
  if (g.project_id === null) return { ...base, milestones: [] };
  const st = new Map((db.prepare('SELECT task_id, status, kommentar_lehrer, updated_at FROM task_status WHERE group_id = ?').all(groupId) as { task_id: number; status: TaskStatus; kommentar_lehrer: string; updated_at: string }[]).map((r) => [r.task_id, r]));
  return {
    ...base,
    milestones: projectDetail(g.project_id).milestones.map((m) => ({
      id: m.id!, titel: m.titel, gewicht: m.gewicht,
      tasks: m.tasks.map((t) => {
        const s = st.get(t.id!);
        return { id: t.id!, titel: t.titel, beschreibung: t.beschreibung, punkte: t.punkte, bonus: t.bonus, status: s?.status ?? 'offen', kommentar: s?.kommentar_lehrer ?? '', updatedAt: iso(s?.updated_at ?? null) };
      }),
    })),
  };
}

const TEACHER_STATUS: TaskStatus[] = ['offen', 'aktuell', 'zur_pruefung', 'bestaetigt', 'zurueckgegeben'];
const STUDENT_STATUS: TaskStatus[] = ['offen', 'aktuell', 'zur_pruefung'];

/**
 * Status einer Aufgabe ändern. Rechte serverseitig:
 * Schüler dürfen nur offen/aktuell/zur Prüfung setzen und keine bestätigte Aufgabe ändern.
 */
export function setTaskStatus(groupId: number, taskId: number, status: TaskStatus, by: 'lehrer' | 'gruppe', kommentar = '') {
  if (!(by === 'lehrer' ? TEACHER_STATUS : STUDENT_STATUS).includes(status)) throw new Error('Dieser Status ist hier nicht erlaubt.');
  const ok = db.prepare('SELECT 1 FROM tasks t JOIN milestones m ON m.id = t.milestone_id JOIN groups g ON g.project_id = m.project_id WHERE g.id = ? AND t.id = ?').get(groupId, taskId);
  if (!ok) throw new Error('Diese Aufgabe gehört nicht zum Projekt der Gruppe.');
  const cur = db.prepare('SELECT status, kommentar_lehrer FROM task_status WHERE group_id = ? AND task_id = ?').get(groupId, taskId) as { status: TaskStatus; kommentar_lehrer: string } | undefined;
  if (by === 'gruppe' && cur?.status === 'bestaetigt') throw new Error('Diese Aufgabe ist schon bestätigt.');
  // Nur eine Aufgabe gleichzeitig „in Arbeit“ je Gruppe
  if (status === 'aktuell') db.prepare("UPDATE task_status SET status = 'offen' WHERE group_id = ? AND status = 'aktuell' AND task_id != ?").run(groupId, taskId);
  const comment = by === 'lehrer' ? kommentar.trim().slice(0, 500) : status === 'zur_pruefung' ? '' : cur?.kommentar_lehrer ?? '';
  db.prepare(`INSERT INTO task_status (group_id, task_id, status, kommentar_lehrer, updated_at) VALUES (?, ?, ?, ?, datetime('now'))
    ON CONFLICT(group_id, task_id) DO UPDATE SET status = excluded.status, kommentar_lehrer = excluded.kommentar_lehrer, updated_at = excluded.updated_at`).run(groupId, taskId, status, comment);
  db.prepare('INSERT INTO task_events (group_id, task_id, status, kommentar) VALUES (?, ?, ?, ?)').run(groupId, taskId, status, comment);
  // Meilenstein gerade vollständig? Dann ein eigenes Ereignis für Ticker und Abschlussrunde
  if (status === 'bestaetigt' && cur?.status !== 'bestaetigt') {
    const open = db.prepare(`SELECT COUNT(*) AS n FROM tasks t LEFT JOIN task_status s ON s.task_id = t.id AND s.group_id = ?
      WHERE t.milestone_id = (SELECT milestone_id FROM tasks WHERE id = ?) AND t.bonus = 0 AND COALESCE(s.status, 'offen') != 'bestaetigt'`).get(groupId, taskId) as { n: number };
    if (open.n === 0) db.prepare("INSERT INTO task_events (group_id, task_id, status) VALUES (?, ?, 'meilenstein')").run(groupId, taskId);
  }
}

export function reviewQueue(): ReviewItem[] {
  const rows = db.prepare(`
    SELECT g.id AS gid, g.nummer, g.name AS gname, t.id AS tid, t.titel, t.punkte, t.bonus, m.titel AS mtitel, ts.updated_at
    FROM task_status ts JOIN groups g ON g.id = ts.group_id JOIN tasks t ON t.id = ts.task_id JOIN milestones m ON m.id = t.milestone_id
    WHERE ts.status = 'zur_pruefung' ORDER BY ts.updated_at`).all() as { gid: number; nummer: number; gname: string; tid: number; titel: string; punkte: number; bonus: number; mtitel: string; updated_at: string }[];
  return rows.map((r) => ({ groupId: r.gid, nummer: r.nummer, groupName: r.gname, members: groupMembers(r.gid), taskId: r.tid, titel: r.titel, milestone: r.mtitel, punkte: r.punkte, bonus: !!r.bonus, since: iso(r.updated_at)! }));
}

export function helpQueue(): HelpItem[] {
  const rows = db.prepare(`SELECT h.group_id, MIN(h.created_at) AS since, g.nummer FROM help_requests h JOIN groups g ON g.id = h.group_id
    WHERE h.resolved_at IS NULL GROUP BY h.group_id ORDER BY since`).all() as { group_id: number; since: string; nummer: number }[];
  return rows.map((r) => ({ groupId: r.group_id, nummer: r.nummer, members: groupMembers(r.group_id), since: iso(r.since)! }));
}

/** Hilfe anfordern oder zurücknehmen (von der Gruppe). */
export function setHelp(groupId: number, on: boolean) {
  const open = db.prepare('SELECT 1 FROM help_requests WHERE group_id = ? AND resolved_at IS NULL').get(groupId);
  if (on && !open) db.prepare('INSERT INTO help_requests (group_id) VALUES (?)').run(groupId);
  if (!on) db.prepare("UPDATE help_requests SET resolved_at = datetime('now') WHERE group_id = ? AND resolved_at IS NULL").run(groupId);
}

export const hasOpenHelp = (groupId: number) => !!db.prepare('SELECT 1 FROM help_requests WHERE group_id = ? AND resolved_at IS NULL').get(groupId);

// ---------- Projekttagebuch ----------
export function journal(groupId: number): JournalEntry[] {
  return (db.prepare('SELECT id, text, created_at FROM journal WHERE group_id = ? ORDER BY created_at DESC, id DESC LIMIT 100').all(groupId) as { id: number; text: string; created_at: string }[])
    .map((r) => ({ id: r.id, text: r.text, createdAt: iso(r.created_at)! }));
}
export function addJournal(groupId: number, raw: unknown) {
  const text = String(raw ?? '').replace(/\s+\n/g, '\n').trim().slice(0, 500);
  if (!text) throw new Error('Bitte etwas schreiben.');
  db.prepare('INSERT INTO journal (group_id, text) VALUES (?, ?)').run(groupId, text);
}
export function deleteJournal(groupId: number | null, id: number) {
  const r = groupId === null ? db.prepare('DELETE FROM journal WHERE id = ?').run(id) : db.prepare('DELETE FROM journal WHERE id = ? AND group_id = ?').run(id, groupId);
  if (!r.changes) throw new Error('Eintrag nicht gefunden.');
}

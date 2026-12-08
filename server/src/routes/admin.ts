import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { db, ROOT, DATA_DIR, setSetting, MUSIK, musicFiles } from '../db.js';
import { requireTeacher } from '../auth.js';
import { adminState } from '../state.js';
import { stateChanged } from '../live.js';
import { createGroup, moveStudent, newPin, randomGroups, FARBEN, SYMBOLE, MAX_GROUP_SIZE } from '../groups.js';
import { parseNames } from '../importNames.js';
import { saveTvSettings, localDate } from '../progress.js';
import { saveUntisSettings, refreshUntis } from '../untis.js';
import { insertProject } from '../seed.js';
import { archiveAndReset, BACKUPS, backupNow, listArchives, listBackups, overviewCsv, snapshot, tasksCsv } from '../maintenance.js';
import { folderStatus, saveFolderSettings, scanFolder } from '../folder.js';
import { ABGABEN, deleteSubmission, listSubmissions, storePreview, storeUpload, getRow } from '../files.js';
import { deleteJournal, checklist, exportProject, projectDetail, saveStructure, setTaskStatus, validateStructure } from '../tasks.js';

export const admin = Router();
admin.use(requireTeacher);

const str = (v: unknown, max = 80) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const initialOf = (v: unknown) => str(v, 1).toLocaleUpperCase('de-DE');

/** Führt eine Änderung in einer Transaktion aus, meldet sie live und antwortet mit dem neuen Zustand. */
function mutate(fn: (req: any, res: any) => unknown) {
  return (req: any, res: any) => {
    try {
      db.transaction(() => fn(req, res))();
    } catch (e) {
      return res.status(400).json({ error: (e as Error).message });
    }
    stateChanged();
    res.json(adminState());
  };
}

admin.get('/state', (_req, res) => res.json(adminState()));
admin.get('/options', (_req, res) => res.json({ farben: FARBEN, symbole: SYMBOLE, maxGroupSize: MAX_GROUP_SIZE }));

// ---------- Schüler ----------
admin.post('/students', mutate((req: any) => {
  const vorname = str(req.body.vorname, 40);
  if (!vorname) throw new Error('Bitte einen Vornamen eingeben.');
  db.prepare('INSERT INTO students (vorname, initial) VALUES (?, ?)').run(vorname, initialOf(req.body.initial));
}));

admin.put('/students/:id', mutate((req: any) => {
  const vorname = str(req.body.vorname, 40);
  if (!vorname) throw new Error('Bitte einen Vornamen eingeben.');
  const r = db.prepare('UPDATE students SET vorname = ?, initial = ? WHERE id = ?').run(vorname, initialOf(req.body.initial), Number(req.params.id));
  if (!r.changes) throw new Error('Schüler nicht gefunden.');
}));

admin.delete('/students/:id', mutate((req: any) => {
  db.prepare('DELETE FROM students WHERE id = ?').run(Number(req.params.id));
}));

admin.post('/students/import', (req, res) => {
  const names = parseNames(String(req.body.text ?? ''));
  if (!names.length) return res.status(400).json({ error: 'Keine Namen gefunden. Eine Zeile pro Name oder CSV mit Spalte „Vorname“.' });
  const exists = db.prepare('SELECT 1 FROM students WHERE vorname = ? COLLATE NOCASE AND initial = ? AND is_test = 0');
  const ins = db.prepare('INSERT INTO students (vorname, initial) VALUES (?, ?)');
  let added = 0, skipped = 0;
  db.transaction(() => {
    for (const n of names) {
      if (exists.get(n.vorname, n.initial)) { skipped++; continue; }
      ins.run(n.vorname, n.initial); added++;
    }
  })();
  stateChanged();
  res.json({ added, skipped, state: adminState() });
});

// ---------- Gruppen ----------
admin.post('/groups', mutate((req: any) => {
  const ids = Array.isArray(req.body.memberIds) ? req.body.memberIds.map(Number) : [];
  createGroup(ids, { name: str(req.body.name) });
}));

admin.put('/groups/:id', mutate((req: any) => {
  const id = Number(req.params.id);
  const g = db.prepare('SELECT * FROM groups WHERE id = ?').get(id) as any;
  if (!g) throw new Error('Gruppe nicht gefunden.');
  const b = req.body;
  const name = b.name !== undefined ? str(b.name) || g.name : g.name;
  const farbe = typeof b.farbe === 'string' && /^#[0-9a-f]{6}$/i.test(b.farbe) ? b.farbe : g.farbe;
  const symbol = SYMBOLE.includes(b.symbol) ? b.symbol : g.symbol;
  let projectId = g.project_id;
  if (b.projectId !== undefined) {
    projectId = b.projectId === null ? null : Number(b.projectId);
    if (projectId !== null && !db.prepare('SELECT 1 FROM projects WHERE id = ?').get(projectId)) throw new Error('Projekt nicht gefunden.');
  }
  db.prepare('UPDATE groups SET name = ?, farbe = ?, symbol = ?, project_id = ? WHERE id = ?').run(name, farbe, symbol, projectId, id);
}));

admin.post('/groups/:id/pin', mutate((req: any) => {
  db.prepare('UPDATE groups SET pin = ? WHERE id = ?').run(newPin(), Number(req.params.id));
}));

/** Gruppe auflösen: Mitglieder werden wieder „ohne Gruppe“. */
admin.delete('/groups/:id', mutate((req: any) => {
  const id = Number(req.params.id);
  for (const f of listSubmissions(id)) deleteSubmission(f.id);
  db.prepare('DELETE FROM groups WHERE id = ?').run(id);
  fs.rmSync(path.join(ABGABEN, String(id)), { recursive: true, force: true });
}));

/** Drag-and-drop: Schüler in Gruppe (oder null = ohne Gruppe) verschieben. */
admin.post('/members/move', mutate((req: any) => {
  const sid = Number(req.body.studentId);
  if (!db.prepare('SELECT 1 FROM students WHERE id = ?').get(sid)) throw new Error('Schüler nicht gefunden.');
  const gid = req.body.groupId === null || req.body.groupId === undefined ? null : Number(req.body.groupId);
  if (gid === -1) {
    // Neue Gruppe aus diesem Schüler
    createGroup([sid]);
  } else moveStudent(sid, gid);
}));

/** Vorschau für zufällige Gruppen (wird erst mit /groups/random/apply übernommen). */
admin.post('/groups/random/preview', (req, res) => {
  const size = Math.min(MAX_GROUP_SIZE, Math.max(1, Number(req.body.size) || 2));
  const onlyUngrouped = !!req.body.onlyUngrouped;
  const ids = (db.prepare(`SELECT id FROM students ${onlyUngrouped ? 'WHERE id NOT IN (SELECT student_id FROM group_members)' : ''}`).all() as { id: number }[]).map((r) => r.id);
  res.json({ groups: randomGroups(ids, size), onlyUngrouped });
});

admin.post('/groups/random/apply', mutate((req: any) => {
  const groups: number[][] = Array.isArray(req.body.groups) ? req.body.groups.map((g: unknown[]) => g.map(Number)) : [];
  if (!groups.length) throw new Error('Keine Gruppen in der Vorschau.');
  if (!req.body.onlyUngrouped) db.prepare('DELETE FROM groups').run();
  for (const g of groups) createGroup(g);
}));

// ---------- Einstellungen ----------
admin.put('/settings', mutate((req: any) => {
  if (req.body.viewMode === 'team' || req.body.viewMode === 'einzel') setSetting('viewMode', req.body.viewMode);
  // Schulname, Klasse und Untertitel: freier Text, kurz gehalten
  const text = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, '').trim().slice(0, max) : undefined);
  const schulname = text(req.body.schulname, 80), klasse = text(req.body.klasse, 40), untertitel = text(req.body.untertitel, 60);
  if (schulname !== undefined) setSetting('schulname', schulname);
  if (klasse !== undefined) setSetting('klasse', klasse);
  if (untertitel !== undefined) setSetting('untertitel', untertitel);
}));

admin.put('/tv', mutate((req: any) => saveTvSettings(req.body ?? {})));
admin.get('/musik', (_req, res) => res.json({ files: musicFiles(), ordner: MUSIK }));

// WebUntis: speichern und sofort abrufen; Antwort erst nach dem Abruf, damit Fehler sichtbar sind
admin.put('/untis', async (req, res) => {
  try { saveUntisSettings(req.body ?? {}); } catch (e) { return res.status(400).json({ error: (e as Error).message }); }
  await refreshUntis(stateChanged, true);
  stateChanged();
  res.json(adminState());
});

// ---------- Testdaten ----------
admin.post('/testdata', mutate(() => {
  if (db.prepare('SELECT 1 FROM students WHERE is_test = 1').get()) throw new Error('Testdaten sind bereits vorhanden.');
  createTestdata();
}));

/**
 * Komplette Umgebung testen: Testdaten (falls noch nicht da) und echte 3MF-Beispielmodelle
 * für die ersten Testgruppen, passend zum Projekt. Alles wird mit „Testdaten löschen“ wieder entfernt.
 */
admin.post('/testumgebung', async (_req, res) => {
  try {
    if (!db.prepare('SELECT 1 FROM students WHERE is_test = 1').get()) db.transaction(createTestdata)();
    const dir = path.join(ROOT, 'server/seed/modelle');
    const norm = (x: string) => x.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[^a-z0-9]/g, '');
    const files = fs.readdirSync(dir).filter((f) => f.endsWith('.3mf'));
    const groups = db.prepare(`SELECT g.id, p.name AS projekt FROM groups g LEFT JOIN projects p ON p.id = g.project_id
      WHERE g.is_test = 1 ORDER BY g.nummer LIMIT 9`).all() as { id: number; projekt: string | null }[];
    let n = 0;
    for (const g of groups) {
      if (listSubmissions(g.id).length) continue;
      const file = files.find((f) => g.projekt && norm(g.projekt).startsWith(norm(f.replace(/\.3mf$/, '')))) ?? 'Rakete.3mf';
      await storeUpload(fs.createReadStream(path.join(dir, file)), g.id, file);
      n++;
    }
    stateChanged();
    res.json({ ...adminState(), info: `${n} Modelle verteilt` });
  } catch (e) {
    res.status(400).json({ error: (e as Error).message });
  }
});

function createTestdata() {
  const { students } = JSON.parse(fs.readFileSync(path.join(ROOT, 'server/seed/testnames.json'), 'utf8')) as { students: { vorname: string; nachname: string }[] };
  const ins = db.prepare('INSERT INTO students (vorname, initial, is_test) VALUES (?, ?, 1)');
  const ids = students.map((s) => ins.run(s.vorname, s.nachname.charAt(0).toUpperCase()).lastInsertRowid as number);
  const projects = (db.prepare('SELECT id FROM projects WHERE is_template = 1 ORDER BY id').all() as { id: number }[]).map((p) => p.id);
  // 15 Testgruppen: überwiegend Zweierteams
  const groupIds = randomGroups(ids, 2).map((g, i) => createGroup(g, { isTest: true, projectId: projects[i % projects.length] ?? null }));
  fakeProgress(groupIds);
}

/** Testgruppen bekommen unterschiedlich weit fortgeschrittene Aufgaben, einen Verlauf und eine Hilfe-Anfrage. */
function fakeProgress(groupIds: number[]) {
  const setStatus = db.prepare("INSERT OR REPLACE INTO task_status (group_id, task_id, status, updated_at) VALUES (?, ?, ?, datetime('now'))");
  const event = db.prepare('INSERT INTO task_events (group_id, task_id, status) VALUES (?, ?, ?)');
  groupIds.forEach((gid, i) => {
    const tasks = db.prepare(`SELECT t.id FROM tasks t JOIN milestones m ON m.id = t.milestone_id
      WHERE m.project_id = (SELECT project_id FROM groups WHERE id = ?) AND t.bonus = 0 ORDER BY m.position, t.position`).all(gid) as { id: number }[];
    // Gleichmäßig verteilt von 0 % bis 100 %, damit alle Zustände sichtbar sind
    const done = i === 0 ? 0 : Math.round((tasks.length * i) / (groupIds.length - 1));
    tasks.slice(0, done).forEach((t) => setStatus.run(gid, t.id, 'bestaetigt'));
    const nextTask = tasks[done];
    if (nextTask) setStatus.run(gid, nextTask.id, i % 3 === 0 ? 'zur_pruefung' : 'aktuell');
    if (i % 4 === 1 && tasks[done - 1]) event.run(gid, tasks[done - 1].id, 'bestaetigt');
  });
  if (groupIds[5]) db.prepare('INSERT INTO help_requests (group_id) VALUES (?)').run(groupIds[5]);
  // Verlauf der letzten Schultage
  const snap = db.prepare('INSERT OR IGNORE INTO progress_snapshots (date, value, is_test) VALUES (?, ?, 1)');
  const d = new Date();
  for (let k = 8, v = 6; k >= 1; k--) {
    const day = new Date(d); day.setDate(d.getDate() - k * 2);
    if (day.getDay() === 0 || day.getDay() === 6) continue;
    snap.run(localDate(day), v);
    v += 5 + (k % 3) * 2;
  }
}

admin.delete('/testdata', mutate(() => {
  for (const { id } of db.prepare('SELECT id FROM groups WHERE is_test = 1').all() as { id: number }[]) {
    for (const f of listSubmissions(id)) deleteSubmission(f.id);
    fs.rmSync(path.join(ABGABEN, String(id)), { recursive: true, force: true });
  }
  db.prepare('DELETE FROM groups WHERE is_test = 1').run();
  db.prepare('DELETE FROM students WHERE is_test = 1').run();
  db.prepare('DELETE FROM progress_snapshots WHERE is_test = 1').run();
  // Heutigen Wert neu berechnen lassen (enthielt Testgruppen)
  db.prepare('DELETE FROM progress_snapshots WHERE date = ?').run(localDate());
}));

// ---------- Projekte (Phase 3) ----------
const num = (v: unknown) => { const n = Number(v); if (!Number.isInteger(n)) throw new Error('Ungültige Nummer.'); return n; };

admin.get('/projects/:id', (req, res) => {
  try { res.json(projectDetail(num(req.params.id))); } catch (e) { res.status(404).json({ error: (e as Error).message }); }
});

/** Neues Projekt, leer oder als Kopie (fromId). */
admin.post('/projects', mutate((req: any) => {
  const name = str(req.body.name) || 'Neues Projekt';
  if (req.body.fromId !== undefined) {
    const src = exportProject(num(req.body.fromId));
    insertProject({ ...src, name }, false);
  } else {
    insertProject({ name, beschreibung: str(req.body.beschreibung, 300), milestones: [{ titel: 'Meilenstein 1', gewicht: 100, tasks: [{ titel: 'Erste Aufgabe', beschreibung: '', punkte: 10, bonus: false }] }] }, false);
  }
}));

admin.put('/projects/:id', mutate((req: any) => {
  const id = num(req.params.id);
  const p = db.prepare('SELECT * FROM projects WHERE id = ?').get(id) as any;
  if (!p) throw new Error('Projekt nicht gefunden.');
  const b = req.body ?? {};
  const name = b.name !== undefined ? str(b.name) || p.name : p.name;
  const beschreibung = b.beschreibung !== undefined ? str(b.beschreibung, 300) : p.beschreibung;
  const tpl = b.isTemplate !== undefined ? (b.isTemplate ? 1 : 0) : p.is_template;
  db.prepare('UPDATE projects SET name = ?, beschreibung = ?, is_template = ? WHERE id = ?').run(name, beschreibung, tpl, id);
  if (b.milestones !== undefined) saveStructure(id, validateStructure(b.milestones));
}));

admin.delete('/projects/:id', mutate((req: any) => {
  const id = num(req.params.id);
  // Gruppen behalten ihre Mitglieder, verlieren aber die Zuordnung
  db.prepare('UPDATE groups SET project_id = NULL WHERE project_id = ?').run(id);
  db.prepare('DELETE FROM projects WHERE id = ?').run(id);
}));

admin.get('/projects/:id/export', (req, res) => {
  try {
    const data = exportProject(num(req.params.id));
    res.setHeader('Content-Disposition', `attachment; filename="projekt-${encodeURIComponent(data.name)}.json"`);
    res.json(data);
  } catch (e) { res.status(404).json({ error: (e as Error).message }); }
});

admin.post('/projects/import', mutate((req: any) => {
  const raw = typeof req.body.json === 'string' ? JSON.parse(req.body.json) : req.body.json;
  const list = Array.isArray(raw) ? raw : [raw];
  if (!list.length || list.length > 20) throw new Error('Datei enthält keine oder zu viele Projekte.');
  for (const p of list) {
    const name = str(p?.name) || 'Importiertes Projekt';
    insertProject({ name, beschreibung: str(p?.beschreibung, 300), milestones: validateStructure(p?.milestones) as any }, false);
  }
}));

// ---------- Aufgaben prüfen ----------
admin.get('/groups/:id/tasks', (req, res) => {
  try { res.json(checklist(num(req.params.id))); } catch (e) { res.status(404).json({ error: (e as Error).message }); }
});

admin.post('/groups/:gid/tasks/:tid', mutate((req: any) => {
  setTaskStatus(num(req.params.gid), num(req.params.tid), req.body.status, 'lehrer', str(req.body.kommentar, 500));
}));

admin.post('/help/:id/resolve', mutate((req: any) => {
  db.prepare("UPDATE help_requests SET resolved_at = datetime('now') WHERE group_id = ? AND resolved_at IS NULL").run(num(req.params.id));
}));

// ---------- Abgaben ----------
admin.get('/groups/:id/files', (req, res) => res.json(listSubmissions(num(req.params.id))));
admin.delete('/files/:sid', mutate((req: any) => deleteSubmission(num(req.params.sid))));
admin.post('/files/:sid/preview', async (req, res) => {
  if (!getRow(Number(req.params.sid))) return res.status(404).json({ error: 'Datei nicht gefunden.' });
  try { await storePreview(req, Number(req.params.sid)); } catch (e) { return res.status(400).json({ error: (e as Error).message }); }
  stateChanged();
  res.json({ ok: true });
});
admin.get('/files/:sid/download', (req, res) => {
  const r = getRow(Number(req.params.sid));
  if (!r) return res.status(404).json({ error: 'Datei nicht gefunden.' });
  const base = r.dateiname.replace(/\.[^.]+$/, '');
  res.download(path.join(ABGABEN, r.pfad), `${base}_v${r.version}.${r.typ}`);
});

// ---------- Abgabeordner ----------
admin.get('/ordner', (_req, res) => res.json(folderStatus()));
admin.put('/ordner', async (req, res) => {
  try { saveFolderSettings(req.body ?? {}); } catch (e) { return res.status(400).json({ error: (e as Error).message }); }
  await scanFolder(stateChanged);
  res.json(folderStatus());
});
admin.delete('/journal/:id', mutate((req: any) => deleteJournal(null, num(req.params.id))));

// ---------- Export, Sicherung, Archiv ----------
const sendCsv = (res: any, name: string, csv: string) => {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
  res.send(csv);
};
admin.get('/export/uebersicht.csv', (_req, res) => sendCsv(res, `uebersicht_${localDate()}.csv`, overviewCsv()));
admin.get('/export/aufgaben.csv', (_req, res) => sendCsv(res, `aufgaben_${localDate()}.csv`, tasksCsv()));
admin.get('/export/stand.json', (_req, res) => {
  res.setHeader('Content-Disposition', `attachment; filename="stand_${localDate()}.json"`);
  res.json(snapshot());
});

admin.get('/backups', (_req, res) => res.json({ backups: listBackups(), archive: listArchives(), ordner: DATA_DIR }));
admin.post('/backups', async (_req, res) => {
  try { await backupNow('manuell'); res.json({ backups: listBackups(), archive: listArchives(), ordner: DATA_DIR }); }
  catch (e) { res.status(500).json({ error: `Sicherung fehlgeschlagen: ${(e as Error).message}` }); }
});
admin.get('/backups/:name', (req, res) => {
  const name = String(req.params.name);
  if (!/^projektwerk_[\w-]+\.db$/.test(name) || !listBackups().some((b) => b.name === name)) return res.status(404).json({ error: 'Sicherung nicht gefunden.' });
  res.download(path.join(BACKUPS, name));
});
admin.post('/archiv', async (req, res) => {
  const scope = req.body?.scope;
  if (!['keiner', 'fortschritt', 'alles'].includes(scope)) return res.status(400).json({ error: 'Unbekannte Auswahl.' });
  if (scope !== 'keiner' && req.body?.bestaetigung !== 'ARCHIVIEREN') return res.status(400).json({ error: 'Bitte zur Bestätigung ARCHIVIEREN eintippen.' });
  try {
    const name = await archiveAndReset(str(req.body?.titel, 60), scope);
    stateChanged();
    res.json({ name, state: adminState() });
  } catch (e) { res.status(400).json({ error: (e as Error).message }); }
});

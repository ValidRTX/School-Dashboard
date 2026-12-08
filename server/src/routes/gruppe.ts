import { Router } from 'express';
import type { Request, Response, NextFunction } from 'express';
import crypto from 'node:crypto';
import { db } from '../db.js';
import { stateChanged } from '../live.js';
import { addJournal, checklist, deleteJournal, hasOpenHelp, journal, setHelp, setTaskStatus } from '../tasks.js';
import { loadStudents } from '../state.js';
import { listSubmissions, storePreview, storeUpload, getRow } from '../files.js';

/** Schülerseite: Gruppe wählt sich mit PIN an und darf nur die eigenen Aufgaben ändern. */
export const gruppe = Router();

// Fehlversuche je Gerät: nach 8 falschen PINs 2 Minuten Pause
const fails = new Map<string, { n: number; until: number }>();
const MAX_FAILS = 8, LOCK_MS = 120_000;

function pinOk(groupId: number, pin: string) {
  const row = db.prepare('SELECT pin FROM groups WHERE id = ?').get(groupId) as { pin: string } | undefined;
  if (!row) return false;
  const a = Buffer.from(row.pin), b = Buffer.from(pin);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function requirePin(req: Request, res: Response, next: NextFunction) {
  const ip = req.ip ?? '?';
  const f = fails.get(ip);
  if (f && f.until > Date.now()) return res.status(429).json({ error: 'Zu viele falsche PINs. Bitte zwei Minuten warten.' });
  const gid = Number(req.params.id);
  if (Number.isInteger(gid) && pinOk(gid, String(req.get('x-group-pin') ?? ''))) {
    fails.delete(ip);
    return next();
  }
  const n = (f && f.until <= Date.now() && f.until !== 0 ? 0 : f?.n ?? 0) + 1;
  fails.set(ip, { n, until: n >= MAX_FAILS ? Date.now() + LOCK_MS : 0 });
  res.status(401).json({ error: 'PIN stimmt nicht. Frag deine Lehrkraft nach der PIN eurer Gruppe.' });
}

/** Liste zum Auswählen: nur Nummer und Vornamen (stehen ohnehin auf dem Fernseher). */
gruppe.get('/', (_req, res) => {
  const names = new Map(loadStudents().map((s) => [s.id, s.anzeigename]));
  const groups = db.prepare('SELECT id, nummer, farbe FROM groups ORDER BY nummer').all() as { id: number; nummer: number; farbe: string }[];
  const members = db.prepare('SELECT group_id, student_id FROM group_members ORDER BY position, rowid').all() as { group_id: number; student_id: number }[];
  res.json(groups.map((g) => ({ ...g, members: members.filter((m) => m.group_id === g.id).map((m) => names.get(m.student_id) ?? '?') })));
});

const send = (gid: number, res: Response) => res.json({ ...checklist(gid), help: hasOpenHelp(gid), files: listSubmissions(gid), journal: journal(gid) });

gruppe.get('/:id', requirePin, (req, res) => send(Number(req.params.id), res));

gruppe.post('/:id/tasks/:tid', requirePin, (req, res) => {
  const gid = Number(req.params.id);
  try {
    db.transaction(() => setTaskStatus(gid, Number(req.params.tid), req.body?.status, 'gruppe'))();
  } catch (e) { return res.status(400).json({ error: (e as Error).message }); }
  stateChanged();
  send(gid, res);
});

gruppe.post('/:id/help', requirePin, (req, res) => {
  const gid = Number(req.params.id);
  setHelp(gid, !!req.body?.on);
  stateChanged();
  send(gid, res);
});

/** Datei hochladen: Rohdaten im Body, Name im Header X-File-Name (URL-kodiert). */
gruppe.post('/:id/files', requirePin, async (req, res) => {
  const gid = Number(req.params.id);
  try {
    const name = decodeURIComponent(String(req.get('x-file-name') ?? ''));
    const { sub, duplicate } = await storeUpload(req, gid, name);
    stateChanged();
    res.json({ sub, duplicate });
  } catch (e) { res.status(400).json({ error: (e as Error).message }); }
});

/** Vorschaubild einer eigenen Datei (PNG aus dem Browser). */
gruppe.post('/:id/files/:sid/preview', requirePin, async (req, res) => {
  const row = getRow(Number(req.params.sid));
  if (!row || row.group_id !== Number(req.params.id)) return res.status(404).json({ error: 'Datei nicht gefunden.' });
  try { await storePreview(req, row.id); } catch (e) { return res.status(400).json({ error: (e as Error).message }); }
  stateChanged();
  res.json({ ok: true });
});

gruppe.post('/:id/journal', requirePin, (req, res) => {
  const gid = Number(req.params.id);
  try { addJournal(gid, req.body?.text); } catch (e) { return res.status(400).json({ error: (e as Error).message }); }
  stateChanged();
  send(gid, res);
});
gruppe.delete('/:id/journal/:jid', requirePin, (req, res) => {
  const gid = Number(req.params.id);
  try { deleteJournal(gid, Number(req.params.jid)); } catch (e) { return res.status(404).json({ error: (e as Error).message }); }
  stateChanged();
  send(gid, res);
});

// Rechte beim Abhaken und Erhalt des Fortschritts beim Bearbeiten eines Projekts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.PROJEKTWERK_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'projektwerk-test-'));
const { db } = await import('../src/db.js');
const { seedOnce } = await import('../src/seed.js');
const { createGroup } = await import('../src/groups.js');
const { checklist, setTaskStatus, saveStructure, projectDetail, validateStructure, reviewQueue } = await import('../src/tasks.js');
seedOnce();

const sid = db.prepare("INSERT INTO students (vorname, initial) VALUES ('Alex', '')").run().lastInsertRowid as number;
const pid = (db.prepare('SELECT id FROM projects ORDER BY id LIMIT 1').get() as { id: number }).id;
const other = (db.prepare('SELECT id FROM projects ORDER BY id LIMIT 1 OFFSET 1').get() as { id: number }).id;
const gid = createGroup([sid], { projectId: pid });
const tasks = checklist(gid).milestones.flatMap((m) => m.tasks);
const foreign = projectDetail(other).milestones[0].tasks[0].id!;

test('Gruppe darf zur Prüfung melden, aber nicht selbst bestätigen', () => {
  setTaskStatus(gid, tasks[0].id, 'zur_pruefung', 'gruppe');
  assert.equal(reviewQueue().length, 1);
  assert.throws(() => setTaskStatus(gid, tasks[0].id, 'bestaetigt', 'gruppe'), /nicht erlaubt/);
  setTaskStatus(gid, tasks[0].id, 'bestaetigt', 'lehrer', 'Gut gemacht');
  assert.throws(() => setTaskStatus(gid, tasks[0].id, 'offen', 'gruppe'), /schon bestätigt/);
  assert.equal(reviewQueue().length, 0);
});

test('Aufgaben fremder Projekte sind gesperrt', () => {
  assert.throws(() => setTaskStatus(gid, foreign, 'aktuell', 'gruppe'), /gehört nicht/);
});

test('Nur eine Aufgabe gleichzeitig in Arbeit', () => {
  setTaskStatus(gid, tasks[1].id, 'aktuell', 'gruppe');
  setTaskStatus(gid, tasks[2].id, 'aktuell', 'gruppe');
  const st = checklist(gid).milestones.flatMap((m) => m.tasks);
  assert.equal(st.filter((t) => t.status === 'aktuell').length, 1);
  assert.equal(st.find((t) => t.id === tasks[2].id)!.status, 'aktuell');
});

test('Projekt bearbeiten behält bestätigte Aufgaben', () => {
  const p = projectDetail(pid);
  p.milestones[0].tasks[0].titel = 'Umbenannt';
  p.milestones[0].tasks.push({ titel: 'Neu', beschreibung: '', punkte: 5, bonus: false });
  saveStructure(pid, validateStructure(p.milestones));
  const t = checklist(gid).milestones[0].tasks;
  assert.equal(t[0].titel, 'Umbenannt');
  assert.equal(t[0].status, 'bestaetigt');
  assert.equal(t.at(-1)!.titel, 'Neu');
});

test('Ungültige Struktur wird abgelehnt', () => {
  assert.throws(() => validateStructure([]), /mindestens einen/);
  assert.throws(() => validateStructure([{ titel: 'M', tasks: [{ titel: 'A', punkte: 0 }] }]), /Punkte/);
});

// Export, Sicherung und Archiv.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';

process.env.PROJEKTWERK_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'projektwerk-test-'));
const { db } = await import('../src/db.js');
const { seedOnce } = await import('../src/seed.js');
const { createGroup } = await import('../src/groups.js');
const { storeUpload, listSubmissions, ABGABEN } = await import('../src/files.js');
const { setTaskStatus, checklist, addJournal } = await import('../src/tasks.js');
const m = await import('../src/maintenance.js');
seedOnce();

const sid = db.prepare("INSERT INTO students (vorname, initial) VALUES ('=Alex', '')").run().lastInsertRowid as number;
const pid = (db.prepare('SELECT id FROM projects LIMIT 1').get() as { id: number }).id;
const gid = createGroup([sid], { projectId: pid });
const task = checklist(gid).milestones[0].tasks[0];

test('CSV: Semikolon, BOM, keine Formeln', () => {
  const csv = m.toCsv([['a;b', '=SUMME(A1)', 'x"y', 3]]);
  assert.ok(csv.startsWith('﻿'));
  assert.equal(csv.replace('\uFEFF', '').trim(), `"a;b";'=SUMME(A1);"x""y";3`);
  setTaskStatus(gid, task.id, 'bestaetigt', 'lehrer', 'Gut');
  assert.match(m.overviewCsv(), /'=Alex/);
  assert.match(m.tasksCsv(), /bestaetigt;Gut/);
});

test('Sicherung und Archiv mit Zurücksetzen', async () => {
  const name = await m.backupNow('test');
  assert.ok(m.listBackups().some((b) => b.name === name));
  const stl = Buffer.concat([Buffer.alloc(80), Buffer.from(new Uint32Array([2]).buffer), Buffer.alloc(100, 1)]);
  await storeUpload(Readable.from([stl]) as any, gid, 'teil.stl');
  addJournal(gid, 'Heute Skizze gemacht');
  await assert.rejects(m.archiveAndReset('../böse', 'fortschritt').then(() => m.archiveAndReset('../böse', 'fortschritt')), /gibt es schon/);
  const a = m.listArchives()[0];
  assert.match(a.name, /böse$/);
  assert.ok(!a.name.includes('/'));
  const dir = path.join(m.ARCHIV, a.name);
  assert.ok(fs.existsSync(path.join(dir, 'stand.json')) && fs.existsSync(path.join(dir, 'projektwerk.db')));
  assert.equal(fs.readdirSync(path.join(dir, 'abgaben', String(gid))).length, 1);
  assert.equal(listSubmissions(gid).length, 0);
  assert.equal(checklist(gid).milestones[0].tasks[0].status, 'offen');
  assert.ok(fs.existsSync(ABGABEN));
  // Schüler und Gruppen bleiben bei „fortschritt“
  assert.equal((db.prepare('SELECT COUNT(*) AS n FROM groups').get() as { n: number }).n, 1);
});

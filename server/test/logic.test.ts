// Kleine Selbsttests für die Rechenlogik. Läuft mit eigener, leerer Datenbank.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.PROJEKTWERK_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'projektwerk-test-'));
const { db } = await import('../src/db.js');
const { seedOnce } = await import('../src/seed.js');
const { parseNames } = await import('../src/importNames.js');
const { randomGroups, createGroup } = await import('../src/groups.js');
const { computeProgress } = await import('../src/progress.js');
seedOnce();

test('Namensimport: Zeilen und CSV, nur Anfangsbuchstabe', () => {
  assert.deepEqual(parseNames('max mustermann\nSam'), [{ vorname: 'Max', initial: 'M' }, { vorname: 'Sam', initial: '' }]);
  assert.deepEqual(parseNames('Nachname;Vorname\nBecker;Alex'), [{ vorname: 'Alex', initial: 'B' }]);
  assert.deepEqual(parseNames('Vorname,Nachname\n"Jo","Kurz"\n'), [{ vorname: 'Jo', initial: 'K' }]);
});

test('Zufallsgruppen: niemand bleibt allein, alle genau einmal', () => {
  for (const [n, size] of [[5, 2], [7, 3], [4, 3], [30, 2], [1, 2]] as const) {
    const ids = Array.from({ length: n }, (_, i) => i + 1);
    const g = randomGroups(ids, size);
    assert.deepEqual(g.flat().sort((a, b) => a - b), ids);
    if (n > 1) assert.ok(g.every((x) => x.length >= 2 && x.length <= 3), `${n}/${size}: ${JSON.stringify(g)}`);
  }
});

test('Fortschritt: nur bestätigte Pflichtpunkte zählen, Prüfung separat', () => {
  const pid = (db.prepare("SELECT id FROM projects WHERE name = 'Handyhalter'").get() as { id: number }).id;
  const gid = createGroup([], { projectId: pid });
  const tasks = db.prepare('SELECT t.id, t.punkte, t.bonus FROM tasks t JOIN milestones m ON m.id = t.milestone_id WHERE m.project_id = ? ORDER BY m.position, t.position').all(pid) as { id: number; punkte: number; bonus: number }[];
  const set = (id: number, s: string) => db.prepare('INSERT OR REPLACE INTO task_status (group_id, task_id, status) VALUES (?, ?, ?)').run(gid, id, s);
  // M1 komplett bestätigt (15 von 100 Punkten), nächste Aufgabe zur Prüfung, Bonus bestätigt
  tasks.slice(0, 3).forEach((t) => set(t.id, 'bestaetigt'));
  set(tasks[3].id, 'zur_pruefung');
  set(tasks.find((t) => t.bonus)!.id, 'bestaetigt');
  const p = computeProgress().byGroup.get(gid)!;
  assert.equal(p.percent, 15);
  assert.equal(p.pendingPercent, tasks[3].punkte);
  assert.equal(p.status, 'wartet');
  assert.ok(p.milestones[0].reached && !p.milestones[1].reached);
  assert.equal(p.bonusPoints, 3);
});

test('YouTube-Link: Playlist, Video, Kurzlink; fremde Seiten abgelehnt', async () => {
  const { parseYoutube } = await import('../src/progress.js');
  assert.deepEqual(parseYoutube('https://music.youtube.com/playlist?list=PLabc12345'), { kind: 'playlist', id: 'PLabc12345' });
  assert.deepEqual(parseYoutube('https://www.youtube.com/watch?v=jfKfPfyJRdk'), { kind: 'video', id: 'jfKfPfyJRdk' });
  assert.deepEqual(parseYoutube('https://youtu.be/jfKfPfyJRdk?si=x'), { kind: 'video', id: 'jfKfPfyJRdk' });
  assert.throws(() => parseYoutube('https://evil.example/watch?v=jfKfPfyJRdk'), /youtube\.com/);
  assert.throws(() => parseYoutube('https://www.youtube.com/watch?v=<script>'), /keine Playlist/);
  assert.equal(parseYoutube(''), null);
});

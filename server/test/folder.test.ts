// Abgabeordner: Zuordnung zur Gruppe, erst stabile Dateien, geänderte Datei = neue Version.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.PROJEKTWERK_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'projektwerk-test-'));
const { createGroup } = await import('../src/groups.js');
const { listSubmissions } = await import('../src/files.js');
const { scanFolder, groupNumber, folderSettings, folderStatus } = await import('../src/folder.js');

const gid = createGroup([]);
const root = folderSettings().pfad;
const stl = (n: number) => Buffer.concat([Buffer.alloc(80), Buffer.from(new Uint32Array([n]).buffer), Buffer.alloc(50 * n, n)]);
const later = (ms: number) => Date.now() + ms;

test('Ordnernamen', () => {
  assert.equal(groupNumber('Gruppe 03'), 3);
  assert.equal(groupNumber('gruppe_12 Alex'), 12);
  assert.equal(groupNumber('07'), 7);
  assert.equal(groupNumber('Sonstiges'), null);
});

test('Datei wird nach stabilem Zustand übernommen, Änderung wird neue Version', async () => {
  await scanFolder(() => {}); // legt „Gruppe 01“ an
  const dir = path.join(root, 'Gruppe 01');
  assert.ok(fs.existsSync(dir));
  const file = path.join(dir, 'Halter.stl');
  fs.writeFileSync(file, stl(2));
  fs.writeFileSync(path.join(dir, 'notiz.txt'), 'ignorieren');
  await scanFolder(() => {}, later(10_000)); // erster Blick: noch nicht übernehmen
  assert.equal(listSubmissions(gid).length, 0);
  let changed = 0;
  await scanFolder(() => changed++, later(10_000));
  assert.equal(listSubmissions(gid).length, 1);
  assert.equal(listSubmissions(gid)[0].quelle, 'ordner');
  assert.equal(changed, 1);
  // nochmal scannen: nichts Neues
  await scanFolder(() => {}, later(10_000)); await scanFolder(() => {}, later(10_000));
  assert.equal(listSubmissions(gid).length, 1);
  // geänderte Datei
  fs.writeFileSync(file, stl(3));
  const t = new Date(Date.now() + 1000); fs.utimesSync(file, t, t);
  await scanFolder(() => {}, later(10_000)); await scanFolder(() => {}, later(10_000));
  assert.deepEqual(listSubmissions(gid).map((s) => s.version), [2, 1]);
  // kaputte Datei wird gemeldet und nicht endlos wiederholt
  fs.writeFileSync(path.join(dir, 'kaputt.3mf'), 'kein zip'.repeat(100));
  await scanFolder(() => {}, later(10_000)); await scanFolder(() => {}, later(10_000));
  assert.equal(folderStatus().recent[0].ok, false);
  await scanFolder(() => {}, later(10_000)); await scanFolder(() => {}, later(10_000));
  assert.equal(folderStatus().recent.filter((r) => r.datei === 'kaputt.3mf').length, 1);
});

test('Fusion-Add-In: Zwischendatei wird ignoriert, Ersetzen per Umbenennen wird neue Version', async () => {
  const dir = path.join(root, 'Gruppe 01');
  const zip = (n: number) => Buffer.concat([Buffer.from('PK\x03\x04'), Buffer.alloc(600 + n, n)]);
  const part = path.join(dir, '.~projektwerk-Auto.3mf.part');
  const file = path.join(dir, 'Auto.3mf');
  const count = () => listSubmissions(gid).filter((s) => s.dateiname === 'Auto.3mf').length;
  // halb geschriebene Zwischendatei: nie übernehmen
  fs.writeFileSync(part, zip(1).subarray(0, 300));
  await scanFolder(() => {}, later(10_000)); await scanFolder(() => {}, later(10_000));
  assert.equal(count(), 0);
  fs.writeFileSync(part, zip(1));
  fs.renameSync(part, file);
  await scanFolder(() => {}, later(10_000)); await scanFolder(() => {}, later(10_000));
  assert.equal(count(), 1);
  // gleiche Datei erneut gespeichert (überschrieben): neue Version, aber erst, wenn die Größe stabil ist
  fs.writeFileSync(part, zip(2));
  fs.renameSync(part, file);
  let t = new Date(Date.now() + 2000); fs.utimesSync(file, t, t);
  await scanFolder(() => {}, later(10_000));
  fs.appendFileSync(file, Buffer.alloc(10)); // wächst noch
  t = new Date(Date.now() + 3000); fs.utimesSync(file, t, t);
  await scanFolder(() => {}, later(10_000));
  assert.equal(count(), 1);
  let changed = 0;
  await scanFolder(() => changed++, later(10_000));
  assert.equal(count(), 2);
  assert.equal(changed, 1);
});

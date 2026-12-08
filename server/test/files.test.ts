// Abgaben: Dateityp, Inhaltsprüfung, Versionen und Duplikate.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';

process.env.PROJEKTWERK_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'projektwerk-test-'));
const { db } = await import('../src/db.js');
const { createGroup } = await import('../src/groups.js');
const { cleanName, typeOf, storeUpload, listSubmissions, deleteSubmission, ABGABEN } = await import('../src/files.js');

const gid = createGroup([]);
const stl = (n: number) => Buffer.concat([Buffer.alloc(80), Buffer.from(new Uint32Array([n]).buffer), Buffer.alloc(50 * n, n)]);
const send = (buf: Buffer, name: string) => storeUpload(Readable.from([buf]) as any, gid, name);

test('Dateinamen und Typen', () => {
  assert.equal(cleanName('C:\\\\Users\\\\x\\\\Halter.STL'), 'Halter.STL');
  assert.equal(cleanName('../../etc/passwd'), 'passwd');
  assert.equal(typeOf('a.stp'), 'step');
  assert.equal(typeOf('a.exe'), null);
});

test('Versionen, Duplikat und falscher Inhalt', async () => {
  const a = await send(stl(2), 'Halter.stl');
  assert.equal(a.sub.version, 1);
  const b = await send(stl(3), 'halter.STL');
  assert.equal(b.sub.version, 2);
  const c = await send(stl(3), 'Halter.stl');
  assert.equal(c.duplicate, true);
  await assert.rejects(send(Buffer.from('kein zip'.repeat(100)), 'x.3mf'), /passt nicht/);
  await assert.rejects(send(stl(1), 'x.exe'), /nicht angenommen/);
  assert.equal(listSubmissions(gid).length, 2);
  // keine Reste von abgebrochenen Uploads
  assert.deepEqual(fs.readdirSync(path.join(ABGABEN, String(gid))).filter((f) => f.startsWith('.upload')), []);
  deleteSubmission(a.sub.id);
  assert.equal(listSubmissions(gid).length, 1);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM submissions').get().n, 1);
});

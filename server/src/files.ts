import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Readable } from 'node:stream';
import { db, DATA_DIR } from './db.js';
import type { Submission, PrintCheckInfo } from '../../shared/types.js';
import { analyzeObj, analyzeStl } from './printcheck.js';

export const ABGABEN = path.join(DATA_DIR, 'abgaben');
export const VORSCHAU = path.join(DATA_DIR, 'vorschau');
fs.mkdirSync(ABGABEN, { recursive: true });
fs.mkdirSync(VORSCHAU, { recursive: true });

export const MAX_BYTES = 150 * 1024 * 1024;
export const TYPES = ['stl', '3mf', 'glb', 'obj', 'step', 'stp', 'f3d'] as const;
export const PREVIEWABLE = ['stl', '3mf', 'glb', 'obj'];

/** Dateiname für die Anzeige: ohne Pfad, ohne Steuerzeichen, kurz. */
export function cleanName(raw: string): string {
  const base = path.basename(raw.replace(/\\/g, '/')).replace(/[\u0000-\u001f<>:"|?*]/g, '').trim();
  return base.slice(-120) || 'datei';
}

export function typeOf(name: string): string | null {
  const ext = name.toLowerCase().split('.').pop() ?? '';
  return (TYPES as readonly string[]).includes(ext) ? (ext === 'stp' ? 'step' : ext) : null;
}

/** Grobe Prüfung des Dateianfangs, damit keine falsch benannten Dateien als Modell durchgehen. */
export function looksValid(typ: string, head: Buffer): boolean {
  const s = head.subarray(0, 64).toString('latin1');
  switch (typ) {
    case '3mf': case 'f3d': return head[0] === 0x50 && head[1] === 0x4b; // ZIP
    case 'glb': return s.startsWith('glTF');
    case 'step': return /ISO-10303-21/.test(s);
    case 'stl': return head.length >= 84; // ASCII oder binär, beides erlaubt
    case 'obj': return !head.subarray(0, 512).includes(0); // Text
    default: return false;
  }
}

/** Datei aus dem Request-Body streamen: Größenlimit, SHA-256, Prüfung des Anfangs. */
export function receive(req: Readable, dest: string, typ: string): Promise<{ size: number; sha256: string }> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const out = fs.createWriteStream(dest, { flags: 'wx' });
    let size = 0, head = Buffer.alloc(0), checked = false, failed = false;
    const fail = (msg: string) => {
      if (failed) return;
      failed = true;
      req.unpipe(out); req.resume(); out.destroy();
      fs.rm(dest, { force: true }, () => reject(new Error(msg)));
    };
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BYTES) return fail(`Die Datei ist zu groß (höchstens ${MAX_BYTES / 1024 / 1024} MB).`);
      hash.update(chunk);
      if (!checked) {
        head = Buffer.concat([head, chunk]);
        if (head.length >= 512) { checked = true; if (!looksValid(typ, head)) fail('Der Inhalt passt nicht zur Dateiendung.'); }
      }
    });
    req.on('aborted', () => fail('Hochladen abgebrochen.'));
    req.on('error', (e) => fail(e.message));
    req.pipe(out);
    out.on('finish', () => {
      if (failed) return;
      if (size === 0) return fail('Die Datei ist leer.');
      if (!checked && !looksValid(typ, head)) return fail('Der Inhalt passt nicht zur Dateiendung.');
      resolve({ size, sha256: hash.digest('hex') });
    });
    out.on('error', (e) => fail(e.message));
  });
}

type Row = { metadaten: string | null; id: number; group_id: number; version: number; dateiname: string; typ: string; groesse: number; vorschau: string | null; quelle: string; created_at: string; sha256: string; pfad: string };
function parseCheck(m: string | null): PrintCheckInfo | null {
  try { return m ? (JSON.parse(m).check ?? null) : null; } catch { return null; }
}

const toSub = (r: Row): Submission => ({
  id: r.id, groupId: r.group_id, version: r.version, dateiname: r.dateiname, typ: r.typ, groesse: r.groesse,
  hasPreview: !!r.vorschau, previewable: PREVIEWABLE.includes(r.typ), quelle: r.quelle, createdAt: r.created_at.replace(' ', 'T') + 'Z',
  check: parseCheck(r.metadaten),
});

export function getRow(id: number) { return db.prepare('SELECT * FROM submissions WHERE id = ?').get(id) as Row | undefined; }

export function listSubmissions(groupId: number): Submission[] {
  return (db.prepare('SELECT * FROM submissions WHERE group_id = ? ORDER BY created_at DESC, id DESC').all(groupId) as Row[]).map(toSub);
}

/** Neueste anzeigbare Datei je Gruppe (für Fernseher und Vitrine). */
export function latestModels(): Map<number, Submission> {
  const rows = db.prepare(`SELECT s.* FROM submissions s WHERE s.typ IN ('stl','3mf','glb','obj')
    AND s.id = (SELECT id FROM submissions t WHERE t.group_id = s.group_id AND t.typ IN ('stl','3mf','glb','obj') ORDER BY t.created_at DESC, t.id DESC LIMIT 1)`).all() as Row[];
  return new Map(rows.map((r) => [r.group_id, toSub(r)]));
}

/**
 * Abgabe speichern. Gleicher Name = neue Version. Ist der Inhalt identisch mit der letzten Version, wird nichts angelegt.
 */
export async function storeUpload(req: Readable, groupId: number, rawName: string, quelle: 'upload' | 'ordner' = 'upload'): Promise<{ sub: Submission; duplicate: boolean }> {
  const dateiname = cleanName(rawName);
  const typ = typeOf(dateiname);
  if (!typ) throw new Error('Dieser Dateityp wird nicht angenommen. Erlaubt: STL, 3MF, GLB, OBJ, STEP, F3D.');
  const dir = path.join(ABGABEN, String(groupId));
  fs.mkdirSync(dir, { recursive: true });
  const tmp = path.join(dir, `.upload-${crypto.randomBytes(8).toString('hex')}`);
  const { size, sha256 } = await receive(req, tmp, typ);
  const last = db.prepare('SELECT * FROM submissions WHERE group_id = ? AND dateiname = ? COLLATE NOCASE ORDER BY version DESC LIMIT 1').get(groupId, dateiname) as Row | undefined;
  if (last && last.sha256 === sha256) { fs.rmSync(tmp, { force: true }); return { sub: toSub(last), duplicate: true }; }
  const version = (last?.version ?? 0) + 1;
  const id = db.prepare('INSERT INTO submissions (group_id, version, dateiname, typ, sha256, groesse, pfad, quelle) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .run(groupId, version, dateiname, typ, sha256, size, '', quelle).lastInsertRowid as number;
  const rel = path.join(String(groupId), `${id}.${typ}`);
  fs.renameSync(tmp, path.join(ABGABEN, rel));
  db.prepare('UPDATE submissions SET pfad = ? WHERE id = ?').run(rel, id);
  // 3D-Druck-Check für STL und OBJ: Maße, geschlossen, passt aufs Druckbett
  if (typ === 'stl' || typ === 'obj') {
    try {
      const buf = fs.readFileSync(path.join(ABGABEN, rel));
      const check = typ === 'stl' ? analyzeStl(buf) : analyzeObj(buf.toString('utf8'));
      db.prepare('UPDATE submissions SET metadaten = ? WHERE id = ?').run(JSON.stringify({ check }), id);
    } catch { /* nicht auswertbar: ohne Check */ }
  }
  return { sub: toSub(getRow(id)!), duplicate: false };
}

/** Vorschaubild (PNG, im Browser gerendert) speichern. */
export async function storePreview(req: Readable, id: number) {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req) { size += (c as Buffer).length; if (size > 3 * 1024 * 1024) throw new Error('Vorschaubild zu groß.'); chunks.push(c as Buffer); }
  const buf = Buffer.concat(chunks);
  if (!buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) throw new Error('Kein PNG-Bild.');
  fs.writeFileSync(path.join(VORSCHAU, `${id}.png`), buf);
  db.prepare('UPDATE submissions SET vorschau = ? WHERE id = ?').run(`${id}.png`, id);
}

export function deleteSubmission(id: number) {
  const r = getRow(id);
  if (!r) throw new Error('Datei nicht gefunden.');
  db.prepare('DELETE FROM submissions WHERE id = ?').run(id);
  fs.rmSync(path.join(ABGABEN, r.pfad), { force: true });
  if (r.vorschau) fs.rmSync(path.join(VORSCHAU, r.vorschau), { force: true });
}

import { Router } from 'express';
import { publicState } from '../state.js';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { ROOT } from '../db.js';
import { config } from '../config.js';
import { makeZip } from '../zip.js';
import { journal } from '../tasks.js';
import { ABGABEN, VORSCHAU, getRow, listSubmissions } from '../files.js';
import { isSetup, isTeacher, setupPassword, login, logout } from '../auth.js';

export const pub = Router();

pub.get('/state', (_req, res) => res.json(publicState()));

// Kiosk-Vollbild am Mini-PC beenden. Nur von diesem PC selbst (localhost) erlaubt.
const LOKAL = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
pub.post('/kiosk/beenden', (req, res) => {
  if (!LOKAL.has(req.socket.remoteAddress ?? '')) return res.status(403).json({ error: 'Nur am Mini-PC selbst möglich.' });
  if (process.platform !== 'win32') return res.status(400).json({ error: 'Nur unter Windows möglich.' });
  const ps = "Get-CimInstance Win32_Process -Filter \"Name='chrome.exe' OR Name='msedge.exe'\" | Where-Object { $_.CommandLine -like '*Projektwerk-Kiosk-Profil*' } | Invoke-CimMethod -MethodName Terminate | Out-Null";
  res.json({ ok: true });
  execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { windowsHide: true, timeout: 20_000 }, () => {});
});

pub.get('/auth/status', (req, res) => res.json({ setup: isSetup(), loggedIn: isTeacher(req) }));

pub.post('/auth/setup', async (req, res) => {
  if (isSetup()) return res.status(409).json({ error: 'Das Passwort wurde bereits festgelegt.' });
  const pw = String(req.body.password ?? '');
  if (pw.length < 6) return res.status(400).json({ error: 'Das Passwort muss mindestens 6 Zeichen haben.' });
  await setupPassword(pw, res);
  res.json({ ok: true });
});

const attempts = new Map<string, { n: number; until: number }>();
pub.post('/auth/login', async (req, res) => {
  const ip = req.ip ?? '?';
  const a = attempts.get(ip);
  if (a && a.until > Date.now()) return res.status(429).json({ error: 'Zu viele Versuche. Bitte eine Minute warten.' });
  if (await login(String(req.body.password ?? ''), res)) {
    attempts.delete(ip);
    return res.json({ ok: true });
  }
  const n = (a?.n ?? 0) + 1;
  attempts.set(ip, { n, until: n >= 5 ? Date.now() + 60_000 : 0 });
  res.status(401).json({ error: 'Falsches Passwort.' });
});

pub.post('/auth/logout', (req, res) => {
  logout(req, res);
  res.json({ ok: true });
});

// 3D-Dateien und Vorschaubilder: nur anzeigbare Formate, damit sie in Vitrine und Fernseher erscheinen
pub.get('/files/:id/model', (req, res) => {
  const r = getRow(Number(req.params.id));
  if (!r || !['stl', '3mf', 'glb', 'obj'].includes(r.typ)) return res.status(404).json({ error: 'Datei nicht gefunden.' });
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.sendFile(path.join(ABGABEN, r.pfad));
});
pub.get('/files/:id/preview.png', (req, res) => {
  const r = getRow(Number(req.params.id));
  if (!r?.vorschau) return res.status(404).end();
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.sendFile(path.join(VORSCHAU, r.vorschau));
});
/** Versionen einer Gruppe für die Detailseite: Name, Version, Datum (keine Inhalte von STEP/F3D). */
pub.get('/groups/:id/journal', (req, res) => res.json(journal(Number(req.params.id))));
pub.get('/groups/:id/files', (req, res) => res.json(listSubmissions(Number(req.params.id))));

/** Fusion-Skript als ZIP; die Adresse des Dashboards wird so eingetragen, wie der Browser sie benutzt. */
pub.get('/fusion-skript.zip', (req, res) => {
  let host = String(req.get('host') ?? '');
  if (!/^[a-z0-9.:\[\]-]+$/i.test(host)) return res.status(400).end();
  // Auf dem Mini-PC selbst heruntergeladen: Netzwerkadresse statt localhost eintragen
  if (/^(localhost|127\.|\[::1\])/.test(host)) {
    const ip = Object.values(os.networkInterfaces()).flat().find((i) => i && i.family === 'IPv4' && !i.internal)?.address;
    if (ip) host = /:\d+$/.test(host) ? `${ip}:${host.split(':').pop()}` : ip;
  }
  const dir = path.join(ROOT, 'server/fusion');
  const py = fs.readFileSync(path.join(dir, 'Projektwerk-Abgabe.py'), 'utf8').replace("'__SERVER__'", JSON.stringify(`http://${host}`))
    .replace("'__FREIGABE__'", JSON.stringify(config.abgabe.freigabeName));
  const zip = makeZip([
    { name: 'Projektwerk-Abgabe/Projektwerk-Abgabe.py', data: Buffer.from(py) },
    { name: 'Projektwerk-Abgabe/Projektwerk-Abgabe.manifest', data: fs.readFileSync(path.join(dir, 'Projektwerk-Abgabe.manifest')) },
    { name: 'Projektwerk-Abgabe/LIESMICH-FUSION.txt', data: fs.readFileSync(path.join(dir, 'LIESMICH-FUSION.txt')) },
  ]);
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', 'attachment; filename="Projektwerk-Abgabe.zip"');
  res.send(zip);
});

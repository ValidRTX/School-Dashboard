import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { db, getSetting, setSetting } from './db.js';

const COOKIE = 'projektwerk_session';

function readCookie(req: Request, name: string): string | undefined {
  const raw = req.headers.cookie ?? '';
  for (const part of raw.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
}

export const isSetup = () => getSetting('admin_password_hash') !== '';

export function isTeacher(req: Request): boolean {
  const token = readCookie(req, COOKIE);
  if (!token) return false;
  return !!db.prepare('SELECT 1 FROM sessions WHERE token = ?').get(token);
}

export function requireTeacher(req: Request, res: Response, next: NextFunction) {
  if (!isTeacher(req)) return res.status(401).json({ error: 'Bitte als Lehrkraft anmelden.' });
  next();
}

function startSession(res: Response) {
  const token = crypto.randomBytes(32).toString('hex');
  db.prepare('INSERT INTO sessions (token) VALUES (?)').run(token);
  res.setHeader('Set-Cookie', `${COOKIE}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${60 * 60 * 24 * 30}`);
}

export async function setupPassword(password: string, res: Response) {
  setSetting('admin_password_hash', await bcrypt.hash(password, 12));
  startSession(res);
}

export async function login(password: string, res: Response): Promise<boolean> {
  const hash = getSetting('admin_password_hash');
  if (!hash || !(await bcrypt.compare(password, hash))) return false;
  startSession(res);
  return true;
}

export function logout(req: Request, res: Response) {
  const token = readCookie(req, COOKIE);
  if (token) db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
  res.setHeader('Set-Cookie', `${COOKIE}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0`);
}

import crypto from 'node:crypto';
import { db } from './db.js';

export const FARBEN = ['#38bdf8', '#f472b6', '#a3e635', '#fbbf24', '#c084fc', '#34d399', '#fb923c', '#60a5fa', '#f87171', '#2dd4bf', '#e879f9', '#facc15'];
export const SYMBOLE = ['rocket', 'star', 'cpu', 'box', 'wrench', 'zap', 'leaf', 'anchor', 'flame', 'gem', 'heart', 'moon', 'sun', 'cog', 'puzzle', 'hexagon'];
export const MAX_GROUP_SIZE = 3;

export const newPin = () => String(crypto.randomInt(0, 10000)).padStart(4, '0');

function nextNumber(): number {
  const used = new Set((db.prepare('SELECT nummer FROM groups').all() as { nummer: number }[]).map((r) => r.nummer));
  let n = 1;
  while (used.has(n)) n++;
  return n;
}

export function createGroup(memberIds: number[], opts: { name?: string; isTest?: boolean; projectId?: number | null } = {}): number {
  if (memberIds.length > MAX_GROUP_SIZE) throw new Error(`Eine Gruppe hat höchstens ${MAX_GROUP_SIZE} Mitglieder.`);
  const nummer = nextNumber();
  const id = db.prepare('INSERT INTO groups (nummer, name, farbe, symbol, pin, project_id, is_test) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(nummer, opts.name?.trim() || `Gruppe ${String(nummer).padStart(2, '0')}`, FARBEN[(nummer - 1) % FARBEN.length],
      SYMBOLE[(nummer - 1) % SYMBOLE.length], newPin(), opts.projectId ?? null, opts.isTest ? 1 : 0).lastInsertRowid as number;
  memberIds.forEach((sid, i) => moveStudent(sid, id, i));
  return id;
}

/** Schüler in eine Gruppe verschieben (oder mit groupId = null aus jeder Gruppe nehmen). */
export function moveStudent(studentId: number, groupId: number | null, position?: number) {
  if (groupId !== null) {
    const size = (db.prepare('SELECT COUNT(*) AS n FROM group_members WHERE group_id = ? AND student_id != ?').get(groupId, studentId) as { n: number }).n;
    if (size >= MAX_GROUP_SIZE) throw new Error(`Diese Gruppe ist voll (höchstens ${MAX_GROUP_SIZE}).`);
  }
  db.prepare('DELETE FROM group_members WHERE student_id = ?').run(studentId);
  if (groupId !== null) {
    const pos = position ?? (db.prepare('SELECT COALESCE(MAX(position), -1) + 1 AS p FROM group_members WHERE group_id = ?').get(groupId) as { p: number }).p;
    db.prepare('INSERT INTO group_members (group_id, student_id, position) VALUES (?, ?, ?)').run(groupId, studentId, pos);
  }
}

/** Fisher-Yates-Mischen und Aufteilen in Gruppen der gewünschten Größe. Rest wird verteilt (Dreiergruppen statt Einzelner). */
export function randomGroups(ids: number[], size: number): number[][] {
  const a = [...ids];
  for (let i = a.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  if (size <= 1) return a.map((x) => [x]);
  const out: number[][] = [];
  for (let i = 0; i < a.length; i += size) out.push(a.slice(i, i + size));
  const last = out[out.length - 1];
  if (out.length > 1 && last.length === 1) {
    // Niemand soll allein übrig bleiben: bei Zweierteams entsteht eine Dreiergruppe,
    // bei Dreiergruppen werden die letzten beiden Gruppen zu 2 + 2.
    if (size === 2) out[out.length - 2].push(out.pop()![0]);
    else last.unshift(out[out.length - 2].pop()!);
  }
  return out;
}

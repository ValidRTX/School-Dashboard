// WebUntis-Anbindung über die JSON-RPC-Schnittstelle (nur lesend).
// Zugangsdaten liegen nur in der lokalen Datenbank; das Passwort geht nie an den Browser.
import crypto from 'node:crypto';
import { getSetting, setSetting } from './db.js';
import { getTvSettings, localDate } from './progress.js';
import type { Timetable, TimetableLesson, UntisSettings } from '../../shared/types.js';

interface UntisConfig { enabled: boolean; server: string; school: string; username: string; password: string; klasse: string; projectSubjects: string; icalUrl: string; appKey: string }
interface UntisPeriod { date: number; startTime: number; endTime: number; su?: { id: number; name?: string; longname?: string }[]; kl?: { id: number }[]; code?: string }

const REFRESH_MS = 15 * 60_000;
let cache: { lessons: TimetableLesson[]; at: number } | null = null;
let lastError: string | null = null;
let lastSync: string | null = null;
let inflight: Promise<void> | null = null;

function config(): UntisConfig {
  const base: UntisConfig = { enabled: false, server: '', school: '', username: '', password: '', klasse: '', projectSubjects: '', icalUrl: '', appKey: '' };
  try { return { ...base, ...JSON.parse(getSetting('untis') || '{}') }; } catch { return base; }
}

export function untisSettings(): UntisSettings {
  const c = config();
  return { enabled: c.enabled, server: c.server, school: c.school, username: c.username, hasPassword: !!c.password, hasIcal: !!c.icalUrl, hasAppKey: !!c.appKey, klasse: c.klasse, projectSubjects: c.projectSubjects, lastSync, lastError };
}

export function saveUntisSettings(input: Partial<UntisConfig>) {
  const c = config();
  const str = (v: unknown, max = 120) => (typeof v === 'string' ? v.trim().slice(0, max) : undefined);
  const server = str(input.server);
  if (server !== undefined) {
    const host = server.replace(/^https?:\/\//, '').replace(/\/.*$/, '');
    if (host && !/^[a-z0-9.-]+(:\d+)?$/i.test(host)) throw new Error('Bitte nur die Server-Adresse angeben, z. B. nessa.webuntis.com');
    c.server = host;
  }
  for (const k of ['school', 'username', 'klasse', 'projectSubjects'] as const) {
    const v = str(input[k]);
    if (v !== undefined) c[k] = v;
  }
  if (typeof input.password === 'string' && input.password !== '') c.password = input.password.slice(0, 200); // leer = unverändert
  if (typeof input.icalUrl === 'string') {
    const u = input.icalUrl.trim();
    if (u === '-') c.icalUrl = ''; // „-“ löscht den gespeicherten Link
    else if (u) {
      const allowed = process.env.PROJEKTWERK_UNTIS_HTTP === '1' ? /^(https?|webcal):\/\/\S+$/i : /^(https|webcal):\/\/\S+$/i;
      if (!allowed.test(u)) throw new Error('Der Kalender-Link muss mit https:// oder webcal:// beginnen.');
      c.icalUrl = u.replace(/^webcal:\/\//i, 'https://').slice(0, 1000);
    }
  }
  if (typeof input.appKey === 'string' && input.appKey.trim()) {
    const k = input.appKey.trim();
    if (k === '-') c.appKey = '';
    else if (k.startsWith('untis://')) {
      // Kompletter Inhalt des QR-Codes: untis://setschool?url=…&school=…&user=…&key=…
      const q = new URL(k).searchParams;
      if (!q.get('key') || !q.get('user')) throw new Error('Im QR-Code fehlen Benutzer oder Schlüssel.');
      c.appKey = q.get('key')!.replace(/\s/g, '').toUpperCase();
      c.username = q.get('user')!;
      if (q.get('url')) c.server = q.get('url')!.replace(/^https?:\/\//, '').replace(/\/.*$/, '');
      if (q.get('school')) c.school = q.get('school')!;
    } else {
      const key = k.replace(/\s/g, '').toUpperCase();
      if (!/^[A-Z2-7]+=*$/.test(key)) throw new Error('Der Schlüssel besteht nur aus Buchstaben A–Z und Ziffern 2–7.');
      c.appKey = key;
    }
  }
  if (typeof input.enabled === 'boolean') c.enabled = input.enabled;
  if (c.enabled && !c.icalUrl && (!c.server || !c.school || !c.username || (!c.password && !c.appKey))) throw new Error('Bitte den QR-Code-Schlüssel, einen Kalender-Link oder Benutzername und Passwort angeben.');
  setSetting('untis', JSON.stringify(c));
  cache = null;
  lastError = null;
}

const toTime = (n: number) => `${String(Math.floor(n / 100)).padStart(2, '0')}:${String(n % 100).padStart(2, '0')}`;
const toDate = (n: number) => `${String(n).slice(0, 4)}-${String(n).slice(4, 6)}-${String(n).slice(6, 8)}`;
const untisDate = (d: Date) => Number(localDate(d).replaceAll('-', ''));

export function isProjectSubject(subject: string | null, list: string): boolean {
  const wanted = list.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (!subject || !wanted.length) return false;
  const s = subject.toLowerCase();
  return wanted.some((w) => s === w || s.includes(w));
}

/** Rohdaten aus Untis in unsere Stunden umwandeln (doppelte Einträge zusammenfassen). */
export function mapPeriods(periods: UntisPeriod[], subjects: Map<number, string>, projectSubjects: string): TimetableLesson[] {
  const out = periods.map((p) => {
    const su = p.su?.[0];
    const subject = su ? subjects.get(su.id) ?? su.longname ?? su.name ?? null : null;
    return { date: toDate(p.date), start: toTime(p.startTime), end: toTime(p.endTime), subject, cancelled: p.code === 'cancelled', isProject: isProjectSubject(subject, projectSubjects) };
  });
  const seen = new Set<string>();
  return out
    .sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start))
    .filter((l) => { const k = `${l.date}${l.start}${l.subject}`; if (seen.has(k)) return false; seen.add(k); return true; });
}

/** Einmal-Code (TOTP, RFC 6238) aus dem Schlüssel der Untis-App, wie in der App selbst. */
export function totp(base32: string, time = Date.now()): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const ch of base32.replace(/=+$/, '').toUpperCase()) bits += alphabet.indexOf(ch).toString(2).padStart(5, '0');
  const key = Buffer.from((bits.match(/.{8}/g) ?? []).map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(time / 1000 / 30)));
  const h = crypto.createHmac('sha1', key).update(counter).digest();
  const o = h[h.length - 1] & 0xf;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

const base = (c: UntisConfig) => `${process.env.PROJEKTWERK_UNTIS_HTTP === '1' ? 'http' : 'https'}://${c.server}`;
const cookies = (c: UntisConfig, session: string) => `JSESSIONID=${session}; schoolname=_${Buffer.from(c.school).toString('base64')}`;

/** Anmeldung mit dem QR-Code-Schlüssel (für Konten mit Schul-Anmeldung, z. B. IServ, ohne Untis-Passwort). */
async function appKeyLogin(c: UntisConfig): Promise<{ session: string; id?: number; type?: number }> {
  const now = Date.now();
  const res = await fetch(`${base(c)}/WebUntis/jsonrpc_intern.do?m=getUserData2017&school=${encodeURIComponent(c.school)}&v=i2.2`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: String(now), method: 'getUserData2017', params: [{ auth: { clientTime: now, user: c.username, otp: totp(c.appKey, now) } }], jsonrpc: '2.0' }),
    signal: AbortSignal.timeout(10_000),
  });
  const data = await res.json().catch(() => ({})) as { error?: { message?: string } };
  const session = /JSESSIONID=([^;]+)/.exec(res.headers.getSetCookie().join(';'))?.[1];
  if (data.error || !session) throw new Error('WebUntis: Schlüssel oder Benutzer ungültig (QR-Code neu erzeugen?)');
  // Eigene Person (Schüler) aus der App-Konfiguration
  try {
    const cfg = await fetch(`${base(c)}/WebUntis/api/app/config`, { headers: { Cookie: cookies(c, session) }, signal: AbortSignal.timeout(10_000) }).then((r) => r.json()) as any;
    const user = cfg?.data?.loginServiceConfig?.user;
    const person = user?.persons?.find((p: { id: number }) => p.id === user.personId);
    return { session, id: user?.personId, type: person?.type };
  } catch {
    return { session };
  }
}

async function rpc(c: UntisConfig, method: string, params: unknown, session?: string) {
  const res = await fetch(`${base(c)}/WebUntis/jsonrpc.do?school=${encodeURIComponent(c.school)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(session ? { Cookie: cookies(c, session) } : {}) },
    body: JSON.stringify({ id: String(Date.now()), method, params, jsonrpc: '2.0' }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`WebUntis antwortet mit Fehler ${res.status}`);
  const data = await res.json() as { result?: any; error?: { message?: string; code?: number } };
  if (data.error) throw new Error(data.error.code === -8504 ? 'WebUntis: Benutzername oder Passwort falsch' : `WebUntis: ${data.error.message ?? 'unbekannter Fehler'}`);
  return data.result;
}

/** iCal-Text (Kalender-Abo aus WebUntis) in Stunden umwandeln. Nur die nächsten 14 Tage. */
export function parseIcal(text: string, projectSubjects: string, now = new Date()): TimetableLesson[] {
  const lines = text.replace(/\r?\n[ \t]/g, '').split(/\r?\n/); // gefaltete Zeilen zusammenfügen
  const unescape = (v: string) => v.replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1').trim();
  const toLocal = (v: string) => {
    const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/.exec(v);
    if (!m) return null;
    // Mit Z = UTC, sonst Ortszeit (TZID der Schule = Zeitzone des Lehrer-PCs)
    return m[7] ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5])) : new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  };
  const hm = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const from = localDate(now);
  const until = new Date(now); until.setDate(until.getDate() + 14);
  const out: TimetableLesson[] = [];
  let ev: Record<string, string> | null = null;
  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') ev = {};
    else if (line === 'END:VEVENT' && ev) {
      const start = toLocal(ev.DTSTART ?? ''), end = toLocal(ev.DTEND ?? '');
      if (start && end && localDate(start) >= from && start <= until) {
        const subject = ev.SUMMARY ? unescape(ev.SUMMARY) : null;
        out.push({ date: localDate(start), start: hm(start), end: hm(end), subject, cancelled: /CANCELLED/i.test(ev.STATUS ?? ''), isProject: isProjectSubject(subject, projectSubjects) });
      }
      ev = null;
    } else if (ev) {
      const i = line.indexOf(':');
      if (i > 0) ev[line.slice(0, i).split(';')[0].toUpperCase()] = line.slice(i + 1);
    }
  }
  return out.sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
}

async function syncIcal(c: UntisConfig) {
  const res = await fetch(c.icalUrl, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(res.status === 401 || res.status === 403 ? 'Kalender-Link ungültig oder abgelaufen' : `Kalender-Link antwortet mit Fehler ${res.status}`);
  const text = await res.text();
  if (!text.includes('BEGIN:VCALENDAR')) throw new Error('Der Link liefert keinen Kalender (iCal)');
  cache = { lessons: parseIcal(text, c.projectSubjects), at: Date.now() };
}

/** Holt die nächsten 14 Tage aus WebUntis: per Kalender-Link oder per Login. */
async function sync() {
  const c = config();
  if (!c.enabled) return;
  if (c.icalUrl) {
    try {
      await syncIcal(c);
      lastSync = new Date().toISOString();
      lastError = null;
    } catch (e) {
      lastError = ['TimeoutError', 'TypeError'].includes((e as Error).name) ? 'Kalender nicht erreichbar' : (e as Error).message;
    }
    return;
  }
  let session: string | undefined;
  try {
    let id: number | undefined, type: number | undefined;
    if (c.appKey) {
      const a = await appKeyLogin(c);
      session = a.session; id = a.id; type = a.type;
    } else {
      const auth = await rpc(c, 'authenticate', { user: c.username, password: c.password, client: 'Projektwerk' });
      session = auth.sessionId; id = auth.personId; type = auth.personType;
    }
    if (c.klasse || !id) {
      const klassen = await rpc(c, 'getKlassen', {}, session) as { id: number; name: string }[];
      const wanted = c.klasse || getSetting('klasse');
      const k = klassen.find((x) => x.name.toLowerCase() === wanted.toLowerCase());
      if (!k) throw new Error(`WebUntis: Klasse „${wanted}“ nicht gefunden`);
      id = k.id; type = 1;
    }
    const start = new Date(); const end = new Date(); end.setDate(end.getDate() + 14);
    const periods = await rpc(c, 'getTimetable', { id, type, startDate: untisDate(start), endDate: untisDate(end) }, session) as UntisPeriod[];
    const subjects = new Map<number, string>();
    try {
      for (const s of await rpc(c, 'getSubjects', {}, session) as { id: number; name: string; longName?: string }[]) subjects.set(s.id, s.longName || s.name);
    } catch { /* Schülerkonten dürfen das teils nicht; dann Namen aus dem Stundenplan */ }
    cache = { lessons: mapPeriods(periods, subjects, c.projectSubjects), at: Date.now() };
    lastSync = new Date().toISOString();
    lastError = null;
  } catch (e) {
    lastError = ['TimeoutError', 'TypeError'].includes((e as Error).name) ? 'WebUntis nicht erreichbar' : (e as Error).message;
  } finally {
    if (session) await rpc(c, 'logout', {}, session).catch(() => {});
  }
}

/** Startet bei Bedarf eine Aktualisierung im Hintergrund; `onDone` meldet neue Daten an die Bildschirme. */
export function refreshUntis(onDone: () => void, force = false) {
  if (!config().enabled || inflight) return inflight;
  if (!force && cache && Date.now() - cache.at < REFRESH_MS) return null;
  inflight = sync().finally(() => { inflight = null; onDone(); });
  return inflight;
}

/** Manueller Stundenplan als Rückfall (ohne Fächer). */
function manualLessons(): TimetableLesson[] {
  const { schedule } = getTvSettings();
  const out: TimetableLesson[] = [];
  for (let i = 0; i < 14; i++) {
    const d = new Date(); d.setDate(d.getDate() + i);
    for (const l of schedule[String(d.getDay()) as keyof typeof schedule] ?? []) {
      out.push({ date: localDate(d), start: l.start, end: l.end, subject: null, cancelled: false, isProject: false });
    }
  }
  return out;
}

export function timetable(now = new Date()): Timetable {
  const c = config();
  const useUntis = c.enabled && !!cache;
  const lessons = useUntis ? cache!.lessons : manualLessons();
  const today = localDate(now);
  const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const upcoming = lessons.filter((l) => l.date > today || (l.date === today && l.end > hhmm));
  // Ganzer Tagesplan: heute, solange noch Unterricht ist, sonst der nächste Tag mit Unterricht
  const dayDate = upcoming[0]?.date ?? null;
  return {
    source: useUntis ? 'untis' : 'manual',
    day: dayDate ? { date: dayDate, lessons: lessons.filter((l) => l.date === dayDate) } : null,
    today: lessons.filter((l) => l.date === today && !l.cancelled),
    upcoming: upcoming.slice(0, 8),
    nextProject: upcoming.find((l) => l.isProject && !l.cancelled) ?? null,
    error: c.enabled && lastError ? `${lastError}${useUntis ? '' : ', manueller Stundenplan aktiv'}` : null,
  };
}

import { db, getSetting, setSetting } from './db.js';
import type { ClassStats, GroupProgress, GroupStatus, Schedule, TvSettings } from '../../shared/types.js';
import { STATUS_ORDER, SEASON_LABEL } from '../../shared/types.js';

interface TaskRow { id: number; titel: string; punkte: number; bonus: number; milestone_id: number; m_titel: string; m_pos: number; t_pos: number; project_id: number }

/** Lokales Datum als YYYY-MM-DD (Server-Zeitzone = Schulzeit). */
export const localDate = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function computeProgress(): { byGroup: Map<number, GroupProgress>; stats: ClassStats } {
  const tasks = db.prepare(`
    SELECT t.id, t.titel, t.punkte, t.bonus, t.milestone_id, m.titel AS m_titel, m.position AS m_pos, t.position AS t_pos, m.project_id
    FROM tasks t JOIN milestones m ON m.id = t.milestone_id ORDER BY m.position, t.position`).all() as TaskRow[];
  const byProject = new Map<number, TaskRow[]>();
  for (const t of tasks) (byProject.get(t.project_id) ?? byProject.set(t.project_id, []).get(t.project_id)!).push(t);

  const statusRows = db.prepare('SELECT group_id, task_id, status FROM task_status').all() as { group_id: number; task_id: number; status: string }[];
  const st = new Map<string, string>();
  for (const r of statusRows) st.set(`${r.group_id}:${r.task_id}`, r.status);

  const help = new Set((db.prepare('SELECT group_id FROM help_requests WHERE resolved_at IS NULL').all() as { group_id: number }[]).map((r) => r.group_id));
  const lastSub = new Map((db.prepare('SELECT group_id, MAX(created_at) AS t FROM submissions GROUP BY group_id').all() as { group_id: number; t: string }[]).map((r) => [r.group_id, r.t]));
  const groups = db.prepare('SELECT id, project_id FROM groups ORDER BY nummer').all() as { id: number; project_id: number | null }[];

  const byGroup = new Map<number, GroupProgress>();
  const byStatus = Object.fromEntries(STATUS_ORDER.map((s) => [s, 0])) as Record<GroupStatus, number>;
  const distribution = [0, 0, 0, 0, 0];
  const msCounts: { titel: string; reached: number }[] = [];
  let sum = 0, counted = 0;

  for (const g of groups) {
    if (g.project_id === null) continue;
    const list = byProject.get(g.project_id) ?? [];
    const required = list.filter((t) => !t.bonus);
    const total = required.reduce((a, t) => a + t.punkte, 0) || 1;
    let confirmed = 0, pending = 0, bonusPoints = 0, anyActivity = false;
    let current: GroupProgress['currentTask'] = null;
    let next: GroupProgress['currentTask'] = null;
    for (const t of list) {
      const s = st.get(`${g.id}:${t.id}`) ?? 'offen';
      if (s !== 'offen') anyActivity = true;
      if (t.bonus) { if (s === 'bestaetigt') bonusPoints += t.punkte; continue; }
      if (s === 'bestaetigt') confirmed += t.punkte;
      else if (s === 'zur_pruefung') pending += t.punkte;
      if (s === 'aktuell' && !current) current = { titel: t.titel, aktuell: true };
      if (!next && (s === 'offen' || s === 'zurueckgegeben')) next = { titel: t.titel, aktuell: false };
    }
    // Meilensteine als Abschnitte auf dem Balken
    const milestones: GroupProgress['milestones'] = [];
    let acc = 0;
    const msIds = [...new Set(required.map((t) => t.milestone_id))];
    msIds.forEach((mid, i) => {
      const ts = required.filter((t) => t.milestone_id === mid);
      const pts = ts.reduce((a, t) => a + t.punkte, 0);
      const reached = ts.every((t) => st.get(`${g.id}:${t.id}`) === 'bestaetigt');
      milestones.push({ id: mid, titel: ts[0].m_titel, start: (acc / total) * 100, end: ((acc + pts) / total) * 100, reached });
      acc += pts;
      msCounts[i] ??= { titel: ts[0].m_titel, reached: 0 };
      if (reached) msCounts[i].reached++;
    });
    const percent = Math.round((confirmed / total) * 1000) / 10;
    const status: GroupStatus = percent >= 100 ? 'fertig' : help.has(g.id) ? 'braucht_hilfe' : pending > 0 ? 'wartet' : anyActivity ? 'in_arbeit' : 'nicht_gestartet';
    byStatus[status]++;
    distribution[percent >= 100 ? 4 : percent > 75 ? 3 : percent > 50 ? 2 : percent > 25 ? 1 : 0]++;
    sum += percent; counted++;
    byGroup.set(g.id, {
      percent,
      pendingPercent: Math.round((pending / total) * 1000) / 10,
      bonusPoints,
      bonusTotal: list.filter((t) => t.bonus).reduce((a, t) => a + t.punkte, 0),
      status,
      currentTask: percent >= 100 ? null : current ?? next,
      milestones,
      lastSubmissionAt: lastSub.get(g.id) ? lastSub.get(g.id)!.replace(' ', 'T') + 'Z' : null,
    });
  }

  const overall = counted ? Math.round((sum / counted) * 10) / 10 : 0;
  const today = localDate();
  const dayStart = new Date(); dayStart.setHours(0, 0, 0, 0);
  const since = dayStart.toISOString().slice(0, 19).replace('T', ' ');
  const stats: ClassStats = {
    groupCount: counted,
    overall,
    byStatus,
    distribution,
    milestones: msCounts,
    today: {
      confirmedTasks: (db.prepare("SELECT COUNT(*) AS n FROM task_events WHERE status = 'bestaetigt' AND created_at >= ?").get(since) as { n: number }).n,
      submissions: (db.prepare('SELECT COUNT(*) AS n FROM submissions WHERE created_at >= ?').get(since) as { n: number }).n,
    },
    history: [],
  };
  // Tageswert fortschreiben, nur an Tagen mit Unterricht bzw. Aktivität
  if (counted) db.prepare('INSERT INTO progress_snapshots (date, value) VALUES (?, ?) ON CONFLICT(date) DO UPDATE SET value = excluded.value').run(today, overall);
  stats.history = (db.prepare('SELECT date, value FROM progress_snapshots ORDER BY date DESC LIMIT 10').all() as { date: string; value: number }[]).reverse();
  return { byGroup, stats };
}

// ---------- Fernseher-Einstellungen ----------
const DEFAULT_SCHEDULE: Schedule = {
  '1': [{ start: '08:00', end: '09:30' }, { start: '09:45', end: '11:15' }, { start: '11:30', end: '13:00' }],
  '2': [{ start: '08:00', end: '09:30' }, { start: '09:45', end: '11:15' }, { start: '11:30', end: '13:00' }],
  '3': [{ start: '08:00', end: '09:30' }, { start: '09:45', end: '11:15' }, { start: '11:30', end: '13:00' }],
  '4': [{ start: '08:00', end: '09:30' }, { start: '09:45', end: '11:15' }, { start: '11:30', end: '13:00' }],
  '5': [{ start: '08:00', end: '09:30' }, { start: '09:45', end: '11:15' }],
  '6': [],
  '0': [],
};

export function getTvSettings(): TvSettings {
  const raw = getSetting('tv');
  const base: TvSettings = { mode: 'scroll', scrollSpeed: 40, pauseSeconds: 8, theme: 'geraet', schedule: DEFAULT_SCHEDULE, deadline: null,
    season: 'auto', effects: true, music: 'aus', youtube: null, volume: 40, abschluss: false, ticker: true, showcase: true, showcaseSeconds: 120 };
  try { return { ...base, ...(raw ? JSON.parse(raw) : {}) }; } catch { return base; }
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
export function saveTvSettings(input: Partial<TvSettings>) {
  const cur = getTvSettings();
  const next: TvSettings = { ...cur };
  if (input.mode === 'scroll' || input.mode === 'pages') next.mode = input.mode;
  if (input.theme === 'geraet' || input.theme === 'dark' || input.theme === 'light') next.theme = input.theme;
  if (input.scrollSpeed !== undefined) next.scrollSpeed = Math.min(200, Math.max(5, Number(input.scrollSpeed) || cur.scrollSpeed));
  if (input.pauseSeconds !== undefined) next.pauseSeconds = Math.min(120, Math.max(1, Number(input.pauseSeconds) || cur.pauseSeconds));
  if (input.deadline !== undefined) {
    if (input.deadline === null || input.deadline === '') next.deadline = null;
    else if (!Number.isNaN(Date.parse(input.deadline))) next.deadline = input.deadline;
    else throw new Error('Die Deadline ist kein gültiges Datum.');
  }
  if (input.season !== undefined) {
    if (!(input.season in SEASON_LABEL)) throw new Error('Unbekannte Jahreszeit.');
    next.season = input.season;
  }
  if (input.effects !== undefined) next.effects = !!input.effects;
  if (input.abschluss !== undefined) next.abschluss = !!input.abschluss;
  if (input.ticker !== undefined) next.ticker = !!input.ticker;
  if (input.showcase !== undefined) next.showcase = !!input.showcase;
  if (input.showcaseSeconds !== undefined) next.showcaseSeconds = Math.min(300, Math.max(10, Math.round(Number(input.showcaseSeconds)) || cur.showcaseSeconds));
  if (input.volume !== undefined) next.volume = Math.min(100, Math.max(0, Math.round(Number(input.volume)) || 0));
  if (input.youtube !== undefined) next.youtube = parseYoutube(input.youtube as unknown);
  if (input.music !== undefined) {
    if (!['aus', 'youtube', 'ordner'].includes(input.music)) throw new Error('Unbekannte Musikquelle.');
    if (input.music === 'youtube' && !next.youtube) throw new Error('Bitte einen YouTube-Link eintragen.');
    next.music = input.music;
  }
  if (input.schedule) {
    const s = {} as Schedule;
    for (const k of ['1', '2', '3', '4', '5', '6', '0'] as const) {
      const lessons = Array.isArray(input.schedule[k]) ? input.schedule[k] : [];
      for (const l of lessons) {
        if (!TIME.test(l.start) || !TIME.test(l.end) || l.start >= l.end) throw new Error('Bitte Zeiten im Format 08:00 angeben, Ende nach Beginn.');
      }
      s[k] = lessons.map((l) => ({ start: l.start, end: l.end })).sort((a, b) => a.start.localeCompare(b.start));
    }
    next.schedule = s;
  }
  setSetting('tv', JSON.stringify(next));
}

const YT_ID = /^[A-Za-z0-9_-]{6,64}$/;
/** Nimmt einen YouTube-Link (Playlist oder Video) und speichert nur Art und ID. */
export function parseYoutube(v: unknown): TvSettings['youtube'] {
  if (v === null || v === '') return null;
  if (typeof v === 'object' && v && YT_ID.test(String((v as any).id)) && ['playlist', 'video'].includes((v as any).kind)) return { kind: (v as any).kind, id: String((v as any).id) };
  let u: URL;
  try { u = new URL(String(v).trim()); } catch { throw new Error('Das ist kein gültiger YouTube-Link.'); }
  if (!/(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com)$/.test(u.hostname)) throw new Error('Bitte einen Link von youtube.com eintragen.');
  const list = u.searchParams.get('list');
  if (list && YT_ID.test(list)) return { kind: 'playlist', id: list };
  const vid = u.hostname === 'youtu.be' ? u.pathname.slice(1) : u.searchParams.get('v') ?? '';
  if (YT_ID.test(vid)) return { kind: 'video', id: vid };
  throw new Error('Im Link wurde keine Playlist und kein Video gefunden.');
}

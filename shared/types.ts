// Gemeinsame Typen für Server und Client

export type ViewMode = 'team' | 'einzel';

export interface Student {
  id: number;
  vorname: string;
  initial: string; // erster Buchstabe des Nachnamens (optional, '' wenn unbekannt)
  anzeigename: string; // z. B. "Max" oder "Max M." bei gleichen Vornamen
  groupId: number | null;
  isTest: boolean;
}

export type GroupStatus = 'nicht_gestartet' | 'in_arbeit' | 'braucht_hilfe' | 'wartet' | 'fertig';
export const STATUS_ORDER: GroupStatus[] = ['nicht_gestartet', 'in_arbeit', 'braucht_hilfe', 'wartet', 'fertig'];
export const STATUS_LABEL: Record<GroupStatus, string> = {
  nicht_gestartet: 'Nicht gestartet',
  in_arbeit: 'In Arbeit',
  braucht_hilfe: 'Braucht Hilfe',
  wartet: 'Wartet auf Prüfung',
  fertig: 'Fertig',
};

export interface MilestoneProgress {
  id: number;
  titel: string;
  start: number; // Position auf dem Balken in Prozent (0–100)
  end: number;
  reached: boolean;
}

export interface GroupProgress {
  percent: number; // bestätigte Pflichtpunkte / alle Pflichtpunkte, 0–100
  pendingPercent: number; // zusätzlich „zur Prüfung“ (schraffiert)
  bonusPoints: number;
  bonusTotal: number;
  status: GroupStatus;
  currentTask: { titel: string; aktuell: boolean } | null; // aktuell=false bedeutet „Als Nächstes“
  milestones: MilestoneProgress[];
  lastSubmissionAt: string | null;
}

export interface ClassStats {
  groupCount: number;
  overall: number; // Durchschnitt aller Gruppen mit Projekt, 0–100
  byStatus: Record<GroupStatus, number>;
  distribution: number[]; // 0–25, 26–50, 51–75, 76–99, 100
  milestones: { titel: string; reached: number }[]; // nach Position (M1…M5)
  today: { confirmedTasks: number; submissions: number };
  history: { date: string; value: number }[]; // Klassenfortschritt je Unterrichtstag
}

export interface Lesson { start: string; end: string } // "08:00"
export type Schedule = Record<'1' | '2' | '3' | '4' | '5' | '6' | '0', Lesson[]>; // getDay()-Schlüssel

export interface TvSettings {
  mode: 'scroll' | 'pages';
  scrollSpeed: number; // Pixel pro Sekunde bei 1080p
  pauseSeconds: number; // Pause am Ende bzw. pro Seite
  theme: 'geraet' | 'dark' | 'light'; // geraet = „Glut-Gerät“ wie die Kommandozentrale
  schedule: Schedule;
  deadline: string | null; // ISO-Datum, z. B. "2026-12-18T12:00"
  season: SeasonSetting;
  effects: boolean; // Schnee, Blätter usw.
  music: 'aus' | 'youtube' | 'ordner';
  youtube: { kind: 'playlist' | 'video'; id: string } | null;
  volume: number; // 0–100
  abschluss: boolean; // Abschlussrunde: Fernseher zeigt, was heute geschafft wurde
  ticker: boolean;
  showcase: boolean; // Projektschau: alle 3D-Modelle gleichzeitig auf kleinen Drehtellern
  showcaseSeconds: number; // Sekunden Tafel zwischen zwei Projektschauen (in Pausen die Hälfte)
}

export type Season = 'herbst' | 'winter' | 'fruehling' | 'sommer';
export type SeasonSetting = Season | 'auto' | 'aus';
export const SEASON_LABEL: Record<SeasonSetting, string> = { auto: 'Automatisch nach Datum', herbst: 'Herbst', winter: 'Winter', fruehling: 'Frühling', sommer: 'Sommer', aus: 'Aus (neutral)' };

/** Jahreszeit nach Monat (meteorologisch). */
export function seasonOf(d: Date): Season {
  const m = d.getMonth();
  return m >= 2 && m <= 4 ? 'fruehling' : m >= 5 && m <= 7 ? 'sommer' : m >= 8 && m <= 10 ? 'herbst' : 'winter';
}

export interface TimetableLesson {
  date: string; // YYYY-MM-DD
  start: string; // "08:00"
  end: string;
  subject: string | null;
  cancelled: boolean;
  isProject: boolean;
}

export interface Timetable {
  source: 'untis' | 'manual';
  today: TimetableLesson[]; // heutige Stunden (für Countdown)
  day: { date: string; lessons: TimetableLesson[] } | null; // ganzer Tagesplan auf dem Fernseher
  upcoming: TimetableLesson[]; // die nächsten Stunden ab jetzt
  nextProject: TimetableLesson | null; // nächste Projektstunde, nur wenn ein Projektfach eingetragen ist
  error: string | null; // z. B. "WebUntis nicht erreichbar, manueller Plan aktiv"
}

export interface UntisSettings {
  enabled: boolean;
  server: string; // z. B. "nessa.webuntis.com"
  school: string;
  username: string;
  hasPassword: boolean; // Passwort selbst wird nie an den Browser geschickt
  hasAppKey: boolean; // Schlüssel aus dem QR-Code der Untis-App ist gespeichert
  hasIcal: boolean; // Kalender-Link ist gespeichert (der Link selbst bleibt auf dem Server)
  klasse: string; // optional: Klassenname statt eigenem Stundenplan
  projectSubjects: string; // Kommagetrennt, z. B. "CAD, TZ"
  lastSync: string | null;
  lastError: string | null;
}

export interface GroupPublic {
  id: number;
  nummer: number;
  name: string;
  farbe: string;
  symbol: string;
  projectId: number | null;
  projectName: string | null;
  members: { id: number; anzeigename: string }[];
  progress: GroupProgress | null;
  model: Submission | null; // neueste anzeigbare 3D-Datei
}

export interface Submission {
  id: number;
  groupId: number;
  version: number;
  dateiname: string;
  typ: string; // stl, 3mf, glb, obj, step, f3d
  groesse: number;
  hasPreview: boolean;
  previewable: boolean;
  quelle: string;
  createdAt: string;
  check: PrintCheckInfo | null; // 3D-Druck-Check (nur STL und OBJ)
}

export interface PrintCheckInfo { dims: [number, number, number]; triangles: number; volumeCm3: number | null; watertight: boolean | null; openEdges: number; warnings: string[] }

export interface GroupAdmin extends GroupPublic {
  pin: string;
  isTest: boolean;
}

export interface ProjectSummary {
  id: number;
  name: string;
  beschreibung: string;
  isTemplate: boolean;
}

export interface PublicState {
  klasse: string;
  schule: SchoolInfo;
  viewMode: ViewMode;
  groups: GroupPublic[];
  ticker: TickerItem[];
  heute: TodayGroup[];
  einzel: { id: number; anzeigename: string; groupId: number | null }[];
  stats: ClassStats;
  tv: TvSettings;
  timetable: Timetable;
  serverTime: string;
}

/** Schulname, Klasse und Untertitel; in /lehrer einstellbar, Vorgabe aus config/projektwerk.json. */
export interface SchoolInfo {
  name: string;
  klasse: string;
  untertitel: string;
}

export interface AdminState {
  viewMode: ViewMode;
  schule: SchoolInfo;
  students: Student[];
  groups: GroupAdmin[];
  projects: ProjectSummary[];
  hasTestData: boolean;
  tv: TvSettings;
  untis: UntisSettings;
  review: ReviewItem[];
  help: HelpItem[];
  missingPreviews: { id: number; typ: string }[]; // Ordner- und Fusion-Abgaben: Vorschau rendert der Lehrer-Browser
}

export interface HelpItem { groupId: number; nummer: number; members: string[]; since: string }

export type LiveEvent =
  | { type: 'changed'; scope: 'state' }
  | { type: 'hello' };

// ---------- Phase 3: Projekte, Aufgaben, Prüfung ----------
export type TaskStatus = 'offen' | 'aktuell' | 'zur_pruefung' | 'bestaetigt' | 'zurueckgegeben';
export const TASK_STATUS_LABEL: Record<TaskStatus, string> = {
  offen: 'Offen', aktuell: 'In Arbeit', zur_pruefung: 'Zur Prüfung', bestaetigt: 'Bestätigt', zurueckgegeben: 'Zurückgegeben',
};

export interface TaskDef { id?: number; titel: string; beschreibung: string; punkte: number; bonus: boolean }
export interface MilestoneDef { id?: number; titel: string; gewicht: number; tasks: TaskDef[] }
export interface ProjectDetail { id: number; name: string; beschreibung: string; isTemplate: boolean; usedBy: number; milestones: MilestoneDef[] }

export interface ChecklistTask extends Required<Pick<TaskDef, 'titel' | 'beschreibung' | 'punkte' | 'bonus'>> {
  id: number;
  status: TaskStatus;
  kommentar: string; // Rückmeldung der Lehrkraft (nur für Gruppe und Lehrkraft, nie auf dem Fernseher)
  updatedAt: string | null;
}
export interface GroupChecklist {
  groupId: number;
  nummer: number;
  name: string;
  members: string[];
  projectName: string | null;
  milestones: { id: number; titel: string; gewicht: number; tasks: ChecklistTask[] }[];
}

export interface ReviewItem {
  groupId: number;
  nummer: number;
  groupName: string;
  members: string[];
  taskId: number;
  titel: string;
  milestone: string;
  punkte: number;
  bonus: boolean;
  since: string;
}

// Phase 5: Abgabeordner
export interface FolderSettings { enabled: boolean; pfad: string }
export interface FolderStatus extends FolderSettings {
  lastScan: string | null;
  error: string | null;
  recent: { datei: string; gruppe: number; ok: boolean; meldung: string; zeit: string }[];
}

// Phase 6: Ticker und Abschlussrunde (nur Erfolge, keine Rangliste)
export interface TickerItem { kind: 'aufgabe' | 'abgabe' | 'meilenstein'; nummer: number; names: string; text: string; zeit: string }
export interface TodayGroup { nummer: number; names: string; farbe: string; tasks: string[]; files: string[]; percentToday: number }

export interface JournalEntry { id: number; text: string; createdAt: string }

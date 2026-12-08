import fs from 'node:fs';
import path from 'node:path';
import { db, ROOT, getSetting, setSetting } from './db.js';
import { config } from './config.js';
import { saveUntisSettings } from './untis.js';
import { saveFolderSettings } from './folder.js';
import { saveTvSettings } from './progress.js';

interface SeedTask { titel: string; beschreibung: string; punkte: number; bonus: boolean }
interface SeedProject { name: string; beschreibung: string; milestones: { titel: string; gewicht: number; tasks: SeedTask[] }[] }

export function insertProject(p: SeedProject, isTemplate = true): number {
  const pid = db.prepare('INSERT INTO projects (name, beschreibung, is_template) VALUES (?, ?, ?)')
    .run(p.name, p.beschreibung ?? '', isTemplate ? 1 : 0).lastInsertRowid as number;
  p.milestones.forEach((m, mi) => {
    const mid = db.prepare('INSERT INTO milestones (project_id, titel, gewicht, position) VALUES (?, ?, ?, ?)')
      .run(pid, m.titel, m.gewicht, mi).lastInsertRowid as number;
    m.tasks.forEach((t, ti) => {
      db.prepare('INSERT INTO tasks (milestone_id, titel, beschreibung, punkte, bonus, position) VALUES (?, ?, ?, ?, ?, ?)')
        .run(mid, t.titel, t.beschreibung ?? '', t.punkte, t.bonus ? 1 : 0, ti);
    });
  });
  return pid;
}

/** Beim allerersten Start die Beispielprojekte anlegen. */
export function seedOnce() {
  if (getSetting('seeded') === '1') return;
  const file = path.join(ROOT, 'server/seed/projects.json');
  const projects = JSON.parse(fs.readFileSync(file, 'utf8')) as SeedProject[];
  db.transaction(() => {
    for (const p of projects) insertProject(p);
    setSetting('seeded', '1');
    if (!getSetting('viewMode')) setSetting('viewMode', 'team');
    if (!getSetting('klasse')) setSetting('klasse', config.schule.klasse);
    if (!getSetting('schulname')) setSetting('schulname', config.schule.name);
    if (!getSetting('untertitel')) setSetting('untertitel', config.schule.untertitel);
  })();
  // Vorgaben aus config/projektwerk.json übernehmen (nur beim ersten Start, danach gilt /lehrer)
  const u = config.untis;
  if (u.server || u.schule || u.klasse) saveUntisSettings({ server: u.server, school: u.schule, klasse: u.klasse });
  if (config.abgabe.ordner) saveFolderSettings({ pfad: config.abgabe.ordner });
  if (Object.keys(config.fernseher).length) {
    try { saveTvSettings(config.fernseher); } catch (e) { console.warn(`Konfiguration „fernseher“ übersprungen: ${(e as Error).message}`); }
  }
}

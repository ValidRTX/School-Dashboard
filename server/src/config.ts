// Schulspezifische Einstellungen aus config/projektwerk.json (optional).
// Die Datei liefert Vorgaben für den ersten Start und Werte, die vor dem Start feststehen müssen
// (Port, Datenordner). Alles andere lässt sich danach in der Lehreransicht unter /lehrer ändern.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { TvSettings } from '../../shared/types.js';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export interface ProjektwerkConfig {
  schule: { name: string; klasse: string; untertitel: string };
  server: { port: number; datenordner: string };
  untis: { server: string; schule: string; klasse: string };
  abgabe: { ordner: string; freigabeName: string };
  fernseher: Partial<TvSettings>;
}

export const DEFAULT_CONFIG: ProjektwerkConfig = {
  schule: { name: '', klasse: 'Meine Klasse', untertitel: 'Projekt-Dashboard' },
  server: { port: 3000, datenordner: '' },
  untis: { server: '', schule: '', klasse: '' },
  abgabe: { ordner: '', freigabeName: 'projektwerk-eingang' },
  fernseher: {},
};

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** Liest die Konfiguration und ergänzt fehlende Werte. Unbekannte Schlüssel werden ignoriert. */
export function loadConfig(file = process.env.PROJEKTWERK_CONFIG ?? path.join(ROOT, 'config', 'projektwerk.json')): ProjektwerkConfig {
  let raw: Record<string, unknown> = {};
  if (fs.existsSync(file)) {
    try { raw = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, '')); }
    catch (e) { throw new Error(`Konfiguration ${file} ist kein gültiges JSON: ${(e as Error).message}`); }
    if (!isObj(raw)) throw new Error(`Konfiguration ${file} muss ein JSON-Objekt sein.`);
  }
  const part = <K extends keyof ProjektwerkConfig>(k: K): ProjektwerkConfig[K] => {
    const def = DEFAULT_CONFIG[k] as Record<string, unknown>;
    const val = isObj(raw[k]) ? (raw[k] as Record<string, unknown>) : {};
    if (k === 'fernseher') return { ...val } as ProjektwerkConfig[K];
    const out: Record<string, unknown> = { ...def };
    for (const key of Object.keys(def)) if (typeof val[key] === typeof def[key]) out[key] = val[key];
    return out as ProjektwerkConfig[K];
  };
  const c: ProjektwerkConfig = { schule: part('schule'), server: part('server'), untis: part('untis'), abgabe: part('abgabe'), fernseher: part('fernseher') };
  if (!Number.isInteger(c.server.port) || c.server.port < 1 || c.server.port > 65535) c.server.port = DEFAULT_CONFIG.server.port;
  if (!/^[\w.-]{1,80}$/.test(c.abgabe.freigabeName)) c.abgabe.freigabeName = DEFAULT_CONFIG.abgabe.freigabeName;
  return c;
}

export const config = loadConfig();

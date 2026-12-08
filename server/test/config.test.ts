import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadConfig, DEFAULT_CONFIG } from '../src/config.js';

const tmp = (content: string) => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'projektwerk-config-')), 'projektwerk.json');
  fs.writeFileSync(f, content);
  return f;
};

test('Ohne Datei gelten die Vorgaben', () => {
  assert.deepEqual(loadConfig(path.join(os.tmpdir(), 'gibt-es-nicht.json')), DEFAULT_CONFIG);
});

test('Werte werden übernommen, falsche Typen und unbekannte Schlüssel ignoriert', () => {
  const c = loadConfig(tmp(JSON.stringify({
    schule: { name: 'Musterschule', klasse: 42, extra: 'x' },
    server: { port: 8080 },
    abgabe: { freigabeName: 'bad name/..' },
    fernseher: { season: 'winter' },
  })));
  assert.equal(c.schule.name, 'Musterschule');
  assert.equal(c.schule.klasse, DEFAULT_CONFIG.schule.klasse);
  assert.equal((c.schule as unknown as Record<string, unknown>).extra, undefined);
  assert.equal(c.server.port, 8080);
  assert.equal(c.abgabe.freigabeName, DEFAULT_CONFIG.abgabe.freigabeName);
  assert.deepEqual(c.fernseher, { season: 'winter' });
});

test('Ungültiger Port fällt auf 3000 zurück, BOM wird toleriert', () => {
  assert.equal(loadConfig(tmp('﻿{"server":{"port":70000}}')).server.port, 3000);
});

test('Kaputtes JSON gibt eine verständliche Meldung', () => {
  assert.throws(() => loadConfig(tmp('{ schule: ')), /kein gültiges JSON/);
});

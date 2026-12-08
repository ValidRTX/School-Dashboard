import express from 'express';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { ROOT, MUSIK, musicFiles } from './db.js';
import { config } from './config.js';
import { seedOnce } from './seed.js';
import { attachLive } from './live.js';
import { pub } from './routes/public.js';
import { admin } from './routes/admin.js';
import { gruppe } from './routes/gruppe.js';
import { refreshUntis } from './untis.js';
import { startFolderWatch } from './folder.js';
import { startDailyBackup } from './maintenance.js';
import { stateChanged } from './live.js';

seedOnce();
refreshUntis(stateChanged);
setInterval(() => refreshUntis(stateChanged), 60_000); // holt nur, wenn die Daten älter als 15 Min sind
startFolderWatch(stateChanged);
startDailyBackup();

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '2mb' }));
app.use('/api', pub);
app.use('/api/admin', admin);
app.use('/api/gruppe', gruppe);

// Musik vom Mini-PC: Dateien in data/musik ablegen
fs.mkdirSync(MUSIK, { recursive: true });
app.get('/api/musik', (_req, res) => res.json({ files: musicFiles() }));
app.use('/musik', express.static(MUSIK, { dotfiles: 'deny', index: false, fallthrough: false }));
app.use('/api', (_req, res) => res.status(404).json({ error: 'Unbekannte Adresse.' }));

const dist = path.join(ROOT, 'dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist, { index: false, maxAge: '1h' }));
  app.get(/.*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

const port = Number(process.env.PORT ?? config.server.port);
const server = http.createServer(app);
attachLive(server);
server.listen(port, '0.0.0.0', () => {
  const ips = Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => i!.address);
  console.log(`\n  Projektwerk läuft${config.schule.name ? ` (${config.schule.name})` : ''}.\n`);
  console.log(`  Auf diesem PC:   http://localhost:${port}/tv`);
  for (const ip of ips) console.log(`  Im Netzwerk:     http://${ip}:${port}/tv   (Lehrer: /lehrer, Abgabe: /upload)`);
  console.log('\n  Beenden mit Strg+C\n');
});

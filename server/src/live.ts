import { WebSocketServer, WebSocket } from 'ws';
import type { Server } from 'node:http';
import type { LiveEvent } from '../../shared/types.js';

let wss: WebSocketServer | null = null;

export function attachLive(server: Server) {
  wss = new WebSocketServer({ server, path: '/ws' });
  wss.on('connection', (ws) => {
    (ws as WebSocket & { alive?: boolean }).alive = true;
    ws.on('pong', () => ((ws as WebSocket & { alive?: boolean }).alive = true));
    ws.send(JSON.stringify({ type: 'hello' } satisfies LiveEvent));
  });
  // Tote Verbindungen regelmäßig aufräumen (wichtig für Dauerbetrieb)
  const timer = setInterval(() => {
    wss?.clients.forEach((ws) => {
      const w = ws as WebSocket & { alive?: boolean };
      if (w.alive === false) return ws.terminate();
      w.alive = false;
      ws.ping();
    });
  }, 30_000);
  wss.on('close', () => clearInterval(timer));
}

export function broadcast(ev: LiveEvent) {
  const msg = JSON.stringify(ev);
  wss?.clients.forEach((c) => c.readyState === WebSocket.OPEN && c.send(msg));
}

export const stateChanged = () => broadcast({ type: 'changed', scope: 'state' });

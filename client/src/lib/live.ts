import { useEffect, useRef, useState } from 'react';
import type { LiveEvent } from '../../../shared/types';

/** WebSocket mit automatischem Neuaufbau (Backoff bis 10 s). */
export function useLive(onEvent: (ev: LiveEvent) => void) {
  const handler = useRef(onEvent);
  handler.current = onEvent;
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    let ws: WebSocket | null = null;
    let retry = 0;
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;
    const connect = () => {
      const proto = location.protocol === 'https:' ? 'wss' : 'ws';
      ws = new WebSocket(`${proto}://${location.host}/ws`);
      ws.onopen = () => {
        retry = 0;
        setConnected(true);
        handler.current({ type: 'changed', scope: 'state' }); // nach Unterbrechung alles neu laden
      };
      ws.onmessage = (m) => {
        try { handler.current(JSON.parse(m.data)); } catch { /* ignorieren */ }
      };
      ws.onclose = () => {
        setConnected(false);
        if (stopped) return;
        timer = setTimeout(connect, Math.min(10_000, 500 * 2 ** retry++));
      };
    };
    connect();
    return () => {
      stopped = true;
      clearTimeout(timer);
      ws?.close();
    };
  }, []);
  return connected;
}

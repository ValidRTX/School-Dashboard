import { useEffect, useRef } from 'react';
import { renderThumbnail, type ModelType } from './models';

/**
 * Rendert fehlende Vorschaubilder (z. B. aus dem Abgabeordner oder dem Fusion-Skript) hier im Browser
 * und schickt sie an den Server. Jede Datei wird pro Seitenaufruf nur einmal versucht.
 */
export function usePreviewFiller(items: { id: number; typ: string }[], post: (id: number, png: Blob) => Promise<unknown>) {
  const tried = useRef(new Set<number>());
  const busy = useRef(false);
  const key = items.map((i) => i.id).join(',');
  useEffect(() => {
    if (busy.current) return;
    const todo = items.filter((i) => !tried.current.has(i.id));
    if (!todo.length) return;
    busy.current = true;
    (async () => {
      for (const it of todo) {
        tried.current.add(it.id);
        try {
          const png = await renderThumbnail(`/api/files/${it.id}/model`, it.typ as ModelType);
          await post(it.id, png);
        } catch { /* Modell nicht lesbar: bleibt ohne Vorschau */ }
      }
      busy.current = false;
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
}

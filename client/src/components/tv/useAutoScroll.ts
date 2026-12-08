import { useEffect, useRef, useState, type RefObject } from 'react';

// Auf ganze Geräte-Pixel runden: Bruchteile lassen Text beim Scrollen schwimmen.
const snapPx = (v: number) => { const d = window.devicePixelRatio || 1; return Math.round(v * d) / d; };

const RESUME_AFTER_MS = 15_000;

/**
 * Anzeigetafel-Scrollen: läuft langsam nach unten, pausiert am Ende, blendet
 * oben wieder ein. Bewegt nur `transform` (kein Layout) für ruhige Bilder über Stunden.
 * Nur echtes Scrollen (Mausrad, Wischen) pausiert, nach 15 s geht es weiter. Eine bloße
 * Mausbewegung (z. B. um „Vollbild beenden“ zu erreichen) hält die Liste nicht an.
 *
 * Hintergrund-Tabs: Browser pausieren rAF und drosseln Timer. Beim Zurückkehren
 * (visibilitychange, focus, pageshow) wird die Benutzer-Pause aufgehoben und die
 * rAF-Schleife neu gestartet, damit sie nie hängen bleibt.
 */
export function useAutoScroll(
  viewport: RefObject<HTMLDivElement | null>,
  content: RefObject<HTMLDivElement | null>,
  opts: { enabled: boolean; speed: number; pauseSeconds: number; loop?: boolean; hold?: RefObject<boolean> },
) {
  const [userPaused, setUserPaused] = useState(false);
  const pausedRef = useRef(false);
  const offset = useRef(0);
  // Brücken zwischen den Effekten: Pause aufheben bzw. rAF-Schleife neu starten
  const resumeRef = useRef<() => void>(() => {});
  const restartRef = useRef<() => void>(() => {});

  // Scroll-Eingaben pausieren das Scrollen (Mausbewegung, Klicks und Tasten nicht)
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    const clearPause = () => {
      if (t !== undefined) clearTimeout(t);
      t = undefined;
      pausedRef.current = false;
      setUserPaused(false);
    };
    const onInput = () => {
      pausedRef.current = true;
      setUserPaused(true);
      if (t !== undefined) clearTimeout(t);
      t = setTimeout(clearPause, RESUME_AFTER_MS);
    };
    const onWheel = (e: WheelEvent) => {
      onInput();
      const v = viewport.current, c = content.current;
      if (!v || !c) return;
      const max = Math.max(0, c.scrollHeight - v.clientHeight);
      offset.current = Math.min(max, Math.max(0, offset.current + e.deltaY));
      c.style.transform = `translate3d(0, ${-snapPx(offset.current)}px, 0)`;
    };
    const evs = ['touchmove'] as const;
    evs.forEach((e) => window.addEventListener(e, onInput, { passive: true }));
    window.addEventListener('wheel', onWheel, { passive: true });
    resumeRef.current = clearPause;
    return () => {
      if (t !== undefined) clearTimeout(t);
      resumeRef.current = () => {};
      evs.forEach((e) => window.removeEventListener(e, onInput));
      window.removeEventListener('wheel', onWheel);
    };
  }, [viewport, content]);

  // Rückkehr in den Tab / Fenster: Pause lösen und Scrollen sicher wieder anstoßen
  useEffect(() => {
    const wake = () => {
      if (document.visibilityState === 'hidden') return;
      resumeRef.current();
      restartRef.current();
    };
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('focus', wake);
    window.addEventListener('pageshow', wake);
    return () => {
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('focus', wake);
      window.removeEventListener('pageshow', wake);
    };
  }, []);

  useEffect(() => {
    const c = content.current;
    if (!opts.enabled || !c) return;
    let raf = 0;
    let vel = 0;
    let last = performance.now();
    let phase: 'start' | 'run' | 'end' | 'fadeout' | 'fadein' = 'start';
    let phaseUntil = last + opts.pauseSeconds * 1000;

    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.max(0, Math.min(100, now - last)); // nach Tab-Wechsel keine Sprünge
      last = now;
      const v = viewport.current;
      if (!v || !c) return;
      // Endlosschleife: Liste liegt zweimal hintereinander, nach der ersten Hälfte nahtlos von vorn
      if (opts.loop) {
        const half = c.scrollHeight / 2;
        if (half <= v.clientHeight + 1) { if (offset.current !== 0) { offset.current = 0; c.style.transform = ''; } return; }
        // weich bremsen und anfahren statt abrupt stehenzubleiben
        const want = pausedRef.current || opts.hold?.current ? 0 : 1;
        vel += (want - vel) * Math.min(1, dt / 450);
        if (vel < 0.002) return;
        offset.current = (offset.current + ((opts.speed * (window.innerHeight / 1080)) / 1000) * dt * vel) % half;
        c.style.transform = `translate3d(0, ${-snapPx(offset.current)}px, 0)`;
        return;
      }
      const max = Math.max(0, c.scrollHeight - v.clientHeight);
      if (max < 2) { // passt alles auf den Bildschirm: nicht scrollen
        if (offset.current !== 0) { offset.current = 0; c.style.transform = ''; }
        return;
      }
      if (pausedRef.current || opts.hold?.current) { phaseUntil += dt; return; }
      const pxPerMs = (opts.speed * (window.innerHeight / 1080)) / 1000;
      switch (phase) {
        case 'start':
          if (now >= phaseUntil) phase = 'run';
          break;
        case 'run':
          offset.current = Math.min(max, offset.current + pxPerMs * dt);
          if (offset.current >= max) { phase = 'end'; phaseUntil = now + opts.pauseSeconds * 1000; }
          break;
        case 'end':
          if (now >= phaseUntil) { phase = 'fadeout'; phaseUntil = now + 700; c.style.opacity = '0'; }
          break;
        case 'fadeout':
          if (now >= phaseUntil) { offset.current = 0; phase = 'fadein'; phaseUntil = now + 700; c.style.opacity = '1'; }
          break;
        case 'fadein':
          if (now >= phaseUntil) { phase = 'start'; phaseUntil = now + opts.pauseSeconds * 1000; }
          break;
      }
      c.style.transform = `translate3d(0, ${-snapPx(offset.current)}px, 0)`;
    };
    // Genau eine Schleife: vorhandenes rAF abbrechen, bevor ein neues geplant wird
    restartRef.current = () => {
      cancelAnimationFrame(raf);
      last = performance.now();
      raf = requestAnimationFrame(tick);
    };
    c.style.transition = 'opacity 700ms cubic-bezier(.2,.7,.2,1)';
    raf = requestAnimationFrame(tick);
    return () => {
      restartRef.current = () => {};
      cancelAnimationFrame(raf);
      c.style.opacity = '1';
    };
  }, [opts.enabled, opts.speed, opts.pauseSeconds, opts.loop, opts.hold, viewport, content]);

  return userPaused;
}

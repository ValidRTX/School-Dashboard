import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { CELL_ASPECT, cellFor, spinCell, type Cell, type OverviewItem } from '../../lib/overview3d';
import { releaseRenderer, showcaseRenderer } from '../../lib/showcase3d';
import { perf } from '../../lib/perf';
import { rgba } from './GroupRow';

/**
 * Ablauf der Projektschau:
 *  prep    – Übersicht liegt unsichtbar über der Tafel, erstes 3D-Bild ist schon gezeichnet
 *  ein     – Überblenden Tafel → Übersicht (nur opacity/transform)
 *  zeigen  – Tafel ist ausgeblendet (wird nicht gezeichnet), alle Modelle drehen sich einmal
 *  zurueck – Tafel wird unsichtbar wieder aufgebaut (ein, zwei Bilder Vorlauf)
 *  raus    – Überblenden Übersicht → Tafel
 */
export type OverviewPhase = 'prep' | 'ein' | 'zeigen' | 'zurueck' | 'raus';

export const FADE = 800;
const SPIN = 12000; // eine Umdrehung
const HOLD = 1000; // nach der letzten Umdrehung kurz stehen lassen
const STAGGER_MAX = 1400; // Startversatz über alle Teller verteilt
export const EASE = 'cubic-bezier(0.4, 0, 0.2, 1)';

interface Layout { w: number; h3d: number; label: number; pos: { x: number; y: number }[]; top: number }

/** Raster für 1–20 (und mehr) Teller: größtmögliche Kacheln, letzte Reihe mittig. */
export function gridLayout(n: number, W: number, H: number): Layout {
  const padX = W * 0.04, top = H * 0.17, bottom = H * 0.05;
  const aw = W - padX * 2, ah = H - top - bottom;
  const gapX = W * 0.014, gapY = H * 0.025;
  const LABEL = 0.24; // Beschriftung: Anteil der Kachelbreite
  let best = { cols: 1, w: 0 };
  for (let cols = 1; cols <= Math.max(1, n); cols++) {
    const rows = Math.ceil(n / cols);
    const byW = (aw - gapX * (cols - 1)) / cols;
    const byH = (ah - gapY * (rows - 1)) / rows / (1 / CELL_ASPECT + LABEL);
    const w = Math.min(byW, byH, W * 0.4);
    if (w > best.w + 0.5) best = { cols, w };
  }
  const w = Math.floor(best.w), h3d = Math.round(w / CELL_ASPECT), label = Math.round(w * LABEL);
  const cols = best.cols, rows = Math.ceil(n / cols);
  const cellH = h3d + label;
  const gridH = rows * cellH + (rows - 1) * gapY;
  const y0 = top + Math.max(0, (ah - gridH) / 2);
  const pos = Array.from({ length: n }, (_, i) => {
    const r = Math.floor(i / cols), c = i % cols;
    const inRow = r === rows - 1 ? n - r * cols : cols;
    const rowW = inRow * w + (inRow - 1) * gapX;
    return { x: Math.round((W - rowW) / 2 + c * (w + gapX)), y: Math.round(y0 + r * (cellH + gapY)) };
  });
  return { w, h3d, label, pos, top };
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** Alle Modelle gleichzeitig, jedes auf seinem Teller; ein WebGL-Renderer für alles. */
export function Overview({ items, onPhase, onDone }: { items: OverviewItem[]; onPhase: (p: OverviewPhase) => void; onDone: () => void }) {
  const [phase, setPhase] = useState<OverviewPhase>('prep');
  const [size, setSize] = useState(() => ({ W: window.innerWidth, H: window.innerHeight }));
  const layout = gridLayout(items.length, size.W, size.H);
  const holder = useRef<HTMLDivElement>(null);
  const spinStart = useRef(0);
  const kick = useRef<() => void>(() => {});
  const cbs = useRef({ onPhase, onDone });
  cbs.current = { onPhase, onDone };
  const n = items.length;
  const stagger = n > 1 ? Math.min(160, STAGGER_MAX / (n - 1)) : 0;
  const use3d = !perf.spar;

  useEffect(() => {
    const r = () => setSize({ W: window.innerWidth, H: window.innerHeight });
    window.addEventListener('resize', r);
    return () => window.removeEventListener('resize', r);
  }, []);

  // Zeitplan
  useEffect(() => {
    cbs.current.onPhase(phase);
    let raf = 0;
    let t: ReturnType<typeof setTimeout> | undefined;
    if (phase === 'prep') raf = requestAnimationFrame(() => { raf = requestAnimationFrame(() => setPhase('ein')); });
    else if (phase === 'ein') t = setTimeout(() => setPhase('zeigen'), FADE + 30);
    else if (phase === 'zeigen') {
      spinStart.current = performance.now();
      kick.current();
      t = setTimeout(() => setPhase('zurueck'), SPIN + stagger * (n - 1) + HOLD);
    } else if (phase === 'zurueck') {
      // Tafel ist wieder sichtbar (noch durchsichtig): zwei Bilder Zeit zum Zeichnen, dann überblenden
      raf = requestAnimationFrame(() => { raf = requestAnimationFrame(() => { t = setTimeout(() => setPhase('raus'), 40); }); });
    } else if (phase === 'raus') t = setTimeout(() => cbs.current.onDone(), FADE + 60);
    return () => { cancelAnimationFrame(raf); if (t) clearTimeout(t); };
  }, [phase, n, stagger]);

  // 3D: eine Leinwand über die ganze Fläche, jede Kachel per Viewport/Scissor
  useLayoutEffect(() => {
    const el = holder.current;
    if (!use3d || !el) return;
    let shared: ReturnType<typeof showcaseRenderer>;
    try { shared = showcaseRenderer(true); } catch { return; }
    const { renderer } = shared;
    const cells = items.map((it) => cellFor(it) ?? null);
    const canvas = renderer.domElement;
    canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none';
    el.appendChild(canvas);
    const { W, H } = size;
    // Auflösung: so scharf wie der Bildschirm (max. 2x), bei sehr vielen Dreiecken vorsichtiger; sinkt nur bei echtem Ruckeln
    const tris = cells.reduce((a, c) => a + (c?.tris ?? 0), 0);
    const maxRatio = Math.min(window.devicePixelRatio || 1, 2, tris > 4_000_000 ? 1 : 2);
    const minRatio = Math.min(1, maxRatio) * (tris > 4_000_000 ? 0.75 : 1);
    let ratio = maxRatio;
    renderer.setPixelRatio(ratio);
    renderer.setSize(W, H, false);

    const draw = (now: number) => {
      renderer.setScissorTest(false);
      renderer.setViewport(0, 0, W, H);
      renderer.clear();
      renderer.setScissorTest(true);
      cells.forEach((c: Cell | null, i) => {
        if (!c) return;
        const p = layout.pos[i];
        spinCell(c, spinStart.current ? (now - spinStart.current - i * stagger) / SPIN : 0);
        const y = H - p.y - layout.h3d; // WebGL zählt von unten
        renderer.setViewport(p.x, y, layout.w, layout.h3d);
        renderer.setScissor(p.x, y, layout.w, layout.h3d);
        renderer.render(c.scene, c.camera);
      });
      renderer.setScissorTest(false);
    };
    draw(0); // erstes Bild vor dem Einblenden

    let raf = 0, winStart = 0, winFrames = 0, warm = false;
    const end = () => spinStart.current + SPIN + stagger * (n - 1);
    const loop = (now: number) => {
      draw(now);
      if (now >= end()) { raf = 0; return; } // alle stehen: nicht weiter zeichnen
      raf = requestAnimationFrame(loop);
      // Bildrate messen; erst bei echtem Ruckeln (< 24 Bilder/s) die Auflösung stufenweise senken
      if (!winStart) { winStart = now; winFrames = 0; return; }
      winFrames++;
      if (now - winStart < 1000) return;
      const fps = (winFrames * 1000) / (now - winStart);
      winStart = 0;
      if (!warm) { warm = true; return; }
      if (fps < 24 && ratio > minRatio) {
        ratio = Math.max(minRatio, Math.round(ratio * 0.8 * 100) / 100);
        renderer.setPixelRatio(ratio);
        renderer.setSize(W, H, false);
      }
    };
    kick.current = () => { if (!raf) raf = requestAnimationFrame(loop); };
    if (spinStart.current) kick.current(); // nach Größenänderung mitten im Drehen
    return () => {
      kick.current = () => {};
      cancelAnimationFrame(raf);
      releaseRenderer(shared);
    };
    // layout hängt nur an size und items
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, size, use3d]);

  const visible = phase === 'ein' || phase === 'zeigen' || phase === 'zurueck';
  const spinning = phase !== 'prep' && phase !== 'ein';
  const fs = (k: number, a: number, b: number) => `${clamp(layout.w * k, a, b)}px`;

  return (
    <div className="fixed inset-0 z-30" data-testid="overview" data-phase={phase}
      style={{ opacity: visible ? 1 : 0, transform: visible ? 'none' : phase === 'prep' ? 'scale(1.035)' : 'scale(1.02)',
        transition: phase === 'prep' ? 'none' : `opacity ${FADE}ms ${EASE}, transform ${FADE}ms ${EASE}`, willChange: 'opacity, transform' }}>
      {/* Kopf */}
      <div className="absolute left-[4vw] right-[4vw] flex items-end justify-between" style={{ top: layout.top * 0.28, height: layout.top * 0.6 }}>
        <div>
          <div className="flex items-center gap-[0.8vw] text-[clamp(14px,0.85vw,34px)] tracking-[0.14em] text-[var(--text-2)] uppercase">
            <span className="h-[2px] w-[2.4vw]" style={{ background: 'var(--accent)', boxShadow: 'var(--glow)' }} />Projektschau
          </div>
          <div className="glow-text mt-[0.6vh] text-[clamp(34px,2.5vw,100px)] leading-[1.1] font-semibold tracking-[-0.02em]">Alle Projekte im Überblick</div>
        </div>
        <div className="text-[clamp(18px,1.05vw,42px)] text-[var(--text-2)] tabular-nums">{n} {n === 1 ? 'Modell' : 'Modelle'}</div>
      </div>

      {/* Lichtschein unter jedem Teller (CSS statt 3D: kostet die Grafikkarte nichts) */}
      {items.map((it, i) => {
        const p = layout.pos[i];
        return <div key={`g${it.groupId}`} className="absolute" aria-hidden
          style={{ left: p.x, top: p.y, width: layout.w, height: layout.h3d,
            background: `radial-gradient(48% 30% at 50% 74%, ${rgba(it.farbe, 0.34)}, transparent 100%)` }} />;
      })}

      {use3d ? <div ref={holder} className="absolute inset-0" data-testid="overview-3d" /> : items.map((it, i) => {
        // Sparmodus (keine Grafikkarte): Vorschaubild auf einem CSS-Teller, sanftes Wiegen statt 3D
        const p = layout.pos[i];
        return (
          <div key={`s${it.groupId}`} className="absolute" style={{ left: p.x, top: p.y, width: layout.w, height: layout.h3d }}>
            <div className="absolute left-[14%] right-[14%] bottom-[12%] h-[20%] rounded-[50%] border-2"
              style={{ borderColor: it.farbe, background: 'radial-gradient(closest-side, #1c2440, #10162a)', boxShadow: `0 0 18px ${rgba(it.farbe, 0.5)}` }} />
            {it.model.hasPreview && (
              <img src={`/api/files/${it.model.id}/preview.png`} alt="" className={`absolute top-[5%] left-[18%] h-[80%] w-[64%] object-contain ${spinning ? 'vitrine-wiegen' : ''}`}
                style={{ animationDelay: `${i * stagger}ms`, animationDuration: `${SPIN}ms` }} />
            )}
          </div>
        );
      })}

      {/* Beschriftung unter jedem Teller */}
      {items.map((it, i) => {
        const p = layout.pos[i];
        return (
          <div key={`l${it.groupId}`} className="absolute flex flex-col items-center text-center" data-testid="overview-cell"
            style={{ left: p.x, top: p.y + layout.h3d, width: layout.w, height: layout.label, paddingTop: layout.label * 0.08 }}>
            <div className="flex max-w-full items-baseline gap-[0.5em] leading-[1.2]" style={{ fontSize: fs(0.08, 15, 60) }}>
              <span className="grp-num shrink-0 font-mono font-medium" style={{ color: it.farbe, textShadow: `0 0 14px ${rgba(it.farbe, 0.55)}` }}>{String(it.nummer).padStart(2, '0')}</span>
              <span className="min-w-0 truncate font-medium text-[var(--text-1)]">{it.name}</span>
            </div>
            <div className="max-w-full truncate leading-[1.25]" style={{ fontSize: fs(0.062, 13, 46), color: it.farbe }}>{it.projekt}</div>
          </div>
        );
      })}
    </div>
  );
}

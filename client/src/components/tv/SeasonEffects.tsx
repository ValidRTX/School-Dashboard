import { useEffect, useRef } from 'react';

import type { Season } from '../../../../shared/types';
export type { Season };

interface Particle {
  x: number; y: number; size: number; speed: number;
  rot: number; vrot: number; phase: number; freq: number;
  alpha: number; color: string;
}

const LEAF_COLORS = ['#c8743a', '#b5542e', '#d9a441', '#8a5a2b'];
const PETAL_COLORS = ['#f2b8c6', '#f7d4dc', '#ffffff'];
const rand = (a: number, b: number) => a + Math.random() * (b - a);

function respawn(p: Particle, s: Season, w: number, h: number, initial: boolean) {
  p.phase = rand(0, Math.PI * 2);
  p.rot = rand(0, Math.PI * 2);
  p.x = rand(0, w);
  p.y = initial ? rand(0, h) : s === 'sommer' ? h + 10 : -15;
  switch (s) {
    case 'winter':
      p.size = rand(1.5, 4); p.speed = rand(20, 60); p.freq = rand(0.4, 1);
      p.alpha = p.size > 3.2 ? rand(0.25, 0.32) : rand(0.35, 0.55); p.vrot = 0;
      p.color = '#ffffff'; break;
    case 'herbst':
      p.size = rand(10, 18); p.speed = rand(25, 55); p.freq = rand(0.5, 1.2);
      p.vrot = rand(-1.2, 1.2); p.alpha = rand(0.4, 0.7);
      p.color = LEAF_COLORS[(Math.random() * LEAF_COLORS.length) | 0]; break;
    case 'fruehling':
      p.size = rand(4, 8); p.speed = rand(25, 50); p.freq = rand(0.8, 1.6);
      p.vrot = rand(-0.8, 0.8); p.alpha = rand(0.4, 0.65);
      p.color = PETAL_COLORS[(Math.random() * PETAL_COLORS.length) | 0];
      if (!initial) p.x = rand(-w * 0.3, w); break;
    default:
      p.size = rand(1.5, 3); p.speed = rand(8, 20); p.freq = rand(0.6, 1.4);
      p.vrot = 0; p.alpha = rand(0.25, 0.55); p.color = '#f2d27a';
  }
}

/** paused: Schleife steht (z. B. während der Projektschau), Teilchen bleiben, wo sie sind. */
export function SeasonEffects({ season, intensity = 1, paused = false }: { season: Season; intensity?: number; paused?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const pausedRef = useRef(paused);
  const resume = useRef<() => void>(() => {});
  pausedRef.current = paused;
  useEffect(() => { if (!paused) resume.current(); }, [paused]);
  const reduced =
    typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (reduced || !canvas || !ctx) return;

    let w = 0, h = 0, dpr = 1, raf = 0, last = 0, time = 0;
    let particles: Particle[] = [];

    const init = () => {
      const count = Math.min(90, Math.round(45 * intensity * (w / 1920)));
      particles = Array.from({ length: Math.max(0, count) }, () => {
        const p = { vrot: 0 } as Particle & { vrot: number };
        respawn(p, season, w, h, true);
        return p;
      });
    };
    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      w = window.innerWidth; h = window.innerHeight;
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      init();
    };

    const draw = (p: Particle) => {
      ctx.globalAlpha = p.alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      if (season === 'winter' || season === 'sommer') {
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      } else {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        if (season === 'herbst') {
          const l = p.size;
          ctx.moveTo(-l / 2, 0);
          ctx.quadraticCurveTo(0, -l * 0.45, l / 2, 0);
          ctx.quadraticCurveTo(0, l * 0.45, -l / 2, 0);
        } else {
          ctx.ellipse(0, 0, p.size, p.size * 0.55, 0, 0, Math.PI * 2);
        }
        ctx.restore();
      }
      ctx.fill();
    };

    const frame = (now: number) => {
      if (pausedRef.current) { raf = 0; last = 0; return; } // kein rAF, solange pausiert
      raf = requestAnimationFrame(frame);
      if (document.hidden) { last = 0; return; }
      const dt = last ? Math.min((now - last) / 1000, 0.05) : 0;
      last = now; time += dt;
      ctx.clearRect(0, 0, w, h);
      for (const p of particles as (Particle & { vrot: number })[]) {
        const s = Math.sin(time * p.freq + p.phase);
        p.rot += p.vrot * dt;
        if (season === 'sommer') {
          p.y -= p.speed * dt; p.x += s * 10 * dt;
          p.alpha = 0.25 + 0.3 * (0.5 + 0.5 * Math.sin(time * 1.5 * p.freq + p.phase));
          if (p.y < -10) respawn(p, season, w, h, false);
        } else {
          p.y += p.speed * dt;
          p.x += (season === 'fruehling' ? p.speed * 0.8 + s * 15 : s * (season === 'herbst' ? 30 : 15)) * dt;
          if (p.y > h + 15 || p.x > w + 15) respawn(p, season, w, h, false);
        }
        draw(p);
      }
      ctx.globalAlpha = 1;
    };

    resize();
    window.addEventListener('resize', resize);
    raf = requestAnimationFrame(frame);
    resume.current = () => { if (!raf) raf = requestAnimationFrame(frame); };
    return () => { resume.current = () => {}; cancelAnimationFrame(raf); window.removeEventListener('resize', resize); };
  }, [season, intensity, reduced]);

  if (reduced) return null;
  return <canvas ref={ref} aria-hidden className="pointer-events-none fixed inset-0 z-0" />;
}

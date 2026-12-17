import { Circle, CircleCheck, CircleDot, Hand, Hourglass } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useGeraet } from './look';

/** Zahl zählt weich zum neuen Wert hoch. */
function useCountUp(target: number, ms = 1400) {
  const [v, setV] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    const a = from.current, t0 = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / ms), e = 1 - Math.pow(1 - t, 3);
      const x = a + (target - a) * e;
      setV(x); from.current = x;
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return v;
}
import { STATUS_LABEL, STATUS_ORDER } from '../../../../shared/types';
import type { ClassStats, GroupStatus } from '../../../../shared/types';

// Eine Kurve, wenige Dauern (unslop tokens)
export const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';
const TWEEN = `600ms ${EASE}`;
export const NNBSP = ' ';

const T_HEAD = 'text-[clamp(13px,0.72vw,28px)] text-[var(--text-3)]';
const T_BODY = 'text-[clamp(16px,0.92vw,36px)] text-[var(--text-1)]';
const clamp01 = (n: number) => (Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : 0);

export function Section({ title, children, className = '' }: { title: string; children: ReactNode; className?: string }) {
  return (
    <section className={`flex flex-col gap-[1vh] border-t border-[var(--line)] pt-[1.6vh] ${className}`}>
      <h3 className={T_HEAD}>{title}</h3>
      {children}
    </section>
  );
}

/** Drehregler wie in der Kommandozentrale: 25 Lampen im Kreis, Zeiger zeigt den Klassenfortschritt. */
export function Drehregler({ value }: { value: number }) {
  const v = useCountUp(clamp01(value));
  const ziel = clamp01(value);
  const punkte = Array.from({ length: 25 }, (_, j) => {
    const a = ((j * 11.25 - 225) * Math.PI) / 180;
    return { x: 60 + 56 * Math.cos(a), y: 60 + 56 * Math.sin(a), an: (j * 100) / 24 <= v + 0.01 };
  });
  return (
    <div className="flex w-[6.4vw] min-w-[112px] shrink-0 flex-col items-center">
      <svg viewBox="0 0 120 120" className="w-full overflow-visible" aria-hidden>
        <defs><radialGradient id="g-metall" cx=".38" cy=".25" r=".9"><stop className="g-m1" offset="0" /><stop className="g-m2" offset=".55" /><stop className="g-m3" offset="1" /></radialGradient></defs>
        {punkte.map((p, j) => <circle key={j} className={`g-punkt ${p.an ? 'an' : ''}`} cx={p.x} cy={p.y} r="2.6" />)}
        <circle className="g-schatten" cx="60" cy="66" r="43" />
        <circle className="g-rand" cx="60" cy="60" r="43" />
        <circle cx="60" cy="59" r="41" fill="url(#g-metall)" />
        <circle className="g-kappe" cx="60" cy="59" r="31" />
        <rect className="g-zeiger" x="57.5" y="21" width="5" height="20" rx="2.5" style={{ transform: `rotate(${ziel * 2.7 - 135}deg)` }} />
      </svg>
      <span className="-mt-[0.4vh] text-[clamp(24px,1.6vw,64px)] font-light tabular-nums tracking-[-0.04em]">{Math.round(v)}<span className="text-[0.5em] text-[var(--text-2)]">{NNBSP}%</span></span>
    </div>
  );
}

export function ProgressRing({ value }: { value: number }) {
  const geraet = useGeraet();
  const v = useCountUp(clamp01(value));
  if (geraet) return <Drehregler value={value} />;
  const r = 46, c = 2 * Math.PI * r;
  return (
    <div className="relative aspect-square w-[6.4vw] min-w-[112px] shrink-0">
      <svg viewBox="0 0 100 100" className="glow-svg absolute inset-0 h-full w-full -rotate-90">
        <defs><linearGradient id="ring-grad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="var(--accent)" /><stop offset="1" stopColor="var(--accent-2)" /></linearGradient></defs>
        <circle cx="50" cy="50" r={r} fill="none" stroke="var(--line-2)" strokeWidth="5" />
        <circle cx="50" cy="50" r={r} fill="none" stroke="url(#ring-grad)" strokeWidth="5" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - v / 100)} />
      </svg>
      <div className="absolute inset-0 grid place-items-center">
        <span className="font-mono text-[clamp(24px,1.6vw,64px)] font-medium tabular-nums">{Math.round(v)}<span className="text-[0.6em] text-[var(--text-2)]">{NNBSP}%</span></span>
      </div>
    </div>
  );
}

const ICONS: Record<GroupStatus, typeof Circle> = { nicht_gestartet: Circle, in_arbeit: CircleDot, braucht_hilfe: Hand, wartet: Hourglass, fertig: CircleCheck };
// Farbe nur, wo sie etwas bedeutet: Hilfe und Fertig
const COLORS: Record<GroupStatus, string> = { nicht_gestartet: 'var(--text-3)', in_arbeit: 'var(--text-2)', braucht_hilfe: 'var(--help)', wartet: 'var(--wait)', fertig: 'var(--ok)' };

export function StatusIcon({ status, className }: { status: GroupStatus; className?: string }) {
  const Icon = ICONS[status];
  return <Icon aria-hidden strokeWidth={1.5} className={className ?? 'size-[1.1em] shrink-0'} style={{ color: COLORS[status] }} />;
}

/** Kopf der Statistik: Ring für die Klasse und Gruppen je Status. */
export function ClassSummary({ stats }: { stats: ClassStats }) {
  return (
    <section className="flex items-center gap-[1.4vw]">
      <ProgressRing value={stats.overall} />
      <div className="min-w-0 flex-1">
        <h3 className={`${T_HEAD} mb-[0.8vh]`}>Klasse gesamt · {stats.groupCount} Gruppen</h3>
        <ul className="flex flex-col gap-[0.5vh]">
          {STATUS_ORDER.map((s) => (
            <li key={s} className={`flex items-center gap-[0.5vw] ${T_BODY}`}>
              <StatusIcon status={s} />
              <span className="flex-1 truncate text-[var(--text-2)]">{STATUS_LABEL[s]}</span>
              <span className="font-mono tabular-nums">{stats.byStatus[s] ?? 0}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

const BUCKETS = ['0–25', '26–50', '51–75', '76–99', '100'];
const SHADES = ['var(--line-2)', 'var(--wait)', 'var(--accent-2)', 'var(--accent)', 'var(--ok)'];

/** Verteilung als ein gestapelter Balken (Anteil) mit Legende. */
export function Distribution({ distribution }: { distribution: number[] }) {
  const total = distribution.reduce((a, b) => a + b, 0) || 1;
  return (
    <Section title="Verteilung des Fortschritts">
      <div className="flex h-[0.9vh] min-h-2 gap-[2px] overflow-hidden rounded-full">
        {distribution.map((n, i) => n > 0 && (
          <div key={i} style={{ flexGrow: n, background: SHADES[i], transition: `flex-grow ${TWEEN}` }} />
        ))}
      </div>
      <ul className="grid grid-cols-5 gap-[0.4vw]">
        {BUCKETS.map((b, i) => (
          <li key={b} className="flex flex-col">
            <span className="font-mono text-[clamp(16px,0.92vw,36px)] tabular-nums">{distribution[i] ?? 0}</span>
            <span className="flex items-center gap-[0.3vw] whitespace-nowrap text-[clamp(11px,0.6vw,24px)] text-[var(--text-3)]">
              <i className="inline-block size-[0.5vw] min-h-1.5 min-w-1.5 rounded-[2px]" style={{ background: SHADES[i] }} />{b}{NNBSP}%
            </span>
          </li>
        ))}
      </ul>
      <span className="sr-only">{total} Gruppen</span>
    </Section>
  );
}

export function MilestoneCounts({ milestones, groupCount }: { milestones: ClassStats['milestones']; groupCount: number }) {
  const geraet = useGeraet();
  return (
    <Section title="Meilensteine erreicht">
      <ul className="flex flex-col gap-[0.6vh]">
        {milestones.map((m, i) => {
          const pct = groupCount ? clamp01((m.reached / groupCount) * 100) : 0;
          return (
            <li key={`${i}${m.titel}`} className={`grid grid-cols-[minmax(0,1.4fr)_1fr_3.2em] items-center gap-[0.7vw] ${T_BODY}`}>
              <span className="truncate"><span className="font-mono text-[var(--text-3)]">M{i + 1}</span> {m.titel}</span>
              <div className={geraet ? 'g-balken-mulde h-[0.9vh] min-h-2' : 'h-[3px] rounded-full bg-[var(--line-2)]'}>
                <div className="h-full origin-left rounded-full" style={{ background: 'linear-gradient(90deg, var(--accent-2), var(--accent))', boxShadow: 'var(--glow)', transform: `scaleX(${pct / 100})`, transition: `transform ${TWEEN}` }} />
              </div>
              <span className="text-right font-mono tabular-nums text-[var(--text-2)]">{m.reached}/{groupCount}</span>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

export function TodayCounts({ today }: { today: ClassStats['today'] }) {
  return (
    <Section title="Heute neu">
      <div className={`flex gap-[1.6vw] ${T_BODY}`}>
        <span><span className="font-mono tabular-nums">{today.confirmedTasks}</span> <span className="text-[var(--text-2)]">{today.confirmedTasks === 1 ? 'Aufgabe' : 'Aufgaben'} bestätigt</span></span>
        <span><span className="font-mono tabular-nums">{today.submissions}</span> <span className="text-[var(--text-2)]">{today.submissions === 1 ? 'Abgabe' : 'Abgaben'}</span></span>
      </div>
    </Section>
  );
}

const shortDate = (d: string) => { const m = /^\d{4}-(\d{2})-(\d{2})/.exec(d); return m ? `${m[2]}.${m[1]}.` : d; };

/** Liniendiagramm: Klassenfortschritt je Unterrichtstag. */
export function HistoryChart({ history }: { history: ClassStats['history'] }) {
  const geraet = useGeraet();
  if (history.length < 2) {
    return <Section title="Verlauf"><p className={`${T_BODY} text-[var(--text-3)]`}>Erscheint nach der zweiten Stunde</p></Section>;
  }
  if (geraet) {
    // LED-Säulen: die letzten 10 Unterrichtstage, der neueste leuchtet
    const last = history.slice(-10);
    return (
      <Section title={`Verlauf der Klasse · ${Math.round(last[last.length - 1].value)}${NNBSP}%`} className="min-h-0 flex-1">
        <div className="g-saeulen" role="img" aria-label="Klassenfortschritt je Unterrichtstag">
          {last.map((h, i) => (
            <div key={h.date} className={`g-saeule ${i === last.length - 1 ? 'jetzt' : ''}`}>
              <i><u style={{ '--v': clamp01(h.value) / 100, '--i': i } as React.CSSProperties} /></i>
              <small>{shortDate(h.date).slice(0, 5)}</small>
            </div>
          ))}
        </div>
      </Section>
    );
  }
  const W = 400, H = 150, L = 34, R = 30, T = 14, B = 26;
  const x = (i: number) => L + (i / (history.length - 1)) * (W - L - R);
  const y = (v: number) => T + (1 - clamp01(v) / 100) * (H - T - B);
  const pts = history.map((h, i) => [x(i), y(h.value)] as const);
  const path = pts.map(([px, py], i) => `${i ? 'L' : 'M'}${px.toFixed(1)} ${py.toFixed(1)}`).join(' ');
  const [lx, ly] = pts[pts.length - 1];
  const step = Math.ceil(history.length / 4);
  const label = { fill: 'var(--text-3)', fontSize: 11, fontFamily: 'var(--font-mono)' } as const;
  return (
    <Section title="Verlauf der Klasse" className="min-h-0 flex-1">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet" className="block min-h-0 w-full flex-1" role="img" aria-label="Klassenfortschritt je Unterrichtstag">
        {[0, 50, 100].map((g) => (
          <g key={g}>
            <line x1={L} x2={W - R} y1={y(g)} y2={y(g)} stroke="var(--line)" />
            <text x={L - 6} y={y(g) + 4} textAnchor="end" {...label}>{g}</text>
          </g>
        ))}
        {history.map((h, i) => (i % step === 0 || i === history.length - 1) && (
          <text key={h.date} x={x(i)} y={H - 6} textAnchor="middle" {...label}>{shortDate(h.date)}</text>
        ))}
        <defs>
          <linearGradient id="hist-line" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="var(--accent-2)" /><stop offset="1" stopColor="var(--accent)" /></linearGradient>
          <linearGradient id="hist-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--accent)" stopOpacity="0.28" /><stop offset="1" stopColor="var(--accent)" stopOpacity="0" /></linearGradient>
        </defs>
        <path d={`${path} L${lx.toFixed(1)} ${y(0)} L${x(0)} ${y(0)} Z`} fill="url(#hist-fill)" />
        <path className="glow-svg" d={path} fill="none" stroke="url(#hist-line)" strokeWidth="2.25" strokeLinejoin="round" strokeLinecap="round" />
        <circle cx={lx} cy={ly} r="3.5" fill="var(--accent)" />
        <text x={lx} y={ly - 9} textAnchor="middle" fill="var(--text-1)" fontSize="12" fontFamily="var(--font-mono)">{Math.round(history[history.length - 1].value)}%</text>
      </svg>
    </Section>
  );
}

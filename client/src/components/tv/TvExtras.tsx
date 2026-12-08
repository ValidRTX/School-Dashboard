import { useEffect, useState } from 'react';
import { Check, FileBox, Flag } from 'lucide-react';
import type { TickerItem, TimetableLesson, TodayGroup } from '../../../../shared/types';

const toMin = (hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };
const nr = (n: number) => String(n).padStart(2, '0');

/** Eine Zeile im Kopf, die ruhig durch die letzten Erfolge und Abgaben wechselt. */
export function Ticker({ items }: { items: TickerItem[] }) {
  const [i, setI] = useState(0);
  const [show, setShow] = useState(true);
  useEffect(() => {
    if (items.length < 2) return;
    const t = setInterval(() => {
      setShow(false);
      setTimeout(() => { setI((x) => (x + 1) % items.length); setShow(true); }, 400);
    }, 7000);
    return () => clearInterval(t);
  }, [items.length]);
  if (!items.length) return null;
  const it = items[i % items.length];
  const Icon = it.kind === 'abgabe' ? FileBox : it.kind === 'meilenstein' ? Flag : Check;
  return (
    <div data-testid="ticker" className="flex min-w-0 flex-1 items-center justify-center gap-[0.6vw] text-[clamp(16px,0.9vw,36px)] transition-opacity duration-400"
      style={{ opacity: show ? 1 : 0 }}>
      <Icon className="size-[1em] shrink-0 text-[var(--accent)]" strokeWidth={1.75} />
      <span className="shrink-0 font-mono text-[var(--text-3)]">{nr(it.nummer)}</span>
      <span className="truncate"><span className="text-[var(--text-1)]">{it.names}</span> <span className="text-[var(--text-2)]">{it.text}</span></span>
    </div>
  );
}

/** Minuten bis Stundenende, wenn gerade eine Stunde läuft. */
export function minutesLeft(today: TimetableLesson[], now: Date): number | null {
  const mins = now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;
  const l = today.find((x) => mins >= toMin(x.start) && mins < toMin(x.end));
  return l ? toMin(l.end) - mins : null;
}

/** Hinweis in den letzten fünf Minuten der Stunde. */
export function LessonEndBanner({ minutes }: { minutes: number }) {
  const m = Math.ceil(minutes);
  return (
    <div data-testid="lesson-end" className="fixed inset-x-0 bottom-[3vh] z-20 flex justify-center">
      <div className="flex items-baseline gap-[1vw] rounded-full border border-[var(--accent)] bg-[var(--surface-2)] px-[1.6vw] py-[1vh] text-[clamp(20px,1.2vw,48px)]">
        <span className="font-mono text-[var(--accent)]">Noch {m} Min</span>
        <span className="text-[var(--text-1)]">Speichern, abgeben, Platz aufräumen</span>
      </div>
    </div>
  );
}

/** Abschlussrunde: was jede Gruppe heute geschafft hat. Nach Nummer sortiert, ohne Vergleich. */
export function AbschlussView({ heute }: { heute: TodayGroup[] }) {
  const tasks = heute.reduce((a, g) => a + g.tasks.length, 0);
  const files = heute.reduce((a, g) => a + g.files.length, 0);
  const cols = heute.length > 12 ? 5 : heute.length > 6 ? 4 : 3;
  return (
    <section data-testid="abschluss" className="flex min-h-0 flex-1 flex-col py-[2.4vh]">
      <div className="mb-[2.4vh] flex items-baseline gap-[2vw]">
        <h1 className="text-[clamp(36px,2.4vw,96px)] font-medium tracking-[-0.02em]">Heute geschafft</h1>
        <span className="text-[clamp(18px,1vw,40px)] text-[var(--text-2)]">
          <span className="font-mono text-[var(--text-1)]">{tasks}</span> {tasks === 1 ? 'Aufgabe' : 'Aufgaben'} bestätigt · <span className="font-mono text-[var(--text-1)]">{files}</span> {files === 1 ? 'Datei' : 'Dateien'} abgegeben
        </span>
      </div>
      <ul className="grid min-h-0 flex-1 gap-[1.2vw]" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gridAutoRows: 'minmax(0, 1fr)' }}>
        {heute.map((g) => (
          <li key={g.nummer} className="relative flex min-h-0 flex-col overflow-hidden rounded-[14px] border border-[var(--line)] bg-[var(--surface)] p-[1vw]">
            <span className="absolute inset-x-0 top-0 h-[3px]" style={{ background: g.farbe }} />
            <div className="flex items-baseline gap-[0.6vw]">
              <span className="font-mono text-[clamp(14px,0.8vw,32px)] text-[var(--text-3)]">{nr(g.nummer)}</span>
              <span className="min-w-0 flex-1 truncate text-[clamp(18px,1.05vw,42px)] font-medium">{g.names || 'Ohne Mitglieder'}</span>
              {g.percentToday > 0 && <span className="font-mono text-[clamp(16px,0.9vw,36px)] text-[var(--accent)]">+{g.percentToday} %</span>}
            </div>
            <ul className="mt-[0.8vh] min-h-0 flex-1 space-y-[0.3vh] overflow-hidden text-[clamp(14px,0.78vw,30px)]">
              {g.tasks.map((t) => <li key={t} className="flex gap-[0.4vw] text-[var(--text-2)]"><Check className="mt-[0.15em] size-[1em] shrink-0 text-[var(--ok)]" strokeWidth={1.75} /><span className="truncate">{t}</span></li>)}
              {g.files.map((f) => <li key={f} className="flex gap-[0.4vw] text-[var(--text-2)]"><FileBox className="mt-[0.15em] size-[1em] shrink-0 text-[var(--text-3)]" strokeWidth={1.5} /><span className="truncate">{f}</span></li>)}
              {!g.tasks.length && !g.files.length && <li className="text-[var(--text-3)]">Dran geblieben, weiter nächste Stunde</li>}
            </ul>
          </li>
        ))}
      </ul>
    </section>
  );
}

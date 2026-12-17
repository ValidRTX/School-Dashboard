import { useEffect, useState } from 'react';
import type { TickerItem, Timetable, TimetableLesson, TvSettings } from '../../../../shared/types';
import { Ticker } from './TvExtras';

const toMin = (hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };

/** Countdown-Text bis Stundenende bzw. zur nächsten Stunde heute. */
export function lessonInfo(today: TimetableLesson[], now: Date): string | null {
  const mins = now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;
  for (const l of today) {
    const s = toMin(l.start), e = toMin(l.end);
    if (mins >= s && mins < e) return `Stundenende in ${Math.ceil(e - mins)} Min`;
    if (mins < s) return `Nächste Stunde um ${l.start}`;
  }
  return null;
}

export function deadlineInfo(deadline: string | null, now: Date): string | null {
  if (!deadline) return null;
  const ms = new Date(deadline).getTime() - now.getTime();
  if (Number.isNaN(ms)) return null;
  if (ms <= 0) return 'Deadline erreicht';
  const days = Math.floor(ms / 86_400_000);
  if (days >= 2) return `Deadline in ${days} Tagen`;
  const h = Math.floor(ms / 3_600_000), m = Math.floor((ms % 3_600_000) / 60_000);
  return `Deadline in ${h} Std ${m} Min`;
}

export function TvHeader({ klasse, untertitel = 'Projekt-Dashboard', tv, timetable, offsetMs, ticker = [] }: { klasse: string; untertitel?: string; tv: TvSettings; timetable: Timetable; offsetMs: number; ticker?: TickerItem[] }) {
  const [now, setNow] = useState(() => new Date(Date.now() + offsetMs));
  useEffect(() => {
    const t = setInterval(() => setNow(new Date(Date.now() + offsetMs)), 1000);
    return () => clearInterval(t);
  }, [offsetMs]);
  const lesson = lessonInfo(timetable.today, now);
  const dl = deadlineInfo(tv.deadline, now);
  return (
    <header className="tv-kopf relative z-10 flex h-[9vh] items-center gap-[2vw] border-b border-[var(--line)]">
      <div className="flex items-baseline gap-[1vw]">
        <span className="glow-text text-[clamp(28px,1.9vw,76px)] font-semibold tracking-[-0.02em]">{klasse}</span>
        <span className="text-[clamp(17px,0.95vw,38px)] text-[var(--text-3)]">{untertitel}</span>
      </div>
      {tv.ticker && !tv.abschluss ? <Ticker items={ticker} /> : <span className="flex-1" />}
      <div className="flex shrink-0 items-baseline gap-[2.4vw] text-[clamp(17px,0.95vw,38px)] text-[var(--text-2)]">
        {lesson && <span data-testid="lesson">{lesson}</span>}
        {dl && <span data-testid="deadline" className="text-[var(--accent)]">{dl}</span>}
        <span>{now.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' })}</span>
        <span className="tv-uhr font-mono text-[clamp(26px,1.7vw,68px)] tabular-nums text-[var(--text-1)]">{now.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}</span>
      </div>
    </header>
  );
}

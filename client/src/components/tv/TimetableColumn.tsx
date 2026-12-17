import type { Timetable } from '../../../../shared/types';

const toMin = (hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };
const pad = (n: number) => String(n).padStart(2, '0');
const isoDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

function dayTitle(date: string, now: Date) {
  const d = new Date(`${date}T12:00`);
  const diff = Math.round((new Date(`${date}T00:00`).getTime() - new Date(now.toDateString()).getTime()) / 86_400_000);
  const name = diff === 0 ? 'Heute' : diff === 1 ? 'Morgen' : d.toLocaleDateString('de-DE', { weekday: 'long' });
  return { name, date: d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' }) };
}

/** Tagesplan als Spalte wie in Untis: Zeitachse, Stunden als Blöcke, aktuelle Stunde und Jetzt-Linie markiert. */
export function TimetableColumn({ timetable, now }: { timetable: Timetable; now: Date }) {
  const day = timetable.day;
  // Parallele Stunden (gleiche Zeit, z. B. geteilte Klasse) zu einem Kasten zusammenfassen, sonst liegen die Texte übereinander
  const lessons = Object.values((day?.lessons ?? []).reduce<Record<string, NonNullable<typeof day>['lessons'][number]>>((acc, l) => {
    const k = `${l.start}-${l.end}`;
    const prev = acc[k];
    if (!prev) acc[k] = { ...l };
    else {
      const namen = new Set([...(prev.subject ?? '').split(' / ').filter(Boolean), ...(l.subject ? [l.subject] : [])]);
      acc[k] = { ...prev, subject: [...namen].join(' / ') || prev.subject, isProject: prev.isProject || l.isProject, cancelled: prev.cancelled && l.cancelled };
    }
    return acc;
  }, {}));
  const startMin = lessons.length ? Math.floor(Math.min(...lessons.map((l) => toMin(l.start))) / 60) * 60 : 8 * 60;
  const endMin = lessons.length ? Math.ceil(Math.max(...lessons.map((l) => toMin(l.end))) / 60) * 60 : 15 * 60;
  const span = Math.max(60, endMin - startMin);
  const pos = (m: number) => ((m - startMin) / span) * 100;
  const isToday = !!day && day.date === isoDay(now);
  const nowMin = now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;
  const hours = Array.from({ length: span / 60 + 1 }, (_, i) => startMin + i * 60);
  const title = day ? dayTitle(day.date, now) : null;
  const next = timetable.nextProject;

  return (
    <section className="flex min-h-0 flex-1 flex-col" data-testid="tv-timetable">
      <header className="mb-[1.6vh] flex items-baseline justify-between gap-[0.6vw]">
        <span className="text-[clamp(17px,1vw,40px)] font-medium">{title ? title.name : 'Stundenplan'}</span>
        {title && <span className="font-mono text-[clamp(13px,0.72vw,28px)] text-[var(--text-3)]">{title.date}</span>}
      </header>

      {!day ? (
        <p className="text-[clamp(15px,0.85vw,34px)] text-[var(--text-3)]">Keine Stunden in den nächsten zwei Wochen</p>
      ) : (
        <div className="relative min-h-0 flex-1">
          {hours.map((h) => (
            <div key={h} className="absolute inset-x-0 flex -translate-y-1/2 items-center gap-[0.4vw]" style={{ top: `${pos(h)}%` }}>
              <span className="w-[2.2vw] font-mono text-[clamp(11px,0.6vw,24px)] text-[var(--text-3)]">{pad(h / 60)}</span>
              <span className="h-px flex-1 bg-[var(--line)]" />
            </div>
          ))}
          <ol className="absolute inset-y-0 right-0 left-[2.6vw]">
            {lessons.map((l) => {
              const s = toMin(l.start), e = toMin(l.end);
              const current = isToday && nowMin >= s && nowMin < e && !l.cancelled;
              const past = isToday && nowMin >= e;
              return (
                <li key={l.start + l.subject} data-current={current || undefined}
                  className={`absolute inset-x-0 flex flex-col justify-center overflow-hidden rounded-[10px] border px-[0.7vw]  ${current ? 'glow border-[var(--accent)] bg-[var(--surface-2)]' : 'border-[var(--line)] bg-[var(--surface)]'} ${past ? 'opacity-45' : ''}`}
                  style={{ top: `calc(${pos(s)}% + 2px)`, height: `calc(${pos(e) - pos(s)}% - 4px)`,
                    ...(l.cancelled ? { background: 'repeating-linear-gradient(135deg, var(--surface) 0 6px, var(--surface-2) 6px 12px)' } : {}) }}>
                  <span title={l.subject ?? undefined} className={`block min-w-0 truncate text-[clamp(16px,0.92vw,36px)] ${l.cancelled ? 'text-[var(--text-3)] line-through' : l.isProject ? 'text-[var(--accent)]' : 'text-[var(--text-1)]'}`}>
                    {l.subject ?? 'Unterricht'}
                  </span>
                  <span className="block min-w-0 truncate font-mono text-[clamp(11px,0.62vw,24px)] text-[var(--text-3)]">
                    {l.start}–{l.end}{l.cancelled ? ' · entfällt' : ''}
                  </span>
                </li>
              );
            })}
          </ol>
          {isToday && nowMin >= startMin && nowMin <= endMin && (
            <div className="pointer-events-none absolute right-0 left-[2.2vw] flex -translate-y-1/2 items-center" style={{ top: `${pos(nowMin)}%` }} data-testid="now-line">
              <span className="size-[0.45vw] min-h-1.5 min-w-1.5 rounded-full bg-[var(--accent)]" />
              <span className="h-[2px] flex-1 bg-[var(--accent)]" style={{ boxShadow: 'var(--glow)' }} />
            </div>
          )}
        </div>
      )}

      {(next || timetable.error) && (
        <footer className="mt-[1.6vh] flex flex-col gap-[0.4vh] border-t border-[var(--line)] pt-[1.2vh] text-[clamp(14px,0.78vw,30px)]">
          {next && (
            <span className="text-[var(--text-2)]">Nächste Projektstunde<br />
              <span className="font-mono text-[var(--accent)]">
                {isToday && next.date === day?.date && toMin(next.start) <= nowMin ? 'läuft gerade' : `${dayTitle(next.date, now).name}, ${next.start}`}
              </span>
            </span>
          )}
          {timetable.error && <span className="text-[var(--text-3)]">{timetable.error}</span>}
        </footer>
      )}
    </section>
  );
}

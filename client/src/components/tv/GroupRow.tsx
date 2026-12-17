import type { GroupProgress, Submission } from '../../../../shared/types';
import { STATUS_LABEL } from '../../../../shared/types';
import { useNavigate } from 'react-router-dom';
import { StatusIcon, NNBSP, EASE } from './Stats';
import { useGeraet } from './look';

export interface RowData {
  key: string;
  groupId: number | null;
  nummer: number | null;
  title: string; // „Alex & Sam“ bzw. ein Vorname
  meta: string; // Projekt bzw. Gruppe
  farbe: string;
  progress: GroupProgress | null;
  model: Submission | null;
}

/** #rrggbb → rgba(), ohne color-mix (alter Edge). */
export function rgba(hex: string, a: number) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return `rgba(148,163,255,${a})`;
  const n = parseInt(m[1], 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
}

export function formatLast(iso: string | null, now: Date): string {
  if (!iso) return 'Noch keine Abgabe';
  const d = new Date(iso);
  const time = d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  const days = Math.round((new Date(now.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 86_400_000);
  if (days === 0) return `Abgabe heute ${time}`;
  if (days === 1) return `Abgabe gestern ${time}`;
  return `Abgabe am ${d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' })}`;
}

/** Eine Zeile der Anzeigetafel: Kachel und Balken leuchten in der Gruppenfarbe. */
export function GroupRow({ row, now, className = '', style }: { row: RowData; now: Date; className?: string; style?: React.CSSProperties }) {
  const p = row.progress;
  const nav = useNavigate();
  const num = row.nummer !== null ? String(row.nummer).padStart(2, '0') : '–';
  const geraet = useGeraet();
  return (
    <li data-testid="tv-row" style={style} onClick={row.groupId ? () => nav(`/gruppe/${row.groupId}`) : undefined}
      className={`${row.groupId ? 'cursor-pointer' : ''} grid h-[calc((100vh-14vh)/5)] grid-cols-[auto_minmax(0,1fr)] items-center gap-[1.4vw] border-b border-[var(--line)] ${className}`}>
      {/* Vorschau des neuesten Modells, sonst die Nummer */}
      <div data-group-tile={row.groupId ?? undefined} className={`relative grid aspect-square h-[11vh] place-items-center overflow-hidden rounded-[14px] border ${p?.status === 'braucht_hilfe' ? 'help-pulse' : ''}`}
        style={{ borderColor: rgba(row.farbe, 0.45), background: `radial-gradient(120% 120% at 30% 20%, ${rgba(row.farbe, 0.28)}, ${rgba(row.farbe, 0.06)} 70%)`, boxShadow: p?.status === 'braucht_hilfe' ? undefined : `0 0 22px ${rgba(row.farbe, 0.18)}` }}>
        {row.model?.hasPreview ? (
          <>
            <img src={`/api/files/${row.model.id}/preview.png`} alt="" className="absolute inset-[8%] size-[84%] object-contain" />
            <span className="grp-num absolute top-[0.5vh] left-[0.5vw] font-mono text-[clamp(13px,0.7vw,28px)]" style={{ color: row.farbe }}>{num}</span>
          </>
        ) : <span className="grp-num font-mono text-[clamp(26px,1.7vw,68px)] font-medium" style={{ color: row.farbe, textShadow: `0 0 16px ${rgba(row.farbe, 0.55)}` }}>{num}</span>}
         <span className={`${geraet ? 'g-lampe' : 'inset-x-0 bottom-0 h-[4px]'} absolute`} style={{ background: row.farbe, boxShadow: `0 0 12px ${row.farbe}` }} />
      </div>

      <div className="min-w-0 overflow-x-clip">
        <div className="flex min-w-0 items-baseline gap-[1vw]">
          <h2 className="min-w-0 flex-1 truncate text-[clamp(32px,1.95vw,78px)] font-medium leading-[1.3] tracking-[-0.01em]">{row.title}</h2>
          {p && (
            <span className="flex shrink-0 items-center gap-[0.4vw] whitespace-nowrap text-[clamp(17px,0.95vw,38px)] text-[var(--text-2)]">
              <StatusIcon status={p.status} />{STATUS_LABEL[p.status]}
            </span>
          )}
        </div>
        <div className="mt-[0.4vh] flex min-w-0 items-baseline gap-[1vw] text-[clamp(17px,0.95vw,38px)] leading-[1.3]">
          <span className="min-w-0 flex-1 truncate text-[var(--text-2)]">{row.meta}</span>
          {p && <span className="shrink-0 whitespace-nowrap tabular-nums text-[var(--text-3)]">{formatLast(p.lastSubmissionAt, now)}</span>}
        </div>

        {p ? (
          <>
            <div className="mt-[1.4vh] flex items-center gap-[1.2vw]">
              {geraet ? <GeraetBar p={p} farbe={row.farbe} /> : <Bar p={p} farbe={row.farbe} />}
              <span className="w-[4.2ch] shrink-0 text-right font-mono text-[clamp(22px,1.3vw,52px)] tabular-nums">
                {Math.round(p.percent)}<span className="text-[0.6em] text-[var(--text-3)]">{NNBSP}%</span>
              </span>
            </div>
            <div className="mt-[0.8vh] truncate text-[clamp(16px,0.88vw,36px)] leading-[1.3] text-[var(--text-3)]">
              {p.status === 'fertig'
                ? 'Alle Pflichtaufgaben bestätigt'
                : p.currentTask && <>{p.currentTask.aktuell ? 'Arbeitet gerade an' : 'Als Nächstes'} <span className="text-[var(--text-2)]">{p.currentTask.titel}</span></>}
              {p.bonusPoints > 0 && <span className="ml-[1vw]">+{p.bonusPoints} Bonus</span>}
            </div>
          </>
        ) : (
          <div className="mt-[1.4vh] text-[clamp(16px,0.88vw,36px)] text-[var(--text-3)]">Noch kein Projekt zugewiesen</div>
        )}
      </div>
    </li>
  );
}

/** Fortschrittsbalken: bestätigt, zur Prüfung schraffiert, Meilensteine als Maßstriche wie auf einer Zeichnung. */
function Bar({ p, farbe }: { p: GroupProgress; farbe: string }) {
  const tween = `transform 900ms ${EASE}`;
  const pending = Math.min(100, p.percent + p.pendingPercent);
  return (
    <div className="relative h-[0.8vh] min-h-2 flex-1" role="progressbar" aria-valuenow={Math.round(p.percent)} aria-valuemin={0} aria-valuemax={100}>
      <div className="absolute inset-0 overflow-hidden rounded-full bg-[var(--line-2)]">
        <div className="absolute inset-0 origin-left" style={{ transform: `scaleX(${pending / 100})`, transition: tween,
          background: `repeating-linear-gradient(135deg, ${rgba(farbe, 0.55)} 0 3px, transparent 3px 7px)` }} />
        <div className="bar-grow absolute inset-0 origin-left">
          <div className="absolute inset-0 origin-left overflow-hidden rounded-full" style={{ transform: `scaleX(${p.percent / 100})`, transition: tween,
            background: `linear-gradient(90deg, ${rgba(farbe, 0.55)}, ${farbe})` }}>
          </div>
        </div>
      </div>
      {/* Schein außerhalb des overflow-hidden, damit er sichtbar bleibt */}
      <div className="pointer-events-none absolute inset-0 origin-left rounded-full" style={{ transform: `scaleX(${p.percent / 100})`, transition: tween, boxShadow: `0 0 14px ${rgba(farbe, 0.55)}` }} />
      {p.milestones.slice(0, -1).map((m) => (
        <span key={m.id} title={m.titel} className="absolute -top-[0.7vh] -bottom-[0.7vh] w-px"
          style={{ left: `${m.end}%`, background: m.reached ? 'var(--text-2)' : 'var(--line-2)' }} />
      ))}
    </div>
  );
}

/** Balken im Look „Glut-Gerät“: vertiefte Mulde, LED-Segmente in Gruppenfarbe, Meilensteine als Lampenstriche. */
function GeraetBar({ p, farbe }: { p: GroupProgress; farbe: string }) {
  const tween = `transform 900ms ${EASE}`;
  const pending = Math.min(100, p.percent + p.pendingPercent);
  return (
    <div className="g-balken" role="progressbar" aria-valuenow={Math.round(p.percent)} aria-valuemin={0} aria-valuemax={100}>
      <div className="g-balken-mulde">
        <i style={{ transform: `scaleX(${pending / 100})`, transition: tween, background: rgba(farbe, 0.3) }} />
        <div className="bar-grow absolute inset-0 origin-left">
          <i className="absolute inset-0 origin-left" style={{ transform: `scaleX(${p.percent / 100})`, transition: tween,
            background: `linear-gradient(90deg, ${rgba(farbe, 0.7)}, ${farbe})`, boxShadow: `0 0 12px ${rgba(farbe, 0.6)}` }} />
        </div>
      </div>
      {p.milestones.slice(0, -1).map((m) => (
        <span key={m.id} title={m.titel} className="g-balken-tick"
          style={{ left: `${m.end}%`, background: m.reached ? farbe : '#37373d', boxShadow: m.reached ? `0 0 6px ${farbe}` : undefined }} />
      ))}
    </div>
  );
}

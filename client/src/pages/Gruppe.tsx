import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Check, FileBox } from 'lucide-react';
import type { JournalEntry, PublicState, Submission } from '../../../shared/types';
import { STATUS_LABEL } from '../../../shared/types';
import { api } from '../lib/api';
import { useLive } from '../lib/live';
import { ModelViewer } from '../components/ModelViewer';
import { StatusIcon } from '../components/tv/Stats';
import { PrintCheck } from '../components/PrintCheck';
import type { ModelType } from '../lib/models';

const fmtDate = (iso: string) => new Date(iso).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

/** Gruppendetails mit 3D-Vitrine. Öffentlich wie der Fernseher: keine PINs, keine Kommentare. */
export default function Gruppe() {
  const id = Number(useParams().id);
  const [state, setState] = useState<PublicState | null>(null);
  const [files, setFiles] = useState<Submission[]>([]);
  const [sel, setSel] = useState<number | null>(null);
  const [journal, setJournal] = useState<JournalEntry[]>([]);
  const load = useCallback(() => {
    api<PublicState>('/state').then(setState).catch(() => {});
    api<Submission[]>(`/groups/${id}/files`).then(setFiles).catch(() => {});
    api<JournalEntry[]>(`/groups/${id}/journal`).then(setJournal).catch(() => {});
  }, [id]);
  useLive((ev) => ev.type === 'changed' && load());
  useEffect(() => { load(); }, [load]);

  const theme = state?.tv.theme ?? 'geraet';
  const g = state?.groups.find((x) => x.id === id);
  if (state && !g) return <Shell theme={theme}><p className="text-[var(--text-2)]">Diese Gruppe gibt es nicht.</p></Shell>;
  if (!g) return <Shell theme={theme} />;

  const shown = files.find((f) => f.id === sel && f.previewable) ?? (g.model ? files.find((f) => f.id === g.model!.id) ?? g.model : null);
  const p = g.progress;
  return (
    <Shell theme={theme}>
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1.6fr)_minmax(320px,1fr)]">
        <div className="relative aspect-[4/3] overflow-hidden rounded-[16px] border border-[var(--line)] bg-[var(--surface)] lg:aspect-auto lg:min-h-[70vh]">
          {shown ? (
            <>
              <ModelViewer key={shown.id} url={`/api/files/${shown.id}/model`} typ={shown.typ as ModelType} className="absolute inset-0" />
              <span className="pointer-events-none absolute bottom-4 left-4 font-mono text-sm text-[var(--text-3)]">{shown.dateiname} · v{shown.version}</span>
            </>
          ) : (
            <div className="grid h-full place-items-center p-8 text-center text-[var(--text-3)]">Noch kein 3D-Modell abgegeben</div>
          )}
        </div>

        <div>
          <p className="font-mono text-sm text-[var(--text-3)]">Gruppe {String(g.nummer).padStart(2, '0')}</p>
          <h1 className="mt-1 text-3xl font-medium tracking-[-0.01em]">{g.members.map((m) => m.anzeigename).join(' & ') || g.name}</h1>
          <p className="mt-1 text-[var(--text-2)]">{g.projectName ?? 'Noch kein Projekt'}</p>

          {p && (
            <>
              <div className="mt-6 flex items-center gap-2 text-[var(--text-2)]"><StatusIcon status={p.status} />{STATUS_LABEL[p.status]}</div>
              <div className="mt-4 flex items-center gap-4">
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-[var(--line-2)]">
                  <div className="h-full origin-left rounded-full bg-[var(--text-1)]" style={{ transform: `scaleX(${p.percent / 100})` }} />
                </div>
                <span className="font-mono tabular-nums">{Math.round(p.percent)} %</span>
              </div>
              <ul className="mt-6">
                {p.milestones.map((m, i) => (
                  <li key={m.id} className="flex items-center gap-3 border-b border-[var(--line)] py-2.5">
                    <span className="font-mono text-sm text-[var(--text-3)]">M{i + 1}</span>
                    <span className={`flex-1 ${m.reached ? '' : 'text-[var(--text-2)]'}`}>{m.titel}</span>
                    {m.reached && <Check className="size-4 text-[var(--ok)]" strokeWidth={1.75} />}
                  </li>
                ))}
              </ul>
            </>
          )}

          {shown?.check && (
            <>
              <h2 className="mt-10 border-b border-[var(--line)] pb-2 font-medium">3D-Druck-Check <span className="font-normal text-[var(--text-3)]">· {shown.dateiname}</span></h2>
              <div className="mt-3"><PrintCheck check={shown.check} /></div>
            </>
          )}
          <h2 className="mt-10 border-b border-[var(--line)] pb-2 font-medium">Versionen</h2>
          {files.length === 0 && <p className="mt-3 text-sm text-[var(--text-3)]">Noch keine Dateien</p>}
          <ul data-testid="group-files">
            {files.map((f) => (
              <li key={f.id}>
                <button disabled={!f.previewable} onClick={() => setSel(f.id)}
                  className={`flex w-full items-center gap-3 border-b border-[var(--line)] py-2.5 text-left ${shown?.id === f.id ? 'text-[var(--accent)]' : ''} disabled:cursor-default`}>
                  <span className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-[8px] border border-[var(--line)] bg-[var(--surface)]">
                    {f.hasPreview ? <img src={`/api/files/${f.id}/preview.png`} alt="" className="size-full object-contain" /> : <FileBox className="size-4 text-[var(--text-3)]" strokeWidth={1.5} />}
                  </span>
                  <span className="min-w-0 flex-1 truncate">{f.dateiname}</span>
                  <span className="shrink-0 font-mono text-sm text-[var(--text-3)]">v{f.version} · {fmtDate(f.createdAt)}</span>
                </button>
              </li>
            ))}
          </ul>

          {journal.length > 0 && (
            <>
              <h2 className="mt-10 border-b border-[var(--line)] pb-2 font-medium">Projekttagebuch</h2>
              <ul data-testid="group-journal">
                {journal.slice(0, 10).map((j) => (
                  <li key={j.id} className="border-b border-[var(--line)] py-3">
                    <span className="font-mono text-sm text-[var(--text-3)]">{fmtDate(j.createdAt)}</span>
                    <p className="mt-1 whitespace-pre-line text-[var(--text-2)]">{j.text}</p>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </div>
    </Shell>
  );
}

function Shell({ theme, children }: { theme: string; children?: React.ReactNode }) {
  return (
    <div className="tv min-h-full" data-theme={theme}>
      <div className="mx-auto max-w-[1400px] px-4 py-6 sm:px-8">
        <Link to="/tv" className="mb-6 inline-flex items-center gap-2 text-sm text-[var(--text-2)] hover:text-[var(--text-1)]"><ArrowLeft className="size-4" />Zur Übersicht</Link>
        {children}
      </div>
    </div>
  );
}

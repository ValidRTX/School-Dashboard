import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import type { PublicState } from '../../../shared/types';
import { api } from '../lib/api';
import { useLive } from '../lib/live';

/** Galerie: das neueste Modell jeder Gruppe, nach Nummer sortiert. Klick öffnet die 3D-Vitrine. */
export default function Galerie() {
  const [state, setState] = useState<PublicState | null>(null);
  const load = useCallback(() => api<PublicState>('/state').then(setState).catch(() => {}), []);
  useLive((ev) => ev.type === 'changed' && load());
  useEffect(() => { load(); }, [load]);
  const groups = state?.groups ?? [];
  const withModel = groups.filter((g) => g.model);
  return (
    <div className="tv min-h-full" data-theme={state?.tv.theme ?? 'geraet'}>
      <div className="mx-auto max-w-[1600px] px-4 py-6 sm:px-8">
        <Link to="/tv" className="mb-6 inline-flex items-center gap-2 text-sm text-[var(--text-2)] hover:text-[var(--text-1)]"><ArrowLeft className="size-4" />Zur Übersicht</Link>
        <div className="mb-8 flex items-baseline gap-4">
          <h1 className="text-3xl font-medium tracking-[-0.01em]">Galerie</h1>
          {state && <span className="text-[var(--text-3)]">{withModel.length} von {groups.length} Gruppen haben ein Modell abgegeben</span>}
        </div>
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5" data-testid="gallery">
          {groups.map((g) => (
            <li key={g.id}>
              <Link to={`/gruppe/${g.id}`} className="group block overflow-hidden rounded-[14px] border border-[var(--line)] bg-[var(--surface)] transition-colors hover:border-[var(--line-2)]">
                <div className="relative grid aspect-square place-items-center">
                  {g.model?.hasPreview
                    ? <img src={`/api/files/${g.model.id}/preview.png`} alt={`Modell von Gruppe ${g.nummer}`} className="size-[82%] object-contain transition-transform duration-500 group-hover:scale-[1.04]" />
                    : <span className="font-mono text-4xl text-[var(--text-3)]">{String(g.nummer).padStart(2, '0')}</span>}
                  <span className="absolute inset-x-0 bottom-0 h-[3px]" style={{ background: g.farbe }} />
                </div>
                <div className="border-t border-[var(--line)] px-3 py-2.5">
                  <p className="truncate font-medium">{g.members.map((m) => m.anzeigename).join(' & ') || g.name}</p>
                  <p className="truncate text-sm text-[var(--text-3)]">{g.projectName ?? 'Noch kein Projekt'}{g.model ? ` · v${g.model.version}` : ''}</p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

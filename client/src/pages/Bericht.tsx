import { useEffect, useState } from 'react';
import { Printer } from 'lucide-react';
import { Link } from 'react-router-dom';
import { STATUS_LABEL, TASK_STATUS_LABEL, type AdminState, type GroupChecklist, type PublicState } from '../../../shared/types';
import { api } from '../lib/api';

interface Data { admin: AdminState; pub: PublicState; lists: Record<number, GroupChecklist> }

export default function Bericht() {
  const [data, setData] = useState<Data | null>(null);
  const [denied, setDenied] = useState(false);

  useEffect(() => {
    (async () => {
      let admin: AdminState;
      try { admin = await api<AdminState>('/admin/state'); } catch { setDenied(true); return; }
      const pub = await api<PublicState>('/state');
      const lists: Record<number, GroupChecklist> = {};
      await Promise.all(admin.groups.map(async (g) => {
        try { lists[g.id] = await api<GroupChecklist>(`/admin/groups/${g.id}/tasks`); } catch { /* Gruppe ohne Projekt */ }
      }));
      setData({ admin, pub, lists });
    })().catch(() => setDenied(true));
  }, []);

  if (denied) {
    return <div className="min-h-full bg-white p-8 text-neutral-900">Bitte zuerst unter <Link className="underline" to="/lehrer">/lehrer</Link> anmelden.</div>;
  }
  if (!data) return <div className="min-h-full bg-white p-8 text-neutral-500">Lädt …</div>;

  const { admin, pub, lists } = data;
  const groups = [...admin.groups].sort((a, b) => a.nummer - b.nummer);
  const progress = (id: number) => pub.groups.find((g) => g.id === id)?.progress ?? null;
  const th = 'border border-neutral-200 px-2 py-1 text-left font-semibold';
  const td = 'border border-neutral-200 px-2 py-1 align-top';

  return (
    <div className="min-h-full bg-white text-neutral-900">
      <style>{'@page { size: A4; margin: 14mm } @media print { html, body { background: #fff !important } }'}</style>
      <div className="mx-auto max-w-[900px] p-8 print:p-0">
        <header className="mb-6 flex items-start justify-between border-b border-neutral-300 pb-4">
          <div>
            <h1 className="text-2xl font-semibold">Projektbericht · {pub.klasse}</h1>
            {pub.schule?.name && <p className="mt-1 text-sm text-neutral-600">{pub.schule.name}</p>}
            <p className="mt-1 text-sm tabular-nums text-neutral-600">
              {new Date().toLocaleDateString('de-DE', { day: '2-digit', month: 'long', year: 'numeric' })} · Klassendurchschnitt {Math.round(pub.stats.overall)} % · {pub.stats.groupCount} Gruppen
            </p>
          </div>
          <button onClick={() => window.print()} className="inline-flex items-center gap-2 rounded border border-neutral-300 px-3 py-2 text-sm hover:bg-neutral-100 print:hidden">
            <Printer className="h-4 w-4" />Drucken
          </button>
        </header>

        {groups.map((g) => {
          const p = progress(g.id);
          const cl = lists[g.id];
          const names = g.members.map((m) => m.anzeigename).join(' & ');
          const pct = Math.round(p?.percent ?? 0);
          return (
            <section key={g.id} className="mb-6 break-inside-avoid border-t border-neutral-200 pt-3">
              <h2 className="text-base font-semibold">
                Gruppe {String(g.nummer).padStart(2, '0')}{names && ` · ${names}`}{g.projectName && ` · ${g.projectName}`}
              </h2>
              {p ? (
                <>
                  <div className="mt-2 flex items-center gap-3 text-sm tabular-nums">
                    <span className="w-12 font-semibold">{pct} %</span>
                    <div className="h-1.5 flex-1 rounded bg-neutral-200"><div className="h-1.5 rounded bg-neutral-800" style={{ width: `${pct}%` }} /></div>
                    <span>{STATUS_LABEL[p.status]}</span>
                  </div>
                  <p className="mt-1 text-sm text-neutral-600">
                    Meilensteine: {p.milestones.filter((m) => m.reached).map((m) => m.titel).join(', ') || 'noch keiner erreicht'}
                    {p.bonusPoints > 0 && ` · Bonuspunkte ${p.bonusPoints}`}
                    {p.lastSubmissionAt && ` · letzte Abgabe ${new Date(p.lastSubmissionAt).toLocaleDateString('de-DE')}`}
                  </p>
                </>
              ) : <p className="mt-1 text-sm text-neutral-500">Kein Projekt zugewiesen.</p>}

              {cl && cl.milestones.some((m) => m.tasks.length > 0) && (
                <table className="mt-2 w-full border-collapse text-sm tabular-nums">
                  <thead><tr className="bg-neutral-50"><th className={th}>Aufgabe</th><th className={th}>Punkte</th><th className={th}>Status</th><th className={th}>Kommentar</th></tr></thead>
                  <tbody>
                    {cl.milestones.map((m) => m.tasks.map((t, i) => (
                      <tr key={`${m.id}-${i}`}>
                        <td className={td}>{t.titel}{t.bonus && ' (Bonus)'}<span className="block text-xs text-neutral-500">{i === 0 ? m.titel : ''}</span></td>
                        <td className={td}>{t.punkte}</td>
                        <td className={td}>{TASK_STATUS_LABEL[t.status]}</td>
                        <td className={td}>{t.kommentar}</td>
                      </tr>
                    )))}
                  </tbody>
                </table>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}

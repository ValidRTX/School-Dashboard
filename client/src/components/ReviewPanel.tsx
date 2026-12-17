import { useEffect, useState } from 'react';
import { Check, Download, ExternalLink, Hand, Trash2, Undo2 } from 'lucide-react';
import type { AdminState, GroupChecklist, ReviewItem, Submission, TaskStatus } from '../../../shared/types';
import { TASK_STATUS_LABEL } from '../../../shared/types';
import { api } from '../lib/api';
import { Button, Confirm, inputCls } from './ui';

type Run = (url: string, method: string, body?: unknown, ok?: string) => Promise<boolean>;

const since = (iso: string) => {
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  return min < 1 ? 'gerade eben' : min < 60 ? `seit ${min} Min.` : `seit ${new Date(iso).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}`;
};

/** Lehrkraft: Hilfe-Anfragen, gemeldete Aufgaben bestätigen oder zurückgeben, Checkliste je Gruppe. */
export function ReviewPanel({ state, run }: { state: AdminState; run: Run }) {
  const [groupId, setGroupId] = useState<number | null>(null);
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_1fr]" data-testid="review-panel">
      <section className="space-y-6">
        {state.help.length > 0 && (
          <div className="rounded-2xl border border-rose-500/40 bg-rose-500/5 p-4">
            <h2 className="mb-3 flex items-center gap-2 font-semibold"><Hand className="h-4 w-4 text-rose-400" />Braucht Hilfe</h2>
            <ul className="space-y-2">
              {state.help.map((h) => (
                <li key={h.groupId} className="flex items-center gap-3 text-sm">
                  <span className="font-mono text-slate-400">{String(h.nummer).padStart(2, '0')}</span>
                  <span className="flex-1">{h.members.join(' & ')} <span className="text-slate-500">· {since(h.since)}</span></span>
                  <Button onClick={() => run(`/admin/help/${h.groupId}/resolve`, 'POST', undefined, 'Erledigt.')}>Erledigt</Button>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div>
          <h2 className="mb-3 font-semibold">Zur Prüfung gemeldet <span className="font-normal text-slate-500">· {state.review.length}</span></h2>
          {state.review.length === 0 && <p className="rounded-2xl border border-dashed border-slate-700 p-6 text-center text-sm text-slate-500">Gerade nichts zu prüfen. Gruppen melden Aufgaben auf der Seite /upload.</p>}
          <ul className="space-y-3">
            {state.review.map((r) => <ReviewCard key={`${r.groupId}-${r.taskId}`} r={r} run={run} onOpen={() => setGroupId(r.groupId)} />)}
          </ul>
        </div>
      </section>

      <section>
        <div className="mb-3 flex items-center gap-3">
          <h2 className="font-semibold">Checkliste</h2>
          <select className={`${inputCls} max-w-xs`} aria-label="Gruppe wählen" value={groupId ?? ''} onChange={(e) => setGroupId(e.target.value ? Number(e.target.value) : null)}>
            <option value="">Gruppe wählen</option>
            {state.groups.map((g) => <option key={g.id} value={g.id}>{String(g.nummer).padStart(2, '0')} · {g.members.map((m) => m.anzeigename).join(' & ') || g.name}</option>)}
          </select>
        </div>
        {groupId !== null && <GroupFiles groupId={groupId} state={state} run={run} />}
        {groupId !== null && <GroupTasks groupId={groupId} state={state} run={run} />}
      </section>
    </div>
  );
}

function ReviewCard({ r, run, onOpen }: { r: ReviewItem; run: Run; onOpen: () => void }) {
  const [kommentar, setKommentar] = useState('');
  const set = (status: TaskStatus, ok: string) => run(`/admin/groups/${r.groupId}/tasks/${r.taskId}`, 'POST', { status, kommentar }, ok);
  return (
    <li className="rounded-2xl border border-slate-800 bg-slate-900 p-4" data-testid="review-item">
      <div className="flex items-baseline gap-3">
        <span className="font-mono text-slate-400">{String(r.nummer).padStart(2, '0')}</span>
        <button className="flex-1 text-left font-medium hover:underline" onClick={onOpen}>{r.members.join(' & ') || r.groupName}</button>
        <span className="text-xs text-slate-500">{since(r.since)}</span>
      </div>
      <p className="mt-1 text-sm"><span className="text-slate-400">{r.milestone} ·</span> {r.titel} <span className="text-slate-500">· {r.punkte} P{r.bonus ? ' Bonus' : ''}</span></p>
      <div className="mt-3 flex gap-2">
        <input className={inputCls} placeholder="Kommentar (nur für die Gruppe, nicht auf dem Fernseher)" aria-label="Kommentar" value={kommentar} onChange={(e) => setKommentar(e.target.value)} />
        <Button variant="primary" onClick={() => set('bestaetigt', 'Bestätigt.')}><Check className="h-4 w-4" />Bestätigen</Button>
        <Button onClick={() => set('zurueckgegeben', 'Zurückgegeben.')} disabled={!kommentar.trim()} title={kommentar.trim() ? '' : 'Bitte kurz schreiben, was fehlt'}><Undo2 className="h-4 w-4" />Zurückgeben</Button>
      </div>
    </li>
  );
}

function GroupTasks({ groupId, state, run }: { groupId: number; state: AdminState; run: Run }) {
  const [data, setData] = useState<GroupChecklist | null>(null);
  const [error, setError] = useState('');
  // neu laden, wenn sich der Zustand ändert (live)
  useEffect(() => { api<GroupChecklist>(`/admin/groups/${groupId}/tasks`).then((d) => { setData(d); setError(''); }).catch((e) => setError(e.message)); }, [groupId, state]);
  if (error) return <p className="text-sm text-rose-400">{error}</p>;
  if (!data) return null;
  if (!data.milestones.length) return <p className="text-sm text-slate-500">Dieser Gruppe ist noch kein Projekt zugewiesen.</p>;
  return (
    <div className="space-y-4" data-testid="group-checklist">
      <p className="text-sm text-slate-400">{data.projectName}</p>
      {data.milestones.map((m, i) => (
        <div key={m.id} className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
          <h3 className="mb-2 text-sm font-semibold"><span className="font-mono text-slate-500">M{i + 1}</span> {m.titel}</h3>
          <ul className="divide-y divide-slate-800">
            {m.tasks.map((t) => (
              <li key={t.id} className="flex items-center gap-3 py-2 text-sm">
                <span className="flex-1">{t.titel} <span className="text-slate-500">· {t.punkte} P{t.bonus ? ' Bonus' : ''}</span>
                  {t.kommentar && <span className="block text-xs text-slate-500">„{t.kommentar}“</span>}</span>
                <select className={`${inputCls} w-40`} aria-label={`Status ${t.titel}`} value={t.status}
                  onChange={(e) => run(`/admin/groups/${groupId}/tasks/${t.id}`, 'POST', { status: e.target.value, kommentar: t.kommentar })}>
                  {(Object.keys(TASK_STATUS_LABEL) as TaskStatus[]).map((s) => <option key={s} value={s}>{TASK_STATUS_LABEL[s]}</option>)}
                </select>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

function GroupFiles({ groupId, state, run }: { groupId: number; state: AdminState; run: Run }) {
  const [files, setFiles] = useState<Submission[]>([]);
  const [del, setDel] = useState<Submission | null>(null);
  useEffect(() => { api<Submission[]>(`/admin/groups/${groupId}/files`).then(setFiles).catch(() => setFiles([])); }, [groupId, state]);
  return (
    <div className="mb-4 rounded-2xl border border-slate-800 bg-slate-900 p-4" data-testid="admin-files">
      <div className="mb-2 flex items-center">
        <h3 className="flex-1 text-sm font-semibold">Abgaben <span className="font-normal text-slate-500">· {files.length}</span></h3>
        <a href={`/gruppe/${groupId}`} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-sm text-orange-400 hover:underline">Vitrine öffnen<ExternalLink className="h-3.5 w-3.5" /></a>
      </div>
      {files.length === 0 && <p className="text-sm text-slate-500">Noch keine Dateien.</p>}
      <ul className="divide-y divide-slate-800">
        {files.map((f) => (
          <li key={f.id} className="flex items-center gap-3 py-2 text-sm">
            {f.hasPreview ? <img src={`/api/files/${f.id}/preview.png`} alt="" className="h-9 w-9 rounded object-contain" /> : <span className="h-9 w-9 rounded bg-slate-800" />}
            <span className="min-w-0 flex-1 truncate">{f.dateiname} <span className="text-slate-500">v{f.version} · {new Date(f.createdAt).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</span></span>
            <a href={`/api/admin/files/${f.id}/download`} aria-label={`${f.dateiname} herunterladen`} className="rounded p-1.5 hover:bg-slate-800"><Download className="h-4 w-4" /></a>
            <button aria-label={`${f.dateiname} löschen`} onClick={() => setDel(f)} className="rounded p-1.5 text-rose-400 hover:bg-slate-800"><Trash2 className="h-4 w-4" /></button>
          </li>
        ))}
      </ul>
      {del && <Confirm text={`${del.dateiname} (Version ${del.version}) wird endgültig gelöscht.`} onCancel={() => setDel(null)}
        onConfirm={async () => { await run(`/admin/files/${del.id}`, 'DELETE', undefined, 'Datei gelöscht.'); setDel(null); }} />}
    </div>
  );
}

import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Copy, Download, Plus, Save, Trash2, Upload } from 'lucide-react';
import type { AdminState, MilestoneDef, ProjectDetail, TaskDef } from '../../../shared/types';
import { api } from '../lib/api';
import { Button, Confirm, inputCls } from './ui';

type Run = (url: string, method: string, body?: unknown, ok?: string) => Promise<boolean>;
type Draft = { name: string; beschreibung: string; isTemplate: boolean; milestones: MilestoneDef[] };

const toDraft = (d: ProjectDetail): Draft => ({ name: d.name, beschreibung: d.beschreibung, isTemplate: d.isTemplate, milestones: d.milestones });
const num = (v: string, min: number, max: number) => Math.min(max, Math.max(min, Math.round(Number(v)) || min));
function move<T>(a: T[], i: number, d: number): T[] {
  const j = i + d;
  if (j < 0 || j >= a.length) return a;
  const c = [...a];
  [c[i], c[j]] = [c[j], c[i]];
  return c;
}

export function ProjectEditor({ state, run, toast }: { state: AdminState; run: Run; toast: (text: string, error?: boolean) => void }) {
  const [selId, setSelId] = useState<number | null>(null);
  const [detail, setDetail] = useState<ProjectDetail | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [confirm, setConfirm] = useState<{ text: string; label: string; action: () => void } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const dirty = !!detail && !!draft && JSON.stringify(draft) !== JSON.stringify(toDraft(detail));
  const used = detail?.usedBy ?? 0;

  const load = useCallback(async (id: number) => {
    try {
      const d = await api<ProjectDetail>(`/admin/projects/${id}`);
      setSelId(id); setDetail(d); setDraft(toDraft(d));
    } catch (e) { toast((e as Error).message, true); }
  }, [toast]);

  // Auswahl verschwunden (z. B. gelöscht) -> zurücksetzen
  useEffect(() => {
    if (selId !== null && !state.projects.some((p) => p.id === selId)) { setSelId(null); setDetail(null); setDraft(null); }
  }, [state.projects, selId]);

  const ask = (text: string, action: () => void, label = 'Löschen') => setConfirm({ text, label, action });
  const select = (id: number) => {
    if (id === selId) return;
    if (dirty) ask('Änderungen verwerfen?', () => void load(id), 'Verwerfen');
    else void load(id);
  };
  const upd = (p: Partial<Draft>) => setDraft((d) => (d ? { ...d, ...p } : d));
  const setMs = (i: number, p: Partial<MilestoneDef>) => draft && upd({ milestones: draft.milestones.map((m, k) => (k === i ? { ...m, ...p } : m)) });
  const setTask = (i: number, j: number, p: Partial<TaskDef>) => draft && setMs(i, { tasks: draft.milestones[i].tasks.map((t, k) => (k === j ? { ...t, ...p } : t)) });

  const save = async () => {
    if (!draft || selId === null) return;
    if (await run(`/admin/projects/${selId}`, 'PUT', draft, 'Projekt gespeichert')) await load(selId);
  };
  const create = async () => {
    const before = new Set(state.projects.map((p) => p.id));
    // Name wird danach im Editor geändert
    if (await run('/admin/projects', 'POST', { name: 'Neues Projekt' }, 'Projekt angelegt')) {
      try {
        const s = await api<AdminState>('/admin/state');
        const n = s.projects.find((p) => !before.has(p.id));
        if (n) await load(n.id);
      } catch { /* Auswahl bleibt */ }
    }
  };
  const copy = async () => {
    if (!draft || selId === null) return;
    await run('/admin/projects', 'POST', { name: `${draft.name} (Kopie)`, fromId: selId }, 'Kopie angelegt');
  };
  const remove = () => ask(
    used > 0 ? `Projekt wirklich löschen? ${used} Gruppe(n) verlieren ihre Projektzuordnung.` : 'Projekt wirklich löschen?',
    async () => { if (selId !== null) await run(`/admin/projects/${selId}`, 'DELETE', undefined, 'Projekt gelöscht'); },
  );
  const exportIt = async () => {
    if (selId === null || !draft) return;
    try {
      const res = await fetch(`/api/admin/projects/${selId}/export`, { credentials: 'same-origin' });
      if (!res.ok) throw new Error(`Fehler ${res.status}`);
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement('a');
      a.href = url; a.download = `projekt-${draft.name.replace(/[^\w\-äöüÄÖÜß]+/g, '_')}.json`;
      a.click(); URL.revokeObjectURL(url);
    } catch (e) { toast((e as Error).message, true); }
  };
  const importFile = async (f: File | undefined) => {
    if (!f) return;
    await run('/admin/projects/import', 'POST', { json: await f.text() }, 'Projekt importiert');
    if (fileRef.current) fileRef.current.value = '';
  };

  // Löschen von Meilenstein/Aufgabe: Rückfrage, wenn serverseitig vorhanden und Projekt genutzt
  const del = (hasId: boolean, apply: () => void) =>
    hasId && used > 0 ? ask('Bestätigte Aufgaben der Gruppen gehen dabei verloren.', apply) : apply();

  const pflicht = draft?.milestones.reduce((s, m) => s + m.tasks.filter((t) => !t.bonus).reduce((a, t) => a + t.punkte, 0), 0) ?? 0;
  const iconBtn = 'rounded p-1.5 text-slate-300 hover:bg-slate-800 disabled:opacity-30';

  return (
    <div data-testid="project-editor" className="grid gap-4 lg:grid-cols-[18rem_1fr]">
      <aside className="space-y-3 rounded-xl border border-slate-800 bg-slate-900 p-4">
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" onClick={() => void create()}><Plus className="h-4 w-4" />Neues Projekt</Button>
          <Button onClick={() => fileRef.current?.click()}><Upload className="h-4 w-4" />Importieren</Button>
          <input ref={fileRef} type="file" accept=".json,application/json" className="hidden" onChange={(e) => void importFile(e.target.files?.[0])} />
        </div>
        <ul className="space-y-1">
          {state.projects.map((p) => (
            <li key={p.id}>
              <button onClick={() => select(p.id)} className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm ${p.id === selId ? 'bg-orange-500/20 text-orange-200' : 'hover:bg-slate-800'}`}>
                <span className="truncate">{p.name}</span>
                {p.isTemplate && <span className="shrink-0 rounded bg-slate-700 px-2 py-0.5 text-xs">Vorlage</span>}
              </button>
            </li>
          ))}
          {state.projects.length === 0 && <li className="text-sm text-slate-400">Noch keine Projekte.</li>}
        </ul>
      </aside>

      <section className="space-y-4 rounded-xl border border-slate-800 bg-slate-900 p-4">
        {!draft ? <p className="text-sm text-slate-400">Wähle links ein Projekt aus.</p> : (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-sm">Name<input className={inputCls} value={draft.name} onChange={(e) => upd({ name: e.target.value })} /></label>
              <label className="text-sm">Beschreibung<input className={inputCls} value={draft.beschreibung} onChange={(e) => upd({ beschreibung: e.target.value })} /></label>
            </div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.isTemplate} onChange={(e) => upd({ isTemplate: e.target.checked })} />Als Vorlage markieren</label>
            <p className="text-sm text-slate-400">Wird von {used} Gruppen genutzt · Pflichtpunkte gesamt: {pflicht}</p>

            <div className="space-y-3">
              {draft.milestones.map((m, i) => (
                <div key={m.id ?? `n${i}`} className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/50 p-3">
                  <div className="flex items-center gap-2">
                    <input aria-label="Titel Meilenstein" className={inputCls} placeholder="Titel" value={m.titel} onChange={(e) => setMs(i, { titel: e.target.value })} />
                    <input aria-label="Gewicht" type="number" min={0} className={`${inputCls} !w-24`} title="Gewicht" value={m.gewicht} onChange={(e) => setMs(i, { gewicht: Math.max(0, Number(e.target.value) || 0) })} />
                    <button className={iconBtn} aria-label="Meilenstein nach oben" disabled={i === 0} onClick={() => upd({ milestones: move(draft.milestones, i, -1) })}><ArrowUp className="h-4 w-4" /></button>
                    <button className={iconBtn} aria-label="Meilenstein nach unten" disabled={i === draft.milestones.length - 1} onClick={() => upd({ milestones: move(draft.milestones, i, 1) })}><ArrowDown className="h-4 w-4" /></button>
                    <button className={`${iconBtn} text-rose-400`} aria-label="Meilenstein löschen" onClick={() => del(m.id !== undefined, () => upd({ milestones: draft.milestones.filter((_, k) => k !== i) }))}><Trash2 className="h-4 w-4" /></button>
                  </div>
                  <div className="space-y-2 pl-4">
                    {m.tasks.map((t, j) => (
                      <div key={t.id ?? `t${j}`} className="flex flex-wrap items-center gap-2">
                        <input aria-label="Titel Aufgabe" className={`${inputCls} min-w-40 flex-1`} placeholder="Titel" value={t.titel} onChange={(e) => setTask(i, j, { titel: e.target.value })} />
                        <input aria-label="Beschreibung" className={`${inputCls} min-w-40 flex-[2] !py-1.5 text-xs`} placeholder="Beschreibung" value={t.beschreibung} onChange={(e) => setTask(i, j, { beschreibung: e.target.value })} />
                        <input aria-label="Punkte" type="number" min={1} max={100} className={`${inputCls} !w-20`} value={t.punkte} onChange={(e) => setTask(i, j, { punkte: num(e.target.value, 1, 100) })} />
                        <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={t.bonus} onChange={(e) => setTask(i, j, { bonus: e.target.checked })} />Bonus</label>
                        <button className={iconBtn} aria-label="Aufgabe nach oben" disabled={j === 0} onClick={() => setMs(i, { tasks: move(m.tasks, j, -1) })}><ArrowUp className="h-4 w-4" /></button>
                        <button className={iconBtn} aria-label="Aufgabe nach unten" disabled={j === m.tasks.length - 1} onClick={() => setMs(i, { tasks: move(m.tasks, j, 1) })}><ArrowDown className="h-4 w-4" /></button>
                        <button className={`${iconBtn} text-rose-400`} aria-label="Aufgabe löschen" onClick={() => del(t.id !== undefined, () => setMs(i, { tasks: m.tasks.filter((_, k) => k !== j) }))}><Trash2 className="h-4 w-4" /></button>
                      </div>
                    ))}
                    <Button variant="ghost" onClick={() => setMs(i, { tasks: [...m.tasks, { titel: '', beschreibung: '', punkte: 10, bonus: false }] })}><Plus className="h-4 w-4" />Aufgabe hinzufügen</Button>
                  </div>
                </div>
              ))}
              <Button onClick={() => upd({ milestones: [...draft.milestones, { titel: '', gewicht: 1, tasks: [] }] })}><Plus className="h-4 w-4" />Meilenstein hinzufügen</Button>
            </div>

            <div className="flex flex-wrap gap-2 border-t border-slate-800 pt-4">
              <Button variant="primary" disabled={!dirty} onClick={() => void save()}><Save className="h-4 w-4" />Speichern</Button>
              <Button onClick={() => void copy()}><Copy className="h-4 w-4" />Kopie anlegen</Button>
              <Button onClick={() => void exportIt()}><Download className="h-4 w-4" />Exportieren</Button>
              <Button variant="danger" onClick={remove}><Trash2 className="h-4 w-4" />Löschen</Button>
            </div>
          </>
        )}
      </section>

      {confirm && <Confirm text={confirm.text} confirmLabel={confirm.label} onCancel={() => setConfirm(null)} onConfirm={() => { const a = confirm.action; setConfirm(null); a(); }} />}
    </div>
  );
}

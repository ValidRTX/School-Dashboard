import { useCallback, useEffect, useState } from 'react';
import { DndContext, PointerSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { Shuffle, Upload, UserPlus, Users, User, FlaskConical, Boxes, Trash2, LogOut, Plus, KeyRound, Monitor, Settings, CalendarClock, FolderInput, Flag, Database } from 'lucide-react';
import type { AdminState, GroupAdmin, Student } from '../../../shared/types';
import { api } from '../lib/api';
import { useLive } from '../lib/live';
import { usePreviewFiller } from '../lib/previewFiller';
import { Button, Confirm, Modal, inputCls } from './ui';
import { GroupIcon, ICONS } from './GroupIcon';
import { TvSettingsDialog } from './TvSettingsDialog';
import { UntisDialog } from './UntisDialog';
import { ReviewPanel } from './ReviewPanel';
import { AbgabeDialog } from './AbgabeDialog';
import { DatenDialog } from './DatenDialog';
import { ProjectEditor } from './ProjectEditor';

type Opts = { farben: string[]; symbole: string[]; maxGroupSize: number };

export default function AdminBoard({ onLogout }: { onLogout: () => void }) {
  const [state, setState] = useState<AdminState | null>(null);
  const [opts, setOpts] = useState<Opts | null>(null);
  const [toast, setToast] = useState<{ text: string; error?: boolean } | null>(null);
  const [dialog, setDialog] = useState<null | 'import' | 'random' | 'tv' | 'untis' | 'abgabe' | 'daten' | { student: Student } | { confirm: string; action: () => Promise<unknown>; label?: string }>(null);
  const [tab, setTab] = useState<'gruppen' | 'pruefen' | 'projekte'>('gruppen');
  const [newName, setNewName] = useState('');
  const [newInitial, setNewInitial] = useState('');

  const load = useCallback(() => api<AdminState>('/admin/state').then(setState).catch(() => {}), []);
  useLive((ev) => ev.type === 'changed' && load());
  useEffect(() => { load(); api<Opts>('/admin/options').then(setOpts); }, [load]);
  useEffect(() => { if (toast) { const t = setTimeout(() => setToast(null), 3500); return () => clearTimeout(t); } }, [toast]);

  /** Aufruf, der den neuen Zustand zurückgibt. Fehler erscheinen als Hinweis. */
  const run = async (url: string, method: string, body?: unknown, ok?: string) => {
    try {
      const s = await api<AdminState>(url, method, body);
      if (s && 'students' in s) setState(s);
      if (ok) setToast({ text: ok });
      return true;
    } catch (e) {
      setToast({ text: (e as Error).message, error: true });
      return false;
    }
  };

  usePreviewFiller(state?.missingPreviews ?? [], (id, png) => fetch(`/api/admin/files/${id}/preview`, { method: 'POST', body: png, headers: { 'Content-Type': 'image/png' } }));

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over) return;
    const studentId = Number(String(e.active.id).replace('s-', ''));
    const target = String(e.over.id);
    const groupId = target === 'ohne' ? null : target === 'neu' ? -1 : Number(target.replace('g-', ''));
    const current = state?.students.find((s) => s.id === studentId)?.groupId ?? null;
    if (groupId === current) return;
    run('/admin/members/move', 'POST', { studentId, groupId });
  };

  if (!state || !opts) return null;
  const ungrouped = state.students.filter((s) => s.groupId === null);
  const byId = new Map(state.students.map((s) => [s.id, s]));

  return (
    <div className="mx-auto max-w-[1600px] p-4 md:p-6">
      <header className="mb-6 flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-2xl font-bold">Verwaltung</h1>
        <div className="flex rounded-lg bg-slate-800 p-1" role="group" aria-label="Ansicht auf dem Fernseher">
          {(['einzel', 'team'] as const).map((m) => (
            <button key={m} onClick={() => run('/admin/settings', 'PUT', { viewMode: m })}
              className={`flex items-center gap-2 rounded-md px-3 py-1.5 text-sm ${state.viewMode === m ? 'btn-glow bg-orange-500 font-semibold text-slate-950' : 'text-slate-300'}`}>
              {m === 'team' ? <Users className="h-4 w-4" /> : <User className="h-4 w-4" />}{m === 'team' ? 'Teamansicht' : 'Einzelansicht'}
            </button>
          ))}
        </div>
        <Button onClick={() => setDialog('tv')}><Settings className="h-4 w-4" />Fernseher-Einstellungen</Button>
        <Button onClick={() => run('/admin/tv', 'PUT', { abschluss: !state.tv.abschluss }, state.tv.abschluss ? 'Fernseher zeigt wieder die Übersicht.' : 'Fernseher zeigt die Abschlussrunde.')}
          className={state.tv.abschluss ? '!bg-amber-500 !text-slate-950 font-semibold' : ''} data-testid="abschluss-toggle">
          <Flag className="h-4 w-4" />{state.tv.abschluss ? 'Abschlussrunde beenden' : 'Abschlussrunde'}
        </Button>
        <Button onClick={() => setDialog('abgabe')}><FolderInput className="h-4 w-4" />Abgabe-Wege</Button>
        <Button onClick={() => setDialog('daten')}><Database className="h-4 w-4" />Daten</Button>
        <Button onClick={() => setDialog('untis')}><CalendarClock className="h-4 w-4" />WebUntis</Button>
        <a href="/tv" target="_blank" rel="noreferrer"><Button><Monitor className="h-4 w-4" />Fernseher öffnen</Button></a>
        {state.hasTestData ? (
          <Button onClick={() => setDialog({ confirm: 'Alle Testschüler und Testgruppen werden gelöscht. Echte Daten bleiben erhalten.', label: 'Testdaten löschen', action: () => run('/admin/testdata', 'DELETE', undefined, 'Testdaten gelöscht.') })}>
            <Trash2 className="h-4 w-4" />Testdaten löschen
          </Button>
        ) : (<>
          <Button onClick={() => run('/admin/testdata', 'POST', undefined, 'Testdaten angelegt.')}><FlaskConical className="h-4 w-4" />Testdaten anlegen</Button>
          <Button onClick={() => run('/admin/testumgebung', 'POST', undefined, 'Testumgebung mit 3D-Modellen angelegt. Vorschaubilder entstehen gleich.')}><Boxes className="h-4 w-4" />Komplette Umgebung testen</Button>
        </>)}
        <Button variant="ghost" onClick={onLogout}><LogOut className="h-4 w-4" />Abmelden</Button>
      </header>

      <nav className="mb-6 flex gap-1 border-b border-slate-800" aria-label="Bereiche">
        {([['gruppen', 'Schüler und Gruppen', 0], ['pruefen', 'Prüfen', state.review.length + state.help.length], ['projekte', 'Projekte', 0]] as const).map(([k, label, n]) => (
          <button key={k} onClick={() => setTab(k)} className={`-mb-px border-b-2 px-4 py-2 text-sm ${tab === k ? 'border-orange-400 text-slate-100' : 'border-transparent text-slate-400 hover:text-slate-200'}`}>
            {label}{n > 0 && <span className="ml-2 rounded-full bg-orange-500 px-2 py-0.5 text-xs font-semibold text-slate-950">{n}</span>}
          </button>
        ))}
      </nav>

      {tab === 'pruefen' && <ReviewPanel state={state} run={run} />}
      {tab === 'projekte' && <ProjectEditor state={state} run={run} toast={(text, error) => setToast({ text, error })} />}
      {tab === 'gruppen' && <DndContext sensors={sensors} onDragEnd={onDragEnd}>
        <div className="grid gap-6 lg:grid-cols-[340px_1fr]">
          {/* Linke Spalte: Schüler ohne Gruppe */}
          <aside className="space-y-4">
            <form className="flex gap-2" onSubmit={async (e) => {
              e.preventDefault();
              if (await run('/admin/students', 'POST', { vorname: newName, initial: newInitial })) { setNewName(''); setNewInitial(''); }
            }}>
              <input className={inputCls} placeholder="Vorname" aria-label="Vorname" value={newName} onChange={(e) => setNewName(e.target.value)} />
              <input className={`${inputCls} w-14`} placeholder="N." aria-label="Anfangsbuchstabe Nachname" maxLength={1} value={newInitial} onChange={(e) => setNewInitial(e.target.value)} />
              <Button type="submit" variant="primary" aria-label="Schüler hinzufügen"><UserPlus className="h-4 w-4" /></Button>
            </form>
            <div className="flex gap-2">
              <Button className="flex-1 justify-center" onClick={() => setDialog('import')}><Upload className="h-4 w-4" />Liste importieren</Button>
              <Button className="flex-1 justify-center" onClick={() => setDialog('random')}><Shuffle className="h-4 w-4" />Zufällige Gruppen</Button>
            </div>
            <DropZone id="ohne" className="min-h-40 rounded-2xl border border-dashed border-slate-700 p-4">
              <div className="mb-3 flex justify-between text-sm text-slate-400">
                <span>Ohne Gruppe</span><span>{ungrouped.length} von {state.students.length}</span>
              </div>
              {state.students.length === 0 && <p className="py-6 text-center text-sm text-slate-500">Noch keine Schüler. Lege Namen an, importiere eine Liste oder nutze die Testdaten.</p>}
              <div className="flex flex-wrap gap-2">
                {ungrouped.map((s) => <Chip key={s.id} s={s} onClick={() => setDialog({ student: s })} />)}
              </div>
              <p className="mt-4 text-xs text-slate-500">Namen in eine Gruppe ziehen. Klick auf einen Namen zum Bearbeiten.</p>
            </DropZone>
          </aside>

          {/* Gruppen */}
          <section className="grid content-start gap-4 sm:grid-cols-2 2xl:grid-cols-3">
            {state.groups.map((g) => (
              <GroupCard key={g.id} g={g} opts={opts} projects={state.projects} byId={byId}
                onChange={(patch) => run(`/admin/groups/${g.id}`, 'PUT', patch)}
                onPin={() => run(`/admin/groups/${g.id}/pin`, 'POST', undefined, 'Neuer PIN erzeugt.')}
                onEditStudent={(s) => setDialog({ student: s })}
                onDissolve={() => setDialog({ confirm: `„${g.name}“ wird aufgelöst. Die Mitglieder landen wieder bei „Ohne Gruppe“.`, label: 'Auflösen', action: () => run(`/admin/groups/${g.id}`, 'DELETE', undefined, 'Gruppe aufgelöst.') })} />
            ))}
            <DropZone id="neu" className="grid min-h-40 place-items-center rounded-2xl border-2 border-dashed border-slate-700 p-6 text-center text-slate-400">
              <div>
                <Plus className="mx-auto mb-2 h-8 w-8" />
                <div>Name hierher ziehen für eine neue Gruppe</div>
                <Button className="mt-3" onClick={() => run('/admin/groups', 'POST', {})}>Leere Gruppe anlegen</Button>
              </div>
            </DropZone>
          </section>
        </div>
      </DndContext>}

      {dialog === 'import' && <ImportDialog onClose={() => setDialog(null)} onDone={(s, msg) => { setState(s); setToast({ text: msg }); setDialog(null); }} />}
      {dialog === 'tv' && <TvSettingsDialog tv={state.tv} schule={state.schule} onClose={() => setDialog(null)} onSaveSchool={(v) => run('/admin/settings', 'PUT', v)} onSave={(v) => run('/admin/tv', 'PUT', v, 'Einstellungen gespeichert.')} />}
      {dialog === 'abgabe' && <AbgabeDialog onClose={() => setDialog(null)} toast={(text, error) => setToast({ text, error })} />}
      {dialog === 'daten' && <DatenDialog onClose={() => setDialog(null)} toast={(text, error) => setToast({ text, error })} onState={setState} />}
      {dialog === 'untis' && <UntisDialog untis={state.untis} onClose={() => setDialog(null)} onSave={(v) => run('/admin/untis', 'PUT', v)} />}
      {dialog === 'random' && <RandomDialog state={state} onClose={() => setDialog(null)} onApply={async (groups, onlyUngrouped) => {
        if (await run('/admin/groups/random/apply', 'POST', { groups, onlyUngrouped }, 'Zufällige Gruppen übernommen.')) setDialog(null);
      }} />}
      {dialog && typeof dialog === 'object' && 'student' in dialog && (
        <StudentDialog s={dialog.student} onClose={() => setDialog(null)}
          onSave={async (v) => { if (await run(`/admin/students/${dialog.student.id}`, 'PUT', v)) setDialog(null); }}
          onDelete={() => setDialog({ confirm: `${dialog.student.anzeigename} wird endgültig gelöscht.`, action: () => run(`/admin/students/${dialog.student.id}`, 'DELETE', undefined, 'Gelöscht.') })} />
      )}
      {dialog && typeof dialog === 'object' && 'confirm' in dialog && (
        <Confirm text={dialog.confirm} confirmLabel={dialog.label} onCancel={() => setDialog(null)} onConfirm={async () => { await dialog.action(); setDialog(null); }} />
      )}

      {toast && (
        <div role="status" className={`fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-xl px-5 py-3 shadow-xl ${toast.error ? 'bg-rose-600 text-white' : 'bg-emerald-500 text-slate-950'}`}>{toast.text}</div>
      )}
    </div>
  );
}

function DropZone({ id, className, children }: { id: string; className?: string; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id });
  return <div ref={setNodeRef} data-dropzone={id} className={`${className} transition ${isOver ? 'border-orange-400 bg-orange-500/10' : ''}`}>{children}</div>;
}

function Chip({ s, onClick }: { s: Student; onClick: () => void }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: `s-${s.id}` });
  return (
    <button ref={setNodeRef} {...listeners} {...attributes} onClick={onClick} data-student={s.anzeigename}
      style={transform ? { transform: `translate(${transform.x}px, ${transform.y}px)` } : undefined}
      className={`touch-none rounded-full border px-3 py-1.5 text-sm ${s.isTest ? 'border-dashed border-slate-600' : 'border-slate-600'} bg-slate-800 hover:bg-slate-700 ${isDragging ? 'relative z-40 shadow-xl ring-2 ring-orange-400' : ''}`}>
      {s.anzeigename}
    </button>
  );
}

function GroupCard({ g, opts, projects, byId, onChange, onPin, onDissolve, onEditStudent }: {
  g: GroupAdmin; opts: Opts; projects: AdminState['projects']; byId: Map<number, Student>;
  onChange: (p: Partial<{ name: string; farbe: string; symbol: string; projectId: number | null }>) => void;
  onPin: () => void; onDissolve: () => void; onEditStudent: (s: Student) => void;
}) {
  const [name, setName] = useState(g.name);
  const [picker, setPicker] = useState(false);
  useEffect(() => setName(g.name), [g.name]);
  return (
    <DropZone id={`g-${g.id}`} className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
      <div className="flex items-start gap-3" data-group={g.nummer}>
        <button onClick={() => setPicker(!picker)} aria-label="Farbe und Symbol wählen" className="rounded-xl p-2" style={{ background: `${g.farbe}22` }}>
          <GroupIcon symbol={g.symbol} color={g.farbe} className="h-7 w-7" />
        </button>
        <div className="min-w-0 flex-1">
          <div className="text-xs text-slate-500">Gruppe {String(g.nummer).padStart(2, '0')}</div>
          <input aria-label="Gruppenname" className="w-full rounded bg-transparent text-lg font-semibold outline-none focus:bg-slate-950" value={name}
            onChange={(e) => setName(e.target.value)} onBlur={() => name !== g.name && onChange({ name })} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
        </div>
        <Button variant="ghost" onClick={onDissolve} aria-label="Gruppe auflösen" title="Gruppe auflösen"><Trash2 className="h-4 w-4" /></Button>
      </div>

      {picker && (
        <div className="mt-3 space-y-2 rounded-xl bg-slate-950 p-3">
          <div className="flex flex-wrap gap-1.5">
            {opts.farben.map((f) => (
              <button key={f} aria-label={`Farbe ${f}`} onClick={() => onChange({ farbe: f })} className={`h-7 w-7 rounded-full ${g.farbe === f ? 'ring-2 ring-white ring-offset-2 ring-offset-slate-950' : ''}`} style={{ background: f }} />
            ))}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {opts.symbole.filter((s) => ICONS[s]).map((s) => (
              <button key={s} aria-label={`Symbol ${s}`} onClick={() => onChange({ symbol: s })} className={`rounded-lg p-1.5 ${g.symbol === s ? 'bg-slate-700' : 'hover:bg-slate-800'}`}>
                <GroupIcon symbol={s} className="h-5 w-5" color={g.farbe} />
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="my-3 flex min-h-11 flex-wrap gap-2">
        {g.members.length === 0 && <span className="text-sm text-slate-500">Namen hierher ziehen</span>}
        {g.members.map((m) => { const s = byId.get(m.id); return s ? <Chip key={m.id} s={s} onClick={() => onEditStudent(s)} /> : null; })}
      </div>
      {g.members.length >= opts.maxGroupSize && <div className="-mt-1 mb-2 text-xs text-amber-400">Gruppe voll</div>}

      <select aria-label="Projekt" className={inputCls} value={g.projectId ?? ''} onChange={(e) => onChange({ projectId: e.target.value ? Number(e.target.value) : null })}>
        <option value="">Kein Projekt zugewiesen</option>
        {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
      <div className="mt-3 flex items-center justify-between text-sm text-slate-400">
        <span>Abgabe-PIN: <span className="font-mono text-base tracking-widest text-slate-200" data-testid="pin">{g.pin}</span></span>
        <Button variant="ghost" onClick={onPin} title="Neuen PIN erzeugen"><KeyRound className="h-4 w-4" />Neu</Button>
      </div>
    </DropZone>
  );
}

function StudentDialog({ s, onClose, onSave, onDelete }: { s: Student; onClose: () => void; onSave: (v: { vorname: string; initial: string }) => void; onDelete: () => void }) {
  const [vorname, setVorname] = useState(s.vorname);
  const [initial, setInitial] = useState(s.initial);
  return (
    <Modal title="Schüler bearbeiten" onClose={onClose}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); onSave({ vorname, initial }); }}>
        <label className="block text-sm">Vorname<input className={`${inputCls} mt-1`} value={vorname} onChange={(e) => setVorname(e.target.value)} autoFocus /></label>
        <label className="block text-sm">Anfangsbuchstabe Nachname (nur bei gleichen Vornamen sichtbar)<input className={`${inputCls} mt-1 w-20`} maxLength={1} value={initial} onChange={(e) => setInitial(e.target.value)} /></label>
        <div className="flex justify-between pt-3">
          <Button type="button" variant="danger" onClick={onDelete}><Trash2 className="h-4 w-4" />Löschen</Button>
          <Button type="submit" variant="primary">Speichern</Button>
        </div>
      </form>
    </Modal>
  );
}

function ImportDialog({ onClose, onDone }: { onClose: () => void; onDone: (s: AdminState, msg: string) => void }) {
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const readFile = (f: File) => f.text().then(setText);
  const submit = async () => {
    try {
      const r = await api<{ added: number; skipped: number; state: AdminState }>('/admin/students/import', 'POST', { text });
      onDone(r.state, `${r.added} Namen importiert${r.skipped ? `, ${r.skipped} schon vorhanden` : ''}.`);
    } catch (e) { setError((e as Error).message); }
  };
  return (
    <Modal title="Namensliste importieren" onClose={onClose}>
      <p className="mb-3 text-sm text-slate-400">Eine Zeile pro Name („Max Mustermann“ oder nur „Max“) oder eine CSV-Datei mit den Spalten Vorname und Nachname. Gespeichert wird nur der Vorname und der Anfangsbuchstabe des Nachnamens.</p>
      <textarea aria-label="Namen" className={`${inputCls} h-48 font-mono`} value={text} onChange={(e) => setText(e.target.value)} placeholder={'Alex Schmidt\nSam Becker\n…'} />
      <input type="file" accept=".csv,.txt,text/csv,text/plain" className="mt-3 block text-sm text-slate-400" onChange={(e) => e.target.files?.[0] && readFile(e.target.files[0])} />
      {error && <p className="mt-2 text-sm text-rose-400" role="alert">{error}</p>}
      <div className="mt-4 flex justify-end gap-2"><Button onClick={onClose}>Abbrechen</Button><Button variant="primary" onClick={submit} disabled={!text.trim()}>Importieren</Button></div>
    </Modal>
  );
}

function RandomDialog({ state, onClose, onApply }: { state: AdminState; onClose: () => void; onApply: (g: number[][], onlyUngrouped: boolean) => void }) {
  const [size, setSize] = useState(2);
  const [onlyUngrouped, setOnlyUngrouped] = useState(false);
  const [preview, setPreview] = useState<number[][] | null>(null);
  const byId = new Map(state.students.map((s) => [s.id, s.anzeigename]));
  const shuffle = () => api<{ groups: number[][] }>('/admin/groups/random/preview', 'POST', { size, onlyUngrouped }).then((r) => setPreview(r.groups));
  useEffect(() => { shuffle(); }, [size, onlyUngrouped]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Modal title="Zufällige Gruppen" onClose={onClose} wide>
      <div className="mb-4 flex flex-wrap items-center gap-4 text-sm">
        <label className="flex items-center gap-2">Gruppengröße
          <select className={`${inputCls} w-auto`} value={size} onChange={(e) => setSize(Number(e.target.value))}>
            <option value={1}>Einzelarbeit</option><option value={2}>Zweierteams</option><option value={3}>Dreiergruppen</option>
          </select>
        </label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={onlyUngrouped} onChange={(e) => setOnlyUngrouped(e.target.checked)} />Nur Schüler ohne Gruppe (bestehende Gruppen bleiben)</label>
        <Button onClick={shuffle}><Shuffle className="h-4 w-4" />Neu mischen</Button>
      </div>
      <h3 className="mb-2 text-sm text-slate-400">Vorschau ({preview?.length ?? 0} Gruppen)</h3>
      <div className="grid max-h-[50vh] gap-2 overflow-auto sm:grid-cols-3" data-testid="random-preview">
        {preview?.map((g, i) => (
          <div key={i} className="rounded-lg bg-slate-800 px-3 py-2 text-sm">{g.map((id) => byId.get(id)).join(' & ')}</div>
        ))}
      </div>
      {!onlyUngrouped && state.groups.length > 0 && <p className="mt-4 text-sm text-amber-400">Achtung: Beim Übernehmen werden alle bisherigen {state.groups.length} Gruppen ersetzt.</p>}
      <div className="mt-4 flex justify-end gap-2">
        <Button onClick={onClose}>Abbrechen</Button>
        <Button variant="primary" disabled={!preview?.length} onClick={() => preview && onApply(preview, onlyUngrouped)}>Übernehmen</Button>
      </div>
    </Modal>
  );
}

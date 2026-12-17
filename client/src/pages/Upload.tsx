import { rgba } from '../components/tv/GroupRow';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, Check, CircleCheck, FileBox, Hand, Hourglass, Undo2, UploadCloud } from 'lucide-react';
import type { GroupChecklist, ChecklistTask, JournalEntry, Submission, TaskStatus } from '../../../shared/types';
import { renderThumbnail, type ModelType } from '../lib/models';
import { usePreviewFiller } from '../lib/previewFiller';
import { PrintCheck } from '../components/PrintCheck';
import { TASK_STATUS_LABEL } from '../../../shared/types';
import { ApiError } from '../lib/api';
import { useLive } from '../lib/live';

type GroupItem = { id: number; nummer: number; farbe: string; members: string[] };
type Data = GroupChecklist & { help: boolean; files: Submission[]; journal: JournalEntry[] };
type Login = { id: number; pin: string };

const KEY = 'projektwerk-gruppe';
const nr = (n: number) => String(n).padStart(2, '0');

/** Anfrage mit Gruppen-PIN im Header. */
async function call<T>(url: string, pin: string, method = 'GET', body?: unknown): Promise<T> {
  const res = await fetch(`/api/gruppe${url}`, {
    method, headers: { 'X-Group-Pin': pin, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new ApiError(data.error ?? `Fehler ${res.status}`), { status: res.status });
  return data as T;
}

function readLogin(): Login | null {
  try { return JSON.parse(sessionStorage.getItem(KEY) ?? 'null'); } catch { return null; }
}

/** Schülerseite: Gruppe wählen, PIN eingeben, Aufgaben abhaken. Ab Phase 4 auch Dateien abgeben. */
export default function Upload() {
  const [login, setLogin] = useState<Login | null>(readLogin);
  const save = (l: Login | null) => {
    try { l ? sessionStorage.setItem(KEY, JSON.stringify(l)) : sessionStorage.removeItem(KEY); } catch { /* privat */ }
    setLogin(l);
  };
  return (
    <div className="tv min-h-full" data-theme="geraet">
      <div className="mx-auto max-w-3xl px-4 py-8 sm:py-12">
        {login ? <Checklist login={login} onLogout={() => save(null)} /> : <Picker onLogin={save} />}
      </div>
    </div>
  );
}

function Picker({ onLogin }: { onLogin: (l: Login) => void }) {
  const [groups, setGroups] = useState<GroupItem[] | null>(null);
  const [sel, setSel] = useState<GroupItem | null>(null);
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  useEffect(() => { fetch('/api/gruppe').then((r) => r.json()).then(setGroups).catch(() => setError('Server nicht erreichbar.')); }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!sel) return;
    setError('');
    try {
      await call(`/${sel.id}`, pin);
      onLogin({ id: sel.id, pin });
    } catch (err) { setError((err as Error).message); setPin(''); }
  };

  if (sel) return (
    <form onSubmit={submit} className="mx-auto max-w-sm">
      <button type="button" onClick={() => { setSel(null); setError(''); }} className="mb-8 flex items-center gap-2 text-sm text-[var(--text-2)] hover:text-[var(--text-1)]"><ArrowLeft className="size-4" />Andere Gruppe</button>
      <p className="font-mono text-sm text-[var(--text-3)]">Gruppe {nr(sel.nummer)}</p>
      <h1 className="mt-1 text-2xl font-medium">{sel.members.join(' & ') || 'Ohne Mitglieder'}</h1>
      <label className="mt-8 block text-sm text-[var(--text-2)]" htmlFor="pin">PIN eurer Gruppe</label>
      <input id="pin" autoFocus inputMode="numeric" autoComplete="off" maxLength={4} pattern="\d{4}" required value={pin}
        onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
        className="mt-2 w-full rounded-[10px] border border-[var(--line-2)] bg-[var(--surface)] px-4 py-3 text-center font-mono text-3xl tracking-[0.5em] outline-none focus:border-[var(--accent)]" />
      {error && <p role="alert" className="mt-3 text-sm text-[var(--help)]">{error}</p>}
      <button type="submit" disabled={pin.length !== 4} className="mt-6 w-full rounded-[10px] bg-[var(--text-1)] py-3 font-medium text-[var(--bg)] disabled:opacity-40">Weiter</button>
      <p className="mt-4 text-sm text-[var(--text-3)]">Die PIN bekommt ihr von eurer Lehrkraft.</p>
    </form>
  );

  return (
    <>
      <h1 className="text-2xl font-medium">Welche Gruppe seid ihr?</h1>
      <p className="mt-2 text-[var(--text-2)]">Wählt eure Gruppe und gebt dann eure PIN ein.</p>
      {error && <p role="alert" className="mt-6 text-[var(--help)]">{error}</p>}
      {groups?.length === 0 && <p className="mt-6 text-[var(--text-3)]">Es gibt noch keine Gruppen.</p>}
      <ul className="mt-8 grid gap-2 sm:grid-cols-2">
        {groups?.map((g) => (
          <li key={g.id}>
            <button onClick={() => setSel(g)} data-testid="pick-group"
              className="flex w-full items-center gap-4 rounded-[12px] border border-[var(--line)] bg-[var(--surface)] p-4 text-left transition-colors hover:border-[var(--line-2)] hover:bg-[var(--surface-2)]">
              <span className="grp-num relative grid size-11 shrink-0 place-items-center overflow-hidden rounded-[8px] border font-mono font-medium"
                style={{ color: g.farbe, borderColor: rgba(g.farbe, 0.45), background: `radial-gradient(120% 120% at 30% 20%, ${rgba(g.farbe, 0.28)}, ${rgba(g.farbe, 0.06)} 70%)` }}>
                {nr(g.nummer)}<span className="absolute inset-x-0 bottom-0 h-[3px]" style={{ background: g.farbe, boxShadow: `0 0 10px ${g.farbe}` }} />
              </span>
              <span className="truncate">{g.members.join(' & ') || 'Ohne Mitglieder'}</span>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

function Checklist({ login, onLogout }: { login: Login; onLogout: () => void }) {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handle = useCallback(async (p: Promise<Data>) => {
    try { setData(await p); setError(''); }
    catch (e) {
      if ((e as { status?: number }).status === 401) return onLogout(); // PIN geändert oder Gruppe gelöscht
      setError((e as Error).message);
    }
  }, [onLogout]);
  const load = useCallback(() => handle(call<Data>(`/${login.id}`, login.pin)), [handle, login]);
  useLive((ev) => ev.type === 'changed' && load());
  useEffect(() => { load(); }, [load]);

  const act = async (url: string, body: unknown) => {
    setBusy(true);
    await handle(call<Data>(`/${login.id}${url}`, login.pin, 'POST', body));
    setBusy(false);
  };
  const setStatus = (t: ChecklistTask, status: TaskStatus) => act(`/tasks/${t.id}`, { status });

  if (!data) return error ? <p className="text-[var(--help)]">{error}</p> : null;
  const required = data.milestones.flatMap((m) => m.tasks).filter((t) => !t.bonus);
  const total = required.reduce((a, t) => a + t.punkte, 0);
  const done = required.filter((t) => t.status === 'bestaetigt').reduce((a, t) => a + t.punkte, 0);
  const pct = total ? Math.round((done / total) * 100) : 0;

  return (
    <div data-testid="student-checklist">
      <header className="flex items-start gap-4">
        <div className="min-w-0 flex-1">
          <p className="font-mono text-sm text-[var(--text-3)]">Gruppe {nr(data.nummer)}{data.projectName ? ` · ${data.projectName}` : ''}</p>
          <h1 className="mt-1 truncate text-2xl font-medium">{data.members.join(' & ')}</h1>
        </div>
        <button onClick={onLogout} className="shrink-0 text-sm text-[var(--text-2)] hover:text-[var(--text-1)]">Abmelden</button>
      </header>

      <div className="mt-6 flex items-center gap-4">
        <div className="h-2 flex-1 overflow-hidden rounded-full bg-[var(--line-2)]">
          <div className="h-full origin-left rounded-full bg-[var(--text-1)] transition-transform duration-700" style={{ transform: `scaleX(${pct / 100})` }} />
        </div>
        <span className="font-mono tabular-nums">{pct} %</span>
      </div>

      <button disabled={busy} onClick={() => act('/help', { on: !data.help })} data-testid="help-toggle"
        className={`mt-6 flex w-full items-center justify-center gap-2 rounded-[10px] border py-3 transition-colors ${data.help ? 'border-[var(--help)] text-[var(--help)]' : 'border-[var(--line-2)] text-[var(--text-2)] hover:text-[var(--text-1)]'}`}>
        <Hand className="size-4" />{data.help ? 'Hilfe ist angefragt. Antippen zum Zurücknehmen' : 'Wir brauchen Hilfe'}
      </button>

      {error && <p role="alert" className="mt-4 text-sm text-[var(--help)]">{error}</p>}
      <Files login={login} files={data.files} onDone={load} />
      <Journal entries={data.journal} busy={busy} onAdd={(text) => act('/journal', { text })}
        onDelete={(id) => handle(call<Data>(`/${login.id}/journal/${id}`, login.pin, 'DELETE'))} />
      {!data.milestones.length && <p className="mt-10 text-[var(--text-3)]">Eurer Gruppe ist noch kein Projekt zugewiesen.</p>}

      {data.milestones.map((m, i) => (
        <section key={m.id} className="mt-10">
          <h2 className="flex items-baseline gap-3 border-b border-[var(--line)] pb-2">
            <span className="font-mono text-sm text-[var(--text-3)]">M{i + 1}</span><span className="font-medium">{m.titel}</span>
          </h2>
          <ul>
            {m.tasks.map((t) => (
              <li key={t.id} className="border-b border-[var(--line)] py-4" data-testid="student-task" data-status={t.status}>
                <div className="flex items-start gap-3">
                  <TaskIcon status={t.status} />
                  <div className="min-w-0 flex-1">
                    <p className={t.status === 'bestaetigt' ? 'text-[var(--text-2)]' : ''}>{t.titel}
                      <span className="ml-2 font-mono text-sm text-[var(--text-3)]">{t.punkte} P{t.bonus ? ' Bonus' : ''}</span></p>
                    {t.beschreibung && <p className="mt-1 text-sm text-[var(--text-3)]">{t.beschreibung}</p>}
                    {t.kommentar && t.status !== 'zur_pruefung' && <p className="mt-2 border-l-2 border-[var(--accent)] pl-3 text-sm text-[var(--text-2)]">Lehrkraft: {t.kommentar}</p>}
                  </div>
                  <span className="shrink-0 text-sm text-[var(--text-3)]">{TASK_STATUS_LABEL[t.status]}</span>
                </div>
                <Actions t={t} busy={busy} set={(s) => setStatus(t, s)} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function TaskIcon({ status }: { status: TaskStatus }) {
  const cls = 'mt-0.5 size-5 shrink-0';
  if (status === 'bestaetigt') return <CircleCheck className={cls} style={{ color: 'var(--ok)' }} strokeWidth={1.5} />;
  if (status === 'zur_pruefung') return <Hourglass className={cls} style={{ color: 'var(--wait)' }} strokeWidth={1.5} />;
  if (status === 'zurueckgegeben') return <Undo2 className={cls} style={{ color: 'var(--accent)' }} strokeWidth={1.5} />;
  return <span className={`${cls} grid place-items-center`}><span className={`size-3.5 rounded-full border ${status === 'aktuell' ? 'border-[var(--accent)] bg-[var(--accent)]' : 'border-[var(--text-3)]'}`} /></span>;
}

function Actions({ t, busy, set }: { t: ChecklistTask; busy: boolean; set: (s: TaskStatus) => void }) {
  const btn = 'rounded-[8px] border px-3 py-1.5 text-sm transition-colors disabled:opacity-40';
  const quiet = `${btn} border-[var(--line-2)] text-[var(--text-2)] hover:text-[var(--text-1)]`;
  const main = `${btn} border-[var(--text-1)] bg-[var(--text-1)] text-[var(--bg)] font-medium`;
  if (t.status === 'bestaetigt') return null;
  return (
    <div className="mt-3 flex flex-wrap gap-2 pl-8">
      {t.status === 'zur_pruefung' ? (
        <button disabled={busy} className={quiet} onClick={() => set('aktuell')}>Meldung zurückziehen</button>
      ) : (
        <>
          {t.status !== 'aktuell' && <button disabled={busy} className={quiet} onClick={() => set('aktuell')}>Arbeiten wir dran</button>}
          {t.status === 'aktuell' && <button disabled={busy} className={quiet} onClick={() => set('offen')}>Doch noch nicht</button>}
          <button disabled={busy} className={main} onClick={() => set('zur_pruefung')}><Check className="mr-1 inline size-4" />Fertig, bitte prüfen</button>
        </>
      )}
    </div>
  );
}

const ACCEPT = '.stl,.3mf,.glb,.obj,.step,.stp,.f3d';
const fmtSize = (b: number) => (b > 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const fmtDate = (iso: string) => new Date(iso).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

/** Dateien abgeben: Ziehen oder Auswählen, jede neue Fassung mit gleichem Namen wird eine neue Version. */
function Files({ login, files, onDone }: { login: Login; files: Submission[]; onDone: () => void }) {
  const [over, setOver] = useState(false);
  usePreviewFiller(files.filter((f) => f.previewable && !f.hasPreview), (id, png) =>
    fetch(`/api/gruppe/${login.id}/files/${id}/preview`, { method: 'POST', body: png, headers: { 'X-Group-Pin': login.pin, 'Content-Type': 'image/png' } }));
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');

  const upload = async (list: FileList | File[]) => {
    setError('');
    for (const f of Array.from(list)) {
      setStatus(`${f.name} wird hochgeladen`);
      try {
        const res = await fetch(`/api/gruppe/${login.id}/files`, { method: 'POST', body: f,
          headers: { 'X-Group-Pin': login.pin, 'X-File-Name': encodeURIComponent(f.name), 'Content-Type': 'application/octet-stream' } });
        const d = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(d.error ?? `Fehler ${res.status}`);
        const sub = d.sub as Submission;
        if (d.duplicate) { setStatus(`${f.name} ist unverändert, keine neue Version`); continue; }
        if (sub.previewable) {
          setStatus(`Vorschau für ${f.name} wird erstellt`);
          // Vorschaubild hier im Browser rendern, damit der Mini-PC das nicht muss
          const png = await renderThumbnail(`/api/files/${sub.id}/model`, sub.typ as ModelType).catch(() => null);
          if (png) await fetch(`/api/gruppe/${login.id}/files/${sub.id}/preview`, { method: 'POST', body: png, headers: { 'X-Group-Pin': login.pin, 'Content-Type': 'image/png' } });
        }
        setStatus(`${f.name} abgegeben als Version ${sub.version}`);
      } catch (e) { setError(`${f.name}: ${(e as Error).message}`); setStatus(''); }
    }
    onDone();
  };

  return (
    <section className="mt-10" data-testid="student-files">
      <h2 className="border-b border-[var(--line)] pb-2 font-medium">Dateien abgeben</h2>
      <label onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); upload(e.dataTransfer.files); }}
        className={`mt-4 flex cursor-pointer flex-col items-center gap-2 rounded-[12px] border border-dashed px-4 py-8 text-center transition-colors ${over ? 'border-[var(--accent)] bg-[var(--surface-2)]' : 'border-[var(--line-2)] bg-[var(--surface)] hover:bg-[var(--surface-2)]'}`}>
        <UploadCloud className="size-6 text-[var(--text-2)]" strokeWidth={1.5} />
        <span>Datei hierher ziehen oder <span className="text-[var(--accent)]">auswählen</span></span>
        <span className="text-sm text-[var(--text-3)]">STL, 3MF, GLB, OBJ, STEP oder F3D, bis 150 MB. Gleicher Dateiname ergibt eine neue Version.</span>
        <input type="file" accept={ACCEPT} multiple className="sr-only" data-testid="file-input" onChange={(e) => { if (e.target.files?.length) upload(e.target.files); e.target.value = ''; }} />
      </label>
      <p className="mt-3 text-sm text-[var(--text-3)]">Lieber direkt aus Fusion? <a href="/api/fusion-skript.zip" download className="text-[var(--text-2)] underline underline-offset-4 hover:text-[var(--text-1)]">Fusion-Skript herunterladen</a></p>
      {status && <p role="status" className="mt-3 text-sm text-[var(--text-2)]">{status}</p>}
      {error && <p role="alert" className="mt-3 text-sm text-[var(--help)]">{error}</p>}
      {files.length > 0 && (
        <ul className="mt-4">
          {files.map((f) => (
            <li key={f.id} className="flex items-center gap-3 border-b border-[var(--line)] py-3" data-testid="student-file">
              <span className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-[8px] border border-[var(--line)] bg-[var(--surface)]">
                {f.hasPreview ? <img src={`/api/files/${f.id}/preview.png`} alt="" className="size-full object-contain" /> : <FileBox className="size-5 text-[var(--text-3)]" strokeWidth={1.5} />}
              </span>
              <div className="min-w-0 flex-1">
                <span className="block truncate">{f.dateiname}</span>
                <span className="font-mono text-sm text-[var(--text-3)]">v{f.version} · {fmtSize(f.groesse)} · {fmtDate(f.createdAt)}</span>
                {f.check && <div className="mt-1"><PrintCheck check={f.check} compact /></div>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Projekttagebuch: kurze Notizen, was die Gruppe heute gemacht hat. Erscheint auf der Gruppenseite. */
function Journal({ entries, busy, onAdd, onDelete }: { entries: JournalEntry[]; busy: boolean; onAdd: (t: string) => Promise<void>; onDelete: (id: number) => void }) {
  const [text, setText] = useState('');
  const [ask, setAsk] = useState<number | null>(null); // Löschen erst nach Rückfrage
  return (
    <section className="mt-10" data-testid="journal">
      <h2 className="border-b border-[var(--line)] pb-2 font-medium">Projekttagebuch</h2>
      <form className="mt-4" onSubmit={async (e) => { e.preventDefault(); if (!text.trim()) return; await onAdd(text); setText(''); }}>
        <textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={500} rows={3} aria-label="Tagebucheintrag"
          placeholder="Was habt ihr heute gemacht? Was war schwierig? Was kommt als Nächstes?"
          className="w-full resize-y rounded-[10px] border border-[var(--line-2)] bg-[var(--surface)] px-3 py-2 outline-none focus:border-[var(--accent)]" />
        <div className="mt-2 flex items-center justify-between text-sm text-[var(--text-3)]">
          <span className="font-mono">{text.length}/500</span>
          <button type="submit" disabled={busy || !text.trim()} className="rounded-[8px] border border-[var(--text-1)] bg-[var(--text-1)] px-3 py-1.5 font-medium text-[var(--bg)] disabled:opacity-40">Eintragen</button>
        </div>
      </form>
      <ul>
        {entries.map((j) => (
          <li key={j.id} className="group flex gap-3 border-b border-[var(--line)] py-3">
            <span className="w-24 shrink-0 font-mono text-sm text-[var(--text-3)]">{fmtDate(j.createdAt)}</span>
            <p className="min-w-0 flex-1 whitespace-pre-line">{j.text}</p>
            {ask === j.id ? (
              <span className="flex shrink-0 gap-3 text-sm">
                <button onClick={() => { onDelete(j.id); setAsk(null); }} className="text-[var(--help)]">Wirklich löschen</button>
                <button onClick={() => setAsk(null)} className="text-[var(--text-3)]">Abbrechen</button>
              </span>
            ) : <button onClick={() => setAsk(j.id)} className="shrink-0 text-sm text-[var(--text-3)] hover:text-[var(--help)]" aria-label="Eintrag löschen">Löschen</button>}
          </li>
        ))}
      </ul>
    </section>
  );
}

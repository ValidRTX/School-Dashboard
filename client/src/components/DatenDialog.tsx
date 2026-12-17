import { useCallback, useEffect, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import type { AdminState } from '../../../shared/types';
import { api } from '../lib/api';
import { Button, Confirm, Modal, inputCls } from './ui';

interface Backups { backups: { name: string; size: number; time: string }[]; archive: { name: string; hasFiles: boolean }[]; ordner: string }
type Scope = 'keiner' | 'fortschritt' | 'alles';

function groesse(b: number) {
  if (b >= 1024 * 1024) return `${(b / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
  return `${(b / 1024).toFixed(1).replace('.', ',')} KB`;
}

const SCOPES: { v: Scope; text: string }[] = [
  { v: 'keiner', text: 'Nur archivieren, nichts zurücksetzen' },
  { v: 'fortschritt', text: 'Archivieren und Fortschritt zurücksetzen (Aufgaben, Abgaben, Tagebuch, Verlauf). Schüler und Gruppen bleiben.' },
  { v: 'alles', text: 'Archivieren und alles zurücksetzen, auch Schüler und Gruppen (neues Schuljahr)' },
];

export function DatenDialog({ onClose, toast, onState }: { onClose: () => void; toast: (t: string, error?: boolean) => void; onState: (s: AdminState) => void }) {
  const [data, setData] = useState<Backups | null>(null);
  const [busy, setBusy] = useState(false);
  const [titel, setTitel] = useState('');
  const [scope, setScope] = useState<Scope>('keiner');
  const [bestaetigung, setBestaetigung] = useState('');
  const [ask, setAsk] = useState(false);

  const load = useCallback(async () => {
    try { setData(await api<Backups>('/admin/backups')); } catch (e) { toast((e as Error).message, true); }
  }, [toast]);
  useEffect(() => { void load(); }, [load]);

  const sichern = async () => {
    setBusy(true);
    try { setData(await api<Backups>('/admin/backups', 'POST')); toast('Sicherung erstellt.'); } catch (e) { toast((e as Error).message, true); }
    setBusy(false);
  };

  const needsConfirm = scope !== 'keiner';
  const canArchive = titel.trim().length > 0 && (!needsConfirm || bestaetigung === 'ARCHIVIEREN') && !busy;

  const archivieren = async () => {
    setAsk(false);
    setBusy(true);
    try {
      const r = await api<{ name: string; state: AdminState }>('/admin/archiv', 'POST', { titel: titel.trim(), scope, bestaetigung });
      onState(r.state);
      toast(`Archiviert als „${r.name}“.`);
      setTitel(''); setBestaetigung(''); setScope('keiner');
      await load();
    } catch (e) { toast((e as Error).message, true); }
    setBusy(false);
  };

  const h = 'mb-2 text-sm font-semibold text-slate-200';
  const sec = 'rounded-xl border border-slate-800 bg-slate-950/40 p-4';

  return (
    <Modal title="Daten, Export und Sicherung" onClose={onClose} wide>
      <div className="space-y-4 text-sm text-slate-300">
        <section className={sec}>
          <h3 className={h}>Export</h3>
          <div className="flex flex-wrap gap-2">
            <a href="/api/admin/export/uebersicht.csv" download><Button type="button"><Download className="h-4 w-4" />Übersicht (CSV)</Button></a>
            <a href="/api/admin/export/aufgaben.csv" download><Button type="button"><Download className="h-4 w-4" />Aufgaben (CSV)</Button></a>
            <a href="/api/admin/export/stand.json" download><Button type="button"><Download className="h-4 w-4" />Gesamtstand (JSON)</Button></a>
            <a href="/lehrer/bericht" target="_blank" rel="noreferrer"><Button type="button"><Printer className="h-4 w-4" />Bericht drucken oder als PDF speichern</Button></a>
          </div>
          <p className="mt-2 text-xs text-slate-500">CSV öffnet sich in Excel. Kommentare der Lehrkraft sind in der Aufgaben-CSV enthalten, also nicht weitergeben.</p>
        </section>

        <section className={sec}>
          <h3 className={h}>Sicherung</h3>
          <p className="text-xs text-slate-400">
            Die Datenbank wird täglich automatisch gesichert, die letzten 14 Sicherungen bleiben erhalten. Für eine vollständige Sicherung kopiere den ganzen Ordner{' '}
            <span className="font-mono text-slate-200">{data?.ordner ?? '…'}</span> samt den Unterordnern abgaben und vorschau.
          </p>
          <div className="mt-3"><Button variant="primary" onClick={sichern} disabled={busy}>Jetzt sichern</Button></div>
          {data && (data.backups.length === 0
            ? <p className="mt-3 text-xs text-slate-500">Noch keine Sicherungen.</p>
            : <ul className="mt-3 divide-y divide-slate-800 rounded-lg border border-slate-800">
                {data.backups.map((b) => (
                  <li key={b.name} className="flex items-center justify-between gap-3 px-3 py-2">
                    <span className="min-w-0 truncate"><span className="font-mono text-xs">{b.name}</span> <span className="text-xs text-slate-500">· {new Date(b.time).toLocaleString('de-DE')} · {groesse(b.size)}</span></span>
                    <a className="text-orange-400 hover:underline" href={`/api/admin/backups/${encodeURIComponent(b.name)}`} download>Herunterladen</a>
                  </li>
                ))}
              </ul>)}
        </section>

        <section className={sec}>
          <h3 className={h}>Projekt abschließen und archivieren</h3>
          <label className="block">Titel
            <input className={`${inputCls} mt-1`} value={titel} placeholder="Stiftehalter 2026" onChange={(e) => setTitel(e.target.value)} />
          </label>
          <div className="mt-3 space-y-2">
            {SCOPES.map((s) => (
              <label key={s.v} className="flex items-start gap-2">
                <input type="radio" name="scope" className="mt-1" checked={scope === s.v} onChange={() => setScope(s.v)} />
                <span>{s.text}</span>
              </label>
            ))}
          </div>
          {needsConfirm && (
            <label className="mt-3 block">Zur Bestätigung ARCHIVIEREN eintippen
              <input className={`${inputCls} mt-1 font-mono`} value={bestaetigung} onChange={(e) => setBestaetigung(e.target.value)} />
            </label>
          )}
          <div className="mt-3">
            <Button variant={needsConfirm ? 'danger' : 'primary'} disabled={!canArchive} onClick={() => (needsConfirm ? setAsk(true) : void archivieren())}>Archivieren</Button>
          </div>
          <div className="mt-4">
            <div className="text-xs text-slate-400">Vorhandene Archive (liegen in <span className="font-mono">{data ? `${data.ordner}/archiv` : '…'}</span>):</div>
            {data && (data.archive.length === 0
              ? <p className="mt-1 text-xs text-slate-500">Noch keine Archive.</p>
              : <ul className="mt-1 space-y-1">{data.archive.map((a) => <li key={a.name} className="font-mono text-xs">{a.name}{a.hasFiles ? '' : ' (ohne Dateien)'}</li>)}</ul>)}
          </div>
        </section>
      </div>
      <div className="mt-4 flex justify-end"><Button onClick={onClose}>Schließen</Button></div>
      {ask && (
        <Confirm
          text={scope === 'alles'
            ? 'Es wird archiviert und danach alles gelöscht, auch Schüler und Gruppen. Fortfahren?'
            : 'Es wird archiviert und danach der Fortschritt aller Gruppen gelöscht (Aufgaben, Abgaben, Tagebuch, Verlauf). Fortfahren?'}
          confirmLabel="Archivieren und zurücksetzen"
          onConfirm={archivieren}
          onCancel={() => setAsk(false)}
        />
      )}
    </Modal>
  );
}

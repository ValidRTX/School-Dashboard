import { useEffect, useState } from 'react';
import { CheckCircle2, Download, XCircle } from 'lucide-react';
import type { FolderStatus } from '../../../shared/types';
import { api } from '../lib/api';
import { Button, Modal, inputCls } from './ui';

/** Drei Wege zur Abgabe: Webseite /upload, freigegebener Ordner, Fusion-Skript. */
export function AbgabeDialog({ onClose, toast }: { onClose: () => void; toast: (t: string, error?: boolean) => void }) {
  const [st, setSt] = useState<FolderStatus | null>(null);
  const [pfad, setPfad] = useState('');
  const load = () => api<FolderStatus>('/admin/ordner').then((s) => { setSt(s); setPfad((p) => p || s.pfad); });
  useEffect(() => { load(); const t = setInterval(load, 5000); return () => clearInterval(t); }, []);
  const save = async (patch: Partial<FolderStatus>) => {
    try { const s = await api<FolderStatus>('/admin/ordner', 'PUT', patch); setSt(s); setPfad(s.pfad); toast('Gespeichert.'); }
    catch (e) { toast((e as Error).message, true); }
  };
  const origin = location.origin;
  return (
    <Modal title="Abgabe-Wege" onClose={onClose} wide>
      <div className="space-y-6 text-sm">
        <section>
          <h3 className="mb-1 font-semibold">1. Webseite</h3>
          <p className="text-slate-400">Schüler öffnen <span className="font-mono text-slate-200">{origin}/upload</span>, wählen ihre Gruppe, geben die PIN ein und ziehen die Datei hinein.</p>
        </section>

        <section>
          <h3 className="mb-1 font-semibold">2. Abgabeordner</h3>
          <p className="mb-3 text-slate-400">Für jede Gruppe gibt es einen Unterordner „Gruppe 01“ usw. Neue oder geänderte Dateien darin werden nach wenigen Sekunden automatisch abgegeben. Den Ordner im Explorer per Rechtsklick → Eigenschaften → Freigabe im Schulnetz freigeben.</p>
          {st && (
            <>
              <label className="mb-2 flex items-center gap-2"><input type="checkbox" checked={st.enabled} onChange={(e) => save({ enabled: e.target.checked })} />Ordner überwachen</label>
              <div className="flex gap-2">
                <input className={`${inputCls} font-mono`} aria-label="Pfad des Abgabeordners" value={pfad} onChange={(e) => setPfad(e.target.value)} />
                <Button onClick={() => save({ pfad })} disabled={pfad === st.pfad}>Pfad speichern</Button>
              </div>
              {st.error && <p className="mt-2 text-rose-400">{st.error}</p>}
              <p className="mt-2 text-xs text-slate-500">Zuletzt geprüft: {st.lastScan ? new Date(st.lastScan).toLocaleTimeString('de-DE') : 'noch nicht'}</p>
              {st.recent.length > 0 && (
                <ul className="mt-3 max-h-48 divide-y divide-slate-800 overflow-auto rounded-xl border border-slate-800" data-testid="folder-log">
                  {st.recent.map((r, i) => (
                    <li key={i} className="flex items-center gap-2 px-3 py-2">
                      {r.ok ? <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" /> : <XCircle className="h-4 w-4 shrink-0 text-rose-400" />}
                      <span className="font-mono text-slate-400">{String(r.gruppe).padStart(2, '0')}</span>
                      <span className="min-w-0 flex-1 truncate">{r.datei} <span className="text-slate-500">· {r.meldung}</span></span>
                      <span className="text-xs text-slate-500">{new Date(r.zeit).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}</span>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </section>

        <section>
          <h3 className="mb-1 font-semibold">3. Direkt aus Fusion</h3>
          <p className="mb-3 text-slate-400">Das Skript schickt das offene Modell mit einem Klick als STL und F3D. Einrichtung je PC: ZIP entpacken, in Fusion unter Dienstprogramme → Add-Ins → Skripte und Add-Ins auf „+“ klicken und den Ordner „Projektwerk-Abgabe“ wählen. Beim ersten Start fragt es nach Gruppennummer und PIN.</p>
          <a href="/api/fusion-skript.zip" download><Button><Download className="h-4 w-4" />Fusion-Skript herunterladen</Button></a>
        </section>
      </div>
    </Modal>
  );
}

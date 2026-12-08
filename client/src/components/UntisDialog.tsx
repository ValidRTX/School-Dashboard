import { useState } from 'react';
import type { UntisSettings } from '../../../shared/types';
import { Button, Modal, inputCls } from './ui';

export function UntisDialog({ untis, onClose, onSave }: { untis: UntisSettings; onClose: () => void; onSave: (v: Record<string, unknown>) => Promise<boolean> }) {
  const [v, setV] = useState({ ...untis, password: '', icalUrl: '', appKey: '' });
  const field = (k: 'server' | 'school' | 'username' | 'klasse' | 'projectSubjects', label: string, hint?: string) => (
    <label className="block">{label}
      <input className={`${inputCls} mt-1`} value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} />
      {hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
    </label>
  );
  return (
    <Modal title="WebUntis" onClose={onClose}>
      <div className="space-y-3 text-sm">
        <label className="flex items-center gap-2"><input type="checkbox" checked={v.enabled} onChange={(e) => setV({ ...v, enabled: e.target.checked })} />Stundenplan aus WebUntis holen</label>
        <label className="block">Schlüssel aus dem QR-Code (bei Anmeldung über die Schulplattform, z. B. IServ)
          <input className={`${inputCls} mt-1 font-mono`} value={v.appKey} placeholder={untis.hasAppKey ? 'gespeichert, leer lassen = unverändert, „-“ = löschen' : 'Schlüssel oder kompletter QR-Inhalt (untis://…)'} onChange={(e) => setV({ ...v, appKey: e.target.value })} />
          <span className="mt-1 block text-xs text-slate-500">WebUntis → Profil → Freigaben → Untis Mobile → Anzeigen. Dort stehen Benutzer und Schlüssel. Den Benutzer unten bei „Benutzername“ eintragen. Der Schlüssel bleibt nur auf diesem PC.</span>
        </label>
        <label className="block">Oder Kalender-Link (iCal), falls vorhanden
          <input className={`${inputCls} mt-1`} value={v.icalUrl} placeholder={untis.hasIcal ? 'gespeichert, leer lassen = unverändert, „-“ = löschen' : 'https://… aus WebUntis → Profil → Freigaben'} onChange={(e) => setV({ ...v, icalUrl: e.target.value })} />
          <span className="mt-1 block text-xs text-slate-500">Ist ein Link gesetzt, wird er statt der Anmeldung genutzt.</span>
        </label>
        <div className="pt-2 text-xs text-slate-400">Server, Schule und Benutzername (Passwort nur, wenn ihr euch direkt bei Untis anmeldet):</div>
        {field('server', 'Server', 'z. B. schulname.webuntis.com')}
        {field('school', 'Schule')}
        {field('username', 'Benutzername')}
        <label className="block">Passwort
          <input type="password" className={`${inputCls} mt-1`} value={v.password} placeholder={untis.hasPassword ? 'gespeichert, leer lassen = unverändert' : ''} onChange={(e) => setV({ ...v, password: e.target.value })} />
          <span className="mt-1 block text-xs text-slate-500">Bleibt nur auf diesem PC und wird nie an andere Geräte geschickt.</span>
        </label>
        {field('projectSubjects', 'Projektfach (optional)', 'Wird im Stundenplan hervorgehoben, z. B. CAD, TZ')}
        {field('klasse', 'Klasse (optional)', 'Leer lassen, um den Stundenplan des Kontos zu nutzen')}
        {untis.lastError && <p className="text-rose-400" role="alert">{untis.lastError}</p>}
        {untis.lastSync && !untis.lastError && <p className="text-emerald-400">Zuletzt abgerufen: {new Date(untis.lastSync).toLocaleString('de-DE')}</p>}
        <p className="text-xs text-slate-500">Ohne WebUntis oder bei einer Störung nutzt das Dashboard den Stundenplan aus den Fernseher-Einstellungen.</p>
      </div>
      <div className="mt-5 flex justify-end gap-2"><Button onClick={onClose}>Schließen</Button><Button variant="primary" onClick={() => onSave(v)}>Speichern und abrufen</Button></div>
    </Modal>
  );
}

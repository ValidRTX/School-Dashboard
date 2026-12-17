import { useEffect, useState } from 'react';
import type { TvSettings, Schedule, SeasonSetting, SchoolInfo } from '../../../shared/types';
import { SEASON_LABEL } from '../../../shared/types';
import { api } from '../lib/api';
import { Button, Modal, inputCls } from './ui';

const DAYS: [keyof Schedule, string][] = [['1', 'Montag'], ['2', 'Dienstag'], ['3', 'Mittwoch'], ['4', 'Donnerstag'], ['5', 'Freitag'], ['6', 'Samstag'], ['0', 'Sonntag']];
const toText = (l: Schedule[keyof Schedule]) => l.map((x) => `${x.start}-${x.end}`).join(', ');
const fromText = (t: string) => t.split(',').map((p) => p.trim()).filter(Boolean).map((p) => {
  const [start = '', end = ''] = p.split(/\s*[-–]\s*/);
  return { start: start.padStart(5, '0'), end: end.padStart(5, '0') };
});

export function TvSettingsDialog({ tv, schule, onClose, onSave, onSaveSchool }: {
  tv: TvSettings; schule: SchoolInfo; onClose: () => void;
  onSave: (v: Partial<TvSettings>) => Promise<boolean>;
  onSaveSchool: (v: { schulname: string; klasse: string; untertitel: string }) => Promise<boolean>;
}) {
  const [v, setV] = useState(tv);
  const [school, setSchool] = useState({ schulname: schule.name, klasse: schule.klasse, untertitel: schule.untertitel });
  const [days, setDays] = useState(() => Object.fromEntries(DAYS.map(([k]) => [k, toText(tv.schedule[k] ?? [])])) as Record<keyof Schedule, string>);
  const ytText = (y: TvSettings['youtube']) => (y ? (y.kind === 'playlist' ? `https://www.youtube.com/playlist?list=${y.id}` : `https://www.youtube.com/watch?v=${y.id}`) : '');
  const [yt, setYt] = useState(ytText(tv.youtube));
  const [musik, setMusik] = useState<{ files: string[]; ordner: string } | null>(null);
  useEffect(() => { api<{ files: string[]; ordner: string }>('/admin/musik').then(setMusik).catch(() => {}); }, []);
  const save = async () => {
    const schedule = Object.fromEntries(DAYS.map(([k]) => [k, fromText(days[k])])) as Schedule;
    // youtube zuerst als Text schicken, der Server prüft und speichert nur Art und ID
    if (!(await onSaveSchool(school))) return;
    if (await onSave({ ...v, schedule, youtube: (yt.trim() || null) as unknown as TvSettings['youtube'] })) onClose();
  };
  return (
    <Modal title="Fernseher-Einstellungen" onClose={onClose} wide>
      <div className="grid gap-6 md:grid-cols-2">
        <div className="space-y-4 text-sm">
          <h3 className="font-semibold">Schule und Klasse</h3>
          <label className="block">Name der Schule (erscheint in Bericht und Export)
            <input className={`${inputCls} mt-1`} aria-label="Schulname" placeholder="z. B. Musterschule Beispielstadt" value={school.schulname} onChange={(e) => setSchool({ ...school, schulname: e.target.value })} maxLength={80} />
          </label>
          <label className="block">Klasse oder Kurs (groß oben links auf dem Fernseher)
            <input className={`${inputCls} mt-1`} aria-label="Klasse" placeholder="z. B. Klasse 10a" value={school.klasse} onChange={(e) => setSchool({ ...school, klasse: e.target.value })} maxLength={40} />
          </label>
          <label className="block">Untertitel neben der Klasse
            <input className={`${inputCls} mt-1`} aria-label="Untertitel" placeholder="Projekt-Dashboard" value={school.untertitel} onChange={(e) => setSchool({ ...school, untertitel: e.target.value })} maxLength={60} />
          </label>
          <h3 className="pt-2 font-semibold">Fernseher</h3>
          <label className="block">Darstellung der Liste
            <select className={`${inputCls} mt-1`} value={v.mode} onChange={(e) => setV({ ...v, mode: e.target.value as TvSettings['mode'] })}>
              <option value="scroll">Langsam scrollen (Anzeigetafel)</option>
              <option value="pages">Seitenweise umblättern (Klapptafel)</option>
            </select>
          </label>
          <label className="block">Scrollgeschwindigkeit: {v.scrollSpeed} Pixel pro Sekunde
            <input type="range" min={10} max={120} step={5} className="mt-1 w-full" value={v.scrollSpeed} onChange={(e) => setV({ ...v, scrollSpeed: Number(e.target.value) })} />
          </label>
          <label className="block">Pause am Ende bzw. pro Seite: {v.pauseSeconds} Sekunden
            <input type="range" min={2} max={60} className="mt-1 w-full" value={v.pauseSeconds} onChange={(e) => setV({ ...v, pauseSeconds: Number(e.target.value) })} />
          </label>
          <label className="block">Farbschema
            <select className={`${inputCls} mt-1`} value={v.theme} onChange={(e) => setV({ ...v, theme: e.target.value as TvSettings['theme'] })}>
              <option value="geraet">Glut-Gerät (wie die Kommandozentrale)</option><option value="dark">Werkstatt bei Nacht (blau)</option><option value="light">Hell</option>
            </select>
          </label>
          <label className="block">Deadline des Projekts
            <input type="datetime-local" className={`${inputCls} mt-1`} value={v.deadline ?? ''} onChange={(e) => setV({ ...v, deadline: e.target.value || null })} />
          </label>
          <h3 className="pt-2 font-semibold">Jahreszeit und Musik</h3>
          <label className="block">Look
            <select className={`${inputCls} mt-1`} aria-label="Jahreszeit" value={v.season} onChange={(e) => setV({ ...v, season: e.target.value as SeasonSetting })}>
              {(Object.keys(SEASON_LABEL) as SeasonSetting[]).map((k) => <option key={k} value={k}>{SEASON_LABEL[k]}</option>)}
            </select>
          </label>
          <label className="flex items-center gap-2"><input type="checkbox" aria-label="Vitrine" checked={v.showcase} onChange={(e) => setV({ ...v, showcase: e.target.checked })} />Projektschau: regelmäßig alle 3D-Modelle gleichzeitig auf Drehtellern zeigen</label>
          {v.showcase && <label className="block">Alle {v.showcaseSeconds < 60 ? `${v.showcaseSeconds} Sekunden` : `${(v.showcaseSeconds / 60).toLocaleString('de-DE', { maximumFractionDigits: 2 })} Minuten`} Tafel, dann die Projektschau (in Pausen doppelt so oft)
            <input type="range" min={15} max={300} step={15} className="mt-1 w-full" value={v.showcaseSeconds} onChange={(e) => setV({ ...v, showcaseSeconds: Number(e.target.value) })} />
          </label>}
          <label className="flex items-center gap-2"><input type="checkbox" checked={v.ticker} onChange={(e) => setV({ ...v, ticker: e.target.checked })} />Laufende Erfolge im Kopf zeigen (bestätigte Aufgaben, Abgaben)</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={v.effects} onChange={(e) => setV({ ...v, effects: e.target.checked })} />Effekte zeigen (Schnee, Blätter, Blüten, Lichtpunkte)</label>
          <label className="block">Musik
            <select className={`${inputCls} mt-1`} aria-label="Musikquelle" value={v.music} onChange={(e) => setV({ ...v, music: e.target.value as TvSettings['music'] })}>
              <option value="aus">Aus</option><option value="youtube">YouTube-Playlist oder -Video</option><option value="ordner">Musikordner auf dem Mini-PC</option>
            </select>
          </label>
          {v.music === 'youtube' && (
            <label className="block">YouTube-Link
              <input className={`${inputCls} mt-1`} aria-label="YouTube-Link" placeholder="https://www.youtube.com/playlist?list=…" value={yt} onChange={(e) => setYt(e.target.value)} />
              <span className="mt-1 block text-xs text-slate-500">Braucht Internet am Fernseher. Der Ton startet erst nach einem Klick auf den Player, außer der Browser erlaubt Autoplay.</span>
            </label>
          )}
          {v.music === 'ordner' && musik && (
            <p className="text-xs text-slate-400">{musik.files.length} Titel in <span className="font-mono text-slate-300">{musik.ordner}</span>. MP3, M4A, OGG oder WAV dort hineinlegen, dann den Fernseher neu laden.</p>
          )}
          {v.music !== 'aus' && (
            <label className="block">Lautstärke: {v.volume} %
              <input type="range" min={0} max={100} step={5} className="mt-1 w-full" value={v.volume} onChange={(e) => setV({ ...v, volume: Number(e.target.value) })} />
            </label>
          )}
        </div>
        <div className="space-y-2 text-sm">
          <div className="text-slate-400">Unterrichtszeiten, mehrere mit Komma getrennt, z. B. 08:00-09:30, 09:45-11:15</div>
          {DAYS.map(([k, name]) => (
            <label key={k} className="grid grid-cols-[100px_1fr] items-center gap-2">{name}
              <input className={inputCls} value={days[k]} onChange={(e) => setDays({ ...days, [k]: e.target.value })} placeholder="kein Unterricht" />
            </label>
          ))}
        </div>
      </div>
      <div className="mt-6 flex justify-end gap-2"><Button onClick={onClose}>Abbrechen</Button><Button variant="primary" onClick={save}>Speichern</Button></div>
    </Modal>
  );
}

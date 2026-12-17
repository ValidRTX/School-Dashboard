import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PublicState } from '../../../shared/types';
import { seasonOf } from '../../../shared/types';
import { SeasonEffects } from '../components/tv/SeasonEffects';
import { MusicPlayer } from '../components/tv/MusicPlayer';
import { AbschlussView, LessonEndBanner, minutesLeft } from '../components/tv/TvExtras';
import { api } from '../lib/api';
import { useLive } from '../lib/live';
import { perf } from '../lib/perf';
import { TvHeader } from '../components/tv/TvHeader';
import { TimetableColumn } from '../components/tv/TimetableColumn';
import { GroupRow, type RowData } from '../components/tv/GroupRow';
import { useAutoScroll } from '../components/tv/useAutoScroll';
import { EASE, FADE, Overview, type OverviewPhase } from '../components/tv/Overview';
import { allPrepared, cellFor, preloadPreviews, prepareOverview, type OverviewItem } from '../lib/overview3d';
import { GeraetCtx, FUNKEN } from '../components/tv/look';
import { ClassSummary, HistoryChart, MilestoneCounts, TodayCounts } from '../components/tv/Stats';

const PER_PAGE = 5;

function kioskBeenden() {
  api('/kiosk/beenden', 'POST', {}).catch(() => {});
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
}

/**
 * Mauszeiger nach 3 s ohne Bewegung ausblenden; am Mini-PC erscheint bei Bewegung „Vollbild beenden“.
 * Eigener kleiner Zustand: eine Mausbewegung rendert die Tafel nicht neu und verschiebt nichts
 * (Knopf liegt fest darüber und wird nur ein-/ausgeblendet). Zustand wechselt nur bei aktiv ↔ ruhig.
 */
const MausUndKiosk = memo(function MausUndKiosk({ amMiniPc }: { amMiniPc: boolean }) {
  const [aktiv, setAktiv] = useState(true);
  useEffect(() => {
    const root = document.documentElement;
    let last = performance.now(), active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const sleep = () => {
      const rest = 3000 - (performance.now() - last);
      if (rest > 30) { timer = setTimeout(sleep, rest); return; }
      timer = undefined;
      active = false;
      root.setAttribute('data-maus', 'weg');
      setAktiv(false);
    };
    const wake = () => {
      last = performance.now();
      if (!active) { active = true; root.removeAttribute('data-maus'); setAktiv(true); }
      if (timer === undefined) timer = setTimeout(sleep, 3000);
    };
    timer = setTimeout(sleep, 3000);
    const evs = ['mousemove', 'mousedown', 'keydown'] as const;
    evs.forEach((e) => window.addEventListener(e, wake, { passive: true }));
    return () => {
      if (timer !== undefined) clearTimeout(timer);
      evs.forEach((e) => window.removeEventListener(e, wake));
      root.removeAttribute('data-maus');
    };
  }, []);
  if (!amMiniPc) return null;
  return (
    <button type="button" onClick={kioskBeenden} data-testid="kiosk-beenden" tabIndex={aktiv ? 0 : -1} aria-hidden={!aktiv}
      style={{ opacity: aktiv ? 1 : 0, pointerEvents: aktiv ? 'auto' : 'none', transition: 'opacity 200ms ease' }}
      className="fixed top-[1.2vh] right-[1.2vw] z-50 rounded-md border border-[var(--line-2)] bg-[var(--surface-2)] px-[1vw] py-[0.6vh] text-[clamp(14px,0.8vw,32px)] text-[var(--text-1)]">
      Vollbild beenden (Esc)
    </button>
  );
});

export default function Tv() {
  const [state, setState] = useState<PublicState | null>(null);
  const [offsetMs, setOffsetMs] = useState(0);
  const load = useCallback(() => api<PublicState>('/state').then((s) => {
    setState(s);
    setOffsetMs(new Date(s.serverTime).getTime() - Date.now()); // Uhr des Lehrer-PCs zählt
  }).catch(() => {}), []);
  const connected = useLive((ev) => ev.type === 'changed' && load());
  useEffect(() => { load(); }, [load]);

  // F = Vollbild, Esc = Kiosk-Vollbild beenden (nur am Mini-PC). Mauszeiger/Knopf: siehe MausUndKiosk (eigener Zustand).
  const amMiniPc = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && amMiniPc) kioskBeenden();
      if (e.key === 'f' || e.key === 'F') document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen().catch(() => {});
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [amMiniPc]);

  const rows: RowData[] = useMemo(() => {
    if (!state) return [];
    const byId = new Map(state.groups.map((g) => [g.id, g]));
    if (state.viewMode === 'team') {
      return state.groups.map((g) => ({
        key: `g${g.id}`, groupId: g.id, nummer: g.nummer,
        title: g.members.length ? g.members.map((m) => m.anzeigename).join(' & ') : g.name,
        meta: [g.name !== `Gruppe ${String(g.nummer).padStart(2, '0')}` ? g.name : null, g.projectName].filter(Boolean).join(' · ') || g.name,
        farbe: g.farbe, progress: g.progress, model: g.model,
      }));
    }
    // Einzelansicht: sortiert nach Gruppennummer, dann Name
    return [...state.einzel]
      .sort((a, b) => (byId.get(a.groupId ?? -1)?.nummer ?? 999) - (byId.get(b.groupId ?? -1)?.nummer ?? 999) || a.anzeigename.localeCompare(b.anzeigename, 'de'))
      .map((s) => {
        const g = s.groupId ? byId.get(s.groupId) : undefined;
        return {
          key: `s${s.id}`, groupId: g?.id ?? null, nummer: g?.nummer ?? null, title: s.anzeigename,
          meta: g ? [g.members.filter((m) => m.id !== s.id).map((m) => `mit ${m.anzeigename}`).join(', ') || null, g.projectName].filter(Boolean).join(' · ') : 'Ohne Gruppe',
          farbe: g?.farbe ?? 'var(--line-2)', progress: g?.progress ?? null, model: g?.model ?? null,
        };
      });
  }, [state]);

  const viewport = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLUListElement>(null);
  const tv = state?.tv;
  const hold = useRef(false); // Liste steht, solange die Projektschau läuft
  const loop = tv?.mode === 'scroll' && rows.length > PER_PAGE;
  const paused = useAutoScroll(viewport, content as React.RefObject<HTMLDivElement | null>, {
    enabled: !!tv && tv.mode === 'scroll', speed: tv?.scrollSpeed ?? 40, pauseSeconds: tv?.pauseSeconds ?? 8, loop, hold,
  });

  // Projektschau: alle Modelle gleichzeitig auf kleinen Drehtellern, dann zurück zur Tafel
  const itemsNow = useMemo(() => {
    if (!state) return [] as OverviewItem[];
    return state.groups
      .filter((g) => g.model && (!perf.spar || g.model.hasPreview))
      .sort((a, b) => a.nummer - b.nummer)
      .map((g): OverviewItem => ({ groupId: g.id, nummer: g.nummer, farbe: g.farbe, model: g.model!,
        name: g.members.map((m) => m.anzeigename).join(' & ') || g.name, projekt: g.projectName ?? g.name }));
  }, [state]);
  // Nur bei echten Änderungen neu vorbereiten (jede Live-Meldung lädt den Zustand neu)
  const itemsSig = itemsNow.map((i) => [i.groupId, i.model.id, i.farbe, i.nummer, i.name, i.projekt].join('/')).join('|');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const items = useMemo(() => itemsNow, [itemsSig]);
  const [vitrine, setVitrine] = useState<OverviewItem[] | null>(null);
  const [vPhase, setVPhase] = useState<OverviewPhase | null>(null);
  const [prepTick, setPrepTick] = useState(0);
  hold.current = !!vitrine;
  // Im Hintergrund vorbereiten, solange die Tafel läuft (nie während der Schau)
  useEffect(() => {
    if (!tv?.showcase || vitrine || !items.length) return;
    const ac = new AbortController();
    const bump = () => setPrepTick((x) => x + 1);
    const t = setTimeout(() => {
      (perf.spar ? preloadPreviews(items, ac.signal) : prepareOverview(items, ac.signal, bump)).then(bump, () => {});
    }, 1500);
    return () => { clearTimeout(t); ac.abort(); };
  }, [items, tv?.showcase, vitrine]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const ready = useMemo(() => perf.spar || allPrepared(items), [items, prepTick]);
  const lastEnd = useRef(performance.now());
  const sofort = useRef(new URLSearchParams(location.search).get('vitrine') === 'jetzt'); // zum Testen: ?vitrine=jetzt
  const inLesson = state ? minutesLeft(state.timetable.today, new Date(Date.now() + offsetMs)) !== null : false;
  useEffect(() => {
    if (!tv?.showcase || tv.abschluss || vitrine || paused || !ready) return;
    const usable = perf.spar ? items : items.filter((i) => cellFor(i));
    if (!usable.length) return;
    // Abstand aus den Einstellungen, in Pausen doppelt so oft; gezählt ab dem Ende der letzten Schau
    const every = (inLesson ? tv.showcaseSeconds : tv.showcaseSeconds / 2) * 1000;
    const wait = sofort.current ? 300 : Math.max(1000, every - (performance.now() - lastEnd.current));
    const t = setTimeout(() => { sofort.current = false; setVitrine(usable); }, wait);
    return () => clearTimeout(t);
  }, [tv?.showcase, tv?.showcaseSeconds, tv?.abschluss, vitrine, paused, ready, items, inLesson]);
  const endVitrine = useCallback(() => {
    lastEnd.current = performance.now();
    setVitrine(null);
    setVPhase(null);
  }, []);

  // Seitenweises Umblättern
  const pages = Math.max(1, Math.ceil(rows.length / PER_PAGE));
  const [page, setPage] = useState(0);
  useEffect(() => {
    if (tv?.mode !== 'pages' || pages < 2 || paused || vitrine) return;
    const t = setInterval(() => setPage((p) => (p + 1) % pages), (tv.pauseSeconds ?? 8) * 1000);
    return () => clearInterval(t);
  }, [tv?.mode, tv?.pauseSeconds, pages, paused, vitrine]);
  useEffect(() => { if (page >= pages) setPage(0); }, [page, pages]);


  const [, setTick] = useState(0);
  useEffect(() => { const t = setInterval(() => setTick((x) => x + 1), 30_000); return () => clearInterval(t); }, []); // Jetzt-Linie und „vor X Min“
  const now = new Date(Date.now() + offsetMs);
  if (!state || !tv) return <div className="tv h-full" data-theme="geraet" />;
  const left = minutesLeft(state.timetable.today, now);
  const season = tv.season === 'auto' ? seasonOf(now) : tv.season;
  const visible = tv.mode === 'pages' ? rows.slice(page * PER_PAGE, page * PER_PAGE + PER_PAGE) : loop ? [...rows, ...rows.map((r) => ({ ...r, key: `${r.key}-2` }))] : rows;

  // Tafel blendet aus, während die Projektschau läuft; ganz verdeckt wird sie gar nicht gezeichnet
  const dashOut = vPhase === 'ein' || vPhase === 'zeigen' || vPhase === 'zurueck';
  const dashStyle: React.CSSProperties | undefined = vPhase ? {
    opacity: dashOut ? 0 : 1, transform: dashOut ? 'scale(0.97)' : 'none', visibility: vPhase === 'zeigen' ? 'hidden' : undefined,
    transition: `opacity ${FADE}ms ${EASE}, transform ${FADE}ms ${EASE}`, willChange: 'opacity, transform',
  } : undefined;

  const geraet = tv.theme === 'geraet';
  const kachel = geraet ? 'g-kachel g-kachel-pad' : '';
  return (
    <GeraetCtx.Provider value={geraet}>
    <div className={`tv relative h-screen overflow-hidden ${perf.spar ? 'spar' : ''} ${vitrine ? 'vitrine-an' : ''}`} data-renderer={perf.renderer} data-theme={tv.theme} data-season={season}>
      <div className="aurora" aria-hidden><span /><span /><span /></div>
      {geraet && tv.effects && !perf.spar && <div className="g-funken" aria-hidden>{FUNKEN.map((s, i) => <u key={i} style={s} />)}</div>}
      <div className="relative z-10 flex h-full flex-col px-[2.8vw]" style={dashStyle} data-testid="tv-dashboard">
      {tv.effects && !perf.spar && season !== 'aus' && <SeasonEffects season={season} paused={!!vitrine} />}
      <TvHeader klasse={state.klasse} untertitel={state.schule?.untertitel} tv={tv} timetable={state.timetable} offsetMs={offsetMs} ticker={state.ticker} />

      {tv.abschluss ? <div className="relative z-10 flex min-h-0 flex-1"><AbschlussView heute={state.heute} /></div> : <div className="relative z-10 grid min-h-0 flex-1 grid-cols-[1fr_14vw_20vw] gap-[2.4vw] py-[2.4vh]">
        <div ref={viewport} className="relative min-h-0 overflow-hidden">
          {rows.length === 0 ? (
            <div className="grid h-full place-items-center text-center">
              <div>
                <p className="text-[clamp(28px,1.8vw,72px)] text-[var(--text-2)]">Noch keine Gruppen</p>
                <p className="mt-[1vh] text-[clamp(18px,1vw,40px)] text-[var(--text-3)]">Gruppen werden in der Verwaltung angelegt</p>
              </div>
            </div>
          ) : (
            <ul ref={content} key={tv.mode === 'pages' ? `p${page}` : 'scroll'} className="flex flex-col will-change-transform" data-testid="tv-list">
              {visible.map((r, i) => (
                <GroupRow key={r.key} row={r} now={now} className={tv.mode === 'pages' ? 'flap' : 'rise'} style={{ animationDelay: `${Math.min(i, 6) * 90}ms` }} />
              ))}
            </ul>
          )}
          {tv.mode === 'pages' && pages > 1 && (
            <div className="absolute right-0 bottom-0 text-[clamp(14px,0.8vw,32px)] text-[var(--text-3)] tabular-nums">Seite {page + 1} von {pages}</div>
          )}
        </div>

        <div className={`flex min-h-0 flex-col ${kachel}`}><TimetableColumn timetable={state.timetable} now={now} /></div>

        <aside className="flex min-h-0 flex-col gap-[1.6vh] overflow-hidden" data-testid="tv-stats">
          <ClassSummary stats={state.stats} />
          <MilestoneCounts milestones={state.stats.milestones} groupCount={state.stats.groupCount} />
          <TodayCounts today={state.stats.today} />
          <HistoryChart history={state.stats.history} />
          <MusicPlayer tv={tv} />
        </aside>
      </div>}
      {left !== null && left <= 5 && !tv.abschluss && <LessonEndBanner minutes={left} />}
      </div>

      {vitrine && <Overview items={vitrine} onPhase={setVPhase} onDone={endVitrine} />}
      <MausUndKiosk amMiniPc={amMiniPc} />

      {!connected && (
        <div className="pointer-events-none fixed bottom-[2vh] left-1/2 -translate-x-1/2 rounded-full bg-[var(--surface-2)] px-[1.2vw] py-[0.6vh] text-[clamp(14px,0.8vw,32px)] text-[var(--text-2)]">
          Verbindung wird wiederhergestellt
        </div>
      )}
    </div>
    </GeraetCtx.Provider>
  );
}

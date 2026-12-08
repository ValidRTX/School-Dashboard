import { useEffect, useRef, useState } from 'react';
import { Music, Play } from 'lucide-react';
import type { TvSettings } from '../../../../shared/types';

const T = 'text-[clamp(14px,0.78vw,30px)]';

/** Musik auf dem Fernseher: YouTube-Playlist (eingebettet) oder Dateien aus dem Musikordner des Mini-PCs. */
export function MusicPlayer({ tv }: { tv: TvSettings }) {
  if (tv.music === 'youtube' && tv.youtube) return <YoutubePlayer yt={tv.youtube} volume={tv.volume} />;
  if (tv.music === 'ordner') return <FolderPlayer volume={tv.volume} />;
  return null;
}

function YoutubePlayer({ yt, volume }: { yt: NonNullable<TvSettings['youtube']>; volume: number }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const q = 'autoplay=1&loop=1&enablejsapi=1&rel=0&modestbranding=1';
  // youtube-nocookie: keine Werbe-Cookies, solange nicht abgespielt wird
  const src = yt.kind === 'playlist'
    ? `https://www.youtube-nocookie.com/embed/videoseries?list=${yt.id}&${q}`
    : `https://www.youtube-nocookie.com/embed/${yt.id}?playlist=${yt.id}&${q}`;
  const setVolume = () => frame.current?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func: 'setVolume', args: [volume] }), '*');
  useEffect(setVolume, [volume]);
  return (
    <section className="shrink-0 border-t border-[var(--line)] pt-[1.6vh]" data-testid="tv-music">
      <iframe ref={frame} src={src} title="Musik" onLoad={() => setTimeout(setVolume, 1500)}
        allow="autoplay; encrypted-media" referrerPolicy="strict-origin-when-cross-origin"
        className="aspect-video h-[11vh] rounded-[8px] border border-[var(--line)] bg-[var(--surface)]" />
    </section>
  );
}

function FolderPlayer({ volume }: { volume: number }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [files, setFiles] = useState<string[]>([]);
  const [i, setI] = useState(0);
  const [blocked, setBlocked] = useState(false);

  useEffect(() => {
    fetch('/api/musik').then((r) => r.json()).then((d: { files: string[] }) => {
      // gemischt, damit nicht jede Stunde mit demselben Titel beginnt
      const f = [...d.files];
      for (let k = f.length - 1; k > 0; k--) { const j = Math.floor(Math.random() * (k + 1)); [f[k], f[j]] = [f[j], f[k]]; }
      setFiles(f);
    }).catch(() => setFiles([]));
  }, []);

  const play = () => audio.current?.play().then(() => setBlocked(false)).catch(() => setBlocked(true));
  useEffect(() => { if (audio.current) audio.current.volume = volume / 100; }, [volume, i, files]);
  useEffect(() => { if (files.length) play(); }, [i, files]);

  if (!files.length) return (
    <section className={`shrink-0 border-t border-[var(--line)] pt-[1.6vh] ${T} text-[var(--text-3)]`} data-testid="tv-music">Musikordner ist leer</section>
  );
  const name = files[i % files.length];
  return (
    <section className={`flex shrink-0 items-center gap-[0.5vw] border-t border-[var(--line)] pt-[1.6vh] ${T}`} data-testid="tv-music">
      <audio ref={audio} src={`/musik/${encodeURIComponent(name)}`} onEnded={() => setI((x) => (x + 1) % files.length)}
        onError={() => setI((x) => (x + 1) % files.length)} />
      {blocked ? (
        <button onClick={play} className="flex items-center gap-[0.4vw] rounded-full border border-[var(--line-2)] px-[0.8vw] py-[0.4vh] text-[var(--text-1)]">
          <Play className="size-[1em]" strokeWidth={1.5} />Musik starten
        </button>
      ) : (
        <>
          <Music className="size-[1em] shrink-0 text-[var(--accent)]" strokeWidth={1.5} />
          <span className="truncate text-[var(--text-2)]">{name.replace(/\.[^.]+$/, '')}</span>
        </>
      )}
    </section>
  );
}

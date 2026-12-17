import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { PublicState } from '../../../shared/types';
import { api } from '../lib/api';
import { Monitor, Upload, Lock, LayoutGrid } from 'lucide-react';

const items = [
  { to: '/tv', titel: 'Fernseher', text: 'Anzeige für den Unterricht', Icon: Monitor },
  { to: '/upload', titel: 'Abgabe', text: 'Für Schülerinnen und Schüler', Icon: Upload },
  { to: '/galerie', titel: 'Galerie', text: 'Alle Modelle der Klasse', Icon: LayoutGrid },
  { to: '/lehrer', titel: 'Verwaltung', text: 'Für die Lehrkraft', Icon: Lock },
];

export default function Home() {
  const [schule, setSchule] = useState<PublicState['schule'] | null>(null);
  useEffect(() => { api<PublicState>('/state').then((s) => setSchule(s.schule)).catch(() => {}); }, []);
  return (
    <main className="mx-auto flex min-h-full max-w-3xl flex-col justify-center gap-8 p-6">
      <div>
        <h1 className="text-4xl font-bold tracking-tight">Projektwerk</h1>
        {schule && (schule.name || schule.klasse) && <p className="mt-2 text-slate-400">{[schule.name, schule.klasse].filter(Boolean).join(' · ')}</p>}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {items.map(({ to, titel, text, Icon }) => (
          <Link key={to} to={to} className="rounded-2xl border border-slate-800 bg-slate-900 p-6 transition hover:border-orange-500">
            <Icon className="mb-4 h-8 w-8 text-orange-400" />
            <div className="text-xl font-semibold">{titel}</div>
            <div className="text-slate-400">{text}</div>
          </Link>
        ))}
      </div>
    </main>
  );
}

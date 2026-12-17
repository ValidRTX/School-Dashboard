import { Link } from 'react-router-dom';

export default function Placeholder({ titel, phase }: { titel: string; phase?: number }) {
  return (
    <div className="grid h-full place-items-center p-6 text-center">
      <div>
        <h1 className="text-3xl font-semibold">{titel}</h1>
        {phase && <p className="mt-3 text-slate-400">Diese Ansicht kommt in Phase {phase}.</p>}
        <Link to="/" className="mt-6 inline-block text-orange-400 underline">Zur Startseite</Link>
      </div>
    </div>
  );
}

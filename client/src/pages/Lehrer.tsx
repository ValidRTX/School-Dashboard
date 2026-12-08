import { useEffect, useState, type FormEvent } from 'react';
import { api } from '../lib/api';
import { Button, inputCls } from '../components/ui';
import AdminBoard from '../components/AdminBoard';

type Status = { setup: boolean; loggedIn: boolean };

export default function Lehrer() {
  const [status, setStatus] = useState<Status | null>(null);
  const refresh = () => api<Status>('/auth/status').then(setStatus);
  useEffect(() => { refresh(); }, []);

  if (!status) return null;
  if (!status.setup) return <PasswordForm mode="setup" onDone={refresh} />;
  if (!status.loggedIn) return <PasswordForm mode="login" onDone={refresh} />;
  return <AdminBoard onLogout={() => api('/auth/logout', 'POST').then(refresh)} />;
}

function PasswordForm({ mode, onDone }: { mode: 'setup' | 'login'; onDone: () => void }) {
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [error, setError] = useState('');
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (mode === 'setup' && pw !== pw2) return setError('Die Passwörter stimmen nicht überein.');
    try {
      await api(`/auth/${mode}`, 'POST', { password: pw });
      onDone();
    } catch (err) { setError((err as Error).message); }
  };
  return (
    <div className="grid h-full place-items-center p-4">
      <form onSubmit={submit} className="w-full max-w-sm space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-8">
        <h1 className="text-2xl font-semibold">{mode === 'setup' ? 'Willkommen!' : 'Verwaltung'}</h1>
        <p className="text-sm text-slate-400">
          {mode === 'setup' ? 'Lege beim ersten Start ein Passwort für die Lehrkraft fest. Es wird nur verschlüsselt (gehasht) gespeichert.' : 'Bitte mit dem Lehrer-Passwort anmelden.'}
        </p>
        <input type="password" autoFocus required placeholder="Passwort" aria-label="Passwort" className={inputCls} value={pw} onChange={(e) => setPw(e.target.value)} />
        {mode === 'setup' && <input type="password" required placeholder="Passwort wiederholen" aria-label="Passwort wiederholen" className={inputCls} value={pw2} onChange={(e) => setPw2(e.target.value)} />}
        {error && <p className="text-sm text-rose-400" role="alert">{error}</p>}
        <Button variant="primary" type="submit" className="w-full justify-center">{mode === 'setup' ? 'Passwort festlegen' : 'Anmelden'}</Button>
      </form>
    </div>
  );
}

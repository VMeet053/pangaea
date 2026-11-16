import { useEffect, useState } from 'react';
import axios from 'axios';
import { Link, useNavigate } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import { useAuth } from '../lib/AuthContext';

export default function MasterAdminSetup() {
  const navigate = useNavigate();
  const { logout } = useAuth();
  const [available, setAvailable] = useState(null);
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    axios.get('/api/access-control/bootstrap-status')
      .then(response => setAvailable(Boolean(response.data?.available)))
      .catch(() => setError('Could not check whether the first Master Admin login is set up.'));
  }, []);

  const submit = async event => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await axios.post('/api/access-control/bootstrap-master-admin', form);
      await logout();
      navigate('/login', { replace: true, state: { message: 'Separate Master Admin login created. Sign in with that account.' } });
    } catch (requestError) {
      const detail = requestError.response?.data?.detail;
      setError(typeof detail === 'string' ? detail : 'Could not create the Master Admin login.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto max-w-xl px-4 py-12">
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="mb-5 flex items-center gap-3">
          <span className="rounded-xl bg-sky-100 p-3 text-sky-800"><ShieldCheck size={22} /></span>
          <div><p className="text-xs font-bold uppercase tracking-widest text-sky-800">One-time setup</p><h1 className="text-xl font-bold text-slate-900">Create separate Master Admin login</h1></div>
        </div>
        {available === null && !error && <p className="text-sm text-slate-500">Checking setup status…</p>}
        {available === false && <div className="rounded-lg bg-emerald-50 p-4 text-sm text-emerald-900">A separate Master Admin login is already configured. Sign out and use that login to manage roles and users.</div>}
        {available && <form onSubmit={submit} className="space-y-4">
          <p className="text-sm text-slate-600">This creates the first separate administrator. The CEO account and its login stay unchanged.</p>
          <label className="block text-sm font-medium text-slate-700">Name<input required minLength={2} maxLength={120} value={form.name} onChange={event => setForm(current => ({ ...current, name: event.target.value }))} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2.5" autoComplete="name" /></label>
          <label className="block text-sm font-medium text-slate-700">Email<input required type="email" value={form.email} onChange={event => setForm(current => ({ ...current, email: event.target.value }))} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2.5" autoComplete="username" /></label>
          <label className="block text-sm font-medium text-slate-700">Password<input required minLength={8} maxLength={128} type="password" value={form.password} onChange={event => setForm(current => ({ ...current, password: event.target.value }))} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2.5" autoComplete="new-password" /><span className="mt-1 block text-xs text-slate-500">At least 8 characters, including an uppercase letter and a number.</span></label>
          <button type="submit" disabled={busy} className="w-full rounded-lg bg-sky-800 px-4 py-3 font-semibold text-white hover:bg-sky-900 disabled:opacity-60">{busy ? 'Creating…' : 'Create separate login'}</button>
        </form>}
        {error && <p role="alert" className="mt-4 rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
        <Link to="/dashboard" className="mt-5 inline-block text-sm font-medium text-sky-800 hover:underline">Back to CEO CRM</Link>
      </section>
    </main>
  );
}

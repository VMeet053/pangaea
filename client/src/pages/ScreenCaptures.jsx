import React, { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { Camera, Images, Search, X } from 'lucide-react';

export default function ScreenCaptures() {
  const [captures, setCaptures] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [selectedCapture, setSelectedCapture] = useState(null);

  useEffect(() => {
    let mounted = true;
    axios.get('/api/screen-captures').then(response => {
      if (mounted) setCaptures(response.data || []);
    }).catch(err => {
      if (mounted) setError(err.response?.data?.detail || 'Could not load screen captures.');
    }).finally(() => { if (mounted) setLoading(false); });
    return () => { mounted = false; };
  }, []);

  const groups = useMemo(() => {
    const filtered = captures.filter(item => item.userName.toLowerCase().includes(search.trim().toLowerCase()));
    return filtered.reduce((result, item) => {
      const key = item.userId;
      if (!result[key]) result[key] = { name: item.userName, captures: [] };
      result[key].captures.push(item);
      return result;
    }, {});
  }, [captures, search]);

  return <main className="w-full space-y-6 p-4 md:p-6 xl:p-8">
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex items-center gap-4"><span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-100 text-sky-800"><Camera size={24} /></span><div><h1 className="text-2xl font-bold text-slate-900 md:text-3xl">Screen Captures</h1><p className="mt-1 text-sm text-slate-500">Consent-based CRM tab snapshots, grouped by user.</p></div></div>
      <div className="rounded-full border border-slate-200 bg-white px-4 py-2 text-sm text-slate-600 shadow-sm">{captures.length} snapshots</div>
    </header>

    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm md:p-5">
      <label htmlFor="capture-user-search" className="mb-2 block text-xs font-bold uppercase tracking-wide text-slate-600">Find user folder</label>
      <div className="relative max-w-lg"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input id="capture-user-search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search by user name…" className="w-full rounded-xl border border-slate-300 py-2.5 pl-10 pr-3 text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100" /></div>
      <p className="mt-3 text-xs text-slate-500">Capture requires the user to start it and approve the browser tab-sharing prompt. The capture indicator stays visible while it runs.</p>
    </section>

    {error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>}
    {loading ? <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-slate-500">Loading captures…</div> : Object.keys(groups).length === 0 ? <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center"><Images className="mx-auto mb-3 text-slate-300" /><p className="font-semibold text-slate-700">No captures found</p><p className="mt-1 text-sm text-slate-500">User captures will appear in their named folders.</p></div> : Object.entries(groups).map(([userId, group]) => <section key={userId} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <header className="flex items-center justify-between border-b border-slate-100 px-5 py-4"><div><h2 className="font-semibold text-slate-900">{group.name}</h2><p className="mt-0.5 text-sm text-slate-500">{group.captures.length} {group.captures.length === 1 ? 'snapshot' : 'snapshots'}</p></div><Images className="text-slate-400" size={20} /></header>
      <div className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">{group.captures.map(capture => <button type="button" key={capture.id} onClick={() => setSelectedCapture(capture)} className="group overflow-hidden rounded-xl border border-slate-200 text-left transition hover:border-sky-300 hover:shadow-md">
        <img src={capture.imageUrl} alt={`CRM tab captured ${new Date(capture.capturedAt).toLocaleString()}`} loading="lazy" className="aspect-video w-full bg-slate-100 object-contain" />
        <span className="block px-3 py-2.5 text-xs font-medium text-slate-600">{new Date(capture.capturedAt).toLocaleString()}</span>
      </button>)}</div>
    </section>)}

    {selectedCapture && <div role="dialog" aria-modal="true" aria-label="Screen capture preview" onClick={() => setSelectedCapture(null)} className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/80 p-4">
      <div onClick={event => event.stopPropagation()} className="relative max-h-full max-w-7xl overflow-hidden rounded-xl bg-white shadow-2xl"><button type="button" onClick={() => setSelectedCapture(null)} aria-label="Close preview" className="absolute right-3 top-3 z-10 rounded-lg bg-white/90 p-2 text-slate-700 shadow"><X size={20} /></button><img src={selectedCapture.imageUrl} alt={`CRM tab capture by ${selectedCapture.userName}`} className="max-h-[82vh] w-full bg-slate-100 object-contain" /><p className="px-4 py-3 text-sm text-slate-600">{selectedCapture.userName} · {new Date(selectedCapture.capturedAt).toLocaleString()}</p></div>
    </div>}
  </main>;
}

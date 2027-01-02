import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { History, RefreshCw } from 'lucide-react';
import { userDisplayName } from '../lib/userDisplayName';

const PAGE_SIZE = 50;

export default function AuditLogs() {
  const [data, setData] = useState({ items: [], total: 0, users: [] });
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [userId, setUserId] = useState('all');
  const [page, setPage] = useState(1);
  const [refreshKey, setRefreshKey] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    axios.get('/api/audit-logs', { params: { from: from || undefined, to: to || undefined, userId, page, pageSize: PAGE_SIZE } })
      .then(response => { if (active) setData(response.data); })
      .catch(requestError => { if (active) setError(requestError.response?.data?.detail || 'Could not load activity logs.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [from, to, userId, page, refreshKey]);

  const pageCount = Math.max(1, Math.ceil((data.total || 0) / PAGE_SIZE));

  return <main className="w-full space-y-6 p-4 md:p-6 xl:p-8">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-3"><span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-100 text-sky-800"><History size={24} /></span><div><h1 className="text-2xl font-bold text-slate-900">Activity Logs</h1><p className="mt-1 text-sm text-slate-500">CRM page visits and successful changes, by user and date.</p></div></div>
      <button type="button" onClick={() => setRefreshKey(value => value + 1)} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"><RefreshCw size={15} /> Refresh</button>
    </header>

    <section className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2 xl:grid-cols-4">
      <label className="text-xs font-semibold text-slate-600">From date<input type="date" value={from} max={to || undefined} onChange={event => { setFrom(event.target.value); setPage(1); }} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm font-normal text-slate-900" /></label>
      <label className="text-xs font-semibold text-slate-600">To date<input type="date" value={to} min={from || undefined} onChange={event => { setTo(event.target.value); setPage(1); }} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm font-normal text-slate-900" /></label>
      <label className="text-xs font-semibold text-slate-600">User<select value={userId} onChange={event => { setUserId(event.target.value); setPage(1); }} className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal text-slate-900"><option value="all">All users</option>{data.users.map(user => <option key={user.id} value={user.id}>{userDisplayName(user)}</option>)}</select></label>
      <div className="flex items-end"><div className="w-full rounded-lg bg-slate-50 px-3 py-2.5 text-sm text-slate-600">{data.total || 0} events</div></div>
    </section>

    {error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>}
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm">
        <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-4 py-3">Date & time</th><th className="px-4 py-3">User</th><th className="px-4 py-3">Role</th><th className="px-4 py-3">Page</th><th className="px-4 py-3">What they did</th></tr></thead>
        <tbody className="divide-y divide-slate-100">
          {loading ? <tr><td colSpan="5" className="px-4 py-12 text-center text-slate-500">Loading activity…</td></tr> : data.items.length === 0 ? <tr><td colSpan="5" className="px-4 py-12 text-center text-slate-500">No activity for these filters.</td></tr> : data.items.map(item => <tr key={item.id} className="hover:bg-slate-50"><td className="whitespace-nowrap px-4 py-3 text-slate-600">{new Date(item.createdAt).toLocaleString()}</td><td className="px-4 py-3 font-medium text-slate-900">{item.userName}</td><td className="px-4 py-3 text-slate-600">{item.role}</td><td className="px-4 py-3 font-medium text-slate-700">{item.pageName}</td><td className="px-4 py-3 text-slate-800">{item.details}</td></tr>)}
        </tbody>
      </table></div>
      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-4 py-3 text-sm text-slate-600"><span>Page {page} of {pageCount}</span><div className="flex gap-2"><button type="button" disabled={page <= 1 || loading} onClick={() => setPage(value => value - 1)} className="rounded-lg border border-slate-300 px-3 py-1.5 disabled:opacity-40">Previous</button><button type="button" disabled={page >= pageCount || loading} onClick={() => setPage(value => value + 1)} className="rounded-lg border border-slate-300 px-3 py-1.5 disabled:opacity-40">Next</button></div></footer>
    </section>
  </main>;
}

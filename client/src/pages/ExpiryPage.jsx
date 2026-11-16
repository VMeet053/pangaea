import React, { useCallback, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { AlertTriangle, ArrowUpRight, CalendarDays, Clock3, FileText, Plane, RefreshCw, Search } from 'lucide-react';
import { Link } from 'react-router-dom';

const PAGE_CONFIG = {
  passport: {
    title: 'Passport Expiry',
    description: 'Passports expiring in the next 9 months across your accessible clients.',
    windowLabel: '9 months',
    endpoint: '/api/leads/expiry-alerts/passport',
    detailLabel: 'Passport country',
    icon: FileText,
    detail: row => row.passportCountry || '—',
  },
  visa: {
    title: 'Visa Expiry',
    description: 'Visas expiring in the next 6 months across your accessible clients.',
    windowLabel: '6 months',
    endpoint: '/api/leads/expiry-alerts/visa',
    detailLabel: 'Visa type',
    icon: Plane,
    detail: row => row.visaType || '—',
  },
};

const formatDate = value => {
  const [year, month, day] = String(value || '').split('-').map(Number);
  if (!year || !month || !day) return '—';
  return new Date(year, month - 1, day).toLocaleDateString('en-IN', {
    day: '2-digit', month: 'short', year: 'numeric',
  });
};

export default function ExpiryPage({ kind }) {
  const config = PAGE_CONFIG[kind] || PAGE_CONFIG.passport;
  const Icon = config.icon;
  const [rows, setRows] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const loadRows = useCallback(async (manual = false) => {
    if (manual) setRefreshing(true);
    else setLoading(true);
    setError('');
    try {
      const response = await axios.get(config.endpoint);
      setRows(response.data || []);
    } catch (loadError) {
      setError(loadError.response?.data?.detail || `Could not load ${config.title.toLowerCase()} records.`);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [config.endpoint, config.title]);

  useEffect(() => { loadRows(); }, [loadRows]);

  const visibleRows = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    if (!query) return rows;
    return rows.filter(row => [row.clientName, row.leadCode, row.leadNo, row.visaType]
      .some(value => String(value || '').toLocaleLowerCase().includes(query)));
  }, [rows, search]);

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <section className="overflow-hidden rounded-2xl bg-gradient-to-r from-slate-900 via-sky-900 to-indigo-900 p-6 text-white shadow-lg sm:p-8">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-4">
            <div className="rounded-xl bg-white/10 p-3"><Icon className="h-6 w-6" /></div>
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-sky-200">Client document reminders</p>
              <h1 className="mt-1 text-2xl font-black sm:text-3xl">{config.title}</h1>
              <p className="mt-2 max-w-2xl text-sm text-sky-100">{config.description}</p>
            </div>
          </div>
          <button type="button" onClick={() => loadRows(true)} disabled={refreshing} className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg border border-white/25 bg-white/10 px-4 py-2.5 text-sm font-bold text-white hover:bg-white/20 disabled:opacity-60">
            <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-4 border-b border-slate-100 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-amber-50 p-2.5 text-amber-700"><CalendarDays className="h-5 w-5" /></div>
            <div>
              <h2 className="font-extrabold text-slate-900">Expiring within {config.windowLabel}</h2>
              <p className="text-xs text-slate-500">{rows.length} {rows.length === 1 ? 'record' : 'records'} in your access scope</p>
            </div>
          </div>
          <label className="relative block w-full sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search client or ID" className="w-full rounded-lg border border-slate-200 py-2.5 pl-9 pr-3 text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100" />
          </label>
        </div>

        {error && <div className="m-5 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />{error}</div>}

        <div className="overflow-x-auto">
          <table className="min-w-[720px] w-full text-left text-sm">
            <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
              <tr><th className="px-5 py-3">Client</th><th className="px-5 py-3">{config.detailLabel}</th><th className="px-5 py-3">Expiry date</th><th className="px-5 py-3">Time remaining</th><th className="px-5 py-3 text-right">Open</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? <tr><td colSpan={5} className="px-5 py-14 text-center text-slate-500">Loading expiry records…</td></tr>
                : visibleRows.length ? visibleRows.map(row => (
                  <tr key={`${row._id}:${row.expiryDate}`} className="hover:bg-sky-50/40">
                    <td className="px-5 py-4"><p className="font-bold text-slate-900">{row.clientName}</p><p className="mt-0.5 text-xs text-slate-500">{row.leadCode || (row.leadNo ? `Lead #${row.leadNo}` : 'Client record')}</p></td>
                    <td className="px-5 py-4 text-slate-700">{config.detail(row)}</td>
                    <td className="px-5 py-4 font-semibold text-slate-800">{formatDate(row.expiryDate)}</td>
                    <td className="px-5 py-4"><span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold ${row.daysRemaining <= 30 ? 'bg-red-50 text-red-700' : row.daysRemaining <= 60 ? 'bg-amber-50 text-amber-700' : 'bg-sky-50 text-sky-700'}`}><Clock3 className="h-3.5 w-3.5" />{row.daysRemaining === 0 ? 'Expires today' : `${row.daysRemaining} days`}</span></td>
                    <td className="px-5 py-4 text-right"><Link to={`/leads/${row._id}`} aria-label={`Open ${row.clientName}`} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-bold text-sky-800 hover:border-sky-300 hover:bg-sky-50">Open <ArrowUpRight className="h-3.5 w-3.5" /></Link></td>
                  </tr>
                )) : <tr><td colSpan={5} className="px-5 py-14 text-center"><div className="mx-auto flex max-w-md flex-col items-center text-slate-500"><div className="rounded-full bg-emerald-50 p-3 text-emerald-700"><Icon className="h-6 w-6" /></div><p className="mt-3 font-bold text-slate-800">No upcoming expiries found</p><p className="mt-1 text-sm">Records expiring within the next {config.windowLabel} will appear here.</p></div></td></tr>}
            </tbody>
          </table>
        </div>
        {!loading && visibleRows.length > 0 && <div className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500">Showing {visibleRows.length} of {rows.length} records</div>}
      </section>
    </div>
  );
}

import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ArrowRightLeft, List, Plus, RefreshCw, Search, Trash2 } from 'lucide-react';
import axios from 'axios';
import { useAuth } from '../lib/AuthContext';
import { PaginationControls, useClientPagination } from '../components/ClientPagination';

export default function QuickLeadsList() {
  const { hasPermission, activeBranchId, financialYear } = useAuth();
  const [leads, setLeads] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [transferringId, setTransferringId] = useState('');
  const [deletingId, setDeletingId] = useState('');
  const [notice, setNotice] = useState('');

  const transferToAllLeads = async lead => {
    if (transferringId || deletingId) return;
    setTransferringId(lead._id);
    setError('');
    setNotice('');
    try {
      await axios.post(`/api/leads/${lead._id}/promote-quick`);
      setNotice(`${lead.fullName || 'Quick Lead'} transferred to All Leads.`);
      setLeads(previous => previous.filter(item => item._id !== lead._id));
    } catch (requestError) {
      const detail = requestError.response?.data?.detail;
      setError(typeof detail === 'string' ? detail : 'Could not transfer this Quick Lead. Please try again.');
    } finally { setTransferringId(''); }
  };

  const deleteQuickLead = async lead => {
    if (transferringId || deletingId) return;
    if (!window.confirm(`Move ${lead.fullName || 'this Quick Lead'} to Trash?`)) return;
    setDeletingId(lead._id);
    setError('');
    setNotice('');
    try {
      await axios.delete(`/api/leads/${lead._id}/quick`);
      setLeads(previous => previous.filter(item => item._id !== lead._id));
      setNotice('Quick Lead moved to Trash.');
    } catch (requestError) {
      const detail = requestError.response?.data?.detail;
      setError(typeof detail === 'string' ? detail : 'Could not delete this Quick Lead. Please try again.');
    } finally { setDeletingId(''); }
  };

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    axios.get('/api/leads', { params: { view: 'summary', quickOnly: true }, signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setLeads(Array.isArray(data) ? data : []); })
      .catch(() => { if (!controller.signal.aborted) setError('Quick Leads could not be loaded. Please try again.'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [refresh, activeBranchId, financialYear]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return leads.filter(lead => !term || [lead.fullName, lead.email, lead.phone, lead.ownerName]
      .some(value => String(value || '').toLowerCase().includes(term)));
  }, [leads, search]);
  const { page, setPage, pageCount, totalItems, firstItem, lastItem, pageItems } = useClientPagination(filtered, 15, search);

  return <main className="mx-auto max-w-6xl space-y-5 p-4 sm:p-6">
    <Link to={hasPermission('leads', 'entry') ? '/client-leads/quick' : '/client-leads'} className="inline-flex items-center gap-2 text-sm font-medium text-sky-700 hover:text-sky-900"><ArrowLeft size={16} /> {hasPermission('leads', 'entry') ? 'Quick Lead' : 'Client Leads'}</Link>
    <header className="flex flex-wrap items-center gap-3">
      <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-100 text-sky-800"><List size={24} /></span>
      <div><h1 className="text-2xl font-bold text-slate-900">Quick Leads List</h1><p className="mt-1 text-sm text-slate-500">Client leads created using Quick Lead.</p></div>
      {hasPermission('leads', 'entry') && <Link to="/client-leads/quick" className="ml-auto inline-flex items-center gap-2 rounded-lg bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-800"><Plus size={17} /> Create Quick Lead</Link>}
    </header>
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 p-4 sm:p-5">
        <label className="relative min-w-48 flex-1"><Search size={17} className="absolute left-3 top-3 text-slate-400" /><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search name, email or phone" className="w-full rounded-lg border border-slate-300 py-2.5 pl-10 pr-3 text-sm" /></label>
        <button type="button" onClick={() => setRefresh(value => value + 1)} disabled={loading} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2.5 text-sm font-semibold text-slate-700 disabled:opacity-50"><RefreshCw size={16} /> Refresh</button>
      </div>
      {error && <p role="alert" className="m-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {notice && <p role="status" className="m-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
      {loading ? <p className="p-8 text-center text-sm text-slate-500">Loading Quick Leads.</p> : !error && !filtered.length ? <p className="p-8 text-center text-sm text-slate-500">No Quick Leads found.</p> : null}
      {!loading && filtered.length > 0 && <>
        <div className="overflow-x-auto"><table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr>{['Client', 'Contact', 'Created', 'Status', ''].map((label, index) => <th key={index} className="whitespace-nowrap px-4 py-3">{label}</th>)}</tr></thead>
          <tbody>{pageItems.map(lead => <tr key={lead._id} className="border-t border-slate-100">
            <td className="px-4 py-3"><div className="font-semibold text-slate-900">{lead.fullName || 'Unnamed client'}</div></td>
            <td className="px-4 py-3 text-slate-600"><div>{lead.email || '—'}</div><div>{lead.phone || ''}</div></td>
            <td className="whitespace-nowrap px-4 py-3 text-slate-600">{lead.createdAt && !Number.isNaN(Date.parse(lead.createdAt)) ? new Date(lead.createdAt).toLocaleDateString() : '—'}</td>
            <td className="px-4 py-3"><span className="rounded-full bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-800">{lead.leadStatus || 'New'}</span></td>
            <td className="px-4 py-3"><div className="flex flex-wrap gap-2">
              <Link to={`/client-leads/quick/list/${lead._id}`} className="rounded-lg border border-sky-200 px-3 py-2 font-semibold text-sky-700 hover:bg-sky-50">Open</Link>
              {hasPermission('leads', 'edit') && <button type="button" onClick={() => transferToAllLeads(lead)} disabled={Boolean(transferringId || deletingId)} className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 px-3 py-2 font-semibold text-emerald-800 hover:bg-emerald-50 disabled:opacity-50"><ArrowRightLeft size={15} /> {transferringId === lead._id ? 'Transferring' : 'Transfer to All Leads'}</button>}
              {hasPermission('leads', 'delete') && <button type="button" onClick={() => deleteQuickLead(lead)} disabled={Boolean(transferringId || deletingId)} className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-3 py-2 font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"><Trash2 size={15} /> {deletingId === lead._id ? 'Deleting' : 'Delete'}</button>}
            </div></td>
          </tr>)}</tbody>
        </table></div>
        <PaginationControls page={page} pageCount={pageCount} totalItems={totalItems} firstItem={firstItem} lastItem={lastItem} onPageChange={setPage} />
      </>}
    </section>
  </main>;
}

import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Clock3, Copy, ExternalLink, FilePlus2, FileText, LoaderCircle, RefreshCw, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import axios from 'axios';
import { useAuth } from '../lib/AuthContext';
import { PaginationControls, useClientPagination } from '../components/ClientPagination';

const formatDate = value => value ? new Date(value).toLocaleString() : '-';
const statusInfo = status => ({
  submitted: ['Awaiting review', 'bg-amber-100 text-amber-800', Clock3],
  processing: ['Processing', 'bg-sky-100 text-sky-800', LoaderCircle],
  accepted: ['Accepted into Leads', 'bg-emerald-100 text-emerald-800', CheckCircle2],
  rejected: ['Rejected', 'bg-rose-100 text-rose-800', Clock3],
  expired: ['Link expired', 'bg-slate-100 text-slate-600', Clock3],
  revoked: ['Link revoked', 'bg-slate-100 text-slate-600', Clock3],
  link_open: ['Link active', 'bg-sky-100 text-sky-800', Clock3],
}[status] || ['Needs review', 'bg-amber-100 text-amber-800', Clock3]);

export default function ClientLeads() {
  const { hasPermission, user } = useAuth();
  const canReview = hasPermission('leads', 'list');
  const canCreateLink = hasPermission('leads', 'entry') && canReview;
  const [branches, setBranches] = useState([]);
  const [branchId, setBranchId] = useState('');
  const [loadingBranches, setLoadingBranches] = useState(true);
  const [submissions, setSubmissions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);
  const [revokingId, setRevokingId] = useState('');
  const [share, setShare] = useState(null);
  const [copied, setCopied] = useState(false);
  const pagination = useClientPagination(submissions, 10);

  useEffect(() => {
    if (!canCreateLink) { setLoadingBranches(false); return; }
    axios.get('/api/meta/branches').then(({ data }) => {
      const accessible = Array.isArray(data) ? data.filter(branch => !branch.isDeleted) : [];
      setBranches(accessible);
      const currentBranch = String(user?.branchId || '');
      setBranchId(accessible.some(branch => branch._id === currentBranch) ? currentBranch : accessible.length === 1 ? accessible[0]._id : '');
    }).catch(requestError => setError(requestError.response?.data?.detail || 'Branches could not be loaded.'))
      .finally(() => setLoadingBranches(false));
  }, [canCreateLink, user?.branchId]);

  const loadSubmissions = useCallback(async () => {
    if (!canReview) { setLoading(false); return; }
    setLoading(true);
    setError('');
    try {
      const { data } = await axios.get('/api/client-leads/submissions');
      setSubmissions(Array.isArray(data) ? data : []);
    } catch (requestError) {
      setError(requestError.response?.status === 403 ? 'Your CRM role does not have access to Client Leads.' : requestError.response?.data?.detail || 'Client lead submissions could not be loaded.');
    } finally { setLoading(false); }
  }, [canReview]);

  useEffect(() => { loadSubmissions(); }, [loadSubmissions]);

  const createLink = async () => {
    if (!branchId) return;
    setCreating(true);
    setError('');
    try {
      const { data } = await axios.post('/api/client-leads/links', { branchId });
      setShare({ ...data, url: `${window.location.origin}/shared/client-lead#${data.token}` });
      setCopied(false);
      loadSubmissions();
    } catch (requestError) {
      setError(requestError.response?.data?.detail || 'The client form link could not be created.');
    } finally { setCreating(false); }
  };

  const copyLink = async () => {
    try { await navigator.clipboard.writeText(share.url); setCopied(true); }
    catch { setError('Copy was blocked by this browser. Select and copy the link manually.'); }
  };

  const revokeLink = async item => {
    if (!window.confirm(`Revoke the unused client form link for ${item.clientName || 'this client'}?`)) return;
    setRevokingId(item.id);
    setError('');
    try { await axios.patch(`/api/client-leads/submissions/${encodeURIComponent(item.id)}/revoke`); await loadSubmissions(); }
    catch (requestError) { setError(requestError.response?.data?.detail || 'The client form link could not be revoked.'); }
    finally { setRevokingId(''); }
  };

  return (
    <main className="mx-auto max-w-6xl space-y-6">
      <header className="flex flex-wrap items-center gap-3">
        <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-100 text-sky-800"><FileText size={24} aria-hidden="true" /></span>
        <div><h1 className="text-2xl font-bold text-slate-900">Client Leads</h1><p className="mt-1 text-sm text-slate-500">Share a secure intake form, review the client’s details and documents, then accept verified details into Leads.</p></div>
        {hasPermission('leads', 'entry') && <div className="ml-auto flex flex-wrap gap-2">
          <Link to="/client-leads/quick" className="inline-flex items-center gap-2 rounded-lg border border-sky-200 px-4 py-2.5 text-sm font-semibold text-sky-700 hover:bg-sky-50">Quick Lead</Link>
          <Link to="/leads/new?documents=1" className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-800"><FilePlus2 size={17} /> Add lead with documents</Link>
        </div>}
      </header>

      {canCreateLink && <section className="rounded-2xl border border-sky-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-100 text-sky-800"><FilePlus2 size={20} aria-hidden="true" /></span>
          <div className="min-w-0 flex-1">
            <h2 className="font-semibold text-slate-900">Create a client form link</h2>
            <p className="mt-1 text-sm leading-5 text-slate-600">The client can submit their contact, identity and address details plus documents. The link expires after 30 days and closes on submit.</p>
            {!share && <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
              <label className="block min-w-56 flex-1 space-y-1.5"><span className="text-sm font-medium text-slate-700">CRM branch</span>
                <select value={branchId} onChange={event => setBranchId(event.target.value)} disabled={loadingBranches || !branches.length || creating} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800 disabled:bg-slate-50">
                  <option value="">{loadingBranches ? 'Loading branches…' : branches.length ? 'Choose a branch' : 'No branch in your access scope'}</option>
                  {branches.map(branch => <option key={branch._id} value={branch._id}>{branch.name}{branch.city ? ` · ${branch.city}` : ''}{branch.country ? `, ${branch.country}` : ''}</option>)}
                </select>
              </label>
              <button type="button" onClick={createLink} disabled={!branchId || creating || loadingBranches} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-800 disabled:cursor-not-allowed disabled:opacity-50">
                {creating ? <LoaderCircle size={17} className="animate-spin" /> : <FilePlus2 size={17} />} {creating ? 'Creating link…' : 'Create secure link'}
              </button>
            </div>}
            {share && <div className="mt-4 space-y-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
              <p className="flex items-center gap-2 text-sm font-semibold text-emerald-900"><ShieldCheck size={17} aria-hidden="true" /> Secure form link created · expires {formatDate(share.expiresAt)}</p>
              <label className="block space-y-1"><span className="text-xs font-medium text-emerald-900">Copy this private link to the client</span><input readOnly value={share.url} onFocus={event => event.target.select()} className="w-full rounded-lg border border-emerald-200 bg-white px-3 py-2 text-sm text-slate-800" /></label>
              <div className="flex flex-wrap gap-2"><button type="button" onClick={copyLink} className="inline-flex items-center gap-2 rounded-lg bg-emerald-800 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-900"><Copy size={15} aria-hidden="true" />{copied ? 'Copied' : 'Copy link'}</button><a href={share.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-lg border border-emerald-300 bg-white px-3 py-2 text-sm font-semibold text-emerald-950 hover:bg-emerald-100"><ExternalLink size={15} aria-hidden="true" />Open form</a><button type="button" onClick={() => setShare(null)} className="rounded-lg border border-emerald-300 bg-white px-3 py-2 text-sm font-semibold text-emerald-950 hover:bg-emerald-100">Create another</button></div>
            </div>}
          </div>
        </div>
      </section>}

      {error && <p className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800" role="alert">{error}</p>}

      <section aria-labelledby="client-lead-queue" className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3"><div><h2 id="client-lead-queue" className="text-lg font-semibold text-slate-800">Client submissions</h2><p className="mt-1 text-sm text-slate-500">Review the details and documents before accepting a submission into Leads.</p></div>
          <button type="button" onClick={loadSubmissions} disabled={loading} className="inline-flex items-center gap-2 text-sm font-semibold text-sky-800 hover:underline disabled:opacity-50"><RefreshCw size={15} className={loading ? 'animate-spin' : ''} /> Refresh</button></div>
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          {loading && <div className="flex items-center gap-2 p-5 text-sm text-slate-500" role="status"><LoaderCircle size={16} className="animate-spin" /> Loading client submissions…</div>}
          {!loading && !error && submissions.length === 0 && <div className="p-8 text-center"><FileText size={28} className="mx-auto text-slate-400" aria-hidden="true" /><h3 className="mt-3 font-semibold text-slate-900">No client submissions yet</h3><p className="mt-1 text-sm text-slate-500">Create and share a secure form link to get started.</p></div>}
          {!loading && submissions.length > 0 && <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-4 py-3 font-semibold">Client</th><th className="px-4 py-3 font-semibold">Email</th><th className="px-4 py-3 font-semibold">Branch</th><th className="px-4 py-3 font-semibold">Status</th><th className="px-4 py-3 font-semibold">Documents</th><th className="px-4 py-3 font-semibold">Submitted</th><th className="px-4 py-3 font-semibold">Review</th></tr></thead>
            <tbody className="divide-y divide-slate-100">{pagination.pageItems.map(item => { const [label, style, StatusIcon] = statusInfo(item.status); return <tr key={item.id}>
              <td className="px-4 py-3 font-medium text-slate-800">{item.clientName || 'New link'}<div className="mt-1 text-xs font-normal text-slate-500">{item.phone}</div></td><td className="px-4 py-3 text-slate-700">{item.email || '—'}</td><td className="px-4 py-3 text-slate-700">{item.branchName}</td>
              <td className="px-4 py-3"><span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${style}`}><StatusIcon size={13} aria-hidden="true" />{label}</span></td><td className="px-4 py-3 text-slate-600">{item.documentCount || 0}</td><td className="px-4 py-3 text-xs text-slate-600">{formatDate(item.submittedAt || item.createdAt)}</td>
              <td className="px-4 py-3">{item.status !== 'link_open' && item.status !== 'expired' ? <Link to={`/client-leads/${encodeURIComponent(item.id)}`} className="font-semibold text-sky-800 hover:underline">{item.status === 'accepted' && item.leadId ? 'Open Lead' : item.status === 'revoked' ? 'Details' : 'Review'}</Link> : item.status === 'link_open' && hasPermission('leads', 'edit') ? <button type="button" onClick={() => revokeLink(item)} disabled={revokingId === item.id} className="text-xs font-semibold text-rose-700 hover:underline disabled:opacity-50">{revokingId === item.id ? 'Revoking…' : 'Revoke'}</button> : <span className="text-xs text-slate-400">Waiting</span>}</td>
            </tr>; })}</tbody>
          </table></div>}
          {!loading && !error && submissions.length > 0 && <PaginationControls {...pagination} onPageChange={pagination.setPage} loading={loading} />}
        </div>
      </section>
      <p className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-950"><ShieldCheck size={17} className="mt-0.5 shrink-0" aria-hidden="true" /> Client data and uploaded documents remain in a private review queue until a CRM user accepts the submission. Link holders cannot open CRM pages or other records.</p>
    </main>
  );
}

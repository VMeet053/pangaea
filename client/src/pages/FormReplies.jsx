import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, Clock3, Eye, FileText, LoaderCircle, RefreshCw } from 'lucide-react';
import { Link } from 'react-router-dom';
import axios from 'axios';
import { useAuth } from '../lib/AuthContext';
import { PaginationControls, useClientPagination } from '../components/ClientPagination';

const formatDate = value => value ? new Date(value).toLocaleString() : '-';

function replyStatus(submission) {
  if (submission.source === 'staff') return { label: 'Saved by staff', style: 'bg-violet-100 text-violet-800', Icon: CheckCircle2 };
  if (submission.status === 'pending_owner') return { label: 'Needs countersignature', style: 'bg-amber-100 text-amber-800', Icon: Clock3 };
  if (submission.status === 'completed') return { label: 'Signed and complete', style: 'bg-emerald-100 text-emerald-800', Icon: CheckCircle2 };
  if (submission.status === 'open') return { label: 'Link active', style: 'bg-sky-100 text-sky-800', Icon: Clock3 };
  if (submission.status === 'saved') return { label: 'Saved in CRM', style: 'bg-sky-100 text-sky-800', Icon: CheckCircle2 };
  if (submission.status === 'expired') return { label: 'Expired', style: 'bg-slate-100 text-slate-600', Icon: Clock3 };
  if (submission.status === 'revoked') return { label: 'Link revoked', style: 'bg-slate-100 text-slate-600', Icon: Clock3 };
  return { label: 'Draft saved', style: 'bg-sky-100 text-sky-800', Icon: Clock3 };
}

export default function FormReplies() {
  const { hasPermission } = useAuth();
  const canViewReplies = hasPermission('imp_forms', 'list');
  const canEditForms = hasPermission('imp_forms', 'edit');
  const [submissions, setSubmissions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [revokingId, setRevokingId] = useState('');
  const pagination = useClientPagination(submissions, 10);

  const loadReplies = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await axios.get('/api/imp-forms/signings/submissions');
      setSubmissions(Array.isArray(data) ? data : []);
    } catch (requestError) {
      setError(requestError.response?.status === 403
        ? 'Your CRM role does not have access to client form records.'
        : requestError.response?.data?.detail || 'Saved form replies could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { if (canViewReplies) loadReplies(); else setLoading(false); }, [canViewReplies, loadReplies]);

  const revokeShare = async submission => {
    if (!window.confirm(`Revoke the active ${submission.formTitle} link for ${submission.clientName}? Saved answers will remain in IMP Forms.`)) return;
    setRevokingId(submission.id);
    setActionError('');
    try {
      await axios.patch(`/api/imp-forms/signings/submissions/${encodeURIComponent(submission.id)}/revoke`);
      await loadReplies();
    } catch (requestError) {
      setActionError(requestError.response?.data?.detail || 'The form link could not be revoked.');
    } finally {
      setRevokingId('');
    }
  };

  return (
    <main className="mx-auto max-w-6xl space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-100 text-sky-800"><FileText size={24} aria-hidden="true" /></span>
          <div>
            <Link to="/imp-forms" className="mb-1 inline-flex items-center gap-1.5 text-xs font-semibold text-sky-800 hover:underline"><ArrowLeft size={14} aria-hidden="true" /> IMP FORMS</Link>
            <h1 className="text-2xl font-bold text-slate-900">Form Replies</h1>
            <p className="mt-1 text-sm text-slate-500">Independent IMP Form signing records, client replies, and active links.</p>
          </div>
        </div>
        <button type="button" onClick={loadReplies} disabled={loading || !canViewReplies} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
          <RefreshCw size={15} aria-hidden="true" className={loading ? 'animate-spin' : ''} /> Refresh
        </button>
      </header>

      {!canViewReplies && <section className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950" role="alert">Your CRM role does not have permission to view client form replies.</section>}
      {canViewReplies && loading && <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500" role="status"><LoaderCircle size={17} className="animate-spin" /> Loading saved replies.</div>}
      {canViewReplies && !loading && error && <section className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800" role="alert">{error}</section>}
      {canViewReplies && !loading && !error && submissions.length === 0 && <section className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <FileText size={30} className="mx-auto text-slate-400" aria-hidden="true" />
        <h2 className="mt-3 font-semibold text-slate-900">No saved replies yet</h2>
        <p className="mt-1 text-sm text-slate-500">Shared forms and saved client replies will appear here.</p>
      </section>}

      {canViewReplies && !loading && !error && actionError && <p className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800" role="alert">{actionError}</p>}
      {canViewReplies && !loading && !error && submissions.length > 0 && <section aria-label="Client form replies and activity" className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        {submissions.some(item => item.answersUnavailable) && <p className="border-b border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-950">Some older saved answers were encrypted with a key that is no longer configured. They cannot be restored without the original key.</p>}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr>
              <th className="px-4 py-3 font-semibold">Client</th><th className="px-4 py-3 font-semibold">Form</th><th className="px-4 py-3 font-semibold">Status</th><th className="px-4 py-3 font-semibold">Last updated</th><th className="px-4 py-3 font-semibold">Action</th>
            </tr></thead>
            <tbody className="divide-y divide-slate-100">
              {pagination.pageItems.map(submission => {
                const status = replyStatus(submission);
                const StatusIcon = status.Icon;
                return <tr key={submission.id}>
                  <td className="px-4 py-3 font-medium text-slate-800">{submission.clientName}<span className="mt-1 block text-xs font-normal text-slate-500">{submission.clientEmail}</span></td>
                  <td className="px-4 py-3 text-slate-700">{submission.formTitle}</td>
                  <td className="px-4 py-3"><span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${submission.answersUnavailable ? 'bg-rose-100 text-rose-800' : status.style}`}><StatusIcon size={13} aria-hidden="true" />{submission.answersUnavailable ? 'Answers unavailable' : status.label}</span></td>
                  <td className="px-4 py-3 text-xs text-slate-600">{formatDate(submission.updatedAt)}</td>
                  <td className="px-4 py-3"><div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    {submission.answersUnavailable && <span className="text-xs text-rose-700">Original encryption key required</span>}
                    {!submission.answersUnavailable && (Number(submission.answerCount) > 0 || ['pending_owner', 'completed'].includes(submission.status)) && <Link to={`/imp-forms/replies/${encodeURIComponent(submission.id)}`} className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-800 hover:underline"><Eye size={14} aria-hidden="true" /> Open form</Link>}
                    {!submission.answersUnavailable && Number(submission.answerCount) === 0 && !['pending_owner', 'completed'].includes(submission.status) && <span className="text-xs text-slate-500">No answers yet</span>}
                    {canEditForms && submission.status === 'open' && <button type="button" onClick={() => revokeShare(submission)} disabled={revokingId === submission.id} className="text-xs font-semibold text-rose-700 hover:underline disabled:opacity-50">{revokingId === submission.id ? 'Revoking…' : 'Revoke link'}</button>}
                  </div></td>
                </tr>;
              })}
            </tbody>
          </table>
        </div>
        <PaginationControls {...pagination} onPageChange={pagination.setPage} loading={loading} />
      </section>}

      <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-950">IMP Forms signing records are stored separately from Leads. Client and representative signatures are encrypted, and signed PDFs are available here.</p>
    </main>
  );
}

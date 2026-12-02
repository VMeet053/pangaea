import { useCallback, useEffect, useState } from 'react';
import { Check, Clock3, Copy, ExternalLink, Eye, FileText, Inbox, Link2, LoaderCircle, Mail, ShieldCheck, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import axios from 'axios';
import { useAuth } from '../lib/AuthContext';
import { ADDITIONAL_IMMIGRATION_FORMS } from './additionalImmigrationForms';
import { PaginationControls, useClientPagination } from '../components/ClientPagination';

const AVAILABLE_FORMS = [{
  formType: '1002',
  label: 'FORM 1002',
  title: 'Application by a subclass 445 dependent child for a permanent partner visa',
  description: 'Working copy covering parent and child details, health and character questions, assistance, communications and declarations.',
  officialPdf: 'https://immi.homeaffairs.gov.au/form-listing/forms/1002.pdf',
}, {
  formType: '1006',
  label: 'FORM 1006',
  title: 'Application for a Bridging visa B',
  description: 'Working copy covering personal and passport details, travel reasons and dates, additional applicants, health and character questions, payment and declarations.',
  officialPdf: 'https://immi.homeaffairs.gov.au/form-listing/forms/1006.pdf',
}, ...Object.entries(ADDITIONAL_IMMIGRATION_FORMS).map(([formType, form]) => ({ ...form, formType }))];

const formatDate = value => value ? new Date(value).toLocaleString() : '—';
const statusLabel = status => ({ open: 'Link active', completed: 'Submitted', saved: 'Saved in CRM', revoked: 'Revoked', expired: 'Expired' }[status] || status);
const answerLabel = value => String(value).replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').replace(/\b\d+\b/g, ' $& ').replace(/^./, char => char.toUpperCase()).trim();
const registeredLeadEmail = lead => {
  const addresses = Array.isArray(lead?.emailAddresses) ? lead.emailAddresses : [];
  const preferred = addresses.find(item => item?.isPreferred && item?.emailAddress)?.emailAddress;
  return String(preferred || lead?.email || addresses.find(item => item?.emailAddress)?.emailAddress || '').trim();
};

function ShareFormDialog({ form, onClose, onCreated }) {
  const [leads, setLeads] = useState([]);
  const [selectedLead, setSelectedLead] = useState('');
  const [loadingLeads, setLoadingLeads] = useState(true);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const [shareUrl, setShareUrl] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [emailSent, setEmailSent] = useState(null);
  const [emailRecipient, setEmailRecipient] = useState('');
  const [emailMessage, setEmailMessage] = useState('');
  const [copied, setCopied] = useState(false);
  const selectedClient = leads.find(lead => lead._id === selectedLead);
  const selectedClientEmail = registeredLeadEmail(selectedClient);

  useEffect(() => {
    axios.get('/api/leads?scope=all&view=email-lookup').then(response => {
      setLeads((response.data || []).filter(lead => !lead.isDeleted));
    }).catch(requestError => {
      setError(requestError.response?.data?.detail || 'Clients could not be loaded. Check your lead access and try again.');
    }).finally(() => setLoadingLeads(false));
  }, []);

  const createLink = async event => {
    event.preventDefault();
    if (!selectedLead) return;
    setCreating(true);
    setError('');
    try {
      const { data } = await axios.post('/api/lead-forms/shares', { leadId: selectedLead, formType: form.formType, sendEmail: true });
      const link = data.shareUrl || `${window.location.origin}/shared/forms#${data.token}`;
      setShareUrl(link);
      setExpiresAt(data.expiresAt);
      setEmailSent(data.emailSent === true);
      setEmailRecipient(data.emailRecipient || selectedClientEmail);
      setEmailMessage(data.emailSent === false ? data.emailMessage || 'The form link was created, but the email could not be sent.' : '');
      onCreated();
    } catch (requestError) {
      setError(requestError.response?.data?.detail || 'The secure form link could not be created.');
    } finally {
      setCreating(false);
    }
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
    } catch {
      setError('Copy was blocked by this browser. Select and copy the link manually.');
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/55 p-4" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="share-form-title" className="w-full max-w-xl rounded-2xl bg-white p-5 shadow-2xl sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="share-form-title" className="text-lg font-bold text-slate-900">Share {form.label} with a client</h2>
            <p className="mt-1 text-sm leading-5 text-slate-600">The private link opens this one form only. It expires after 30 days.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close share dialog" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X size={18} /></button>
        </div>

        {!shareUrl ? <form onSubmit={createLink} className="mt-5 space-y-4">
          <label className="block space-y-1.5">
            <span className="text-sm font-medium text-slate-700">Choose the CRM client</span>
            <select value={selectedLead} onChange={event => setSelectedLead(event.target.value)} required disabled={loadingLeads || !leads.length} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-sky-600 focus:ring-2 focus:ring-sky-100 disabled:bg-slate-50">
              <option value="">{loadingLeads ? 'Loading clients…' : leads.length ? 'Select a client' : 'No clients available'}</option>
              {leads.map(lead => <option key={lead._id} value={lead._id}>{lead.fullName || 'Unnamed client'}{lead.leadCode ? ` · ${lead.leadCode}` : ''}</option>)}
            </select>
          </label>
          {selectedLead && <p className={`text-xs ${selectedClientEmail ? 'text-slate-500' : 'font-medium text-rose-700'}`}>
            {selectedClientEmail ? <>The secure form link will be emailed to <strong>{selectedClientEmail}</strong>.</> : 'This client has no registered email address. Add a valid email to the client record before sending.'}
          </p>}
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs leading-5 text-amber-950">
            Creating a fresh link revokes any unfinished link for this client and form. Previously saved client answers remain in the CRM. The client cannot browse CRM pages or remove the saved form.
          </div>
          {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800" role="alert">{error}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">Cancel</button>
            <button type="submit" disabled={loadingLeads || !selectedLead || !selectedClientEmail || creating} className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800 disabled:cursor-not-allowed disabled:opacity-50">
              {creating ? <LoaderCircle size={16} className="animate-spin" /> : <Mail size={16} />} {creating ? 'Sending secure link…' : 'Send link to client'}
            </button>
          </div>
        </form> : <div className="mt-5 space-y-4">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
            <p className="flex items-center gap-2 text-sm font-semibold text-emerald-900"><ShieldCheck size={17} /> {emailSent ? 'Secure form link sent to client' : 'Secure client link created'}</p>
            {emailSent
              ? <p className="mt-2 text-xs text-emerald-900">Sent to {emailRecipient}. The link expires {formatDate(expiresAt)}.</p>
              : <p className="mt-2 text-xs text-emerald-900">The link expires {formatDate(expiresAt)}. Copy the link below to share it manually.</p>}
          </div>
          {!emailSent && emailMessage && <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-950" role="alert">Email could not be sent: {emailMessage}</p>}
          <label className="block space-y-1.5">
            <span className="text-sm font-medium text-slate-700">Private form link</span>
            <input readOnly value={shareUrl} onFocus={event => event.target.select()} className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm text-slate-800" />
          </label>
          {error && <p className="text-sm text-rose-800" role="alert">{error}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={copyLink} className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800">{copied ? <Check size={16} /> : <Copy size={16} />}{copied ? 'Copied' : 'Copy link'}</button>
            <button type="button" onClick={onClose} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">Done</button>
          </div>
        </div>}
      </section>
    </div>
  );
}

function SubmissionDetails({ submissionId, onClose }) {
  const [submission, setSubmission] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    axios.get(`/api/lead-forms/submissions/${encodeURIComponent(submissionId)}`).then(response => setSubmission(response.data))
      .catch(requestError => setError(requestError.response?.data?.detail || 'This submission could not be opened.'))
      .finally(() => setLoading(false));
  }, [submissionId]);

  const answers = Object.entries(submission?.answers || {}).filter(([, value]) => value !== '' && value !== null && value !== undefined && value !== false);

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/55 p-4" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="submission-details-title" className="max-h-[90vh] w-full max-w-3xl overflow-hidden rounded-2xl bg-white shadow-2xl">
        <header className="flex items-start justify-between gap-4 border-b border-slate-200 p-5">
          <div>
            <h2 id="submission-details-title" className="text-lg font-bold text-slate-900">Client form details</h2>
            {submission && <p className="mt-1 text-sm text-slate-600">{submission.leadName} · {submission.formTitle}</p>}
          </div>
          <button type="button" onClick={onClose} aria-label="Close submission details" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X size={18} /></button>
        </header>
        <div className="max-h-[calc(90vh-80px)] overflow-y-auto p-5">
          {loading && <p className="text-sm text-slate-500" role="status">Loading saved form…</p>}
          {error && <p className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800" role="alert">{error}</p>}
          {!loading && submission && <>
            <p className="mb-4 text-xs text-slate-500">Status: {statusLabel(submission.status)} · Last saved: {formatDate(submission.updatedAt)}</p>
            {answers.length ? <dl className="divide-y divide-slate-100 rounded-xl border border-slate-200">
              {answers.map(([name, value]) => <div key={name} className="grid gap-1 px-4 py-3 sm:grid-cols-[minmax(0,0.7fr)_minmax(0,1.3fr)] sm:gap-5">
                <dt className="text-xs font-semibold text-slate-500">{answerLabel(name)}</dt>
                <dd className="whitespace-pre-wrap break-words text-sm text-slate-800">{typeof value === 'boolean' ? value ? 'Yes' : 'No' : String(value)}</dd>
              </div>)}
            </dl> : <p className="rounded-lg bg-slate-50 p-4 text-sm text-slate-600">The client has not saved any answers yet.</p>}
          </>}
        </div>
      </section>
    </div>
  );
}

export default function ImpForms() {
  const { hasPermission } = useAuth();
  const canShareForms = hasPermission('leads', 'entry') && hasPermission('leads', 'list');
  const canViewSubmissions = hasPermission('leads', 'list');
  const [shareForm, setShareForm] = useState(null);
  const [submissions, setSubmissions] = useState([]);
  const [submissionsLoading, setSubmissionsLoading] = useState(true);
  const [submissionsError, setSubmissionsError] = useState('');
  const [selectedSubmission, setSelectedSubmission] = useState('');
  const [revokingId, setRevokingId] = useState('');
  const formsPagination = useClientPagination(AVAILABLE_FORMS, 10);
  const submissionsPagination = useClientPagination(submissions, 10);

  const loadSubmissions = useCallback(async () => {
    setSubmissionsLoading(true);
    setSubmissionsError('');
    try {
      const { data } = await axios.get('/api/lead-forms/submissions');
      setSubmissions(Array.isArray(data) ? data : []);
    } catch (error) {
      setSubmissionsError(error.response?.status === 403 ? 'Your CRM role does not have access to client form records.' : error.response?.data?.detail || 'Client form records could not be loaded.');
    } finally {
      setSubmissionsLoading(false);
    }
  }, []);

  useEffect(() => { loadSubmissions(); }, [loadSubmissions]);

  const revokeShare = async submission => {
    if (!window.confirm(`Revoke the active ${submission.formTitle} link for ${submission.leadName}? Saved answers will remain in the CRM.`)) return;
    setRevokingId(submission.id);
    try {
      await axios.patch(`/api/lead-forms/shares/${encodeURIComponent(submission.id)}/revoke`);
      await loadSubmissions();
    } catch (error) {
      window.alert(error.response?.data?.detail || 'The share link could not be revoked.');
    } finally {
      setRevokingId('');
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-100 text-sky-800"><FileText size={24} aria-hidden="true" /></span>
          <div>
            <h1 className="text-2xl font-bold text-slate-900">IMP FORMS</h1>
            <p className="mt-1 text-sm text-slate-500">Important immigration forms and working copies.</p>
          </div>
        </div>
        {canViewSubmissions && <Link to="/imp-forms/replies" className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-sky-300 bg-sky-50 px-4 py-2 text-sm font-semibold text-sky-900 transition hover:bg-sky-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 focus-visible:ring-offset-2"><Inbox size={17} aria-hidden="true" /> Form Replies</Link>}
      </header>

      <section aria-labelledby="available-immigration-forms" className="space-y-3">
        <h2 id="available-immigration-forms" className="text-lg font-semibold text-slate-800">Available forms</h2>
        {formsPagination.pageItems.map(form => (
          <article key={form.formType} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-4">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700"><FileText size={22} aria-hidden="true" /></span>
                <div>
                  <p className="text-xs font-bold uppercase tracking-wide text-sky-700">{form.label}</p>
                  <h3 className="mt-1 text-base font-semibold text-slate-900">{form.title}</h3>
                  <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">{form.description}</p>
                </div>
              </div>
              <div className="flex shrink-0 flex-wrap gap-2 sm:justify-end">
                <Link to={`/imp-forms/${form.formType}`} className="inline-flex min-h-10 items-center justify-center rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-sky-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 focus-visible:ring-offset-2">Open {form.label}</Link>
                {canShareForms && <button type="button" onClick={() => setShareForm(form)} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-sky-300 bg-sky-50 px-4 py-2 text-sm font-semibold text-sky-900 transition hover:bg-sky-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 focus-visible:ring-offset-2"><Link2 size={16} aria-hidden="true" /> Share with client</button>}
                <a href={form.officialPdf} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-10 items-center gap-2 justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 focus-visible:ring-offset-2">Official PDF <ExternalLink size={15} aria-hidden="true" /></a>
              </div>
            </div>
          </article>
        ))}
        <PaginationControls {...formsPagination} onPageChange={formsPagination.setPage} />
      </section>

      {canViewSubmissions && <section aria-labelledby="client-form-activity" className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="client-form-activity" className="text-lg font-semibold text-slate-800">Client form activity</h2>
            <p className="mt-1 text-sm text-slate-500">Saved records are kept in the CRM. Active links can be revoked without deleting client answers.</p>
          </div>
          <button type="button" onClick={loadSubmissions} disabled={submissionsLoading} className="text-sm font-semibold text-sky-800 hover:underline disabled:opacity-50">{submissionsLoading ? 'Refreshing…' : 'Refresh'}</button>
        </div>
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          {submissionsLoading && <div className="flex items-center gap-2 p-5 text-sm text-slate-500" role="status"><LoaderCircle size={16} className="animate-spin" /> Loading client forms…</div>}
          {!submissionsLoading && submissionsError && <p className="p-5 text-sm text-rose-800" role="alert">{submissionsError}</p>}
          {!submissionsLoading && !submissionsError && !submissions.length && <p className="p-5 text-sm text-slate-500">No shared forms yet.</p>}
          {!submissionsLoading && submissions.length > 0 && <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-4 py-3 font-semibold">Client</th><th className="px-4 py-3 font-semibold">Form</th><th className="px-4 py-3 font-semibold">Status</th><th className="px-4 py-3 font-semibold">Updated</th><th className="px-4 py-3 font-semibold">Actions</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {submissionsPagination.pageItems.map(item => <tr key={item.id}>
                  <td className="px-4 py-3 font-medium text-slate-800">{item.leadName}{item.leadCode && <span className="ml-2 text-xs font-normal text-slate-500">{item.leadCode}</span>}</td>
                  <td className="px-4 py-3 text-slate-700">{item.formTitle}</td>
                  <td className="px-4 py-3"><span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${item.status === 'completed' ? 'bg-emerald-100 text-emerald-800' : item.status === 'open' ? 'bg-sky-100 text-sky-800' : 'bg-slate-100 text-slate-600'}`}>
                    {item.status === 'open' ? <Clock3 size={13} aria-hidden="true" /> : <Check size={13} aria-hidden="true" />}{statusLabel(item.status)}
                  </span></td>
                  <td className="px-4 py-3 text-xs text-slate-600">{formatDate(item.updatedAt)}</td>
                  <td className="px-4 py-3"><div className="flex items-center gap-2">
                    {item.answersUnavailable && <span className="text-xs font-medium text-rose-700" title="This legacy record cannot be decrypted with the current form-storage key.">Saved answers unavailable</span>}
                    {!item.answersUnavailable && Number(item.answerCount) > 0 && <Link to={`/imp-forms/replies/${encodeURIComponent(item.id)}`} className="inline-flex items-center gap-1 text-xs font-semibold text-sky-800 hover:underline"><Eye size={14} aria-hidden="true" /> Filled form</Link>}
                    {!item.answersUnavailable && Number(item.answerCount) === 0 && <button type="button" onClick={() => setSelectedSubmission(item.id)} className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:underline"><Eye size={14} aria-hidden="true" /> View status</button>}
                    {item.status === 'open' && <button type="button" onClick={() => revokeShare(item)} disabled={revokingId === item.id} className="text-xs font-semibold text-rose-700 hover:underline disabled:opacity-50">{revokingId === item.id ? 'Revoking…' : 'Revoke link'}</button>}
                  </div></td>
                </tr>)}
              </tbody>
            </table>
          </div>}
          {!submissionsLoading && !submissionsError && submissions.length > 0 && <PaginationControls {...submissionsPagination} onPageChange={submissionsPagination.setPage} loading={submissionsLoading} />}
        </div>
        {submissions.some(item => item.answersUnavailable) && <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-950">One or more older saved records cannot be opened because their original encryption key is unavailable. Other form activity remains accessible.</p>}
      </section>}

      <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-950">
        Use the Department’s official PDF for final signing and lodgement. A client-shared form is a CRM working copy and is not submitted to Home Affairs.
      </p>

      {shareForm && <ShareFormDialog form={shareForm} onClose={() => setShareForm(null)} onCreated={loadSubmissions} />}
      {selectedSubmission && <SubmissionDetails submissionId={selectedSubmission} onClose={() => setSelectedSubmission('')} />}
    </div>
  );
}

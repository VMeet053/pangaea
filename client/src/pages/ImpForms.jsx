import { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, FileText, Inbox, Link2, LoaderCircle, Mail, ShieldCheck, X } from 'lucide-react';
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
function ShareFormDialog({ form, onClose }) {
  const [clients, setClients] = useState([]);
  const [selectedClientId, setSelectedClientId] = useState('');
  const [loadingClients, setLoadingClients] = useState(true);
  const [clientsError, setClientsError] = useState('');
  const [clientName, setClientName] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const [shareUrl, setShareUrl] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [emailSent, setEmailSent] = useState(null);
  const [emailRecipient, setEmailRecipient] = useState('');
  const [emailMessage, setEmailMessage] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    axios.get('/api/leads?view=email-lookup')
      .then(({ data }) => {
        if (active) setClients((Array.isArray(data) ? data : data?.leads || []).filter(client => !client.isDeleted));
      })
      .catch(requestError => {
        if (active) setClientsError(requestError.response?.status === 403
          ? 'Your role needs Leads list access to load saved clients. You can still enter the name and email manually.'
          : requestError.response?.data?.detail || 'Saved clients could not be loaded. You can still enter the name and email manually.');
      })
      .finally(() => { if (active) setLoadingClients(false); });
    return () => { active = false; };
  }, []);

  const selectClient = clientId => {
    setSelectedClientId(clientId);
    const client = clients.find(item => item._id === clientId);
    if (!client) {
      setClientName('');
      setClientEmail('');
      return;
    }
    const preferredEmail = client.emailAddresses?.find(item => item.isPreferred)?.emailAddress;
    setClientName(client.fullName || [client.firstName, client.lastName].filter(Boolean).join(' '));
    setClientEmail(preferredEmail || client.email || client.emailAddresses?.[0]?.emailAddress || '');
  };

  const createLink = async event => {
    event.preventDefault();
    if (!clientName.trim() || !clientEmail.trim()) return;
    setCreating(true);
    setError('');
    try {
      const { data } = await axios.post('/api/imp-forms/signings', { clientName: clientName.trim(), clientEmail: clientEmail.trim(), formType: form.formType });
      const link = data.shareUrl || `${window.location.origin}/shared/forms#${data.token}`;
      setShareUrl(link);
      setExpiresAt(data.expiresAt);
      setEmailSent(data.emailSent === true);
      setEmailRecipient(data.emailRecipient || clientEmail.trim());
      setEmailMessage(data.emailSent === false ? data.emailMessage || 'The form link was created, but the email could not be sent.' : '');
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
            <p className="mt-1 text-sm leading-5 text-slate-600">The client receives a private link to complete and sign this form. It expires after 30 days.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close share dialog" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X size={18} /></button>
        </div>

        {!shareUrl ? <form onSubmit={createLink} className="mt-5 space-y-4">
          <label className="block space-y-1.5"><span className="text-sm font-medium text-slate-700">Choose a client from Leads</span><select value={selectedClientId} onChange={event => selectClient(event.target.value)} disabled={loadingClients} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-sky-600 focus:ring-2 focus:ring-sky-100 disabled:bg-slate-50"><option value="">{loadingClients ? 'Loading clients…' : clients.length ? 'Select a client' : 'No saved clients found'}</option>{clients.map(client => <option key={client._id} value={client._id}>{client.fullName || [client.firstName, client.lastName].filter(Boolean).join(' ') || 'Unnamed client'}{client.leadCode ? ` · ${client.leadCode}` : ''}</option>)}</select></label>
          {clientsError && <p className="text-xs text-amber-800" role="status">{clientsError}</p>}
          <label className="block space-y-1.5"><span className="text-sm font-medium text-slate-700">Client full name</span><input value={clientName} onChange={event => setClientName(event.target.value)} required maxLength={120} autoComplete="name" className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-sky-600 focus:ring-2 focus:ring-sky-100" /></label>
          <label className="block space-y-1.5"><span className="text-sm font-medium text-slate-700">Client email</span><input type="email" value={clientEmail} onChange={event => setClientEmail(event.target.value)} required maxLength={254} autoComplete="email" className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-sky-600 focus:ring-2 focus:ring-sky-100" /></label>
          <p className="text-xs text-slate-500">This signing record is stored in IMP Forms and is not linked to a Leads record.</p>
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs leading-5 text-amber-950">
            Creating a new link for this email and form revokes its previous unsigned link. The client can review the filled PDF, sign securely, and receive a final PDF after the Pangaea countersignature.
          </div>
          {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800" role="alert">{error}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">Cancel</button>
            <button type="submit" disabled={!clientName.trim() || !clientEmail.trim() || creating} className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800 disabled:cursor-not-allowed disabled:opacity-50">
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

export default function ImpForms() {
  const { hasPermission } = useAuth();
  const canShareForms = hasPermission('imp_forms', 'entry');
  const canViewSubmissions = hasPermission('imp_forms', 'list');
  const [shareForm, setShareForm] = useState(null);
  const formsPagination = useClientPagination(AVAILABLE_FORMS, 10);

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

      <section aria-labelledby="available-immigration-forms" className="space-y-4">
        <h2 id="available-immigration-forms" className="text-lg font-semibold text-slate-800">Available forms</h2>
        <div className="grid auto-rows-fr gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {formsPagination.pageItems.map(form => (
            <article key={form.formType} className="flex h-full flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-slate-300 hover:shadow-md sm:p-6">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100 text-slate-700"><FileText size={22} aria-hidden="true" /></span>
              <p className="mt-4 text-xs font-bold uppercase tracking-wide text-sky-700">{form.label}</p>
              <h3 className="mt-1 text-base font-semibold leading-6 text-slate-900">{form.title}</h3>
              <p className="mt-2 text-sm leading-6 text-slate-600">{form.description}</p>
              <div className="mt-auto flex flex-col gap-2 pt-5">
                <Link to={`/imp-forms/${form.formType}`} className="inline-flex min-h-10 items-center justify-center rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-sky-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 focus-visible:ring-offset-2">Open {form.label}</Link>
                {canShareForms && <button type="button" onClick={() => setShareForm(form)} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-sky-300 bg-sky-50 px-4 py-2 text-sm font-semibold text-sky-900 transition hover:bg-sky-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 focus-visible:ring-offset-2"><Link2 size={16} aria-hidden="true" /> Share with client</button>}
                <a href={form.officialPdf} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-10 items-center gap-2 justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 focus-visible:ring-offset-2">Official PDF <ExternalLink size={15} aria-hidden="true" /></a>
              </div>
            </article>
          ))}
        </div>
        <PaginationControls {...formsPagination} onPageChange={formsPagination.setPage} />
      </section>

      <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-950">
        Use the Department’s official PDF for final signing and lodgement. A client-shared form is a CRM working copy and is not submitted to Home Affairs.
      </p>

      {shareForm && <ShareFormDialog form={shareForm} onClose={() => setShareForm(null)} />}
    </div>
  );
}

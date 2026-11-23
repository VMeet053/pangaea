import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, Clock3, ExternalLink, FileText, LoaderCircle, ShieldCheck, UserRoundX } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import axios from 'axios';
import { useAuth } from '../lib/AuthContext';

const formatDate = value => value ? new Date(value).toLocaleString() : '—';
const labels = {
  firstName: 'First name', lastName: 'Last name', email: 'Email', phoneCode: 'Phone country code', phoneNumber: 'Phone number',
  gender: 'Gender', dateOfBirth: 'Date of birth', maritalStatus: 'Marital status', passportNumber: 'Passport number',
  countryOfPassport: 'Passport country', passportIssueDate: 'Passport issue date', passportExpiryDate: 'Passport expiry date',
  passportIssuePlace: 'Passport issue place', placeOfBirth: 'Place of birth', currentVisaType: 'Current visa type',
  visaExpiryDate: 'Visa expiry date', preferredVisa: 'Visa or service interested in', visaRejected: 'Visa refused before',
  visaRejectedCountries: 'Visa refusal countries', travelledCountries: 'Countries travelled to', addressLine1: 'Address',
  addressLine2: 'Address line 2', city: 'City', state: 'State / province', zipcode: 'Postcode', country: 'Country',
  notes: 'Additional details', consentContact: 'Agreed to be contacted',
};

function detailStatus(submission) {
  if (submission.status === 'accepted') return ['Accepted into Leads', 'bg-emerald-100 text-emerald-800', CheckCircle2];
  if (submission.status === 'rejected') return ['Rejected', 'bg-rose-100 text-rose-800', UserRoundX];
  if (submission.status === 'processing') return ['Processing', 'bg-sky-100 text-sky-800', LoaderCircle];
  return ['Awaiting review', 'bg-amber-100 text-amber-800', Clock3];
}

export default function ClientLeadReview() {
  const { submissionId } = useParams();
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const canAccept = hasPermission('leads', 'entry');
  const canReject = hasPermission('leads', 'edit');
  const [submission, setSubmission] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const loadSubmission = useCallback(async () => {
    setLoading(true);
    setError('');
    try { const { data } = await axios.get(`/api/client-leads/submissions/${encodeURIComponent(submissionId)}`); setSubmission(data); }
    catch (requestError) { setError(requestError.response?.data?.detail || 'This client lead could not be opened.'); }
    finally { setLoading(false); }
  }, [submissionId]);

  useEffect(() => { loadSubmission(); }, [loadSubmission]);

  const accept = async () => {
    if (!window.confirm('Accept these verified details and create a new CRM Lead with the uploaded documents?')) return;
    setBusy(true);
    setError('');
    try {
      const { data } = await axios.post(`/api/client-leads/submissions/${encodeURIComponent(submissionId)}/accept`);
      navigate(`/leads/${encodeURIComponent(data.leadId)}`);
    } catch (requestError) { setError(requestError.response?.data?.detail || 'This client lead could not be accepted.'); await loadSubmission(); }
    finally { setBusy(false); }
  };

  const reject = async () => {
    const reason = window.prompt('Enter a reason for rejecting this client submission:');
    if (reason === null) return;
    if (reason.trim().length < 2) { setError('Please enter a short reason before rejecting this submission.'); return; }
    setBusy(true);
    setError('');
    try { await axios.patch(`/api/client-leads/submissions/${encodeURIComponent(submissionId)}/reject`, { reason: reason.trim() }); await loadSubmission(); }
    catch (requestError) { setError(requestError.response?.data?.detail || 'This submission could not be rejected.'); }
    finally { setBusy(false); }
  };

  const [statusLabel, statusStyle, StatusIcon] = submission ? detailStatus(submission) : [];

  return (
    <main className="mx-auto max-w-5xl space-y-5">
      <Link to="/client-leads" className="inline-flex items-center gap-2 text-sm font-semibold text-sky-800 hover:underline"><ArrowLeft size={16} aria-hidden="true" /> Back to Client Leads</Link>
      {loading && <div className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white p-8 text-sm text-slate-500" role="status"><LoaderCircle size={17} className="animate-spin" /> Loading client submission…</div>}
      {!loading && error && <p className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800" role="alert">{error}</p>}
      {!loading && submission && <>
        <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div><p className="text-xs font-bold uppercase tracking-wide text-sky-800">Client lead · {submission.branchName}</p><h1 className="mt-1 text-2xl font-bold text-slate-900">{submission.clientName}</h1><p className="mt-1 text-sm text-slate-500">Submitted {formatDate(submission.submittedAt)}</p></div>
          <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold ${statusStyle}`}><StatusIcon size={14} aria-hidden="true" />{statusLabel}</span>
        </header>

        {error && <p className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800" role="alert">{error}</p>}
        {submission.status === 'rejected' && <p className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900"><strong>Rejection reason:</strong> {submission.rejectionReason || 'Not provided.'}</p>}
        {submission.status === 'accepted' && submission.leadId && <p className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">This client submission has been added to Leads. <Link to={`/leads/${encodeURIComponent(submission.leadId)}`} className="inline-flex items-center gap-1 font-semibold underline">Open lead <ExternalLink size={14} aria-hidden="true" /></Link></p>}

        <section aria-labelledby="client-intake-details" className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-200 px-5 py-4"><h2 id="client-intake-details" className="font-semibold text-slate-900">Client information</h2><p className="mt-1 text-xs text-slate-500">Review these fields before accepting the submission.</p></div>
          <dl className="grid gap-px bg-slate-100 sm:grid-cols-2">{Object.entries(labels).filter(([key]) => submission.answers?.[key] !== '' && submission.answers?.[key] !== undefined && submission.answers?.[key] !== null).map(([key, label]) => <div key={key} className="min-w-0 bg-white px-5 py-3"><dt className="text-xs font-semibold text-slate-500">{label}</dt><dd className="mt-1 break-words whitespace-pre-wrap text-sm text-slate-900">{key === 'consentContact' ? submission.answers[key] ? 'Yes' : 'No' : submission.answers[key]}</dd></div>)}</dl>
        </section>

        <section aria-labelledby="client-intake-documents" className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-200 px-5 py-4"><h2 id="client-intake-documents" className="font-semibold text-slate-900">Client documents ({submission.documents?.length || 0})</h2><p className="mt-1 text-xs text-slate-500">Files are private and can only be opened by CRM users in this branch scope.</p></div>
          {submission.documents?.length ? <ul className="divide-y divide-slate-100">{submission.documents.map(document => <li key={document.index} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3"><div className="flex min-w-0 items-center gap-3"><FileText size={18} className="shrink-0 text-sky-700" aria-hidden="true" /><div className="min-w-0"><p className="truncate text-sm font-medium text-slate-800">{document.name}</p><p className="text-xs text-slate-500">{document.category} · {Math.max(1, Math.round(document.size / 1024))} KB</p></div></div><a href={`/api/client-leads/submissions/${encodeURIComponent(submission.id)}/documents/${document.index}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-sm font-semibold text-sky-800 hover:underline">Open document <ExternalLink size={14} aria-hidden="true" /></a></li>)}</ul> : <p className="p-5 text-sm text-slate-500">No documents were attached.</p>}
        </section>

        {submission.status === 'submitted' && <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-5">
          <div className="flex items-start gap-2 text-sm leading-5 text-amber-950"><ShieldCheck size={18} className="mt-0.5 shrink-0" aria-hidden="true" /><p>Check the client information and documents. Accept creates the CRM lead and copies uploaded files to its Documents tab.</p></div>
          <div className="flex gap-2">{canReject && <button type="button" onClick={reject} disabled={busy} className="rounded-lg border border-rose-300 bg-white px-4 py-2 text-sm font-semibold text-rose-800 hover:bg-rose-50 disabled:opacity-50">Reject</button>}{canAccept && <button type="button" onClick={accept} disabled={busy} className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50">{busy && <LoaderCircle size={16} className="animate-spin" />}Accept into Leads</button>}</div>
        </section>}
      </>}
    </main>
  );
}

import { useEffect, useState } from 'react';
import { FileText, ShieldCheck } from 'lucide-react';
import axios from 'axios';
import Form1002 from './Form1002';
import Form1006 from './Form1006';
import AdditionalImmigrationForm from './AdditionalImmigrationForm';
import DownloadOfficialFormPdf from '../components/DownloadOfficialFormPdf';
import { SignaturePad } from '../components/ManualAgreementSignatureModal';

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{40,64}$/;
const PRIMARY_SIGNER_LABELS = {
  '1002': 'main applicant',
  '1006': 'main applicant',
  '1023': 'applicant',
  '1229': 'parent / person with parental responsibility 1',
  '40': 'sponsor',
  '80': 'applicant',
  '888': 'person making the statement',
  '956a': 'person making or withdrawing the appointment',
};

export default function SharedClientForm() {
  const [token, setToken] = useState('');
  const [formData, setFormData] = useState(null);
  const [completed, setCompleted] = useState(false);
  const [signing, setSigning] = useState(false);
  const [completedAnswers, setCompletedAnswers] = useState({});
  const [signerName, setSignerName] = useState('');
  const [signature, setSignature] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [signatureError, setSignatureError] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const accessToken = window.location.hash.slice(1).trim();
    if (!TOKEN_PATTERN.test(accessToken)) {
      setError('This form link is invalid, expired or no longer available. Ask your representative for a new link.');
      setLoading(false);
      return;
    }

    setToken(accessToken);
    axios.get('/api/imp-forms/signings/public', {
      headers: { Authorization: `Bearer ${accessToken}` },
    }).then(response => {
      setFormData(response.data);
      setSignerName(response.data.clientName || '');
    }).catch(requestError => {
      setError(requestError.response?.status === 503
        ? 'Secure form storage is temporarily unavailable. Please contact your representative before entering sensitive information.'
        : 'This form link is expired, already submitted or no longer available. Ask your representative for a new link.');
    }).finally(() => setLoading(false));
  }, []);

  const handleComplete = answers => {
    setCompletedAnswers(answers || {});
    setSigning(true);
  };

  const submitSignature = async event => {
    event.preventDefault();
    setSignatureError('');
    setSubmitting(true);
    try {
      await axios.put(`/api/imp-forms/signings/public/${formData.formType}`, {
        answers: completedAnswers,
        complete: true,
        clientName: signerName.trim(),
        clientSignature: signature,
        clientConfirmed: confirmed,
      }, { headers: { Authorization: `Bearer ${token}` } });
      setCompleted(true);
      window.history.replaceState(null, '', window.location.pathname);
    } catch (requestError) {
      setSignatureError(requestError.response?.data?.detail || 'Your signature could not be saved. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="h-dvh overflow-y-auto overscroll-y-contain bg-slate-50 px-4 py-8 sm:px-6">
      <div className="mx-auto max-w-6xl">
        <header className="mb-7 flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-sky-100 text-sky-800">
            <FileText size={22} aria-hidden="true" />
          </span>
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-sky-800">Pangaea Pathways</p>
            <h1 className="text-lg font-semibold text-slate-900">Secure client form</h1>
          </div>
          <span className="ml-auto hidden items-center gap-1.5 text-xs font-medium text-slate-500 sm:flex">
            <ShieldCheck size={16} aria-hidden="true" /> Private form link
          </span>
        </header>

        {loading && <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600" role="status">Opening your form securely…</div>}
        {!loading && error && <section className="rounded-2xl border border-amber-200 bg-white p-6 shadow-sm" role="alert">
          <h2 className="font-semibold text-slate-900">Form link unavailable</h2>
          <p className="mt-2 text-sm leading-6 text-slate-600">{error}</p>
        </section>}
        {!loading && formData && !completed && <p className="mb-3 text-xs text-slate-500">This private link expires {new Date(formData.expiresAt).toLocaleString()}.</p>}
        {!loading && formData && !completed && (formData.formType === '1006'
          ? <Form1006 shareToken={token} initialAnswers={formData.answers || {}} onComplete={handleComplete} />
          : formData.formType === '1002'
            ? <Form1002 shareToken={token} initialAnswers={formData.answers || {}} onComplete={handleComplete} />
            : <AdditionalImmigrationForm formType={formData.formType} shareToken={token} initialAnswers={formData.answers || {}} onComplete={handleComplete} backTo={null} />)}
        {!loading && formData && signing && !completed && <section className="mx-auto max-w-3xl rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
          <p className="text-xs font-bold uppercase tracking-wide text-sky-800">Manual signature</p>
          <h2 className="mt-1 text-xl font-bold text-slate-900">Sign {formData.title}</h2>
          <p className="mt-2 text-sm leading-6 text-slate-600">Your completed form remains above for review. If you change any answers, press the form's submit button again to save them before signing here. Your signature and signing date will be placed in the official PDF's {PRIMARY_SIGNER_LABELS[formData.formType] || 'primary'} signature box. Any other people named in additional signature boxes must sign their own boxes separately.</p>
          <form onSubmit={submitSignature} className="mt-5 space-y-4">
            <label className="block space-y-1.5"><span className="text-sm font-medium text-slate-700">Your full name</span><input required maxLength={120} autoComplete="name" value={signerName} onChange={event => setSignerName(event.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-sky-600 focus:ring-2 focus:ring-sky-100" /></label>
            <SignaturePad label="Client signature" value={signature} onChange={setSignature} />
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-950">
              <label className="flex items-start gap-3"><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} className="mt-1 h-4 w-4 accent-sky-700" /><span>I confirm that I have reviewed the information in this form and that this electronic signature is mine and is intended to confirm my submission to Pangaea Pathways.</span></label>
              <p className="mt-2 pl-7 text-xs">This CRM working copy and signature do not submit or lodge an application with Home Affairs.</p>
            </div>
            {signatureError && <p className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800" role="alert">{signatureError}</p>}
            <div className="flex flex-wrap justify-end gap-2">
              <button type="submit" disabled={!signerName.trim() || !signature || !confirmed || submitting} className="rounded-lg bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">{submitting ? 'Saving signature…' : 'Sign and submit form'}</button>
            </div>
          </form>
        </section>}
        {!loading && completed && <section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6" role="status">
          <h2 className="text-lg font-bold text-emerald-900">Form signed and submitted</h2>
          <p className="mt-2 text-sm leading-6 text-emerald-900">Your signature has been saved securely and added to the {PRIMARY_SIGNER_LABELS[formData.formType] || 'primary'} signature box in the filled official PDF. A Pangaea representative will countersign the signing record. This link is now closed and cannot be used to open other CRM pages.</p>
          <div className="mt-4">
            <DownloadOfficialFormPdf formType={formData.formType} shareToken={token} completed answers={completedAnswers} label="Download client-signed PDF" />
          </div>
        </section>}
      </div>
    </div>
  );
}

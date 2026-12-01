import { useEffect, useState } from 'react';
import { FileText, ShieldCheck } from 'lucide-react';
import axios from 'axios';
import Form1002 from './Form1002';
import Form1006 from './Form1006';
import AdditionalImmigrationForm from './AdditionalImmigrationForm';
import DownloadOfficialFormPdf from '../components/DownloadOfficialFormPdf';
import { SignaturePad } from '../components/ManualAgreementSignatureModal';

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{40,64}$/;

export default function SharedClientForm() {
  const [token, setToken] = useState('');
  const [formData, setFormData] = useState(null);
  const [clientSignature, setClientSignature] = useState('');
  const [clientConfirmed, setClientConfirmed] = useState(false);
  const [signing, setSigning] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [signatureError, setSignatureError] = useState('');

  useEffect(() => {
    const accessToken = window.location.hash.slice(1).trim();
    if (!TOKEN_PATTERN.test(accessToken)) {
      setError('This form link is invalid, expired or no longer available. Ask your representative for a new link.');
      setLoading(false);
      return;
    }

    setToken(accessToken);
    axios.get('/api/lead-forms/public', {
      headers: { Authorization: `Bearer ${accessToken}` },
    }).then(response => {
      setFormData(response.data);
    }).catch(requestError => {
      setError(requestError.response?.status === 503
        ? 'Secure form storage is temporarily unavailable. Please contact your representative before entering sensitive information.'
        : 'This form link is expired, already submitted or no longer available. Ask your representative for a new link.');
    }).finally(() => setLoading(false));
  }, []);

  const handleComplete = answers => {
    setFormData(current => ({
      ...current,
      status: 'pending_client_signature',
      answers: answers || current?.answers || {},
    }));
  };

  const submitSignature = async event => {
    event.preventDefault();
    setSignatureError('');
    if (!clientSignature || !clientConfirmed) {
      setSignatureError('Add your signature and confirm the declaration to continue.');
      return;
    }
    setSigning(true);
    try {
      const { data } = await axios.post('/api/lead-forms/public/sign', {
        clientSignature,
        clientConfirmed,
      }, { headers: { Authorization: `Bearer ${token}` } });
      setFormData(current => ({ ...current, status: data.status }));
      setClientSignature('');
      setClientConfirmed(false);
    } catch (requestError) {
      setSignatureError(requestError.response?.data?.detail || 'Your signature could not be saved. Please try again.');
    } finally {
      setSigning(false);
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
        {!loading && formData && formData.status === 'open' && <p className="mb-3 text-xs text-slate-500">This private link expires {new Date(formData.expiresAt).toLocaleString()}.</p>}
        {!loading && formData && formData.status === 'open' && (formData.formType === '1006'
          ? <Form1006 shareToken={token} initialAnswers={formData.answers || {}} onComplete={handleComplete} />
          : formData.formType === '1002'
            ? <Form1002 shareToken={token} initialAnswers={formData.answers || {}} onComplete={handleComplete} />
            : <AdditionalImmigrationForm formType={formData.formType} shareToken={token} initialAnswers={formData.answers || {}} onComplete={handleComplete} backTo={null} />)}
        {!loading && formData?.status === 'pending_client_signature' && <form onSubmit={submitSignature} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-sky-700">Client signature</p>
            <h2 className="mt-1 text-xl font-bold text-slate-900">Review and sign {formData.title}</h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">Your answers have been saved securely. Sign below to send the completed form to Pangaea Pathways for countersigning.</p>
          </div>
          <SignaturePad label="Your signature" value={clientSignature} onChange={setClientSignature} />
          <label className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm leading-6 text-slate-700">
            <input type="checkbox" checked={clientConfirmed} onChange={event => setClientConfirmed(event.target.checked)} className="mt-1 h-4 w-4 accent-sky-700" />
            <span>I confirm that I have reviewed these answers and that this is my electronic signature.</span>
          </label>
          {signatureError && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800" role="alert">{signatureError}</p>}
          <button type="submit" disabled={signing || !clientSignature || !clientConfirmed} className="inline-flex min-h-11 items-center justify-center rounded-lg bg-sky-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-sky-800 disabled:cursor-not-allowed disabled:opacity-50">
            {signing ? 'Saving signature…' : 'Sign and send to Pangaea'}
          </button>
        </form>}
        {!loading && formData?.status === 'pending_owner_signature' && <section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6" role="status">
          <h2 className="text-lg font-bold text-emerald-900">Your signature is saved</h2>
          <p className="mt-2 text-sm leading-6 text-emerald-900">Pangaea Pathways will review and countersign the form. You can return to this private link to download the completed copy once both signatures are saved.</p>
        </section>}
        {!loading && formData?.status === 'completed' && <section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6" role="status">
          <h2 className="text-lg font-bold text-emerald-900">{formData.signingComplete ? 'Form signed by both parties' : 'Form already submitted'}</h2>
          <p className="mt-2 text-sm leading-6 text-emerald-900">{formData.signingComplete ? 'The client and Pangaea Pathways signatures have been saved.' : 'Your completed form is saved securely.'}</p>
          <div className="mt-4">
            <DownloadOfficialFormPdf formType={formData.formType} shareToken={token} completed signed={formData.signingComplete} label={formData.signingComplete ? 'Download signed form PDF' : 'Download completed form PDF'} />
          </div>
        </section>}
        {!loading && formData && !['open', 'pending_client_signature', 'pending_owner_signature', 'completed'].includes(formData.status) && <section className="rounded-2xl border border-slate-200 bg-white p-6" role="status">
          <h2 className="font-semibold text-slate-900">This form link is closed</h2>
          <p className="mt-2 text-sm text-slate-600">Ask your representative if you need another link.</p>
        </section>}
      </div>
    </div>
  );
}

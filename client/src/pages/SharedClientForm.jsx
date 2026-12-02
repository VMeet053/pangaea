import { useEffect, useState } from 'react';
import { FileText, ShieldCheck } from 'lucide-react';
import axios from 'axios';
import Form1002 from './Form1002';
import Form1006 from './Form1006';
import AdditionalImmigrationForm from './AdditionalImmigrationForm';
import DownloadOfficialFormPdf from '../components/DownloadOfficialFormPdf';

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{40,64}$/;

export default function SharedClientForm() {
  const [token, setToken] = useState('');
  const [formData, setFormData] = useState(null);
  const [completed, setCompleted] = useState(false);
  const [completedAnswers, setCompletedAnswers] = useState({});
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
    setCompletedAnswers(answers || {});
    setCompleted(true);
    window.history.replaceState(null, '', window.location.pathname);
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
        {!loading && completed && <section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6" role="status">
          <h2 className="text-lg font-bold text-emerald-900">Form submitted</h2>
          <p className="mt-2 text-sm leading-6 text-emerald-900">Your information has been saved securely. This link is now closed and cannot be used to open other CRM pages.</p>
          <div className="mt-4">
            <DownloadOfficialFormPdf formType={formData.formType} shareToken={token} completed answers={completedAnswers} label="Download completed official PDF" />
          </div>
        </section>}
      </div>
    </div>
  );
}

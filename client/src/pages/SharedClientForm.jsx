import { useEffect, useState } from 'react';
import { FileText, ShieldCheck } from 'lucide-react';
import axios from 'axios';
import Form1002 from './Form1002';
import Form1006 from './Form1006';
import AdditionalImmigrationForm from './AdditionalImmigrationForm';
import DownloadOfficialFormPdf from '../components/DownloadOfficialFormPdf';
import { SignaturePad } from '../components/ManualAgreementSignatureModal';

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{40,64}$/;

function getSignatureFields(formData) {
  return Array.isArray(formData?.signatureFields) && formData.signatureFields.length
    ? formData.signatureFields
    : [{ key: 'primary', label: 'Client', required: true, nameFields: [] }];
}

function getSignerName(field, answers, clientName, index, signers = {}, formType = '') {
  const nameWhen = field.nameWhen;
  if (nameWhen) {
    const conditionValue = String(answers?.[nameWhen.field] || '').trim();
    if (nameWhen.equals && conditionValue.toLowerCase() !== String(nameWhen.equals).toLowerCase()) return '';
    if (nameWhen.nonEmpty && !conditionValue) return '';
  }
  const fromAnswers = (field.nameFields || [])
    .map(name => String(answers?.[name] || '').trim())
    .filter(Boolean)
    .join(' ');
  if (fromAnswers) return fromAnswers;
  if (formType === '1006' && /^applicant\d+$/.test(field.key)) {
    const slot = Number(field.key.slice('applicant'.length));
    const ids = [...new Set(Object.keys(answers || {}).map(name => Number(name.match(/^familyMember(\d+)(?:FamilyName|GivenNames)$/)?.[1])).filter(Number.isFinite))].sort((a, b) => a - b);
    const memberId = ids[slot - 2];
    if (memberId) {
      const declaredName = String(answers?.[`applicant${memberId}DeclarationName`] || '').trim();
      if (declaredName) return declaredName;
      const memberName = [answers?.[`familyMember${memberId}GivenNames`], answers?.[`familyMember${memberId}FamilyName`]].map(value => String(value || '').trim()).filter(Boolean).join(' ');
      if (memberName) return memberName;
    }
  }
  if (field.sameNameAs && signers[field.sameNameAs]?.name) return signers[field.sameNameAs].name;
  return index === 0 ? clientName || '' : '';
}

function createSignerDrafts(fields, answers, clientName, formType) {
  const drafts = {};
  fields.forEach((field, index) => {
    drafts[field.key] = { name: '', signature: '', confirmed: false };
    drafts[field.key].name = getSignerName(field, answers, clientName, index, drafts, formType);
  });
  return drafts;
}

export default function SharedClientForm() {
  const [token, setToken] = useState('');
  const [formData, setFormData] = useState(null);
  const [completed, setCompleted] = useState(false);
  const [signing, setSigning] = useState(false);
  const [completedAnswers, setCompletedAnswers] = useState({});
  const [signerDrafts, setSignerDrafts] = useState({});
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
    }).catch(requestError => {
      setError(requestError.response?.status === 503
        ? 'Secure form storage is temporarily unavailable. Please contact your representative before entering sensitive information.'
        : 'This form link is expired, already submitted or no longer available. Ask your representative for a new link.');
    }).finally(() => setLoading(false));
  }, []);

  const handleComplete = answers => {
    const currentAnswers = answers || {};
    setCompletedAnswers(currentAnswers);
    setSignerDrafts(createSignerDrafts(getSignatureFields(formData), currentAnswers, formData?.clientName || '', formData?.formType));
    setSignatureError('');
    setSigning(true);
  };

  const updateSigner = (key, field, value) => setSignerDrafts(current => ({
    ...current,
    [key]: { ...(current[key] || {}), [field]: value },
  }));

  const signatureFields = getSignatureFields(formData);
  const activeSignatureFields = signatureFields.filter(field => {
    const signer = signerDrafts[field.key] || {};
    return field.required || signer.name?.trim() || signer.signature;
  });
  const signaturesReady = activeSignatureFields.length > 0 && activeSignatureFields.every(field => {
    const signer = signerDrafts[field.key] || {};
    return Boolean(signer.name?.trim() && signer.signature && signer.confirmed);
  });

  const submitSignature = async event => {
    event.preventDefault();
    setSignatureError('');
    setSubmitting(true);
    try {
      const submittedSigners = signatureFields.map(field => {
        const signer = signerDrafts[field.key] || {};
        return { key: field.key, name: signer.name || '', signature: signer.signature || null, confirmed: Boolean(signer.confirmed) };
      });
      const primarySigner = signerDrafts[signatureFields[0]?.key] || {};
      await axios.put(`/api/imp-forms/signings/public/${formData.formType}`, {
        answers: completedAnswers,
        complete: true,
        clientName: primarySigner.name?.trim() || '',
        clientSignature: primarySigner.signature || null,
        clientConfirmed: signaturesReady,
        clientSignatures: submittedSigners,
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
          <p className="mt-2 text-sm leading-6 text-slate-600">Your completed form remains above for review. If you change any answers, press the form's submit button again before signing. Each named signer must add their own signature below; each one is placed in its matching box in the official PDF.</p>
          <form onSubmit={submitSignature} className="mt-5 space-y-4">
            <div className="space-y-4">
              {signatureFields.map((field, index) => {
                const signer = signerDrafts[field.key] || { name: '', signature: '', confirmed: false };
                const active = field.required || signer.name.trim() || signer.signature;
                return <section key={field.key} className="rounded-xl border border-slate-200 p-4 sm:p-5">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold text-slate-900">{index + 1}. {field.label}</h3><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${field.required ? 'bg-amber-50 text-amber-800' : 'bg-slate-100 text-slate-600'}`}>{field.required ? 'Required' : 'If included'}</span></div>
                  <label className="mb-4 block space-y-1.5"><span className="text-sm font-medium text-slate-700">Signer full name</span><input required={field.required || Boolean(signer.signature)} maxLength={120} autoComplete="name" value={signer.name} onChange={event => updateSigner(field.key, 'name', event.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-sky-600 focus:ring-2 focus:ring-sky-100" /></label>
                  <SignaturePad label={`${field.label} signature`} value={signer.signature} onChange={value => updateSigner(field.key, 'signature', value)} />
                  {active && <label className="mt-3 flex items-start gap-3 rounded-lg bg-amber-50 p-3 text-sm leading-6 text-amber-950"><input type="checkbox" checked={Boolean(signer.confirmed)} onChange={event => updateSigner(field.key, 'confirmed', event.target.checked)} className="mt-1 h-4 w-4 shrink-0 accent-sky-700" /><span>I confirm this is my signature and I am signing this form.</span></label>}
                </section>;
              })}
            </div>
            <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs leading-5 text-amber-950">This CRM working copy and signature do not submit or lodge an application with Home Affairs.</p>
            {signatureError && <p className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800" role="alert">{signatureError}</p>}
            <div className="flex flex-wrap justify-end gap-2">
              <button type="submit" disabled={!signaturesReady || submitting} className="rounded-lg bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">{submitting ? 'Saving signatures…' : 'Sign and submit form'}</button>
            </div>
          </form>
        </section>}
        {!loading && completed && <section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6" role="status">
          <h2 className="text-lg font-bold text-emerald-900">Form signed and submitted</h2>
          <p className="mt-2 text-sm leading-6 text-emerald-900">Your required signatures have been saved securely and added to their matching boxes in the filled official PDF. A Pangaea representative will countersign the signing record. This link is now closed and cannot be used to open other CRM pages.</p>
          <div className="mt-4">
            <DownloadOfficialFormPdf formType={formData.formType} shareToken={token} completed answers={completedAnswers} label="Download client-signed PDF" />
          </div>
        </section>}
      </div>
    </div>
  );
}

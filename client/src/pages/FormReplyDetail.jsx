import { useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, Clock3, FileText, LoaderCircle, PenLine } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import axios from 'axios';
import Form1002 from './Form1002';
import Form1006 from './Form1006';
import AdditionalImmigrationForm from './AdditionalImmigrationForm';
import DownloadOfficialFormPdf from '../components/DownloadOfficialFormPdf';
import { SignaturePad } from '../components/ManualAgreementSignatureModal';
import { useAuth } from '../lib/AuthContext';

const formatDate = value => value ? new Date(value).toLocaleString() : '-';

export default function FormReplyDetail() {
  const { user, hasPermission } = useAuth();
  const { submissionId } = useParams();
  const [submission, setSubmission] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [signing, setSigning] = useState(false);
  const [signature, setSignature] = useState('');
  const [consultantName, setConsultantName] = useState(user?.name || '');
  const [confirmed, setConfirmed] = useState(false);
  const [signatureError, setSignatureError] = useState('');

  useEffect(() => { if (user?.name) setConsultantName(user.name); }, [user?.name]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    axios.get(`/api/imp-forms/signings/submissions/${encodeURIComponent(submissionId)}`)
      .then(({ data }) => { if (active) setSubmission(data); })
      .catch(requestError => { if (active) setError(requestError.response?.data?.detail || 'This saved form could not be opened.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [submissionId]);

  const submitted = submission?.status === 'completed';
  const canCountersign = hasPermission('imp_forms', 'entry');
  const replyStatus = submission?.status === 'pending_owner' ? 'Client signed · countersign required'
    : submitted ? 'Signed and complete'
      : submission?.status === 'expired' ? 'Link expired'
        : submission?.status === 'revoked' ? 'Link revoked'
          : submission?.status === 'open' ? 'Link active' : 'Draft saved';

  const countersign = async event => {
    event.preventDefault();
    setSigning(true);
    setSignatureError('');
    try {
      await axios.post(`/api/imp-forms/signings/submissions/${encodeURIComponent(submissionId)}/countersign`, {
        consultantSignature: signature,
        consultantName: consultantName.trim(),
        consultantConfirmed: confirmed,
      });
      setSubmission(current => ({ ...current, status: 'completed', consultantSignedAt: new Date().toISOString(), consultantSignerName: consultantName.trim() }));
    } catch (requestError) {
      setSignatureError(requestError.response?.data?.detail || 'The countersignature could not be saved. Please try again.');
    } finally {
      setSigning(false);
    }
  };

  return (
    <main className="mx-auto max-w-6xl space-y-5">
      {(loading || error) && <Link to="/imp-forms/replies" className="inline-flex items-center gap-2 text-sm font-semibold text-sky-800 hover:underline"><ArrowLeft size={16} aria-hidden="true" /> Back to Form Replies</Link>}
      {loading && <div className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white p-8 text-sm text-slate-500" role="status"><LoaderCircle size={17} className="animate-spin" /> Opening saved form.</div>}
      {!loading && error && <section className="rounded-xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-800" role="alert">{error}</section>}
      {!loading && submission && <>
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm print:hidden">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-sky-100 text-sky-800"><FileText size={22} aria-hidden="true" /></span>
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-sky-800">{submission.formTitle}</p>
              <h1 className="mt-1 text-lg font-bold text-slate-900">{submission.clientName || 'Client'}</h1>
              <p className="mt-1 text-xs text-slate-500">{submission.clientEmail}</p>
              <p className="mt-1 text-xs text-slate-500">Last saved {formatDate(submission.updatedAt)}{submission.submittedAt ? ` · Submitted ${formatDate(submission.submittedAt)}` : ''}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <DownloadOfficialFormPdf formType={submission.formType} submissionId={submission.id} label={submitted ? 'Download signed PDF' : submission.status === 'pending_owner' ? 'Download client-signed PDF' : 'Download filled PDF'} />
            <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold ${submission.answersUnavailable ? 'bg-amber-100 text-amber-900' : submitted ? 'bg-emerald-100 text-emerald-800' : submission.status === 'pending_owner' ? 'bg-amber-100 text-amber-900' : 'bg-sky-100 text-sky-800'}`}>
              {submission.answersUnavailable ? 'Saved answers unavailable' : <>{submitted ? <CheckCircle2 size={14} aria-hidden="true" /> : <Clock3 size={14} aria-hidden="true" />}{replyStatus}</>}
            </span>
          </div>
        </section>
        {submission.status === 'pending_owner' && <section className="rounded-2xl border border-amber-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex items-start gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-800"><PenLine size={19} aria-hidden="true" /></span><div><h2 className="font-bold text-slate-900">Client signature received</h2><p className="mt-1 text-sm text-slate-600">{submission.clientSignerName || submission.clientName} signed {formatDate(submission.clientSignedAt)}. Add the authorised Pangaea countersignature to complete this record.</p></div></div>
          {!canCountersign && <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Your IMP Forms role allows viewing this reply but does not include entry permission to countersign.</p>}
          {canCountersign && <>
          <form onSubmit={countersign} className="mt-5 space-y-4">
            <label className="block max-w-xl space-y-1.5"><span className="text-sm font-medium text-slate-700">Pangaea representative name</span><input required maxLength={120} value={consultantName} onChange={event => setConsultantName(event.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-sky-600 focus:ring-2 focus:ring-sky-100" /></label>
            <SignaturePad label="Pangaea representative signature" value={signature} onChange={setSignature} />
            <label className="flex items-start gap-3 text-sm leading-6 text-slate-700"><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} className="mt-1 h-4 w-4 accent-sky-700" /><span>I confirm this countersignature is authorised for Pangaea Pathways.</span></label>
            {signatureError && <p className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800" role="alert">{signatureError}</p>}
            <button type="submit" disabled={!consultantName.trim() || !signature || !confirmed || signing} className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">{signing && <LoaderCircle size={16} className="animate-spin" />}{signing ? 'Saving signature…' : 'Countersign and complete'}</button>
          </form>
          </>}
        </section>}
        {submitted && <section className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm leading-6 text-emerald-950"><p><strong>Client:</strong> {submission.clientSignerName || submission.clientName} · {formatDate(submission.clientSignedAt)}</p><p><strong>Pangaea:</strong> {submission.consultantSignerName || 'Representative'} · {formatDate(submission.consultantSignedAt)}</p><p className="mt-2">The signed PDF includes a signature record appended after the filled form. This CRM copy does not lodge the form with Home Affairs.</p></section>}
        {submission.answersUnavailable && <section className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm leading-6 text-amber-950" role="alert">These saved answers were encrypted with a key that is not configured on this server. Restore the original form-storage key (or configure it as a previous key) to recover and download this reply.</section>}
        {!submission.answersUnavailable && (submission.formType === '1002'
          ? <Form1002 readOnly initialAnswers={submission.answers || {}} backTo="/imp-forms/replies" backLabel="Back to Form Replies" />
          : submission.formType === '1006'
            ? <Form1006 readOnly initialAnswers={submission.answers || {}} backTo="/imp-forms/replies" backLabel="Back to Form Replies" />
            : <AdditionalImmigrationForm formType={submission.formType} readOnly initialAnswers={submission.answers || {}} backTo="/imp-forms/replies" backLabel="Back to Form Replies" />)}
      </>}
    </main>
  );
}

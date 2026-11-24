import { useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, Clock3, FileText, LoaderCircle } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import axios from 'axios';
import Form1002 from './Form1002';
import Form1006 from './Form1006';
import AdditionalImmigrationForm from './AdditionalImmigrationForm';
import DownloadOfficialFormPdf from '../components/DownloadOfficialFormPdf';

const formatDate = value => value ? new Date(value).toLocaleString() : '-';

export default function FormReplyDetail() {
  const { submissionId } = useParams();
  const [submission, setSubmission] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    axios.get(`/api/lead-forms/submissions/${encodeURIComponent(submissionId)}`)
      .then(({ data }) => { if (active) setSubmission(data); })
      .catch(requestError => { if (active) setError(requestError.response?.data?.detail || 'This saved form could not be opened.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [submissionId]);

  const submitted = submission?.status === 'completed';
  const replyStatus = submission?.source === 'staff'
    ? 'Saved by staff'
    : submitted ? 'Submitted'
      : submission?.status === 'expired' ? 'Link expired'
        : submission?.status === 'revoked' ? 'Link revoked' : 'Draft saved';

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
              <h1 className="mt-1 text-lg font-bold text-slate-900">{submission.leadName}{submission.leadCode ? ` · ${submission.leadCode}` : ''}</h1>
              <p className="mt-1 text-xs text-slate-500">Last saved {formatDate(submission.updatedAt)}{submission.submittedAt ? ` · Submitted ${formatDate(submission.submittedAt)}` : ''}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {!submission.answersUnavailable && <DownloadOfficialFormPdf formType={submission.formType} submissionId={submission.id} label="Download filled official PDF" />}
            <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold ${submission.answersUnavailable ? 'bg-amber-100 text-amber-900' : submitted ? 'bg-emerald-100 text-emerald-800' : submission.source === 'staff' ? 'bg-violet-100 text-violet-800' : 'bg-sky-100 text-sky-800'}`}>
              {submission.answersUnavailable ? 'Saved answers unavailable' : <>{submitted ? <CheckCircle2 size={14} aria-hidden="true" /> : <Clock3 size={14} aria-hidden="true" />}{replyStatus}</>}
            </span>
          </div>
        </section>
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

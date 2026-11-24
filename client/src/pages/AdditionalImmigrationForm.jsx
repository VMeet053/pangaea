import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Check, FileText, LoaderCircle, Save, ShieldCheck } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import axios from 'axios';
import { ADDITIONAL_IMMIGRATION_FORMS } from './additionalImmigrationForms';
import DownloadOfficialFormPdf from '../components/DownloadOfficialFormPdf';
import './Form1002.css';

function StaffSaveDialog({ form, answers, onClose, onSaved }) {
  const [leads, setLeads] = useState([]);
  const [selectedLead, setSelectedLead] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    axios.get('/api/leads?scope=all&view=lookup').then(({ data }) => setLeads((data || []).filter(lead => !lead.isDeleted)))
      .catch(requestError => setError(requestError.response?.data?.detail || 'Clients could not be loaded.'))
      .finally(() => setLoading(false));
  }, []);

  const save = async event => {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      await axios.post('/api/lead-forms/submissions', { leadId: selectedLead, formType: form.formType, answers });
      onSaved();
    } catch (requestError) {
      setError(requestError.response?.data?.detail || 'The form could not be saved to CRM.');
    } finally {
      setSaving(false);
    }
  };

  return <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/55 p-4" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <section role="dialog" aria-modal="true" aria-labelledby="save-additional-form-title" className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-2xl sm:p-6">
      <h2 id="save-additional-form-title" className="text-lg font-bold text-slate-900">Save {form.label} to CRM</h2>
      <p className="mt-1 text-sm text-slate-600">Choose the client record that should keep this working copy.</p>
      <form onSubmit={save} className="mt-5 space-y-4">
        <label className="block space-y-1.5"><span className="text-sm font-medium text-slate-700">CRM client</span>
          <select required value={selectedLead} onChange={event => setSelectedLead(event.target.value)} disabled={loading || !leads.length} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800 disabled:bg-slate-50">
            <option value="">{loading ? 'Loading clients.' : leads.length ? 'Select a client' : 'No clients available'}</option>
            {leads.map(lead => <option key={lead._id} value={lead._id}>{lead.fullName || 'Unnamed client'}{lead.leadCode ? ` · ${lead.leadCode}` : ''}</option>)}
          </select>
        </label>
        {error && <p className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800" role="alert">{error}</p>}
        <div className="flex justify-end gap-2"><button type="button" onClick={onClose} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700">Cancel</button>
          <button type="submit" disabled={!selectedLead || saving || loading} className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{saving && <LoaderCircle size={15} className="animate-spin" />}{saving ? 'Saving.' : 'Save to CRM'}</button></div>
      </form>
    </section>
  </div>;
}

export default function AdditionalImmigrationForm({ formType: suppliedFormType, shareToken, initialAnswers = {}, onComplete, readOnly = false, backTo = '/imp-forms', backLabel = 'Back to IMP FORMS' }) {
  const params = useParams();
  const formType = suppliedFormType || params.formType;
  const definition = ADDITIONAL_IMMIGRATION_FORMS[formType];
  const form = useMemo(() => definition ? ({ ...definition, formType }) : null, [definition, formType]);
  const [answers, setAnswers] = useState(() => ({ ...(initialAnswers || {}) }));
  const [savingProgress, setSavingProgress] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [saveDialog, setSaveDialog] = useState(false);
  const [savedMessage, setSavedMessage] = useState('');
  const [formCompleted, setFormCompleted] = useState(false);
  const [error, setError] = useState('');

  if (!form) return <section className="rounded-xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-800" role="alert">This immigration form is not available.</section>;

  const update = (name, value) => {
    setAnswers(previous => ({ ...previous, [name]: value }));
    setSavedMessage('');
  };

  const savePublicProgress = async complete => {
    setError('');
    if (complete) setSubmitting(true);
    else setSavingProgress(true);
    try {
      const currentAnswers = { ...answers };
      const { data } = await axios.put(`/api/lead-forms/public/${formType}`, { answers: currentAnswers, complete }, { headers: { Authorization: `Bearer ${shareToken}` } });
      if (complete) {
        setFormCompleted(true);
        onComplete?.(currentAnswers);
      } else setSavedMessage(`Progress saved ${data.savedAt ? new Date(data.savedAt).toLocaleString() : 'successfully'}.`);
    } catch (requestError) {
      setError(requestError.response?.data?.detail || 'The form could not be saved. Check your connection and try again.');
    } finally {
      setSavingProgress(false);
      setSubmitting(false);
    }
  };

  if (formCompleted) return <section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6" role="status"><h2 className="text-lg font-bold text-emerald-900">{form.label} submitted</h2><p className="mt-2 text-sm leading-6 text-emerald-900">Your answers have been saved securely. This private link is now closed.</p></section>;

  return <div className="mx-auto max-w-6xl space-y-5 pb-10">
    {backTo && <Link to={backTo} className="inline-flex items-center gap-2 text-sm font-semibold text-sky-800 hover:underline print:hidden"><ArrowLeft size={16} aria-hidden="true" /> {backLabel}</Link>}
    <header className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-sky-100 text-sky-800"><FileText size={22} aria-hidden="true" /></span>
      <div className="min-w-0 flex-1"><p className="text-xs font-bold uppercase tracking-wide text-sky-800">Department of Home Affairs · {form.label} · Design date {form.design}</p><h1 className="mt-1 text-xl font-bold text-slate-900">{form.title}</h1><p className="mt-1 text-sm leading-6 text-slate-600">{form.description}</p></div>
      {shareToken && <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500"><ShieldCheck size={15} /> Private link</span>}
    </header>

    <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-950">This is a secure CRM working copy based on the Department form. Use the official PDF for final signing and lodgement; this page does not submit an application to Home Affairs.</div>
    {shareToken && <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-950">Enter the details in English as shown on official documents. You can save progress and return through this private link. Submitting closes the link.</div>}

    <form onSubmit={event => event.preventDefault()} className="space-y-5">
      {form.sections.map((part, partIndex) => <section key={`${part.title}-${partIndex}`} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-200 px-5 py-4 sm:px-6"><h2 className="text-lg font-bold text-slate-900">{part.title}</h2>{part.description && <p className="mt-1 text-sm leading-5 text-slate-600">{part.description}</p>}</div>
        <div className="grid gap-x-5 gap-y-4 p-5 sm:grid-cols-2 sm:p-6">
          {part.fields.map(item => <label key={item.name} className={`block space-y-1.5 ${item.type === 'textarea' ? 'sm:col-span-2' : ''}`}>
            <span className="text-sm font-medium leading-5 text-slate-700">{item.label}</span>
            {item.type === 'textarea'
              ? <textarea name={item.name} rows={4} value={answers[item.name] ?? ''} onChange={event => update(item.name, event.target.value)} disabled={readOnly} className="form1002-control w-full resize-y" />
              : item.type === 'select'
                ? <select name={item.name} value={answers[item.name] ?? ''} onChange={event => update(item.name, event.target.value)} disabled={readOnly} className="form1002-control w-full"><option value="">Select</option>{item.options.map(option => <option key={option} value={option}>{option}</option>)}</select>
                : <input name={item.name} type={item.type || 'text'} value={answers[item.name] ?? ''} onChange={event => update(item.name, event.target.value)} disabled={readOnly} className="form1002-control w-full" />}
          </label>)}
        </div>
      </section>)}
    </form>

    {error && <p className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800" role="alert">{error}</p>}
    {savedMessage && <p className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900" role="status">{savedMessage}</p>}
    <footer className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm print:hidden">
      <p className="max-w-2xl text-xs leading-5 text-slate-500">{readOnly ? `Saved ${form.label} response. Fields are locked; the original answers remain in CRM.` : shareToken ? 'Your answers are stored securely in CRM. Only this form is available from the private link.' : 'This form is a CRM working copy and does not submit an application to Home Affairs.'}</p>
      <div className="flex flex-wrap gap-2">
        {!shareToken && !readOnly && <DownloadOfficialFormPdf formType={formType} answers={answers} label="Download filled PDF" />}
        {!readOnly && !shareToken && <button type="button" onClick={() => setSaveDialog(true)} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-sky-300 bg-sky-50 px-3 py-2 text-sm font-semibold text-sky-900"><Save size={15} /> Save to CRM</button>}
        {!readOnly && shareToken && <>
          <DownloadOfficialFormPdf formType={formType} shareToken={shareToken} answers={answers} label="Download filled PDF" />
          <button type="button" onClick={() => savePublicProgress(false)} disabled={savingProgress || submitting} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-sky-300 bg-white px-3 py-2 text-sm font-semibold text-sky-900 disabled:opacity-50">{savingProgress ? <LoaderCircle size={15} className="animate-spin" /> : <Save size={15} />}{savingProgress ? 'Saving.' : 'Save progress'}</button>
          <button type="button" onClick={() => savePublicProgress(true)} disabled={savingProgress || submitting} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{submitting && <LoaderCircle size={15} className="animate-spin" />}{submitting ? 'Submitting.' : <><Check size={15} /> Submit form</>}</button>
        </>}
      </div>
    </footer>
    {saveDialog && <StaffSaveDialog form={form} answers={answers} onClose={() => setSaveDialog(false)} onSaved={() => { setSaveDialog(false); setSavedMessage(`${form.label} saved to CRM.`); }} />}
  </div>;
}

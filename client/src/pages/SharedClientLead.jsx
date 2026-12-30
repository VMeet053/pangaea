import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, FileText, LoaderCircle, ShieldCheck, Upload, X } from 'lucide-react';
import axios from 'axios';

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{40,64}$/;
const documentCategories = ['Identity', 'Academic', 'English Test', 'Financial', 'Application', 'Visa', 'Other'];
const inputClass = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition focus:border-sky-600 focus:ring-2 focus:ring-sky-100';

function FormField({ label, name, value, onChange, required = false, type = 'text', autoComplete, hint }) {
  return <label className="block space-y-1.5"><span className="text-sm font-medium text-slate-700">{label}{required && <span className="ml-1 text-rose-700" aria-hidden="true">*</span>}</span>
    <input className={inputClass} id={name} name={name} type={type} value={value} onChange={onChange} required={required} autoComplete={autoComplete} />{hint && <span className="block text-xs text-slate-500">{hint}</span>}
  </label>;
}

function FormSelect({ label, name, value, onChange, options, required = false }) {
  return <label className="block space-y-1.5"><span className="text-sm font-medium text-slate-700">{label}</span><select className={inputClass} id={name} name={name} value={value} onChange={onChange} required={required}><option value="">Select</option>{options.map(option => <option key={option} value={option}>{option}</option>)}</select></label>;
}

function errorMessage(error) {
  const detail = error.response?.data?.detail;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) return detail.map(item => item.msg).filter(Boolean).join(' ');
  return 'Your form could not be submitted. Please check your details and try again.';
}

export default function SharedClientLead() {
  const [token, setToken] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');
  const [documents, setDocuments] = useState([]);
  const [documentError, setDocumentError] = useState('');
  const documentSequence = useRef(0);
  const [answers, setAnswers] = useState({
    firstName: '', lastName: '', email: '', phoneCode: '+91', phoneNumber: '', gender: '', dateOfBirth: '', maritalStatus: '',
    passportNumber: '', countryOfPassport: '', passportIssueDate: '', passportExpiryDate: '', passportIssuePlace: '', placeOfBirth: '',
    currentVisaType: '', visaExpiryDate: '', preferredVisa: '', visaRejected: 'No', visaRejectedCountries: '', travelledCountries: '', addressLine1: '', addressLine2: '', city: '', state: '', zipcode: '', country: '', notes: '', consentContact: false,
  });

  useEffect(() => {
    let active = true;
    const accessToken = window.location.hash.slice(1).trim();
    if (!TOKEN_PATTERN.test(accessToken)) {
      setError('This private client form link is invalid. Please ask your representative for a new link.');
      setLoading(false);
      return undefined;
    }
    setToken(accessToken);
    axios.get('/api/client-leads/public', { headers: { Authorization: `Bearer ${accessToken}` } })
      .then(({ data }) => { if (active) setExpiresAt(data.expiresAt); })
      .catch(requestError => { if (active) setError(requestError.response?.data?.detail || 'This private form link is expired or no longer available.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const changeAnswer = event => {
    const { name, value, checked, type } = event.target;
    setAnswers(current => ({ ...current, [name]: type === 'checkbox' ? checked : value }));
  };

  const checkFile = file => {
    if (!file.size) return 'Empty files cannot be uploaded.';
    const allowed = /\.(pdf|doc|docx|jpg|jpeg|png|gif|xlsx|xls)$/i.test(file.name);
    if (!allowed) return 'Use PDF, Word, Excel, JPG, PNG or GIF documents.';
    if (file.size > 10 * 1024 * 1024) return 'Each document must be 10 MB or smaller.';
    return '';
  };

  const addDocuments = (event, category) => {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    const issue = files.map(checkFile).find(Boolean);
    const total = [...documents.map(item => item.file), ...files].reduce((sum, file) => sum + file.size, 0);
    if (issue || documents.length + files.length > 10 || total > 25 * 1024 * 1024) {
      setDocumentError(issue || 'Upload up to 10 documents with a combined size of 25 MB or less.');
      return;
    }
    setDocumentError('');
    const additions = files.map(file => ({ id: ++documentSequence.current, file, category }));
    setDocuments(current => [...current, ...additions]);
  };

  const submit = async event => {
    event.preventDefault();
    setError('');
    if (!documents.some(item => item.category === 'Identity')) { setError('Upload at least one identity or passport document before submitting.'); return; }
    const files = documents.map(item => item.file);
    const total = files.reduce((sum, file) => sum + file.size, 0);
    if (files.length > 10 || total > 25 * 1024 * 1024) { setError('Upload up to 10 documents with a combined size of 25 MB or less.'); return; }
    for (const file of files) { const issue = checkFile(file); if (issue) { setError(`${file.name}: ${issue}`); return; } }

    const payload = new FormData();
    payload.append('answers', JSON.stringify(answers));
    payload.append('categories', JSON.stringify(documents.map(item => item.category)));
    files.forEach(file => payload.append('files', file));
    setSubmitting(true);
    try {
      await axios.post('/api/client-leads/public/submit', payload, { headers: { Authorization: `Bearer ${token}` } });
      setSubmitted(true);
      window.history.replaceState(null, '', window.location.pathname);
    } catch (requestError) { setError(errorMessage(requestError)); }
    finally { setSubmitting(false); }
  };

  return <main className="h-dvh overflow-y-auto overscroll-y-contain bg-slate-50 px-4 py-8 sm:px-6">
    <div className="mx-auto max-w-4xl space-y-5">
      <header className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-sky-100 text-sky-800"><FileText size={22} aria-hidden="true" /></span>
        <div><p className="text-xs font-bold uppercase tracking-wide text-sky-800">Pangaea Pathways</p><h1 className="text-xl font-bold text-slate-900">Client information form</h1></div>
        <span className="ml-auto hidden items-center gap-1.5 text-xs font-semibold text-slate-500 sm:flex"><ShieldCheck size={16} aria-hidden="true" />Private link</span>
      </header>

      {loading && <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500" role="status"><LoaderCircle size={18} className="mx-auto mb-2 animate-spin" />Opening your form securely…</div>}
      {!loading && error && !submitted && <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800" role="alert">{error}</div>}
      {!loading && expiresAt && !submitted && <p className="text-xs text-slate-500">This private link expires {new Date(expiresAt).toLocaleString()}.</p>}
      {!loading && submitted && <section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6" role="status"><CheckCircle2 size={28} className="text-emerald-800" aria-hidden="true" /><h2 className="mt-3 text-lg font-bold text-emerald-950">Details submitted</h2><p className="mt-2 text-sm leading-6 text-emerald-900">Thank you. Your information and documents have been sent securely to Pangaea Pathways for review. This link is now closed.</p></section>}

      {!loading && expiresAt && !submitted && <form onSubmit={submit} className="space-y-5">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <h2 className="text-lg font-semibold text-slate-900">Personal and contact details</h2><p className="mt-1 text-sm text-slate-500">Please enter the details as shown on your official documents.</p>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <FormField label="First name" name="firstName" value={answers.firstName} onChange={changeAnswer} required autoComplete="given-name" />
            <FormField label="Family name" name="lastName" value={answers.lastName} onChange={changeAnswer} required autoComplete="family-name" />
            <FormField label="Email address" name="email" type="email" value={answers.email} onChange={changeAnswer} required autoComplete="email" />
            <div className="grid grid-cols-[110px_minmax(0,1fr)] gap-3"><FormField label="Country code" name="phoneCode" value={answers.phoneCode} onChange={changeAnswer} required autoComplete="tel-country-code" /><FormField label="Phone number" name="phoneNumber" type="tel" value={answers.phoneNumber} onChange={changeAnswer} required autoComplete="tel-national" /></div>
            <FormSelect label="Gender" name="gender" value={answers.gender} onChange={changeAnswer} options={['Male', 'Female', 'Indeterminate / Intersex / Unspecified']} />
            <FormField label="Date of birth" name="dateOfBirth" type="date" value={answers.dateOfBirth} onChange={changeAnswer} />
            <FormSelect label="Marital status" name="maritalStatus" value={answers.maritalStatus} onChange={changeAnswer} options={['Never married', 'Married', 'Engaged', 'De facto', 'Separated', 'Divorced', 'Widowed']} />
            <FormField label="Place of birth" name="placeOfBirth" value={answers.placeOfBirth} onChange={changeAnswer} />
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <h2 className="text-lg font-semibold text-slate-900">Passport and visa details</h2>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <FormField label="Passport number" name="passportNumber" value={answers.passportNumber} onChange={changeAnswer} required />
            <FormField label="Country of passport" name="countryOfPassport" value={answers.countryOfPassport} onChange={changeAnswer} required />
            <FormField label="Passport issue date" name="passportIssueDate" type="date" value={answers.passportIssueDate} onChange={changeAnswer} />
            <FormField label="Passport expiry date" name="passportExpiryDate" type="date" value={answers.passportExpiryDate} onChange={changeAnswer} required />
            <FormField label="Place of issue" name="passportIssuePlace" value={answers.passportIssuePlace} onChange={changeAnswer} />
            <FormField label="Current visa type (if applicable)" name="currentVisaType" value={answers.currentVisaType} onChange={changeAnswer} />
            <FormField label="Current visa expiry date (if applicable)" name="visaExpiryDate" type="date" value={answers.visaExpiryDate} onChange={changeAnswer} />
            <FormField label="Visa or service you are interested in" name="preferredVisa" value={answers.preferredVisa} onChange={changeAnswer} />
            <FormSelect label="Has a visa ever been refused?" name="visaRejected" value={answers.visaRejected} onChange={changeAnswer} options={['No', 'Yes']} />
            {answers.visaRejected === 'Yes' && <FormField label="Countries where refused (comma separated)" name="visaRejectedCountries" value={answers.visaRejectedCountries} onChange={changeAnswer} />}
            <FormField label="Countries travelled to (comma separated, if applicable)" name="travelledCountries" value={answers.travelledCountries} onChange={changeAnswer} />
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <h2 className="text-lg font-semibold text-slate-900">Current residential address</h2>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <FormField label="Address line 1" name="addressLine1" value={answers.addressLine1} onChange={changeAnswer} required autoComplete="address-line1" />
            <FormField label="Address line 2" name="addressLine2" value={answers.addressLine2} onChange={changeAnswer} autoComplete="address-line2" />
            <FormField label="City / town" name="city" value={answers.city} onChange={changeAnswer} required autoComplete="address-level2" />
            <FormField label="State / province" name="state" value={answers.state} onChange={changeAnswer} autoComplete="address-level1" />
            <FormField label="Postcode" name="zipcode" value={answers.zipcode} onChange={changeAnswer} autoComplete="postal-code" />
            <FormField label="Country" name="country" value={answers.country} onChange={changeAnswer} required autoComplete="country-name" />
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <h2 className="text-lg font-semibold text-slate-900">Documents</h2>
          <p className="mt-1 text-sm leading-5 text-slate-500">Add files under the matching category. At least one identity or passport document is required. Up to 10 files, 10 MB each and 25 MB in total.</p>
          {documentError && <p role="alert" className="mt-3 rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{documentError}</p>}
          <div className="mt-5 grid gap-4 md:grid-cols-2">
            {documentCategories.map(category => {
              const files = documents.filter(item => item.category === category);
              return <div key={category} className="rounded-xl border border-slate-200 bg-slate-50/40 p-4">
                <div className="mb-3 flex items-center justify-between gap-2 border-b border-slate-200 pb-3">
                  <span className="text-xs font-extrabold uppercase tracking-wide text-slate-600">{category} documents{category === 'Identity' && <span className="ml-1 text-rose-700">*</span>}</span>
                  <label className="cursor-pointer rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-sky-700 shadow-sm hover:bg-sky-50 focus-within:ring-2 focus-within:ring-sky-500">
                    <span className="inline-flex items-center gap-1"><Upload size={14} aria-hidden="true" /> Upload</span>
                    <input type="file" multiple accept=".pdf,.doc,.docx,.jpg,.jpeg,.png,.gif,.xlsx,.xls" className="sr-only" aria-label={'Upload ' + category + ' documents'} onChange={event => addDocuments(event, category)} />
                  </label>
                </div>
                {files.length ? <ul className="space-y-2">{files.map(item => <li key={item.id} className="flex items-start gap-2 text-sm">
                  <FileText size={16} className="mt-0.5 shrink-0 text-sky-700" aria-hidden="true" />
                  <span className="min-w-0 flex-1 break-all text-slate-700">{item.file.name}</span>
                  <button type="button" aria-label={'Remove ' + item.file.name} onClick={() => { setDocuments(current => current.filter(doc => doc.id !== item.id)); setDocumentError(''); }} className="inline-flex items-center gap-1 text-xs font-semibold text-rose-700 hover:underline"><X size={14} /> Remove</button>
                </li>)}</ul> : <p className="py-1 text-sm italic text-slate-500">No documents added for this category</p>}
              </div>;
            })}
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <h2 className="text-lg font-semibold text-slate-900">Additional details and consent</h2>
          <label className="mt-4 block space-y-1.5"><span className="text-sm font-medium text-slate-700">Anything else you would like to tell us?</span><textarea name="notes" rows={4} maxLength={2000} value={answers.notes} onChange={changeAnswer} className={inputClass} /></label>
          <label className="mt-4 flex items-start gap-2 text-sm leading-5 text-slate-700"><input type="checkbox" name="consentContact" checked={answers.consentContact} onChange={changeAnswer} required className="mt-0.5 h-4 w-4 accent-sky-700" /><span>I consent to Pangaea Pathways contacting me about this enquiry and using the information and documents I provide to review it.</span></label>
        </section>

        {error && <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800" role="alert">{error}</div>}
        <div className="flex flex-col gap-3 rounded-xl border border-sky-200 bg-sky-50 p-4 sm:flex-row sm:items-center sm:justify-between"><p className="flex items-start gap-2 text-xs leading-5 text-sky-950"><ShieldCheck size={16} className="mt-0.5 shrink-0" aria-hidden="true" />Your details are sent to a private CRM review queue. This does not lodge a visa application. This one-time link closes after submission.</p><button type="submit" disabled={submitting} className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-lg bg-sky-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-sky-800 disabled:opacity-50">{submitting && <LoaderCircle size={17} className="animate-spin" />}{submitting ? 'Submitting securely…' : 'Submit details'}</button></div>
      </form>}
    </div>
  </main>;
}

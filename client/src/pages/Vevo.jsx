import { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { AlertCircle, CheckCircle2, ExternalLink, LoaderCircle, ShieldCheck, Video } from 'lucide-react';
import { useAuth } from '../lib/AuthContext';

const CATEGORY_LABELS = {
  IMMIGRATION_STATUS: 'Immigration status',
  LEGAL_PRACTITIONER: 'Legal practitioner',
  LICENSING_ELIGIBILITY: 'Licensing eligibility',
  MEDICARE_ELIGIBILITY: 'Medicare eligibility',
  REGISTERED_MIGRATION_AGENT: 'Registered migration agent',
  RESIDENCE_STATUS: 'Residence status',
  STUDY_ENTITLEMENTS: 'Study entitlements',
  WORK_ENTITLEMENTS: 'Work entitlements',
};

const INITIAL_FORM = {
  givenName: '',
  familyName: '',
  birthDate: '',
  travelDocumentId: '',
  travelDocumentIssuingCountry: '',
  entitlementCategory: '',
  holderConsent: false,
};

const LIVE_VEVO_URL = 'https://online.immi.gov.au/evo/firstParty?actionType=query';

function localDateValue() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function titleForKey(key) {
  return key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/^./, character => character.toUpperCase());
}

function ResultValue({ name, value }) {
  if (value === null || value === undefined || value === '') {
    return <span className="text-slate-400">—</span>;
  }
  if (name === 'travelDocumentId' && typeof value === 'string') {
    return <span>{`••••${value.slice(-4)}`}</span>;
  }
  if (typeof value === 'boolean') {
    return <span>{value ? 'Yes' : 'No'}</span>;
  }
  if (Array.isArray(value)) {
    if (!value.length) return <span className="text-slate-400">None</span>;
    return (
      <ul className="space-y-2">
        {value.map((item, index) => (
          <li key={`${item?.conditionCode || item?.conditionDescription || 'item'}-${index}`} className="rounded-lg bg-slate-50 px-3 py-2">
            {typeof item === 'object' && item !== null ? (
              <>
                {item.conditionCode && <span className="mr-2 rounded bg-slate-200 px-1.5 py-0.5 font-mono text-xs text-slate-700">{item.conditionCode}</span>}
                <span>{item.conditionDescription || Object.entries(item).map(([key, entry]) => `${titleForKey(key)}: ${entry}`).join(' · ')}</span>
              </>
            ) : String(item)}
          </li>
        ))}
      </ul>
    );
  }
  if (typeof value === 'object') {
    return <span>{JSON.stringify(value)}</span>;
  }
  return <span>{String(value)}</span>;
}

function EntitlementResults({ data, rateLimitRemaining }) {
  const fields = Object.entries(data).filter(([key]) => key !== 'entitlementCategory');
  return (
    <section className="rounded-xl border border-emerald-200 bg-white shadow-sm" aria-labelledby="vevo-result-title">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-emerald-100 bg-emerald-50/70 px-5 py-4">
        <div className="flex items-center gap-3">
          <CheckCircle2 className="h-6 w-6 text-emerald-700" aria-hidden="true" />
          <div>
            <h2 id="vevo-result-title" className="font-semibold text-slate-900">VEVO check complete</h2>
            <p className="text-sm text-slate-600">{CATEGORY_LABELS[data.entitlementCategory] || 'Visa entitlement details'}</p>
          </div>
        </div>
        {rateLimitRemaining !== null && rateLimitRemaining !== undefined && (
          <span className="text-xs text-slate-500">API requests remaining: {rateLimitRemaining}</span>
        )}
      </header>
      <dl className="grid gap-4 p-5 sm:grid-cols-2">
        {fields.map(([key, value]) => (
          <div key={key} className="min-w-0 rounded-lg border border-slate-100 p-3">
            <dt className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">{titleForKey(key)}</dt>
            <dd className="break-words text-sm text-slate-900"><ResultValue name={key} value={value} /></dd>
          </div>
        ))}
      </dl>
      <p className="px-5 pb-5 text-xs text-slate-500">This result reflects the response from Home Affairs at the time of this check.</p>
    </section>
  );
}

function errorMessage(error) {
  const detail = error?.response?.data?.detail;
  return typeof detail === 'string' ? detail : 'The VEVO check could not be completed. Please retry.';
}

export default function Vevo() {
  const { hasPermission } = useAuth();
  const canCheck = hasPermission('vevo', 'entry');
  const [form, setForm] = useState(INITIAL_FORM);
  const [status, setStatus] = useState(null);
  const [statusError, setStatusError] = useState('');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    axios.get('/api/vevo/status')
      .then(response => { if (active) setStatus(response.data); })
      .catch(() => { if (active) setStatusError('VEVO connection status could not be loaded.'); });
    return () => { active = false; };
  }, []);

  const categories = useMemo(() => {
    const configured = status?.categories;
    return Array.isArray(configured)
      ? configured.filter(category => CATEGORY_LABELS[category])
      : Object.keys(CATEGORY_LABELS);
  }, [status]);

  const updateField = event => {
    const { name, value, checked, type } = event.target;
    setForm(current => ({ ...current, [name]: type === 'checkbox' ? checked : value }));
  };

  const submitCheck = async event => {
    event.preventDefault();
    setError('');
    setResult(null);
    setSubmitting(true);
    try {
      const response = await axios.post('/api/vevo/check', form);
      setResult(response.data);
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-sky-100 text-sky-800">
            <Video size={24} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h1 className="text-2xl font-bold text-slate-900">VEVO Visa Entitlements</h1>
            <p className="mt-1 text-sm text-slate-500">Check a visa holder’s current entitlements with the Australian Department of Home Affairs.</p>
          </div>
        </div>
        <a href={LIVE_VEVO_URL} target="_blank" rel="noopener noreferrer" className="inline-flex shrink-0 items-center gap-2 rounded-lg border border-sky-800 bg-white px-4 py-2.5 text-sm font-semibold text-sky-900 hover:bg-sky-50">
          Open official VEVO form <ExternalLink size={16} aria-hidden="true" />
        </a>
      </header>

      <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600 shadow-sm">
        The official form shown in your screenshots asks for document type and reference type. The organisation API check below follows the separate API fields in the attached specification.
      </div>

      <div className="flex items-start gap-3 rounded-xl border border-sky-200 bg-sky-50 p-4 text-sm text-sky-950">
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-sky-800" aria-hidden="true" />
        <p>
          Enter the holder’s details as shown on their travel document. This check sends the details to Home Affairs; the CRM does not save the request or returned visa details. Only check a person’s visa after they have given permission.{' '}
          <a className="inline-flex items-center gap-1 font-medium underline" href="https://immi.homeaffairs.gov.au/visa-conditions-subsite/Pages/vevo-for-organisations.aspx" target="_blank" rel="noreferrer">
            VEVO organisation information <ExternalLink size={13} aria-hidden="true" />
          </a>
        </p>
      </div>

      {statusError && <div role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{statusError}</div>}
      {status && !status.configured && (
        <div role="status" className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
          <p className="font-semibold">Home Affairs credentials are not configured on the server.</p>
          <p className="mt-1">For the live API check, add <code className="rounded bg-amber-100 px-1">VEVO_CLIENT_ID</code> and <code className="rounded bg-amber-100 px-1">VEVO_PFX_BASE64</code> in Vercel Project Settings → Environment Variables for Production. Add <code className="rounded bg-amber-100 px-1">VEVO_PFX_PASSWORD</code> if the certificate is password-protected, then redeploy. For local development, use <code className="rounded bg-amber-100 px-1">VEVO_PFX_PATH</code> in <code className="rounded bg-amber-100 px-1">server/.env</code>.</p>
          <p className="mt-2">These must be the Home Affairs machine-certificate credentials, not an ImmiAccount username/password. Keep the certificate and its password out of the browser, source control, and chat.</p>
        </div>
      )}
      {status && categories.length === 0 && (
        <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">The VEVO entitlement categories on the server are not configured correctly.</div>
      )}

      <form onSubmit={submitCheck} className="space-y-5 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Visa holder details</h2>
          <p className="mt-1 text-sm text-slate-500">Fields marked required are needed for the Home Affairs API request.</p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm font-medium text-slate-700">
            Given name <span className="font-normal text-slate-400">(optional)</span>
            <input name="givenName" value={form.givenName} onChange={updateField} maxLength={100} autoComplete="given-name" className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 font-normal text-slate-900 outline-none focus:border-sky-700 focus:ring-2 focus:ring-sky-100" />
          </label>
          <label className="block text-sm font-medium text-slate-700">
            Family name <span className="text-rose-600">*</span>
            <input name="familyName" value={form.familyName} onChange={updateField} required minLength={1} maxLength={100} autoComplete="family-name" className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 font-normal text-slate-900 outline-none focus:border-sky-700 focus:ring-2 focus:ring-sky-100" />
          </label>
          <label className="block text-sm font-medium text-slate-700">
            Date of birth <span className="text-rose-600">*</span>
            <input type="date" name="birthDate" value={form.birthDate} onChange={updateField} required max={localDateValue()} autoComplete="bday" className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 font-normal text-slate-900 outline-none focus:border-sky-700 focus:ring-2 focus:ring-sky-100" />
          </label>
          <label className="block text-sm font-medium text-slate-700">
            Passport or travel document number <span className="text-rose-600">*</span>
            <input name="travelDocumentId" value={form.travelDocumentId} onChange={updateField} required minLength={1} maxLength={14} autoComplete="off" className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 font-normal text-slate-900 outline-none focus:border-sky-700 focus:ring-2 focus:ring-sky-100" />
          </label>
          <label className="block text-sm font-medium text-slate-700">
            Document issuing country (3-letter code) <span className="text-rose-600">*</span>
            <input name="travelDocumentIssuingCountry" value={form.travelDocumentIssuingCountry} onChange={updateField} required minLength={3} maxLength={3} pattern="[A-Za-z]{3}" placeholder="For example, IND" autoComplete="country" className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 font-normal uppercase text-slate-900 outline-none focus:border-sky-700 focus:ring-2 focus:ring-sky-100" />
            <span className="mt-1 block text-xs font-normal text-slate-500">Use the 3-letter ICAO country code printed or recorded for the document.</span>
          </label>
          <label className="block text-sm font-medium text-slate-700">
            Entitlement category <span className="text-rose-600">*</span>
            <select name="entitlementCategory" value={form.entitlementCategory} onChange={updateField} required disabled={!categories.length} className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 font-normal text-slate-900 outline-none focus:border-sky-700 focus:ring-2 focus:ring-sky-100 disabled:cursor-not-allowed disabled:bg-slate-100">
              <option value="">Select an authorised category</option>
              {categories.map(category => <option key={category} value={category}>{CATEGORY_LABELS[category]}</option>)}
            </select>
            <span className="mt-1 block text-xs font-normal text-slate-500">Your organisation must be authorised for the selected category in Home Affairs Access Manager.</span>
          </label>
        </div>

        <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
          <input type="checkbox" name="holderConsent" checked={form.holderConsent} onChange={updateField} required className="mt-0.5 h-4 w-4 shrink-0 accent-sky-800" />
          <span>I confirm that the visa holder has given permission for this VEVO check. <span className="text-rose-600">*</span></span>
        </label>

        {error && <div role="alert" className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800"><AlertCircle size={18} className="mt-0.5 shrink-0" aria-hidden="true" /><span>{error}</span></div>}

        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" disabled={!canCheck || submitting || (status !== null && !status.configured) || !categories.length} className="inline-flex items-center gap-2 rounded-lg bg-sky-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-sky-900 disabled:cursor-not-allowed disabled:opacity-50">
            {submitting ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> : <ShieldCheck className="h-4 w-4" aria-hidden="true" />}
            {submitting ? 'Checking with Home Affairs…' : 'Check visa entitlements'}
          </button>
          {!canCheck && <p className="text-sm text-amber-800">Your account needs Vevo entry permission to run a check.</p>}
        </div>
      </form>

      {result && <EntitlementResults data={result.data} rateLimitRemaining={result.rateLimitRemaining} />}
    </div>
  );
}

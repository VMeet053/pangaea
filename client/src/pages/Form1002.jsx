import { createContext, useContext, useRef, useState } from 'react';
import { ArrowLeft, ExternalLink, LoaderCircle, Printer, Save, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import axios from 'axios';
import { useAuth } from '../lib/AuthContext';
import './Form1002.css';

const OFFICIAL_FORM = 'https://immi.homeaffairs.gov.au/form-listing/forms/1002.pdf';
const FormAnswerContext = createContext({ answers: {}, readOnly: false });
const FORM_SECTIONS = [
  ['A', 'Parent'], ['B', 'Child'], ['C', 'Health'], ['D', 'Character'],
  ['E', 'Additional information'], ['F', 'Assistance'], ['G', 'Communications'], ['H', 'Declarations'],
  ['Office', 'Office use'],
];

const CHARACTER_QUESTIONS = [
  'Been charged with any offence that is currently awaiting legal action?',
  'Been convicted of an offence in any country (including any conviction which is now removed from official records)?',
  'Been charged or convicted of family or domestic violence offences or similar related offences?',
  'Been the subject of a domestic or family violence order, or any other order of a tribunal, court or similar authority for the personal protection of another person?',
  'Been the subject of an arrest warrant or Interpol notice?',
  'Been found guilty of a sexually based offence involving a child (including where no conviction was recorded)?',
  'Been named on a sex offender register?',
  'Been acquitted of any offence on the grounds of unsoundness of mind or insanity?',
  'Been found by a court not fit to plead?',
  'Been directly or indirectly involved in, or associated with, activities that would represent a risk to national security in Australia or any other country?',
  'Been charged with, or indicted for, genocide, war crimes, crimes against humanity, torture, slavery or another crime of serious international concern?',
  'Been associated with a person, group or organisation that has been or is involved in criminal conduct?',
  'Been associated with an organisation engaged in violence or acts of violence (including war, insurgency, freedom fighting, terrorism or protest) overseas or in Australia?',
  'Served in a military force, police force, state-sponsored or private militia, or intelligence agency (including secret police)?',
  'Undergone military or paramilitary training, been trained in weapons or explosives, or in the manufacture of chemical or biological products?',
  'Been involved in people smuggling or people trafficking offences?',
  'Been removed, deported or excluded from any country (including Australia)?',
  'Overstayed a visa in any country (including Australia)?',
  'Had any outstanding debts to the Australian Government or any public authority in Australia?',
];

function Field({ label, name, type = 'text', className = '', ...props }) {
  const { answers, readOnly } = useContext(FormAnswerContext);
  const id = props.id || name;
  return (
    <label htmlFor={id} className={`block space-y-1.5 ${className}`}>
      <span className="block text-sm font-medium text-slate-700">{label}</span>
      <input id={id} name={name} type={type} {...props} defaultValue={props.defaultValue ?? answers[name] ?? ''} disabled={readOnly || props.disabled} className="form1002-control w-full" />
    </label>
  );
}

function TextArea({ label, name, rows = 3, className = '', ...props }) {
  const { answers, readOnly } = useContext(FormAnswerContext);
  const id = props.id || name;
  return (
    <label htmlFor={id} className={`block space-y-1.5 ${className}`}>
      <span className="block text-sm font-medium text-slate-700">{label}</span>
      <textarea id={id} name={name} rows={rows} {...props} defaultValue={props.defaultValue ?? answers[name] ?? ''} disabled={readOnly || props.disabled} className="form1002-control w-full resize-y" />
    </label>
  );
}

function SelectField({ label, name, options, className = '', ...props }) {
  const { answers, readOnly } = useContext(FormAnswerContext);
  return (
    <label htmlFor={name} className={`block space-y-1.5 ${className}`}>
      <span className="block text-sm font-medium text-slate-700">{label}</span>
      <select id={name} name={name} {...props} defaultValue={props.defaultValue ?? answers[name] ?? ''} disabled={readOnly || props.disabled} className="form1002-control w-full">
        <option value="">Select</option>
        {options.map(option => <option key={option.value || option} value={option.value || option}>{option.label || option}</option>)}
      </select>
    </label>
  );
}

function RadioGroup({ label, name, options = ['Yes', 'No'], value, onChange, className = '' }) {
  const { answers, readOnly } = useContext(FormAnswerContext);
  return (
    <fieldset className={`space-y-2 ${className}`}>
      <legend className="text-sm font-medium text-slate-700">{label}</legend>
      <div className="flex flex-wrap gap-x-5 gap-y-2">
        {options.map(option => {
          const optionValue = typeof option === 'string' ? option : option.value;
          const optionLabel = typeof option === 'string' ? option : option.label;
          const id = `${name}-${String(optionValue).toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
          const selectionProps = value === undefined
            ? { defaultChecked: String(answers[name] ?? '') === String(optionValue) }
            : { checked: value === optionValue, onChange: onChange ? event => onChange(event.target.value) : undefined };
          return (
            <label key={optionValue} htmlFor={id} className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-700">
              <input id={id} type="radio" name={name} value={optionValue} {...selectionProps} disabled={readOnly} className="h-4 w-4 accent-sky-700" />
              {optionLabel}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

function Part({ letter, title, children }) {
  const sectionId = letter ? `form-part-${String(letter).toLowerCase()}` : 'form-part-office';
  return (
    <section id={sectionId} className="form1002-part scroll-mt-24 rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="border-b border-slate-200 px-5 py-4 sm:px-6">
        <h2 className="text-lg font-bold text-slate-900">{letter ? `Part ${letter} - ${title}` : title}</h2>
      </div>
      <div className="space-y-6 px-5 py-5 sm:px-6 sm:py-6">{children}</div>
    </section>
  );
}

function Question({ number, title, children, hint }) {
  return (
    <div className="grid gap-3 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-8">
      <div>
        <h3 className="text-sm font-semibold leading-6 text-slate-800"><span className="mr-2 text-sky-800">{number}.</span>{title}</h3>
        {hint && <p className="mt-1 text-xs leading-5 text-slate-500">{hint}</p>}
      </div>
      <div className="space-y-4">{children}</div>
    </div>
  );
}

function PhoneFields({ prefix, label }) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium text-slate-700">{label}</legend>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Country code" name={`${prefix}CountryCode`} inputMode="tel" />
        <Field label="Area code" name={`${prefix}AreaCode`} inputMode="tel" />
        <Field label="Number" name={`${prefix}Number`} inputMode="tel" />
      </div>
    </fieldset>
  );
}

function AddressFields({ prefix, label, hint }) {
  return (
    <fieldset className="space-y-3">
      <legend className="text-sm font-medium text-slate-700">{label}</legend>
      {hint && <p className="-mt-2 text-xs leading-5 text-slate-500">{hint}</p>}
      <TextArea label="Street address, suburb/town, state/province and country" name={`${prefix}Address`} rows={2} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Postcode" name={`${prefix}Postcode`} autoComplete="postal-code" />
      </div>
    </fieldset>
  );
}

function DateField({ label, name }) {
  return <Field label={label} name={name} type="date" />;
}

function CheckboxField({ name, children }) {
  const { answers, readOnly } = useContext(FormAnswerContext);
  return (
    <label className="flex items-start gap-2 text-sm leading-5 text-slate-700">
      <input type="checkbox" name={name} defaultChecked={answers[name] === true || answers[name] === 'true'} disabled={readOnly} className="mt-0.5 h-4 w-4 accent-sky-700" />
      {children}
    </label>
  );
}

function getRows(answers, pattern) {
  const ids = [...new Set(Object.keys(answers || {}).map(name => name.match(pattern)?.[1]).filter(Boolean))]
    .map(Number).filter(Number.isFinite).sort((left, right) => left - right);
  return ids.length ? ids.map(id => ({ id })) : [{ id: 1 }];
}

function getNextRowId(answers, pattern) {
  return Math.max(0, ...Object.keys(answers || {}).map(name => Number(name.match(pattern)?.[1] || 0))) + 1;
}

function serializeForm(form) {
  const answers = {};
  for (const element of form.elements) {
    if (!element.name || element.disabled) continue;
    if (element.type === 'radio') {
      if (element.checked) answers[element.name] = element.value;
    } else if (element.type === 'checkbox') {
      answers[element.name] = element.checked;
    } else {
      answers[element.name] = element.value;
    }
  }
  return answers;
}

function SaveWorkingCopyDialog({ onClose, onSave, saving, error }) {
  const [leads, setLeads] = useState([]);
  const [selectedLead, setSelectedLead] = useState('');
  const [loadingLeads, setLoadingLeads] = useState(true);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    axios.get('/api/leads?scope=all&view=lookup').then(({ data }) => {
      setLeads((data || []).filter(lead => !lead.isDeleted));
    }).catch(requestError => {
      setLoadError(requestError.response?.data?.detail || 'Clients could not be loaded. Check your lead access and try again.');
    }).finally(() => setLoadingLeads(false));
  }, []);

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/55 p-4" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !saving) onClose(); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="save-form-title" className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-2xl sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="save-form-title" className="text-lg font-bold text-slate-900">Save Form 1002 to CRM</h2>
            <p className="mt-1 text-sm leading-5 text-slate-600">Choose the client record for this completed or in-progress working copy.</p>
          </div>
          <button type="button" onClick={onClose} disabled={saving} aria-label="Close save form dialog" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-50"><X size={18} /></button>
        </div>
        <div className="mt-5 space-y-4">
          <label className="block space-y-1.5">
            <span className="text-sm font-medium text-slate-700">CRM client</span>
            <select value={selectedLead} onChange={event => setSelectedLead(event.target.value)} disabled={loadingLeads || !leads.length || saving} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-sky-600 focus:ring-2 focus:ring-sky-100 disabled:bg-slate-50">
              <option value="">{loadingLeads ? 'Loading clients…' : leads.length ? 'Select a client' : 'No clients available'}</option>
              {leads.map(lead => <option key={lead._id} value={lead._id}>{lead.fullName || 'Unnamed client'}{lead.leadCode ? ` · ${lead.leadCode}` : ''}</option>)}
            </select>
          </label>
          <p className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2.5 text-xs leading-5 text-sky-950">The answers are encrypted and visible only to CRM users who can access this client. Saving here does not submit the form to Home Affairs.</p>
          {(loadError || error) && <p className="rounded-lg bg-rose-50 px-3 py-2.5 text-sm text-rose-800" role="alert">{loadError || error}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} disabled={saving} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">Cancel</button>
            <button type="button" onClick={() => onSave(selectedLead)} disabled={!selectedLead || loadingLeads || saving} className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800 disabled:cursor-not-allowed disabled:opacity-50">
              {saving ? <LoaderCircle size={16} className="animate-spin" /> : <Save size={16} />} {saving ? 'Saving…' : 'Save reply'}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}

function Form1002Contents({ shareToken, initialAnswers, onComplete, readOnly, backTo, backLabel }) {
  const { hasPermission } = useAuth();
  const canSaveToCrm = !shareToken && !readOnly && hasPermission('leads', 'entry') && hasPermission('leads', 'list');
  const [parentElectronic, setParentElectronic] = useState(initialAnswers.parentElectronicConsent || '');
  const [childElectronic, setChildElectronic] = useState(initialAnswers.childElectronicConsent || '');
  const [assistanceGiven, setAssistanceGiven] = useState(initialAnswers.assistanceGiven || '');
  const [dependants, setDependants] = useState(() => getRows(initialAnswers, /^dependent(\d+)/));
  const [nextDependantId, setNextDependantId] = useState(() => getNextRowId(initialAnswers, /^dependent(\d+)/));
  const [additionalRows, setAdditionalRows] = useState(() => getRows(initialAnswers, /^additional(?:Question|Information)(\d+)/));
  const [nextAdditionalId, setNextAdditionalId] = useState(() => getNextRowId(initialAnswers, /^additional(?:Question|Information)(\d+)/));
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState('');
  const [saveError, setSaveError] = useState('');
  const [formCompleted, setFormCompleted] = useState(false);
  const [saveDialogOpen, setSaveDialogOpen] = useState(false);
  const [savingToCrm, setSavingToCrm] = useState(false);
  const [crmSaveError, setCrmSaveError] = useState('');
  const [crmSavedAt, setCrmSavedAt] = useState('');
  const formRef = useRef(null);

  const addDependant = () => {
    setDependants(rows => [...rows, { id: nextDependantId }]);
    setNextDependantId(id => id + 1);
  };
  const addAdditionalRow = () => {
    setAdditionalRows(rows => [...rows, { id: nextAdditionalId }]);
    setNextAdditionalId(id => id + 1);
  };

  const saveClientForm = async (complete) => {
    if (!shareToken || !formRef.current) return;
    setSaving(true);
    setSaveError('');
    try {
      const { data } = await axios.put('/api/lead-forms/public/1002', {
        answers: serializeForm(formRef.current),
        complete,
      }, { headers: { Authorization: `Bearer ${shareToken}` } });
      setSavedAt(data.savedAt || new Date().toISOString());
      if (complete) {
        setFormCompleted(true);
        onComplete?.();
      }
    } catch (error) {
      setSaveError(error.response?.data?.detail || 'The form could not be saved. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const saveToCrm = async leadId => {
    if (!formRef.current) return;
    setSavingToCrm(true);
    setCrmSaveError('');
    const answers = serializeForm(formRef.current);
    if (!Object.values(answers).some(value => value === true || typeof value === 'string' && value.trim())) {
      setCrmSaveError('Enter at least one answer before saving this form.');
      setSavingToCrm(false);
      return;
    }
    try {
      const { data } = await axios.post('/api/lead-forms/submissions', { leadId, formType: '1002', answers });
      setCrmSavedAt(data.savedAt || new Date().toISOString());
      setSaveDialogOpen(false);
    } catch (error) {
      setCrmSaveError(error.response?.data?.detail || 'The form could not be saved to the CRM. Please try again.');
    } finally {
      setSavingToCrm(false);
    }
  };

  return (
    <div className="imp-form-print mx-auto max-w-6xl space-y-5 pb-10">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          {!shareToken && <Link to={backTo} className="mb-3 inline-flex items-center gap-2 text-sm font-semibold text-sky-800 hover:text-sky-950">
            <ArrowLeft size={16} aria-hidden="true" /> {backLabel}
          </Link>}
          <p className="text-xs font-bold uppercase tracking-wide text-sky-700">Department of Home Affairs · Form 1002 · Design date 03/25</p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">Application by a subclass 445 dependent child for a permanent partner visa</h1>
          <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-600">
            Complete in English. This form is for a subclass 445 dependent child to be added to a parent’s permanent Partner visa application. The parent must already hold a subclass 309 or 820 visa, and must not yet have been granted the permanent subclass 100 or 801 visa.
          </p>
        </div>
        {!shareToken && <div className="flex shrink-0 flex-wrap gap-2 print:hidden">
          {canSaveToCrm && <button type="button" onClick={() => { setCrmSaveError(''); setSaveDialogOpen(true); }} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-sky-300 bg-sky-50 px-4 py-2 text-sm font-semibold text-sky-900 hover:bg-sky-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 focus-visible:ring-offset-2"><Save size={16} aria-hidden="true" /> Save to Form Replies</button>}
          <button type="button" onClick={() => window.print()} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 focus-visible:ring-offset-2">
            <Printer size={16} aria-hidden="true" /> Print / Save working copy
          </button>
          <a href={OFFICIAL_FORM} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 focus-visible:ring-offset-2">
            Official PDF <ExternalLink size={15} aria-hidden="true" />
          </a>
        </div>}
      </header>

      {shareToken ? <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm leading-6 text-sky-950 print:hidden">Use "Save progress" to store your answers in Pangaea Pathways CRM. After you submit, this link closes and the form can no longer be changed here.</div> : readOnly ? <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm leading-6 text-sky-950 print:hidden">Saved client response · read-only view. Use Print to keep a review copy.</div> : <>
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-950 print:hidden">
          This working copy is not automatically saved to the CRM or sent to Home Affairs. Use “Save to Form Replies” to store it against a CRM client. Use the official PDF for final signing and lodgement.
        </div>
        <p className="text-xs leading-5 text-slate-500 print:hidden">The Department's form states that there is no Visa Application Charge for this application. Check the official PDF for the latest guidance and supporting-document instructions.</p>
      </>}

      {formCompleted && <section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6" role="status">
        <h2 className="text-lg font-bold text-emerald-900">Form 1002 submitted</h2>
        <p className="mt-2 text-sm leading-6 text-emerald-900">Your answers have been saved to the CRM securely. This link is now closed; contact your migration representative if any corrections are needed.</p>
      </section>}

      {!formCompleted && <form ref={formRef} className="space-y-5" onSubmit={event => {
        event.preventDefault();
        if (shareToken) saveClientForm(true);
        else window.print();
      }} onReset={() => {
        setParentElectronic('');
        setChildElectronic('');
        setAssistanceGiven('');
        setDependants([{ id: 1 }]);
        setNextDependantId(2);
        setAdditionalRows([{ id: 1 }]);
        setNextAdditionalId(2);
        setCrmSavedAt('');
      }} onInput={() => setCrmSavedAt('')}>
        {saveError && <p className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800" role="alert">{saveError}</p>}
        {savedAt && <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800" role="status">Progress saved at {new Date(savedAt).toLocaleString()}.</p>}
        {crmSavedAt && <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 print:hidden" role="status">Saved to Form Replies at {new Date(crmSavedAt).toLocaleString()}.</p>}
        <nav aria-label="Form sections" className="sticky top-2 z-20 flex flex-wrap gap-2 rounded-xl border border-slate-200 bg-white/95 p-2 shadow-sm backdrop-blur print:hidden">
          {FORM_SECTIONS.map(([id, label]) => <button key={id} type="button" onClick={() => document.getElementById(`form-part-${id.toLowerCase()}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })} className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-sky-100 hover:text-sky-900">{id === 'Office' ? label : `Part ${id} · ${label}`}</button>)}
        </nav>
        <Part letter="A" title="Details of parent">
          <Question number="1" title="Parent’s name">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Family name" name="parentFamilyName" autoComplete="family-name" />
              <Field label="Given names" name="parentGivenNames" autoComplete="given-name" />
            </div>
          </Question>
          <Question number="2" title="Parent’s visa type">
            <RadioGroup label="Select the visa type" name="parentVisaType" options={['Spouse', 'Interdependency', 'Partner', 'Dependent child']} />
          </Question>
          <Question number="3" title="Parent’s visa grant number"><Field label="Visa grant number" name="parentVisaGrantNumber" /></Question>
          <Question number="4" title="Parent’s receipt/file/client number"><Field label="Receipt, file or client number" name="parentReferenceNumber" /></Question>
          <Question number="5" title="Parent’s current residential address"><AddressFields prefix="parentResidential" label="Residential address" /></Question>
          <Question number="6" title="Parent’s address for correspondence" hint="If the same as the parent’s residential address, write “AS ABOVE”.">
            <AddressFields prefix="parentCorrespondence" label="Address for correspondence" />
          </Question>
          <Question number="7" title="Telephone numbers">
            <PhoneFields prefix="parentOfficePhone" label="Office hours" />
            <PhoneFields prefix="parentAfterHoursPhone" label="After hours" />
          </Question>
          <Question number="8" title="May the Department communicate with the parent by fax, email or other electronic means?">
            <RadioGroup label="Consent to electronic communication" name="parentElectronicConsent" value={parentElectronic} onChange={setParentElectronic} />
            {parentElectronic === 'Yes' && <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Fax country code" name="parentFaxCountryCode" />
              <Field label="Fax area code" name="parentFaxAreaCode" />
              <Field label="Fax number" name="parentFaxNumber" />
              <Field label="Email address" name="parentEmail" type="email" autoComplete="email" />
            </div>}
            <p className="text-xs text-slate-500">If this visa application is refused, notification will be by mail.</p>
          </Question>
        </Part>

        <Part letter="B" title="Details of child">
          <Question number="9" title="Child’s name">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Family name" name="childFamilyName" autoComplete="family-name" />
              <Field label="Given names" name="childGivenNames" autoComplete="given-name" />
            </div>
          </Question>
          <Question number="10" title="Sex">
            <RadioGroup label="Select one" name="childSex" options={['Male', 'Female', 'Indeterminate / Intersex / Unspecified']} />
          </Question>
          <Question number="11" title="Child’s date of birth"><DateField label="Date of birth" name="childDateOfBirth" /></Question>
          <Question number="12" title="Child’s place of birth">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Town/city" name="childBirthTown" />
              <Field label="Country" name="childBirthCountry" autoComplete="country-name" />
            </div>
          </Question>
          <Question number="13" title="Child’s citizenship and passport details">
            <Field label="Citizenship (country or countries)" name="childCitizenship" />
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Passport number" name="childPassportNumber" autoComplete="off" />
              <Field label="Country of passport" name="childPassportCountry" autoComplete="country-name" />
              <DateField label="Date of issue" name="childPassportIssueDate" />
              <DateField label="Date of expiry" name="childPassportExpiryDate" />
              <Field label="Issuing authority/place of issue as shown in passport" name="childPassportIssuer" className="sm:col-span-2" />
            </div>
          </Question>
          <Question number="14" title="Government identity card or identity number (if applicable)" hint="If the child has multiple identity numbers, enter the number from the country where the child lives.">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Identity number" name="childIdentityNumber" />
              <Field label="Country of issue" name="childIdentityCountry" autoComplete="country-name" />
            </div>
          </Question>
          <Question number="15" title="Child’s date of arrival in Australia (if relevant)"><DateField label="Date of arrival" name="childAustraliaArrivalDate" /></Question>
          <Question number="16" title="Child’s visa grant number"><Field label="Visa grant number" name="childVisaGrantNumber" /></Question>
          <Question number="17" title="Child’s current residential address" hint="A post office box is not accepted as a residential address. A residential address is required for a valid application.">
            <AddressFields prefix="childResidential" label="Residential address" />
          </Question>
          <Question number="18" title="Child’s address for correspondence" hint="If the same as the child’s residential address, write “AS ABOVE”.">
            <AddressFields prefix="childCorrespondence" label="Address for correspondence" />
          </Question>
          <Question number="19" title="Has the child had a visa application refused since last entering Australia?">
            <RadioGroup label="Select one" name="childVisaRefused" />
          </Question>
          <Question number="20" title="Has the child ever had a visa cancelled?"><RadioGroup label="Select one" name="childVisaCancelled" /></Question>
          <Question number="21" title="Is the child currently awaiting a decision on another visa application?"><RadioGroup label="Select one" name="childOtherVisaDecisionPending" /></Question>
          <Question number="22" title="May the Department communicate with the child by fax, email or other electronic means?">
            <RadioGroup label="Consent to electronic communication" name="childElectronicConsent" value={childElectronic} onChange={setChildElectronic} />
            {childElectronic === 'Yes' && <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Fax country code" name="childFaxCountryCode" />
              <Field label="Fax area code" name="childFaxAreaCode" />
              <Field label="Fax number" name="childFaxNumber" />
              <Field label="Email address" name="childEmail" type="email" autoComplete="email" />
            </div>}
            <p className="text-xs text-slate-500">If this visa application is refused, notification will be by mail.</p>
          </Question>
          <Question number="23" title="Details of all the child’s dependent children">
            <div className="space-y-3">
              {dependants.map((dependent, index) => (
                <div key={dependent.id} className="rounded-xl border border-slate-200 p-4">
                  <div className="mb-3 flex items-center justify-between gap-3">
                    <h4 className="text-sm font-semibold text-slate-800">Dependent child {index + 1}</h4>
                    {dependants.length > 1 && <button type="button" onClick={() => setDependants(rows => rows.filter(row => row.id !== dependent.id))} className="text-xs font-semibold text-rose-700 hover:underline print:hidden">Remove</button>}
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                    <Field label="Full name" name={`dependent${dependent.id}FullName`} />
                    <SelectField label="Sex" name={`dependent${dependent.id}Sex`} options={[
                      { value: 'M', label: 'M — Male' }, { value: 'F', label: 'F — Female' }, { value: 'X', label: 'X — Indeterminate / Intersex / Unspecified' },
                    ]} />
                    <DateField label="Date of birth" name={`dependent${dependent.id}DateOfBirth`} />
                    <Field label="Country of current residence" name={`dependent${dependent.id}ResidenceCountry`} />
                    <Field label="Citizenship" name={`dependent${dependent.id}Citizenship`} />
                    <SelectField label="Migrating with you?" name={`dependent${dependent.id}Migrating`} options={['No', 'Yes']} />
                  </div>
                </div>
              ))}
              {!readOnly && <button type="button" onClick={addDependant} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 print:hidden">+ Add dependent child</button>}
            </div>
          </Question>
        </Part>

        <Part letter="C" title="Health">
          <Question number="24" title="Has the child undertaken a health examination for an Australian visa in the last 12 months?">
            <RadioGroup label="Select one" name="childHealthExamLast12Months" />
            <TextArea label="If yes, give details (including HAP ID if available)" name="childHealthExamDetails" rows={3} />
          </Question>
        </Part>

        <Part letter="D" title="Character">
          <Question number="25" title="Has the child ever:" hint="Answer each item. If you answer Yes to any item, give details below, including dates, outcomes and penalties. Attach relevant court documents and orders as described in the official form.">
            <div className="space-y-3">
              {CHARACTER_QUESTIONS.map((question, index) => (
                <div key={question} className="grid gap-2 rounded-lg border border-slate-200 p-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                  <p className="text-sm leading-5 text-slate-700">{index + 1}. {question}</p>
                  <RadioGroup label={`Answer ${index + 1}`} name={`character${index + 1}`} className="sm:min-w-32" />
                </div>
              ))}
            </div>
            <TextArea label="Details for any Yes answer (include charge date, outcome and penalty imposed)" name="characterDetails" rows={6} />
          </Question>
        </Part>

        <Part letter="E" title="Additional information">
          <Question number="26" title="Additional information" hint="Enter the question number for each additional answer. Attach a separate statement if you need more room.">
            <div className="space-y-3">
              {additionalRows.map((row, index) => (
                <div key={row.id} className="grid gap-3 rounded-xl border border-slate-200 p-4 sm:grid-cols-[minmax(0,180px)_minmax(0,1fr)_auto] sm:items-start">
                  <SelectField label="Question number" name={`additionalQuestion${row.id}`} options={Array.from({ length: 32 }, (_, number) => String(number + 1))} />
                  <TextArea label="Additional information" name={`additionalInformation${row.id}`} rows={2} />
                  {!readOnly && additionalRows.length > 1 && <button type="button" onClick={() => setAdditionalRows(rows => rows.filter(item => item.id !== row.id))} className="mt-6 text-xs font-semibold text-rose-700 hover:underline print:hidden">Remove</button>}
                </div>
              ))}
              {!readOnly && <button type="button" onClick={addAdditionalRow} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 print:hidden">+ Add answer</button>}
            </div>
          </Question>
        </Part>

        <Part letter="F" title="Assistance with this form">
          <Question number="27" title="Was assistance given in completing this form?">
            <RadioGroup label="Select one" name="assistanceGiven" value={assistanceGiven} onChange={setAssistanceGiven} />
            {assistanceGiven === 'Yes' && <div className="space-y-4 rounded-xl bg-slate-50 p-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <SelectField label="Title" name="assistantTitle" options={['Mr', 'Mrs', 'Miss', 'Ms', 'Other']} />
                <Field label="Other title (if applicable)" name="assistantOtherTitle" />
                <Field label="Family name" name="assistantFamilyName" />
                <Field label="Given names" name="assistantGivenNames" />
                <Field label="Postcode" name="assistantPostcode" />
                <Field label="Mobile/cell" name="assistantMobile" inputMode="tel" />
              </div>
              <TextArea label="Address" name="assistantAddress" rows={2} />
              <PhoneFields prefix="assistantOfficePhone" label="Telephone number - office hours (country code, area code and number)" />
            </div>}
          </Question>
          <Question number="28" title="Is the person a registered migration agent, Australian legal practitioner or an exempt person?">
            <RadioGroup label="Select one" name="assistantRegisteredOrExempt" />
          </Question>
          <Question number="29" title="Did you pay the person and/or give a gift for this assistance?">
            <RadioGroup label="Select one" name="assistantPaidOrGifted" />
          </Question>
        </Part>

        <Part letter="G" title="Options for receiving written communications">
          <Question number="30" title="All written communications about this application should be sent to:" hint="Tick one box only. The official form notes that the relevant representative must also complete Form 956 or Form 956A, as applicable.">
            <RadioGroup label="Select one" name="communicationsRecipient" options={[
              'Myself', 'Authorised recipient', 'Migration agent', 'Legal practitioner', 'Exempt person',
            ]} />
          </Question>
        </Part>

        <Part letter="H" title="Declarations">
          <Question number="31" title="Australian values statement">
            <div className="rounded-xl bg-slate-50 p-4 text-sm leading-6 text-slate-700">
              <p className="font-semibold">The main applicant and each person aged 18 or over included in this application must make this statement.</p>
              <p className="mt-2">I confirm that I have read, or had explained to me, information provided by the Australian Government on Australian society and values. I understand that Australian society values:</p>
              <ul className="mt-2 list-disc space-y-1 pl-5">
                <li>Respect for the freedom and dignity of the individual.</li>
                <li>Freedom of religion (including freedom not to follow a religion), freedom of speech and freedom of association.</li>
                <li>Commitment to the rule of law: all people are subject to the law and should obey it.</li>
                <li>Parliamentary democracy, with laws determined by parliaments elected by the people.</li>
                <li>Equality of opportunity regardless of gender, sexual orientation, age, disability, race, or national or ethnic origin.</li>
                <li>A "fair go" embracing mutual respect, tolerance, compassion for people in need and equality of opportunity.</li>
                <li>The English language as the national language and an important unifying element of Australian society.</li>
              </ul>
              <p className="mt-2">I undertake to conduct myself in accordance with these values during my stay in Australia, obey Australian laws and make reasonable efforts to learn English if it is not my native language. I understand that if I later meet the legal qualifications for Australian citizenship and my application is approved, I will need to pledge my loyalty to Australia and its people.</p>
            </div>
            <CheckboxField name="valuesStatementAcknowledged">
              I have read and understood the Australian values statement above.
            </CheckboxField>
            <div className="grid gap-3 sm:grid-cols-2">
              {['Main applicant', 'Other adult included 1', 'Other adult included 2', 'Other adult included 3'].map((signer, index) => (
                <div key={signer} className="rounded-xl border border-slate-200 p-4">
                  <p className="mb-3 text-sm font-semibold text-slate-800">{signer}</p>
                  <div className="space-y-3">
                    <Field label="Full name" name={`valuesSigner${index + 1}Name`} />
                    <Field label="Signature (type full name for this working copy)" name={`valuesSigner${index + 1}Signature`} />
                    {index === 0 && <DateField label="Date" name="valuesMainApplicantDate" />}
                  </div>
                </div>
              ))}
            </div>
            <p className="text-xs text-slate-500">The official paper/PDF form must be signed by the parent and child. For applicants under 16, a parent, relative or guardian may sign for the child as appropriate.</p>
          </Question>
          <Question number="32" title="Declaration">
            <div className="rounded-xl bg-slate-50 p-4 text-sm leading-6 text-slate-700">
              <p className="font-semibold text-rose-800">Warning: Giving false or misleading information or documents is a serious offence.</p>
              <ul className="mt-2 list-disc space-y-1 pl-5">
                <li>I declare that the information supplied is complete, correct and up to date.</li>
                <li>I understand that people not included in this application do not receive an automatic right of entry to Australia through it; any later migration application depends on the settings and requirements at that time, their circumstances and their ability to meet visa requirements, including health requirements.</li>
                <li>I will inform the Department of changes to my personal circumstances while the application is being considered.</li>
                <li>I authorise the Australian Government to make enquiries needed to determine eligibility and to use the information supplied for that purpose.</li>
                <li>I have read the application information and Form 1442i Privacy notice, and understand how personal, biometric and other sensitive information may be collected, used and disclosed.</li>
                <li>I understand that false or misleading information, fraudulent documents or failure to establish identity may result in refusal and may prevent members of my family unit from being granted a visa for specified periods.</li>
                <li>I understand that if documents are found fraudulent or information is found incorrect after a visa is granted, that visa may later be cancelled.</li>
              </ul>
            </div>
            <CheckboxField name="declarationAcknowledged">
              I have read and understood this declaration.
            </CheckboxField>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-slate-200 p-4">
                <p className="mb-3 text-sm font-semibold text-slate-800">Parent</p>
                <div className="space-y-3">
                  <Field label="Signature (type full name for this working copy)" name="parentDeclarationSignature" />
                  <DateField label="Date" name="parentDeclarationDate" />
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 p-4">
                <p className="mb-3 text-sm font-semibold text-slate-800">Child</p>
                <div className="space-y-3">
                  <Field label="Signature (type full name for this working copy)" name="childDeclarationSignature" />
                  <DateField label="Date" name="childDeclarationDate" />
                </div>
                <p className="mt-2 text-xs text-slate-500">A parent, relative or guardian may sign if the child is under 16.</p>
              </div>
            </div>
          </Question>
        </Part>

        <Part title="Office use only">
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="File number" name="officeFileNumber" />
            <DateField label="Date of lodgement" name="officeDateOfLodgement" />
            <Field label="Office of lodgement" name="officeOfLodgement" />
          </div>
        </Part>

        <footer className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between print:hidden">
          <p className="text-xs leading-5 text-slate-500">{shareToken ? 'You can save your progress and return using this link until it expires or you submit the form.' : readOnly ? 'Saved Form 1002 response. Fields are locked; the original response remains saved in CRM.' : 'Print this working copy to review the entered details. Final signing and lodgement must use the Department\'s official process.'}</p>
          <div className="flex gap-2">
            {!shareToken && !readOnly && <button type="reset" className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">Clear entries</button>}
            {shareToken && <button type="button" onClick={() => saveClientForm(false)} disabled={saving} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">{saving ? 'Saving…' : 'Save progress'}</button>}
            {shareToken
              ? <button type="submit" disabled={saving} className="rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800 disabled:opacity-50">{saving ? 'Saving…' : 'Submit form'}</button>
              : <button type="submit" className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800"><Printer size={15} aria-hidden="true" /> Print</button>}
          </div>
        </footer>
      </form>}
      {saveDialogOpen && <SaveWorkingCopyDialog onClose={() => setSaveDialogOpen(false)} onSave={saveToCrm} saving={savingToCrm} error={crmSaveError} />}
    </div>
  );
}

export default function Form1002({ shareToken, initialAnswers = {}, onComplete, readOnly = false, backTo = '/imp-forms', backLabel = 'Back to IMP FORMS' }) {
  return (
    <FormAnswerContext.Provider value={{ answers: initialAnswers || {}, readOnly }}>
      <Form1002Contents shareToken={shareToken} initialAnswers={initialAnswers || {}} onComplete={onComplete} readOnly={readOnly} backTo={backTo} backLabel={backLabel} />
    </FormAnswerContext.Provider>
  );
}

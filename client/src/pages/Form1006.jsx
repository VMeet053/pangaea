import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { ArrowLeft, ExternalLink, LoaderCircle, Printer, Save } from 'lucide-react';
import { Link } from 'react-router-dom';
import axios from 'axios';
import { useAuth } from '../lib/AuthContext';
import './Form1002.css';

const OFFICIAL_FORM = 'https://immi.homeaffairs.gov.au/form-listing/forms/1006.pdf';
const FormAnswerContext = createContext({ answers: {}, readOnly: false });
const FORM_SECTIONS = [
  ['A', 'Personal details'], ['B', 'Passport'], ['C', 'Contact'], ['D', 'Application details'],
  ['E', 'Additional applicants'], ['F', 'Health and character'], ['G', 'Assistance'],
  ['H', 'Communications'], ['I', 'Payment'], ['J', 'Declaration'],
];

const CHARACTER_QUESTIONS = [
  'Been charged with any offence that is currently awaiting legal action?',
  'Been convicted of an offence in any country (including any conviction which is now removed from official records)?',
  'Been charged or convicted of family or domestic violence offences or similar related offences?',
  'Been the subject of a domestic or family violence order, or another order of a court, tribunal or similar authority for the personal protection of another person?',
  'Been the subject of an arrest warrant or Interpol notice?',
  'Been found guilty of a sexually based offence involving a child (including where no conviction was recorded)?',
  'Been named on a sex offender register?',
  'Been acquitted of an offence on the grounds of unsoundness of mind or insanity?',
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
  return (
    <label htmlFor={name} className={`block space-y-1.5 ${className}`}>
      <span className="block text-sm font-medium text-slate-700">{label}</span>
      <input id={name} name={name} type={type} {...props} defaultValue={props.defaultValue ?? answers[name] ?? ''} disabled={readOnly || props.disabled} className="form1002-control w-full" />
    </label>
  );
}

function TextArea({ label, name, rows = 3, className = '', ...props }) {
  const { answers, readOnly } = useContext(FormAnswerContext);
  return (
    <label htmlFor={name} className={`block space-y-1.5 ${className}`}>
      <span className="block text-sm font-medium text-slate-700">{label}</span>
      <textarea id={name} name={name} rows={rows} {...props} defaultValue={props.defaultValue ?? answers[name] ?? ''} disabled={readOnly || props.disabled} className="form1002-control w-full resize-y" />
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

function RadioGroup({ label, name, options = ['Yes', 'No'], className = '' }) {
  const { answers, readOnly } = useContext(FormAnswerContext);
  return (
    <fieldset className={`space-y-2 ${className}`}>
      <legend className="text-sm font-medium text-slate-700">{label}</legend>
      <div className="flex flex-wrap gap-x-5 gap-y-2">
        {options.map(option => {
          const value = typeof option === 'string' ? option : option.value;
          const text = typeof option === 'string' ? option : option.label;
          const id = `${name}-${String(value).toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
          return <label key={value} htmlFor={id} className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-700">
            <input id={id} type="radio" name={name} value={value} defaultChecked={String(answers[name] ?? '') === String(value)} disabled={readOnly} className="h-4 w-4 accent-sky-700" />
            {text}
          </label>;
        })}
      </div>
    </fieldset>
  );
}

function CheckboxField({ name, children }) {
  const { answers, readOnly } = useContext(FormAnswerContext);
  return <label className="flex items-start gap-2 text-sm leading-5 text-slate-700">
    <input type="checkbox" name={name} defaultChecked={answers[name] === true || answers[name] === 'true'} disabled={readOnly} className="mt-0.5 h-4 w-4 accent-sky-700" />
    {children}
  </label>;
}

function Part({ letter, title, children }) {
  return <section id={`form-part-${letter.toLowerCase()}`} className="form1002-part scroll-mt-24 rounded-2xl border border-slate-200 bg-white shadow-sm">
    <div className="border-b border-slate-200 px-5 py-4 sm:px-6"><h2 className="text-lg font-bold text-slate-900">Part {letter} - {title}</h2></div>
    <div className="space-y-6 px-5 py-5 sm:px-6 sm:py-6">{children}</div>
  </section>;
}

function Question({ number, title, children, hint }) {
  return <div className="grid gap-3 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-8">
    <div><h3 className="text-sm font-semibold leading-6 text-slate-800"><span className="mr-2 text-sky-800">{number}.</span>{title}</h3>{hint && <p className="mt-1 text-xs leading-5 text-slate-500">{hint}</p>}</div>
    <div className="space-y-4">{children}</div>
  </div>;
}

function AddressFields({ prefix, label = 'Address', postcodeLabel = 'Postcode' }) {
  return <div className="space-y-3">
    <TextArea label={label} name={`${prefix}Address`} rows={3} />
    <Field label={postcodeLabel} name={`${prefix}Postcode`} autoComplete="postal-code" />
  </div>;
}

function PhoneField({ label, name, hint }) {
  return <Field label={label} name={name} inputMode="tel" placeholder={hint || ''} />;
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

function getFamilyMembers(answers, readOnly) {
  const ids = [...new Set(Object.keys(answers || {}).map(name => Number(name.match(/^familyMember(\d+)/)?.[1])).filter(Number.isFinite))].sort((a, b) => a - b);
  if (ids.length) return ids.map(id => ({ id }));
  return readOnly ? [] : [{ id: 2 }];
}

function SaveWorkingCopyDialog({ onClose, onSave, saving, error }) {
  const [leads, setLeads] = useState([]);
  const [selectedLead, setSelectedLead] = useState('');
  const [loadingLeads, setLoadingLeads] = useState(true);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    axios.get('/api/leads?scope=all&view=lookup').then(({ data }) => setLeads((data || []).filter(lead => !lead.isDeleted)))
      .catch(requestError => setLoadError(requestError.response?.data?.detail || 'Clients could not be loaded. Check your lead access and try again.'))
      .finally(() => setLoadingLeads(false));
  }, []);

  return <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/55 p-4" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !saving) onClose(); }}>
    <section role="dialog" aria-modal="true" aria-labelledby="save-1006-title" className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-2xl sm:p-6">
      <h2 id="save-1006-title" className="text-lg font-bold text-slate-900">Save Form 1006 to CRM</h2>
      <p className="mt-1 text-sm leading-5 text-slate-600">Choose the client record for this completed or in-progress working copy.</p>
      <div className="mt-5 space-y-4">
        <label className="block space-y-1.5"><span className="text-sm font-medium text-slate-700">CRM client</span>
          <select value={selectedLead} onChange={event => setSelectedLead(event.target.value)} disabled={loadingLeads || !leads.length || saving} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800">
            <option value="">{loadingLeads ? 'Loading clients...' : leads.length ? 'Select a client' : 'No clients available'}</option>
            {leads.map(lead => <option key={lead._id} value={lead._id}>{lead.fullName || 'Unnamed client'}{lead.leadCode ? ` - ${lead.leadCode}` : ''}</option>)}
          </select>
        </label>
        <p className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2.5 text-xs leading-5 text-sky-950">Answers are encrypted in the CRM and visible only to users who can access this client. Saving here does not submit the application to Home Affairs.</p>
        {(loadError || error) && <p className="rounded-lg bg-rose-50 px-3 py-2.5 text-sm text-rose-800" role="alert">{loadError || error}</p>}
        <div className="flex justify-end gap-2"><button type="button" onClick={onClose} disabled={saving} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700">Cancel</button>
          <button type="button" onClick={() => onSave(selectedLead)} disabled={!selectedLead || loadingLeads || saving} className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{saving ? <LoaderCircle size={16} className="animate-spin" /> : <Save size={16} />}{saving ? 'Saving...' : 'Save reply'}</button></div>
      </div>
    </section>
  </div>;
}

function Form1006Contents({ shareToken, initialAnswers, onComplete, readOnly, backTo, backLabel }) {
  const { hasPermission } = useAuth();
  const canSaveToCrm = !shareToken && !readOnly && hasPermission('leads', 'entry') && hasPermission('leads', 'list');
  const [familyMembers, setFamilyMembers] = useState(() => getFamilyMembers(initialAnswers, readOnly));
  const [nextFamilyMemberId, setNextFamilyMemberId] = useState(() => Math.max(1, ...getFamilyMembers(initialAnswers, readOnly).map(member => member.id)) + 1);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState('');
  const [saveError, setSaveError] = useState('');
  const [formCompleted, setFormCompleted] = useState(false);
  const [saveDialogOpen, setSaveDialogOpen] = useState(false);
  const [savingToCrm, setSavingToCrm] = useState(false);
  const [crmSaveError, setCrmSaveError] = useState('');
  const [crmSavedAt, setCrmSavedAt] = useState('');
  const formRef = useRef(null);

  const addFamilyMember = () => {
    if (familyMembers.length >= 5) return;
    setFamilyMembers(rows => [...rows, { id: nextFamilyMemberId }]);
    setNextFamilyMemberId(id => id + 1);
  };

  const saveClientForm = async complete => {
    if (!shareToken || !formRef.current) return;
    setSaving(true);
    setSaveError('');
    try {
      const { data } = await axios.put('/api/lead-forms/public/1006', {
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
      const { data } = await axios.post('/api/lead-forms/submissions', { leadId, formType: '1006', answers });
      setCrmSavedAt(data.savedAt || new Date().toISOString());
      setSaveDialogOpen(false);
    } catch (error) {
      setCrmSaveError(error.response?.data?.detail || 'The form could not be saved to the CRM. Please try again.');
    } finally {
      setSavingToCrm(false);
    }
  };

  return <div className="imp-form-print mx-auto max-w-6xl space-y-5 pb-10">
    <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
      <div>
        {!shareToken && <Link to={backTo} className="mb-3 inline-flex items-center gap-2 text-sm font-semibold text-sky-800 hover:text-sky-950"><ArrowLeft size={16} aria-hidden="true" />{backLabel}</Link>}
        <p className="text-xs font-bold uppercase tracking-wide text-sky-700">Department of Home Affairs - Form 1006 - Design date 10/21</p>
        <h1 className="mt-1 text-2xl font-bold text-slate-900">Application for a Bridging visa B</h1>
        <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-600">Working copy for a person seeking permission to travel while holding a Bridging visa A or B. Complete in English and provide the travel reasons and supporting information requested by the Department.</p>
      </div>
      {!shareToken && <div className="flex shrink-0 flex-wrap gap-2 print:hidden">
        {canSaveToCrm && <button type="button" onClick={() => { setCrmSaveError(''); setSaveDialogOpen(true); }} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-sky-300 bg-sky-50 px-4 py-2 text-sm font-semibold text-sky-900 hover:bg-sky-100"><Save size={16} aria-hidden="true" />Save to Form Replies</button>}
        <button type="button" onClick={() => window.print()} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800"><Printer size={16} aria-hidden="true" />Print / Save working copy</button>
        <a href={OFFICIAL_FORM} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">Official PDF<ExternalLink size={15} aria-hidden="true" /></a>
      </div>}
    </header>

    {shareToken ? <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm leading-6 text-sky-950 print:hidden">Use "Save progress" to store your answers in Pangaea Pathways CRM. Submitting closes this private link.</div> : readOnly ? <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm leading-6 text-sky-950 print:hidden">Saved client response - read-only view. Use Print to keep a review copy.</div> : <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-950 print:hidden">This CRM page is a working copy. It does not submit an application to Home Affairs. Check eligibility and use the Department's current application process, official form and payment instructions for lodgement.</div>}

    {formCompleted && <section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6" role="status"><h2 className="text-lg font-bold text-emerald-900">Form 1006 submitted</h2><p className="mt-2 text-sm leading-6 text-emerald-900">Your answers have been saved securely. This private link is now closed.</p></section>}

    {!formCompleted && <form ref={formRef} className="space-y-5" onSubmit={event => { event.preventDefault(); if (shareToken) saveClientForm(true); else window.print(); }} onReset={() => { setFamilyMembers([{ id: 2 }]); setNextFamilyMemberId(3); setCrmSavedAt(''); }} onInput={() => setCrmSavedAt('')}>
      {saveError && <p className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800" role="alert">{saveError}</p>}
      {savedAt && <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800" role="status">Progress saved at {new Date(savedAt).toLocaleString()}.</p>}
      {crmSavedAt && <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 print:hidden" role="status">Saved to Form Replies at {new Date(crmSavedAt).toLocaleString()}.</p>}
      <nav aria-label="Form sections" className="sticky top-2 z-20 flex flex-wrap gap-2 rounded-xl border border-slate-200 bg-white/95 p-2 shadow-sm backdrop-blur print:hidden">
        {FORM_SECTIONS.map(([id, label]) => <button key={id} type="button" onClick={() => document.getElementById(`form-part-${id.toLowerCase()}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })} className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-sky-100 hover:text-sky-900">Part {id} - {label}</button>)}
      </nav>

      <Part letter="A" title="Personal details">
        <Question number="1" title="Receipt number"><Field label="Receipt number from your most recent visa application" name="visaReceiptNumber" /></Question>
        <Question number="2" title="Your family name"><Field label="Family name" name="mainFamilyName" autoComplete="family-name" /></Question>
        <Question number="3" title="Your given names"><Field label="Given names" name="mainGivenNames" autoComplete="given-name" /></Question>
        <Question number="4" title="Your date of birth"><Field label="Date of birth" name="mainDateOfBirth" type="date" /></Question>
        <Question number="5" title="Your current residential address in Australia" hint="A post office box is not accepted. You must provide a residential address while your application is being considered."><AddressFields prefix="mainResidential" label="Residential address" /></Question>
      </Part>

      <Part letter="B" title="Details from your passport">
        <Question number="6" title="Details from your passport">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Passport number" name="passportNumber" autoComplete="off" />
            <Field label="Country of passport" name="passportCountry" autoComplete="country-name" />
            <Field label="Date of issue" name="passportIssueDate" type="date" />
            <Field label="Date of expiry" name="passportExpiryDate" type="date" />
            <TextArea label="Issuing authority / place of issue as shown in your passport" name="passportIssuer" rows={2} className="sm:col-span-2" />
            <Field label="Class of visa currently held or last held" name="currentVisaClass" />
            <Field label="Visa grant number (13 digits)" name="visaGrantNumber" inputMode="numeric" maxLength={13} />
          </div>
        </Question>
      </Part>

      <Part letter="C" title="Contact details">
        <Question number="7" title="Address for correspondence" hint="If this is the same as your residential address in Question 5, enter AS ABOVE.">
          <AddressFields prefix="correspondence" label="Address for correspondence" />
          <RadioGroup label="Are other applicants included in this application?" name="otherApplicantsIncluded" />
          <TextArea label="If yes, give separate correspondence details for the other applicants or attach Form 929" name="otherApplicantsCorrespondenceDetails" rows={3} />
        </Question>
        <Question number="8" title="Your telephone numbers">
          <div className="grid gap-3 sm:grid-cols-3">
            <PhoneField label="Office hours (area code and number)" name="phoneOfficeHours" />
            <PhoneField label="After hours (area code and number)" name="phoneAfterHours" />
            <PhoneField label="Mobile / cell" name="phoneMobile" />
          </div>
        </Question>
        <Question number="9" title="Consent to electronic communication" hint="If you agree, the Department may communicate with you electronically about this application.">
          <RadioGroup label="Do you consent to communication by fax, email or other electronic means?" name="electronicCommunicationConsent" />
          <Field label="Email address" name="emailAddress" type="email" autoComplete="email" />
          <p className="text-xs leading-5 text-slate-500">If you authorise another person to receive documents electronically, that person's consent is required on Form 956 or Form 956A as applicable.</p>
        </Question>
      </Part>

      <Part letter="D" title="Application details">
        <Question number="10" title="Your substantive visa application">
          <Field label="What type of substantive visa have you applied for?" name="substantiveVisaType" />
          <Field label="Where was the application lodged?" name="substantiveVisaLodgedAt" />
          <Field label="Substantive visa application receipt number" name="substantiveVisaReceiptNumber" />
          <div className="grid gap-3 sm:grid-cols-2"><Field label="TRN" name="substantiveVisaTrn" /><Field label="File number" name="substantiveVisaFileNumber" /></div>
        </Question>
        <Question number="11" title="Judicial review" hint="Complete this question if you are awaiting the outcome of judicial review proceedings relating to your substantive visa application.">
          <Field label="Date of the Department letter notifying you of refusal" name="refusalLetterDate" type="date" />
          <Field label="Date of the letter notifying you of the review authority's decision" name="reviewDecisionLetterDate" type="date" />
          <Field label="Date the judicial review application was lodged" name="judicialReviewLodgedDate" type="date" />
          <div className="grid gap-3 sm:grid-cols-2"><Field label="Solicitor's name (if applicable)" name="solicitorName" /><PhoneField label="Solicitor's telephone number" name="solicitorPhone" /></div>
        </Question>
        <Question number="12" title="Intended overseas travel" hint="Give the substantial reasons for leaving and returning to Australia. Attach a separate statement if more space is needed.">
          <Field label="Destination (country and region / town / city)" name="travelDestination" />
          <div className="grid gap-3 sm:grid-cols-2"><Field label="Date of expected departure" name="travelDepartureDate" type="date" /><Field label="Date of expected return" name="travelReturnDate" type="date" /></div>
          <TextArea label="Purpose and reasons for intended travel" name="travelPurpose" rows={6} />
        </Question>
        <Question number="13" title="Notification of change of address during the period of travel" hint="If you will stay overseas at another address for 14 days or more while awaiting a decision, advise the Department of that address and the period you intend to stay there.">
          <AddressFields prefix="overseasStay" label="Overseas address" />
          <div className="grid gap-3 sm:grid-cols-2"><Field label="Intended stay from" name="overseasStayFrom" type="date" /><Field label="Intended stay to" name="overseasStayTo" type="date" /></div>
        </Question>
        <Question number="14" title="Address for correspondence during the period of travel" hint="If the same as Question 13, enter AS ABOVE.">
          <AddressFields prefix="travelCorrespondence" label="Correspondence address during travel" />
          <PhoneField label="Telephone number" name="travelCorrespondencePhone" />
          <div className="grid gap-3 sm:grid-cols-2"><Field label="Use this address from" name="travelCorrespondenceFrom" type="date" /><Field label="Use this address to" name="travelCorrespondenceTo" type="date" /></div>
        </Question>
      </Part>

      <Part letter="E" title="Additional applicants">
        <Question number="15" title="Family members applying for a Bridging visa B and travelling with you" hint="Add every family member who needs a Bridging visa B. Give separate travel reasons if they differ from the main applicant. A residential street address is required.">
          <div className="space-y-4">
            {familyMembers.map((member, index) => <div key={member.id} className="rounded-xl border border-slate-200 p-4">
              <div className="mb-3 flex items-center justify-between gap-3"><h4 className="text-sm font-semibold text-slate-800">Applicant {index + 2}</h4>{familyMembers.length > 1 && !readOnly && <button type="button" onClick={() => setFamilyMembers(rows => rows.filter(row => row.id !== member.id))} className="text-xs font-semibold text-rose-700 hover:underline print:hidden">Remove</button>}</div>
              <div className="grid gap-3 sm:grid-cols-2"><Field label="Family name" name={`familyMember${member.id}FamilyName`} /><Field label="Given names" name={`familyMember${member.id}GivenNames`} /><Field label="Date of birth" name={`familyMember${member.id}DateOfBirth`} type="date" /></div>
              <div className="mt-3"><AddressFields prefix={`familyMember${member.id}Residential`} label="Current residential address in Australia" /></div>
              <TextArea label="Reasons for travel if different from main applicant" name={`familyMember${member.id}TravelReason`} rows={2} className="mt-3" />
              <div className="mt-3 grid gap-3 sm:grid-cols-2"><Field label="Passport number" name={`familyMember${member.id}PassportNumber`} /><Field label="Country of passport" name={`familyMember${member.id}PassportCountry`} /><Field label="Date of issue" name={`familyMember${member.id}PassportIssueDate`} type="date" /><Field label="Date of expiry" name={`familyMember${member.id}PassportExpiryDate`} type="date" /></div>
              <TextArea label="Issuing authority / place of issue as shown in passport" name={`familyMember${member.id}PassportIssuer`} rows={2} className="mt-3" />
            </div>)}
            {!readOnly && familyMembers.length < 5 && <button type="button" onClick={addFamilyMember} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 print:hidden">+ Add family member</button>}
          </div>
        </Question>
      </Part>

      <Part letter="F" title="Health and character">
        <Question number="16" title="Health information" hint="These questions help determine whether your return to Australia is not contrary to the public interest. If you answer Yes, explain below.">
          {[
            'Have you, or any other person included in this application, ever had or currently have tuberculosis?',
            'Have you been in close contact with a family member who has tuberculosis?',
            'Have you had a chest X-ray which showed an abnormality?',
          ].map((question, index) => <div key={question} className="rounded-lg border border-slate-200 p-3"><p className="mb-2 text-sm leading-5 text-slate-700">{question}</p><RadioGroup label={`Answer ${index + 1}`} name={`healthQuestion${index + 1}`} /></div>)}
          <TextArea label="Details for any Yes answer" name="healthDetails" rows={5} />
        </Question>
        <Question number="17" title="Character information" hint="Answer each item. If you answer Yes, give dates, outcomes and penalties, and attach relevant court documents or orders.">
          <div className="space-y-3">{CHARACTER_QUESTIONS.map((question, index) => <div key={question} className="grid gap-2 rounded-lg border border-slate-200 p-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"><p className="text-sm leading-5 text-slate-700">{index + 1}. {question}</p><RadioGroup label={`Answer ${index + 1}`} name={`characterQuestion${index + 1}`} className="sm:min-w-32" /></div>)}</div>
          <TextArea label="Details for any Yes answer, including dates, outcomes and penalties" name="characterDetails" rows={7} />
        </Question>
      </Part>

      <Part letter="G" title="Assistance with this form">
        <Question number="18" title="Did you receive assistance in completing this form?">
          <RadioGroup label="Select one" name="assistanceReceived" />
          <div className="rounded-xl bg-slate-50 p-4"><p className="mb-3 text-xs leading-5 text-slate-600">If yes, provide details of the person who assisted you.</p>
            <div className="grid gap-3 sm:grid-cols-2"><SelectField label="Title" name="assistantTitle" options={['Mr', 'Mrs', 'Miss', 'Ms', 'Other']} /><Field label="Other title" name="assistantOtherTitle" /><Field label="Family name" name="assistantFamilyName" /><Field label="Given names" name="assistantGivenNames" /></div>
            <AddressFields prefix="assistant" label="Address" />
            <div className="mt-3 grid gap-3 sm:grid-cols-2"><PhoneField label="Telephone - office hours (country and area codes)" name="assistantOfficePhone" /><PhoneField label="Mobile / cell" name="assistantMobile" /></div>
          </div>
        </Question>
        <Question number="19" title="Is the person a registered migration agent, Australian legal practitioner or exempt person?"><RadioGroup label="Select one" name="assistantRegisteredOrExempt" /></Question>
        <Question number="20" title="Did you pay the person and/or give a gift for this assistance?"><RadioGroup label="Select one" name="assistantPaidOrGift" /></Question>
      </Part>

      <Part letter="H" title="Options for receiving written communications">
        <Question number="21" title="Who should receive all written communications about this application?" hint="Tick one only. An authorised recipient, migration agent, legal practitioner or exempt person must complete the relevant Form 956 or Form 956A.">
          <RadioGroup label="Select one" name="communicationsRecipient" options={['Myself', 'Authorised recipient', 'Migration agent', 'Legal practitioner', 'Exempt person']} />
        </Question>
      </Part>

      <Part letter="I" title="Payment details">
        <Question number="22" title="Method of payment" hint="The Department's form instructs applicants to pay electronically through the My Payments section of ImmiAccount. Do not enter card details here.">
          <Field label="Payment receipt number from My Payments" name="paymentReceiptNumber" />
          <p className="text-xs leading-5 text-slate-500">Keep a copy of your printed receipt with the application.</p>
        </Question>
      </Part>

      <Part letter="J" title="Declaration">
        <Question number="23" title="Declaration" hint="The official declaration must be signed and dated by each applicant aged 18 or over. The official online process may use a checkbox instead of a handwritten signature.">
          <div className="rounded-xl bg-slate-50 p-4 text-sm leading-6 text-slate-700">
            <p className="font-semibold text-rose-800">Warning: Giving false or misleading information is a serious offence.</p>
            <p className="mt-2">I declare that:</p>
            <ul className="mt-2 list-disc space-y-1 pl-5"><li>The information given in this form is complete, correct and up to date in every detail.</li><li>I have read the information contained in Form 1442i Privacy notice.</li><li>I understand the Department may collect, use and disclose my personal information, including biometric and other sensitive information, as outlined in Form 1442i.</li></ul>
          </div>
          <CheckboxField name="declarationAcknowledged">I have read and understood the declaration above.</CheckboxField>
          <div className="space-y-3">{[{ id: 1, title: 'Main applicant', familyName: 'mainFamilyName', givenNames: 'mainGivenNames' }, ...familyMembers.map((member, index) => ({ id: member.id, title: `Applicant ${index + 2}`, familyName: `familyMember${member.id}FamilyName`, givenNames: `familyMember${member.id}GivenNames` }))].map(applicant => <div key={applicant.id} className="grid gap-3 rounded-xl border border-slate-200 p-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)]">
            <p className="text-sm font-semibold text-slate-800 sm:col-span-3">{applicant.title} (if aged 18 or over)</p>
            <Field label="Signature - type full name for this working copy" name={`applicant${applicant.id}Signature`} />
            <Field label="Date" name={`applicant${applicant.id}SignatureDate`} type="date" />
            <Field label="Applicant name" name={`applicant${applicant.id}DeclarationName`} defaultValue={initialAnswers[applicant.familyName] || initialAnswers[applicant.givenNames] ? `${initialAnswers[applicant.givenNames] || ''} ${initialAnswers[applicant.familyName] || ''}`.trim() : ''} />
          </div>)}</div>
        </Question>
      </Part>

      <footer className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between print:hidden">
        <p className="text-xs leading-5 text-slate-500">{shareToken ? 'Save progress to store your answers securely. Submitting closes this link.' : readOnly ? 'Saved Form 1006 response. Fields are locked; the original response remains in the CRM.' : 'This CRM working copy does not submit an application to Home Affairs. Use the official process for final signing and lodgement.'}</p>
        <div className="flex gap-2">
          {!shareToken && !readOnly && <button type="reset" className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700">Clear entries</button>}
          {shareToken && <button type="button" onClick={() => saveClientForm(false)} disabled={saving} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 disabled:opacity-50">{saving ? 'Saving...' : 'Save progress'}</button>}
          {shareToken ? <button type="submit" disabled={saving} className="rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{saving ? 'Saving...' : 'Submit form'}</button> : <button type="submit" className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white"><Printer size={15} aria-hidden="true" />Print</button>}
        </div>
      </footer>
    </form>}
    {saveDialogOpen && <SaveWorkingCopyDialog onClose={() => setSaveDialogOpen(false)} onSave={saveToCrm} saving={savingToCrm} error={crmSaveError} />}
  </div>;
}

export default function Form1006({ shareToken, initialAnswers = {}, onComplete, readOnly = false, backTo = '/imp-forms', backLabel = 'Back to IMP FORMS' }) {
  return <FormAnswerContext.Provider value={{ answers: initialAnswers || {}, readOnly }}>
    <Form1006Contents shareToken={shareToken} initialAnswers={initialAnswers || {}} onComplete={onComplete} readOnly={readOnly} backTo={backTo} backLabel={backLabel} />
  </FormAnswerContext.Provider>;
}
